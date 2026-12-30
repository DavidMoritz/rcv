<?php
require_once("config.php");
require_once("feature-check.php");
require_once("legacy-hash.php");
require_once("password-policy.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$errors = [];
$data = [];

if (empty($_POST['username']))
    $errors['username'] = 'Name is required.';

if (empty($_POST['password']))
    $errors['password'] = 'Password is required.';

if (!empty($errors)) {
    echo json_encode(['errors' => $errors]);
    exit;
}

// Fetch user by username only (password verified in PHP, not SQL)
$sth = $dbh->prepare("SELECT * FROM users WHERE username = :username");
$sth->bindValue(':username', $_POST['username'], PDO::PARAM_STR);
$sth->execute();
$user = $sth->fetch(PDO::FETCH_ASSOC);

if (!$user || empty($user['password'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Incorrect username and/or password']);
    exit;
}

$passwordValid = false;
$strict = featureEnabled('strictPasswords');

if (!empty($user['password_migrated'])) {
    // Bcrypt-migrated user: verify with password_verify
    if ($strict) {
        // Strict mode: client sends plaintext
        $passwordValid = password_verify($_POST['password'], $user['password']);
    } else {
        // Non-strict mode: client still sends legacy hash — can't bcrypt-verify
        // This path shouldn't normally occur (migration only happens under strict mode)
        $passwordValid = password_verify($_POST['password'], $user['password']);
    }
} else {
    // Legacy user: password stored as JS hashCode integer string
    if ($strict) {
        // Client sends plaintext; compute legacy hash and compare
        $legacyHash = legacyHash($_POST['password']);
        $passwordValid = ($legacyHash === $user['password']);

        // Auto-migrate to bcrypt on successful login
        if ($passwordValid) {
            $bcryptHash = password_hash($_POST['password'], PASSWORD_BCRYPT);
            $history = addToPasswordHistory(
                $user['password_history'] ?? null,
                $bcryptHash
            );
            $upd = $dbh->prepare("
                UPDATE users
                SET password = :password,
                    password_migrated = 1,
                    password_changed_at = COALESCE(password_changed_at, UTC_TIMESTAMP()),
                    password_history = :history
                WHERE id = :id
            ");
            $upd->execute([
                ':password' => $bcryptHash,
                ':history'  => $history,
                ':id'       => $user['id'],
            ]);
        }
    } else {
        // Non-strict mode: client sends legacy hash, compare directly (original behavior)
        $passwordValid = ((string)$_POST['password'] === (string)$user['password']);
    }
}

if (!$passwordValid) {
    http_response_code(401);
    echo json_encode(['error' => 'Incorrect username and/or password']);
    exit;
}

// Check MFA requirement (Phase 3)
if (featureEnabled('mfa') && !empty($user['totp_enabled'])) {
    // Don't log in yet — return MFA challenge
    $challengeToken = bin2hex(random_bytes(32));
    // Store challenge token in session or DB (using a short-lived approach)
    $tokenDigest = hash('sha256', $challengeToken);
    $sth = $dbh->prepare("
        INSERT INTO auth_tokens (user_id, token_type, token_digest, created_at)
        VALUES (:userId, 'mfa_challenge', :token, UTC_TIMESTAMP())
    ");
    $sth->execute([':userId' => $user['id'], ':token' => $tokenDigest]);

    echo json_encode([
        'mfaRequired' => true,
        'challengeToken' => $challengeToken,
        'userId' => $user['id'],
    ]);
    exit;
}

// Build response flags
$response = [$user]; // Keep original array format for backward compat

// Add strict-mode flags to the user object in response
if ($strict) {
    $response[0]['passwordExpired'] = false;
    $response[0]['mustChangePassword'] = !empty($user['must_change_password']);

    // Check 90-day rotation
    if (!empty($user['password_changed_at'])) {
        $changedAt = new DateTime($user['password_changed_at']);
        $now = new DateTime('now', new DateTimeZone('UTC'));
        $daysSinceChange = (int) $now->diff($changedAt)->days;
        if ($daysSinceChange > 90) {
            $response[0]['passwordExpired'] = true;
        }
    }
}

echo json_encode($response);
