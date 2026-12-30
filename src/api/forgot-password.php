<?php
require_once("config.php");
require_once("feature-check.php");
require_once("send-email.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

if (!featureEnabled('passwordRecovery')) {
    echo json_encode(['data' => $data, 'errors' => ['feature' => 'Password recovery is not enabled']]);
    exit;
}

$email = isset($_POST['email']) ? trim($_POST['email']) : '';

if (empty($email)) {
    $errors['email'] = 'Email is required';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Always return success to prevent email enumeration
$data['success'] = true;

// Look up user by email
$sth = $dbh->prepare("SELECT id, username, email FROM users WHERE email = :email LIMIT 1");
$sth->execute([':email' => $email]);
$user = $sth->fetch(PDO::FETCH_ASSOC);

if ($user) {
    // Rate limit: max 3 reset emails per hour per user
    $sth = $dbh->prepare("
        SELECT COUNT(*) FROM auth_tokens
        WHERE user_id = :userId AND token_type = 'password_reset'
        AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)
    ");
    $sth->execute([':userId' => $user['id']]);
    if ($sth->fetchColumn() >= 3) {
        // Silently stop — still return success to prevent enumeration
        echo json_encode(['data' => $data, 'errors' => $errors]);
        exit;
    }

    // Generate a secure random token
    $token = bin2hex(random_bytes(32));
    $tokenDigest = hash('sha256', $token);

    // Invalidate any existing unused password-reset tokens for this user
    $sth = $dbh->prepare("UPDATE auth_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = :userId AND token_type = 'password_reset' AND used_at IS NULL");
    $sth->execute([':userId' => $user['id']]);

    // Store the token digest
    $sth = $dbh->prepare("
        INSERT INTO auth_tokens (user_id, token_type, token_digest, created_at)
        VALUES (:userId, 'password_reset', :token, UTC_TIMESTAMP())
    ");
    $sth->execute([':userId' => $user['id'], ':token' => $tokenDigest]);

    // Build reset URL
    $baseUrl = (!empty($_SERVER['HTTPS']) ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'rankedchoices.com');
    $resetUrl = $baseUrl . '/register?resetToken=' . $token;

    $unsubscribeUrl = $baseUrl . '/api/unsubscribe.php?token=' . $token;

    $body = '<p>Hi ' . htmlspecialchars($user['username'] ?? 'User') . ',</p>';
    $body .= '<p>A password reset was requested for your Ranked Choices account. Your username is <strong>' . htmlspecialchars($user['username']) . '</strong>.</p>';
    $body .= '<p><a href="' . htmlspecialchars($resetUrl) . '">Click here to reset your password</a></p>';
    $body .= '<p>This link expires in 1 hour. If you did not request this, you can ignore this email.</p>';
    $body .= '<p>— Ranked Choices</p>';
    $body .= '<hr style="margin-top: 30px; border: none; border-top: 1px solid #ddd" />';
    $body .= '<p style="font-size: 12px; color: #999;">Didn\'t sign up for this? <a href="' . htmlspecialchars($unsubscribeUrl) . '">Remove your email</a> from this account.</p>';

    sendEmail($user['email'], 'Password Reset — Ranked Choices', $body);
}

echo json_encode(['data' => $data, 'errors' => $errors]);
