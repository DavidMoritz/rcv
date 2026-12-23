<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$data = [];
$errors = [];

$voteId = isset($_POST['voteId']) ? $_POST['voteId'] : null;
$userId = isset($_POST['userId']) ? $_POST['userId'] : null;

if (empty($voteId)) {
	$errors['voteId'] = 'Vote ID is required';
}
if (empty($userId)) {
	$errors['userId'] = 'User ID is required';
}

if (empty($errors)) {
	// Verify vote belongs to this user and get ballotId
	$sth = $dbh->prepare("SELECT vote_id, ballotId FROM votes WHERE vote_id = :voteId AND userId = :userId LIMIT 1");
	$sth->execute([':voteId' => $voteId, ':userId' => $userId]);
	$voteRow = $sth->fetch(PDO::FETCH_ASSOC);
	$sth->closeCursor();

	if (!$voteRow) {
		$errors['vote'] = 'Vote not found or does not belong to this user';
	} else {
		// Mark abandoned: clear name but keep userId for dedup
		$sth = $dbh->prepare("UPDATE votes SET name = '', abandoned = 1 WHERE vote_id = :voteId");
		$sth->execute([':voteId' => $voteId]);

		// Clear cached results for the ballot
		$sth = $dbh->prepare("UPDATE ballots SET cachedResult = NULL WHERE id = :ballotId");
		$sth->execute([':ballotId' => $voteRow['ballotId']]);

		$data['success'] = true;
	}
}

echo json_encode(['data' => $data, 'errors' => $errors]);
