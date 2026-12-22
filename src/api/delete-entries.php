<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$ballotId = $_POST['id'];
$createdBy = $_POST['createdBy'];

if(!empty($ballotId)) {
// checking for blank values.
	$query = "
		DELETE FROM
			`entries`
		WHERE
			`ballotId` = (
			SELECT
				id
			FROM
				ballots
			WHERE
				`id` = :ballotId
			AND
				`createdBy` = :createdBy
		);";
	$sth = $dbh->prepare($query);
	$sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
	$sth->bindValue(':createdBy', $createdBy, PDO::PARAM_STR);
	$sth->execute();
	$results=$sth->fetchAll(PDO::FETCH_ASSOC);

	// Clear cached results
	$dbh->prepare("UPDATE ballots SET cachedResult = NULL WHERE id = :ballotId")
		->execute([':ballotId' => $ballotId]);
} else {
	echo "failed to supply ballotId";
}
?>
