<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

if (empty($_POST['userId'])) {
    $errors['userId'] = 'userId is required.';
}

$provider = isset($_POST['provider']) ? $_POST['provider'] : '';
if (empty($provider) || !in_array($provider, ['Google', 'GitHub', 'Facebook'])) {
    $errors['provider'] = 'Valid provider is required.';
}

$providerId = isset($_POST['providerId']) ? $_POST['providerId'] : '';
if (empty($providerId)) {
    $errors['providerId'] = 'providerId is required.';
}

if (empty($errors)) {
    // Require both userId and providerId to match — prevents unauthorized unlinking
    $sth = $dbh->prepare("DELETE FROM social_logins WHERE user_id = :userId AND provider = :provider AND provider_id = :providerId");
    $sth->execute([':userId' => $_POST['userId'], ':provider' => $provider, ':providerId' => $providerId]);

    if ($sth->rowCount() > 0) {
        $data['success'] = true;
        $data['provider'] = $provider;
    } else {
        $errors['provider'] = 'No matching link found.';
    }
}

echo json_encode(['data' => $data, 'errors' => $errors]);
