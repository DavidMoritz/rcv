<?php
require_once("config.php");
require_once("feature-check.php");
require_once(__DIR__ . '/vendor/autoload.php');

use RobThree\Auth\TwoFactorAuth;
use RobThree\Auth\Providers\Qr\InlineQRCodeProvider;

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

if (!featureEnabled('mfa')) {
    echo json_encode(['data' => $data, 'errors' => ['feature' => 'MFA is not enabled']]);
    exit;
}

$userId = isset($_POST['userId']) ? $_POST['userId'] : null;
$action = isset($_POST['action']) ? $_POST['action'] : null;

if (empty($userId)) {
    $errors['userId'] = 'User ID is required';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Fetch user
$sth = $dbh->prepare("SELECT id, username, totp_secret, totp_enabled FROM users WHERE id = :id LIMIT 1");
$sth->execute([':id' => $userId]);
$user = $sth->fetch(PDO::FETCH_ASSOC);

if (!$user) {
    $errors['user'] = 'User not found';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

$tfa = new TwoFactorAuth(
    issuer: 'Ranked Choices',
    qrcodeprovider: new InlineQRCodeProvider()
);

switch ($action) {
    case 'generate':
        // Generate a new secret for setup
        $secret = $tfa->createSecret();
        $qrCode = $tfa->getQRCodeImageAsDataUri($user['username'] ?? 'User', $secret);
        $data['secret'] = $secret;
        $data['qrCodeHtml'] = '<img src="' . $qrCode . '" alt="QR Code" style="width: 200px; height: 200px" />';
        break;

    case 'verify':
        // Verify the setup code and enable TOTP
        $secret = isset($_POST['secret']) ? $_POST['secret'] : '';
        $code = isset($_POST['code']) ? $_POST['code'] : '';

        if (empty($secret) || empty($code)) {
            $errors['code'] = 'Secret and code are required';
            break;
        }

        if (!$tfa->verifyCode($secret, $code)) {
            $errors['code'] = 'Invalid verification code';
            break;
        }

        // Generate recovery codes
        $recoveryCodes = [];
        for ($i = 0; $i < 8; $i++) {
            $recoveryCodes[] = bin2hex(random_bytes(4)); // 8-char hex codes
        }

        // Store secret and enable TOTP
        $sth = $dbh->prepare("
            UPDATE users
            SET totp_secret = :secret,
                totp_enabled = 1,
                totp_recovery_codes = :codes
            WHERE id = :id
        ");
        $sth->execute([
            ':secret' => $secret,
            ':codes'  => json_encode($recoveryCodes),
            ':id'     => $user['id'],
        ]);

        $data['success'] = true;
        $data['recoveryCodes'] = $recoveryCodes;
        break;

    case 'disable':
        $sth = $dbh->prepare("
            UPDATE users
            SET totp_secret = NULL,
                totp_enabled = 0,
                totp_recovery_codes = NULL
            WHERE id = :id
        ");
        $sth->execute([':id' => $user['id']]);
        $data['success'] = true;
        break;

    default:
        $errors['action'] = 'Invalid action';
}

echo json_encode(['data' => $data, 'errors' => $errors]);
