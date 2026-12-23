<?php
require_once("config.php");

$userId = $_GET['userId'] ?? null;

if (empty($userId)) {
	echo json_encode(['data' => [], 'errors' => ['userId' => 'User ID is required']]);
	exit;
}

$sth = $dbh->prepare("
	SELECT v.vote_id, v.name, v.date_created, b.name AS ballotName, b.key AS ballotKey
	FROM votes v
	JOIN ballots b ON v.ballotId = b.id
	WHERE v.userId = :userId
	ORDER BY v.date_created DESC
");
$sth->bindValue(':userId', $userId, PDO::PARAM_INT);
$sth->execute();
$votes = $sth->fetchAll(PDO::FETCH_ASSOC);

echo json_encode(['data' => $votes]);
