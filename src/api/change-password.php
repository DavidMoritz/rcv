<?php
require_once("config.php");
require_once("feature-check.php");
require_once("legacy-hash.php");
require_once("password-policy.php");
require_once("send-email.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];
$strict = featureEnabled('strictPasswords');

$userId = isset($_POST['userId']) ? $_POST['userId'] : null;
$currentPassword = isset($_POST['currentPassword']) ? $_POST['currentPassword'] : null;
$newPassword = isset($_POST['newPassword']) ? $_POST['newPassword'] : null;

if (empty($userId)) {
    $errors['userId'] = 'User ID is required';
}
if (empty($currentPassword)) {
    $errors['currentPassword'] = 'Current password is required';
}
if (empty($newPassword)) {
    $errors['newPassword'] = 'New password is required';
}

if (!empty($errors)) {
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Fetch user
$sth = $dbh->prepare("SELECT id, password, password_migrated, password_history FROM users WHERE id = :id LIMIT 1");
$sth->execute([':id' => $userId]);
$user = $sth->fetch(PDO::FETCH_ASSOC);

if (!$user) {
    $errors['user'] = 'User not found';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Verify current password
$currentValid = false;
if (!empty($user['password_migrated'])) {
    $currentValid = password_verify($currentPassword, $user['password']);
} else {
    if ($strict) {
        // Client sends plaintext; compute legacy hash
        $currentValid = (legacyHash($currentPassword) === $user['password']);
    } else {
        // Client sends legacy hash
        $currentValid = ($currentPassword === $user['password']);
    }
}

if (!$currentValid) {
    $errors['currentPassword'] = 'Current password is incorrect';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Validate new password against policy (strict mode)
if ($strict) {
    $policyErrors = validatePassword($newPassword);
    if (!empty($policyErrors)) {
        $errors['newPassword'] = $policyErrors[0];
        $errors['policyErrors'] = $policyErrors;
        echo json_encode(['data' => $data, 'errors' => $errors]);
        exit;
    }

    // Check history
    if (passwordInHistory($newPassword, $user['password_history'] ?? null)) {
        $errors['newPassword'] = 'Password was used recently. Choose a different password.';
        echo json_encode(['data' => $data, 'errors' => $errors]);
        exit;
    }
}

// Hash and save
$bcryptHash = password_hash($newPassword, PASSWORD_BCRYPT);
$history = addToPasswordHistory($user['password_history'] ?? null, $bcryptHash);

$upd = $dbh->prepare("
    UPDATE users
    SET password = :password,
        password_migrated = 1,
        password_changed_at = UTC_TIMESTAMP(),
        password_history = :history,
        must_change_password = 0
    WHERE id = :id
");
$upd->execute([
    ':password' => $bcryptHash,
    ':history'  => $history,
    ':id'       => $user['id'],
]);

// Send email notification if user has an email on file
$sth = $dbh->prepare("SELECT email, username FROM users WHERE id = :id");
$sth->execute([':id' => $user['id']]);
$userInfo = $sth->fetch(PDO::FETCH_ASSOC);

if (!empty($userInfo['email'])) {
    $body = '<p>Hi ' . htmlspecialchars($userInfo['username'] ?? 'User') . ',</p>';
    $body .= '<p>Your Ranked Choices password was just changed.</p>';
    $body .= '<p>If you did not make this change, please contact us immediately.</p>';
    $body .= '<p>— Ranked Choices</p>';
    sendEmail($userInfo['email'], 'Password Changed — Ranked Choices', $body);
}

$data['success'] = true;
echo json_encode(['data' => $data, 'errors' => $errors]);
