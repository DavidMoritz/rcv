<?php
require_once("config.php");
require_once("feature-check.php");
require_once("legacy-hash.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

$userId = isset($_POST['userId']) ? $_POST['userId'] : null;
$confirmation = isset($_POST['confirmation']) ? $_POST['confirmation'] : null;

if (empty($userId)) {
    $errors['userId'] = 'User ID is required';
}
if (empty($confirmation) && $confirmation !== '0') {
    $errors['confirmation'] = 'Confirmation is required';
}

if (empty($errors)) {
    // Verify user exists
    $sth = $dbh->prepare("SELECT id, username, password, password_migrated FROM users WHERE id = :id LIMIT 1");
    $sth->execute([':id' => $userId]);
    $user = $sth->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        $errors['user'] = 'User not found';
    } else {
        $valid = false;
        $strict = featureEnabled('strictPasswords');

        if (!empty($user['password'])) {
            if (!empty($user['password_migrated'])) {
                // Bcrypt user: confirmation is plaintext password
                $valid = password_verify($confirmation, $user['password']);
            } elseif ($strict) {
                // Legacy hash user in strict mode: client sends plaintext
                $valid = (legacyHash($confirmation) === $user['password']);
            } else {
                // Legacy mode: client sends pre-hashed value
                $valid = ($confirmation === $user['password']);
            }
        } elseif (!empty($user['username'])) {
            // Has username but no password: confirmation must match username
            $valid = ($confirmation === $user['username']);
        } else {
            // OAuth account with no username: confirmation must match userId
            $valid = ($confirmation === (string) $user['id']);
        }

        if (!$valid) {
            $errors['confirmation'] = 'Invalid confirmation';
        } else {
            // Orphan user's ballots so they remain accessible
            $sth = $dbh->prepare("UPDATE ballots SET createdBy = 'guest' WHERE createdBy = :userId");
            $sth->execute([':userId' => $userId]);

            // Sever vote links — keep vote data intact
            $sth = $dbh->prepare("UPDATE votes SET userId = NULL WHERE userId = :userId");
            $sth->execute([':userId' => $userId]);

            // Delete social logins
            $sth = $dbh->prepare("DELETE FROM social_logins WHERE user_id = :userId");
            $sth->execute([':userId' => $userId]);

            // Delete the user
            $sth = $dbh->prepare("DELETE FROM users WHERE id = :userId");
            $sth->execute([':userId' => $userId]);

            $data['success'] = true;
        }
    }
}

echo json_encode(['data' => $data, 'errors' => $errors]);
