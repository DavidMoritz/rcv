<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$errors = array();
$data = array();

$key = $_POST['key'] ?? null;
$result = $_POST['result'] ?? null;

if (empty($key))
	$errors['key'] = 'Key is required.';

if (empty($result))
	$errors['result'] = 'Result is required.';

if (!empty($errors)) {
	echo json_encode(['errors' => $errors]);
	exit;
}

$sth = $dbh->prepare("UPDATE ballots SET cachedResult = :cachedResult WHERE `key` = :key AND cachedResult IS NULL");
$sth->bindValue(':cachedResult', json_encode($result), PDO::PARAM_STR);
$sth->bindValue(':key', $key, PDO::PARAM_STR);
$sth->execute();

$data['success'] = true;
echo json_encode(['data' => $data]);
?>
