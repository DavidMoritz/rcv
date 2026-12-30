<?php
require_once("config.php");
require_once("feature-check.php");
require_once(__DIR__ . '/vendor/autoload.php');

use RobThree\Auth\TwoFactorAuth;
use RobThree\Auth\Providers\Qr\InlineQRCodeProvider;

$_POST = json_decode(file_get_contents('php://input'), true);

if (!featureEnabled('mfa')) {
    http_response_code(400);
    echo json_encode(['error' => 'MFA is not enabled']);
    exit;
}

$challengeToken = isset($_POST['challengeToken']) ? $_POST['challengeToken'] : '';
$code = isset($_POST['code']) ? trim($_POST['code']) : '';
$userId = isset($_POST['userId']) ? $_POST['userId'] : null;

if (empty($challengeToken) || empty($code) || empty($userId)) {
    http_response_code(400);
    echo json_encode(['error' => 'Missing required fields']);
    exit;
}

// Verify challenge token
$tokenDigest = hash('sha256', $challengeToken);
$sth = $dbh->prepare("
    SELECT id, user_id, created_at, used_at
    FROM auth_tokens
    WHERE token_digest = :token AND user_id = :userId AND token_type = 'mfa_challenge'
    LIMIT 1
");
$sth->execute([':token' => $tokenDigest, ':userId' => $userId]);
$challenge = $sth->fetch(PDO::FETCH_ASSOC);

if (!$challenge) {
    http_response_code(401);
    echo json_encode(['error' => 'Invalid challenge']);
    exit;
}

if (!empty($challenge['used_at'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Challenge already used']);
    exit;
}

// Check 5-minute expiry for challenge tokens
$createdAt = new DateTime($challenge['created_at'], new DateTimeZone('UTC'));
$now = new DateTime('now', new DateTimeZone('UTC'));
$minutesSince = ($now->getTimestamp() - $createdAt->getTimestamp()) / 60;

if ($minutesSince > 5) {
    http_response_code(401);
    echo json_encode(['error' => 'Challenge expired. Please log in again.']);
    exit;
}

// Fetch user
$sth = $dbh->prepare("SELECT * FROM users WHERE id = :id LIMIT 1");
$sth->execute([':id' => $userId]);
$user = $sth->fetch(PDO::FETCH_ASSOC);

if (!$user || empty($user['totp_enabled']) || empty($user['totp_secret'])) {
    http_response_code(401);
    echo json_encode(['error' => 'MFA not configured']);
    exit;
}

$tfa = new TwoFactorAuth(
    issuer: 'Ranked Choices',
    qrcodeprovider: new InlineQRCodeProvider()
);

$verified = false;

// Try TOTP code first
if ($tfa->verifyCode($user['totp_secret'], $code)) {
    $verified = true;
} else {
    // Try recovery codes
    $recoveryCodes = json_decode($user['totp_recovery_codes'] ?? '[]', true);
    if (is_array($recoveryCodes)) {
        $codeIndex = array_search($code, $recoveryCodes);
        if ($codeIndex !== false) {
            // Remove used recovery code
            array_splice($recoveryCodes, $codeIndex, 1);
            $sth = $dbh->prepare("UPDATE users SET totp_recovery_codes = :codes WHERE id = :id");
            $sth->execute([':codes' => json_encode(array_values($recoveryCodes)), ':id' => $user['id']]);
            $verified = true;
        }
    }
}

if (!$verified) {
    http_response_code(401);
    echo json_encode(['error' => 'Invalid code']);
    exit;
}

// Mark challenge as used
$sth = $dbh->prepare("UPDATE auth_tokens SET used_at = UTC_TIMESTAMP() WHERE id = :id");
$sth->execute([':id' => $challenge['id']]);

// Return user data (same format as login.php success)
echo json_encode([$user]);
