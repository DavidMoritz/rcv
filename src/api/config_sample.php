<?php
if (defined('PHPUNIT_RUNNING')) return;
####	Rename this file to "config.php" after putting in your credentials	#####

define('SERVER', 'localhost:3306');
define('USERNAME', 'rcv_user');
define('PASSWORD', 'rcv_password');
define('DB', 'rcv_db');
define('APIKEY', '0****************0');
define('RECOVERY_API_KEY', 're_br***********************FS');

$adminPassword = 'b****************9';

// Feature flags — per-deployment toggles (all default false for main site)
$features = [
    'strictPasswords'  => false,  // Bcrypt + 12-char policy + history
    'requireEmail'     => false,  // Email required at registration
    'mfa'              => false,  // TOTP MFA (Google Authenticator)
    'passwordRecovery' => false,  // Email-based password reset
];

// Social sign-in (HybridAuth)
// Google: https://console.cloud.google.com/apis/credentials
// GitHub: https://github.com/settings/developers
// Facebook: https://developers.facebook.com/apps
$socialAuth = [
    'callback' => 'https://rankedchoices.com/api/auth-social.php',
    'providers' => [
        'Google' => [
            'enabled' => true,
            'keys' => [
                'id' => 'your-google-client-id',
                'secret' => 'your-google-client-secret'
            ]
        ],
        'GitHub' => [
            'enabled' => true,
            'keys' => [
                'id' => 'your-github-client-id',
                'secret' => 'your-github-client-secret'
            ]
        ],
        'Facebook' => [
            'enabled' => true,
            'keys' => [
                'id' => 'your-facebook-app-id',
                'secret' => 'your-facebook-app-secret'
            ]
        ]
    ]
];

####	CONNECT TO THE DATABASE		######
try {
	$dbh = new PDO('mysql:host=' . SERVER . ';dbname=' . DB, USERNAME, PASSWORD, array(PDO::ATTR_PERSISTENT => true));
} catch (PDOException $e) {
	die($e->getMessage());
}

?>
