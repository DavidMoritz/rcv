<?php
require_once("config.php");
header('Cache-Control: no-cache, no-store, must-revalidate');

$data = [];
$errors = [];

$userId = isset($_GET['userId']) ? $_GET['userId'] : null;

if (empty($userId)) {
    $errors['userId'] = 'User ID is required';
}

if (empty($errors)) {
    // Get linked social providers
    $sth = $dbh->prepare("SELECT provider, provider_id FROM social_logins WHERE user_id = :userId");
    $sth->execute([':userId' => $userId]);
    $rows = $sth->fetchAll(PDO::FETCH_ASSOC);
    $providers = array_column($rows, 'provider');
    $providerIds = [];
    foreach ($rows as $row) {
        $providerIds[$row['provider']] = $row['provider_id'];
    }

    // Check if user has a password and get email
    $sth = $dbh->prepare("SELECT password, email FROM users WHERE id = :userId");
    $sth->execute([':userId' => $userId]);
    $user = $sth->fetch(PDO::FETCH_ASSOC);

    $data['providers'] = $providers;
    $data['providerIds'] = $providerIds;
    $data['hasPassword'] = !empty($user['password']);
    $data['email'] = $user['email'] ?? null;
}

echo json_encode(['data' => $data, 'errors' => $errors]);
