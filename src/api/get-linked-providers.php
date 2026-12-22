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
    $sth = $dbh->prepare("SELECT provider FROM social_logins WHERE user_id = :userId");
    $sth->execute([':userId' => $userId]);
    $providers = $sth->fetchAll(PDO::FETCH_COLUMN);

    // Check if user has a password set
    $sth = $dbh->prepare("SELECT password FROM users WHERE id = :userId");
    $sth->execute([':userId' => $userId]);
    $password = $sth->fetchColumn();

    $data['providers'] = $providers;
    $data['hasPassword'] = !empty($password);
}

echo json_encode(['data' => $data, 'errors' => $errors]);
