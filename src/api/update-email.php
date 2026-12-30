<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

if (empty($_POST['userId'])) {
    $errors['userId'] = 'userId is required.';
}

$email = isset($_POST['email']) ? trim($_POST['email']) : '';

if (empty($email)) {
    $errors['email'] = 'Email is required.';
} elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors['email'] = 'Please enter a valid email address.';
}

if (empty($errors)) {
    $sth = $dbh->prepare("UPDATE users SET email = :email WHERE id = :userId");
    $sth->execute([':email' => $email, ':userId' => $_POST['userId']]);

    $data['success'] = true;
    $data['email'] = $email;
}

echo json_encode(['data' => $data, 'errors' => $errors]);
