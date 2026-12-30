<?php
require_once("config.php");
require_once("feature-check.php");
require_once("password-policy.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

if (!featureEnabled('passwordRecovery')) {
    echo json_encode(['data' => $data, 'errors' => ['feature' => 'Password recovery is not enabled']]);
    exit;
}

$token = isset($_POST['token']) ? $_POST['token'] : '';
$newPassword = isset($_POST['newPassword']) ? $_POST['newPassword'] : '';

if (empty($token)) {
    $errors['token'] = 'Reset token is required';
}
if (empty($newPassword)) {
    $errors['newPassword'] = 'New password is required';
}

if (!empty($errors)) {
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Validate password against policy
if (featureEnabled('strictPasswords')) {
    $policyErrors = validatePassword($newPassword);
    if (!empty($policyErrors)) {
        $errors['newPassword'] = $policyErrors[0];
        echo json_encode(['data' => $data, 'errors' => $errors]);
        exit;
    }
}

// Find the token
$tokenDigest = hash('sha256', $token);
$sth = $dbh->prepare("
    SELECT t.id, t.user_id, t.created_at, t.used_at
    FROM auth_tokens t
    WHERE t.token_digest = :token AND t.token_type = 'password_reset'
    LIMIT 1
");
$sth->execute([':token' => $tokenDigest]);
$resetRow = $sth->fetch(PDO::FETCH_ASSOC);

if (!$resetRow) {
    $errors['token'] = 'Invalid or expired reset link';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Check if already used
if (!empty($resetRow['used_at'])) {
    $errors['token'] = 'This reset link has already been used';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Check 1-hour expiry
$createdAt = new DateTime($resetRow['created_at'], new DateTimeZone('UTC'));
$now = new DateTime('now', new DateTimeZone('UTC'));
$minutesSinceCreation = ($now->getTimestamp() - $createdAt->getTimestamp()) / 60;

if ($minutesSinceCreation > 60) {
    $errors['token'] = 'This reset link has expired';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Check history
$sth = $dbh->prepare("SELECT password_history FROM users WHERE id = :id");
$sth->execute([':id' => $resetRow['user_id']]);
$user = $sth->fetch(PDO::FETCH_ASSOC);

if ($user && featureEnabled('strictPasswords') && passwordInHistory($newPassword, $user['password_history'] ?? null)) {
    $errors['newPassword'] = 'Password was used recently. Choose a different password.';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Set new password
if (featureEnabled('strictPasswords')) {
    // Strict mode: store bcrypt hash
    $hashedPassword = password_hash($newPassword, PASSWORD_BCRYPT);
    $migrated = 1;
} else {
    // Non-strict mode: store legacy hash format (client sends this on login)
    require_once("legacy-hash.php");
    $hashedPassword = legacyHash($newPassword);
    $migrated = 0;
}
$history = addToPasswordHistory($user['password_history'] ?? null, $hashedPassword);

$sth = $dbh->prepare("
    UPDATE users
    SET password = :password,
        password_migrated = :migrated,
        password_changed_at = UTC_TIMESTAMP(),
        password_history = :history,
        must_change_password = 0
    WHERE id = :id
");
$sth->execute([
    ':password' => $hashedPassword,
    ':migrated' => $migrated,
    ':history'  => $history,
    ':id'       => $resetRow['user_id'],
]);

// Mark token as used
$sth = $dbh->prepare("UPDATE auth_tokens SET used_at = UTC_TIMESTAMP() WHERE id = :id");
$sth->execute([':id' => $resetRow['id']]);

// Return user data so frontend can auto-login
$sth = $dbh->prepare("SELECT id, username, email, image, clearance, rcvisInfo FROM users WHERE id = :id");
$sth->execute([':id' => $resetRow['user_id']]);
$userData = $sth->fetch(PDO::FETCH_ASSOC);

$data['success'] = true;
$data['user'] = $userData;
echo json_encode(['data' => $data, 'errors' => $errors]);
