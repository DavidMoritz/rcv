<?php
require_once("config.php");

$token = isset($_GET['token']) ? $_GET['token'] : '';

if (empty($token)) {
    echo 'Invalid link.';
    exit;
}

$tokenDigest = hash('sha256', $token);

// Find the user via the password reset token
$sth = $dbh->prepare("
    SELECT user_id FROM auth_tokens
    WHERE token_digest = :token AND token_type = 'password_reset'
    LIMIT 1
");
$sth->execute([':token' => $tokenDigest]);
$row = $sth->fetch(PDO::FETCH_ASSOC);

if (!$row) {
    echo 'This link is invalid or has expired.';
    exit;
}

// Clear the email from the user's account
$sth = $dbh->prepare("UPDATE users SET email = NULL WHERE id = :userId");
$sth->execute([':userId' => $row['user_id']]);

echo '<!DOCTYPE html><html><head><title>Unsubscribed</title></head><body style="font-family: sans-serif; max-width: 500px; margin: 60px auto; text-align: center;">';
echo '<h2>Email removed</h2>';
echo '<p>Your email address has been removed from this account. You will not receive any further emails from Ranked Choices.</p>';
echo '</body></html>';
