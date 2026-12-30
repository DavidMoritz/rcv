<?php
require_once("config.php");
require_once("feature-check.php");

// Return enabled feature flags to the frontend.
// Only expose flags the client needs to know about — never internals.
$clientFlags = [
    'strictPasswords'  => featureEnabled('strictPasswords'),
    'requireEmail'     => featureEnabled('requireEmail'),
    'mfa'              => featureEnabled('mfa'),
    'passwordRecovery' => featureEnabled('passwordRecovery'),
];

echo json_encode(['data' => $clientFlags]);
