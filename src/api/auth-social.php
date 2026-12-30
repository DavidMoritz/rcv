<?php
require_once(__DIR__ . '/config.php');
require_once(__DIR__ . '/feature-check.php');
require_once(__DIR__ . '/vendor/autoload.php');

use Hybridauth\Hybridauth;

session_start();

$provider = isset($_GET['provider']) ? $_GET['provider'] : null;
$linkUserId = isset($_GET['link']) ? $_GET['link'] : null;
$returnTo = isset($_GET['returnTo']) ? $_GET['returnTo'] : null;

// On initial request, store provider, link ID, and returnTo in session.
// On callback (no provider param), retrieve from session.
if ($provider) {
    $_SESSION['social_provider'] = $provider;
    if ($linkUserId) {
        $_SESSION['social_link_user_id'] = $linkUserId;
    }
    if ($returnTo) {
        // Validate: reject absolute URLs to prevent open redirect
        if (strpos($returnTo, '://') !== false || strpos($returnTo, '//') === 0) {
            $returnTo = null;
        } else {
            $_SESSION['social_return_to'] = $returnTo;
        }
    }
} else {
    $provider = isset($_SESSION['social_provider']) ? $_SESSION['social_provider'] : null;
}

if (empty($provider)) {
    http_response_code(400);
    echo json_encode(['error' => 'Provider is required']);
    exit;
}

if (!isset($socialAuth)) {
    http_response_code(500);
    echo json_encode(['error' => 'Social auth not configured']);
    exit;
}

// Base URL for redirects back to the app.
// In dev, the PHP server (2461) differs from the Vite server (2460).
$appBase = isset($socialAuth['appBase']) ? $socialAuth['appBase'] : '';

try {
    $hybridauth = new Hybridauth($socialAuth);
    $adapter = $hybridauth->authenticate($provider);
    $profile = $adapter->getUserProfile();

    $providerId = $profile->identifier;
    $displayName = $profile->displayName ?: 'User';

    $adapter->disconnect();

    // Clean up session
    $linkId = isset($_SESSION['social_link_user_id']) ? $_SESSION['social_link_user_id'] : null;
    $returnToPath = isset($_SESSION['social_return_to']) ? $_SESSION['social_return_to'] : null;
    unset($_SESSION['social_provider']);
    unset($_SESSION['social_link_user_id']);
    unset($_SESSION['social_return_to']);
    $defaultRedirect = $returnToPath ? '/' . $returnToPath : '/profile';

    // Check if this social account is already linked
    $sth = $dbh->prepare("SELECT user_id FROM social_logins WHERE provider = :provider AND provider_id = :providerId");
    $sth->execute([':provider' => $provider, ':providerId' => $providerId]);
    $existing = $sth->fetch(PDO::FETCH_ASSOC);

    if ($linkId) {
        // Linking mode: attach provider to existing account
        if ($existing && $existing['user_id'] != $linkId) {
            setcookie('socialError', 'This account is already linked to another user.', time() + 60, '/');
            header('Location: ' . $appBase . '/profile');
            exit;
        }

        if (!$existing) {
            $sth = $dbh->prepare("INSERT INTO social_logins (user_id, provider, provider_id) VALUES (:userId, :provider, :providerId)");
            $sth->execute([':userId' => $linkId, ':provider' => $provider, ':providerId' => $providerId]);
        }

        setcookie('socialSuccess', $provider . ' account linked successfully.', time() + 60, '/');
        header('Location: ' . $appBase . '/profile');
        exit;
    }

    // Login/register mode
    if ($existing) {
        // Existing user — fetch their data
        $sth = $dbh->prepare("SELECT id, username, clearance, totp_enabled FROM users WHERE id = :id");
        $sth->execute([':id' => $existing['user_id']]);
        $user = $sth->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            // Check if MFA is required for this user
            if (featureEnabled('mfa') && !empty($user['totp_enabled'])) {
                // Create MFA challenge and redirect to register page with challenge token
                $challengeToken = bin2hex(random_bytes(32));
                $tokenDigest = hash('sha256', $challengeToken);
                $sth = $dbh->prepare("
                    INSERT INTO auth_tokens (user_id, token_type, token_digest, created_at)
                    VALUES (:userId, 'mfa_challenge', :token, UTC_TIMESTAMP())
                ");
                $sth->execute([':userId' => $user['id'], ':token' => $tokenDigest]);

                // Store challenge info in cookies for the frontend to pick up
                setcookie('mfaChallengeToken', $challengeToken, time() + 300, '/');
                setcookie('mfaChallengeUserId', $user['id'], time() + 300, '/');
                header('Location: ' . $appBase . '/register');
                exit;
            }

            $name = $user['username'] ?: $displayName;
            setcookie('loginId', $user['id'], time() + 86400 * 30, '/');
            setcookie('loginName', $name, time() + 86400 * 30, '/');
            setcookie('loginClearance', $user['clearance'] ?: '0', time() + 86400 * 30, '/');
            setcookie('loginProviderId', $providerId, time() + 86400 * 30, '/');
            header('Location: ' . $appBase . $defaultRedirect);
            exit;
        }
    }

    // New user — create account
    $userId = random_int(1, 2000000000);
    $sth = $dbh->prepare("INSERT INTO users (id, username, password) VALUES (:id, NULL, NULL)");
    $sth->execute([':id' => $userId]);

    $sth = $dbh->prepare("INSERT INTO social_logins (user_id, provider, provider_id) VALUES (:userId, :provider, :providerId)");
    $sth->execute([':userId' => $userId, ':provider' => $provider, ':providerId' => $providerId]);

    setcookie('loginId', $userId, time() + 86400 * 30, '/');
    setcookie('loginName', $displayName, time() + 86400 * 30, '/');
    setcookie('loginClearance', '0', time() + 86400 * 30, '/');
    setcookie('loginProviderId', $providerId, time() + 86400 * 30, '/');
    header('Location: ' . $appBase . $defaultRedirect);
    exit;

} catch (\Exception $e) {
    unset($_SESSION['social_provider']);
    unset($_SESSION['social_link_user_id']);
    error_log('Social auth error: ' . $e->getMessage());
    setcookie('socialError', $e->getMessage(), time() + 60, '/');
    header('Location: ' . $appBase . '/register');
    exit;
}
