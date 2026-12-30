<?php
require_once("config.php");
require_once("feature-check.php");
require_once("password-policy.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$strict = featureEnabled('strictPasswords');

if (empty($_POST['username']) || !trim($_POST['username'])) {
    echo json_encode(['error' => 'Username is required']);
    exit;
}
$_POST['username'] = trim($_POST['username']);

// Email validation (when feature enabled)
if (featureEnabled('requireEmail')) {
    if (empty($_POST['email']) || !filter_var($_POST['email'], FILTER_VALIDATE_EMAIL)) {
        echo json_encode(['error' => 'A valid email address is required']);
        exit;
    }
}

// Password policy validation (when strict mode enabled)
if ($strict && !empty($_POST['password'])) {
    $policyErrors = validatePassword($_POST['password']);
    if (!empty($policyErrors)) {
        echo json_encode(['error' => $policyErrors[0], 'policyErrors' => $policyErrors]);
        exit;
    }
}

// Generate ID server-side (1-2 billion range to fit in MySQL INT)
$userId = random_int(1, 2000000000);

// Hash password
$password = null;
if (!empty($_POST['password'])) {
    if ($strict) {
        // Strict mode: client sends plaintext, we bcrypt it
        $password = password_hash($_POST['password'], PASSWORD_BCRYPT);
    } else {
        // Legacy mode: client sends pre-hashed value
        $password = $_POST['password'];
    }
}

// Build insert
$columns = ['`id`', '`username`'];
$placeholders = ['?', '?'];
$params = [$userId, $_POST['username']];

if ($password !== null) {
    $columns[] = '`password`';
    $placeholders[] = '?';
    $params[] = $password;
}

if ($strict && $password !== null) {
    $columns[] = '`password_migrated`';
    $placeholders[] = '?';
    $params[] = 1;

    $columns[] = '`password_changed_at`';
    $placeholders[] = 'UTC_TIMESTAMP()';
    // no param for UTC_TIMESTAMP()

    $columns[] = '`password_history`';
    $placeholders[] = '?';
    $params[] = json_encode([$password]);
}

if (!empty($_POST['email'])) {
    $columns[] = '`email`';
    $placeholders[] = '?';
    $params[] = $_POST['email'];
}

if (!empty($_POST['image'])) {
    $columns[] = '`image`';
    $placeholders[] = '?';
    $params[] = $_POST['image'];
}

$columnsList = implode(', ', $columns);
$placeholdersList = implode(', ', $placeholders);

$query = "
    INSERT INTO users ($columnsList)
    VALUES ($placeholdersList)
    ON DUPLICATE KEY UPDATE id=id
";
$sth = $dbh->prepare($query);
$sth->execute($params);

echo json_encode(['id' => $userId]);
