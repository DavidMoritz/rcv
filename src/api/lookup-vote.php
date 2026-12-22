<?php
require_once("config.php");

$data = [];
$errors = [];

$key = $_GET['key'] ?? '';
$code = $_GET['code'] ?? '';

if (empty($key) || empty($code)) {
	$errors['code'] = 'Missing required parameters.';
} else {
	// Normalize code: lowercase, 0→o, 1→i (same as validate-voter-code.php)
	$code = strtolower(strtr($code, '01', 'oi'));

	// Look up ballot by key, verify it's secure
	$sth = $dbh->prepare("SELECT id, isSecure FROM ballots WHERE `key` = :key");
	$sth->bindValue(':key', $key, PDO::PARAM_STR);
	$sth->execute();
	$ballot = $sth->fetch(PDO::FETCH_ASSOC);

	if (!$ballot || $ballot['isSecure'] != 1) {
		$errors['code'] = 'Vote not found.';
	} else {
		$ballotId = $ballot['id'];

		// Look up the vote by ballotId + code (stored in votes.name)
		$sth = $dbh->prepare("SELECT voteIds, date_created FROM votes WHERE ballotId = :ballotId AND name = :code LIMIT 1");
		$sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
		$sth->bindValue(':code', $code, PDO::PARAM_STR);
		$sth->execute();
		$vote = $sth->fetch(PDO::FETCH_ASSOC);

		if (!$vote) {
			$errors['code'] = 'Vote not found.';
		} else {
			// Normalize voteIds to JSON array format
			$voteIds = $vote['voteIds'];
			if (!empty($voteIds) && $voteIds[0] !== '[') {
				$voteIds = '[' . $voteIds . ']';
			}

			// Fetch entries for this ballot so frontend can resolve IDs → names
			$entrySth = $dbh->prepare("SELECT entry_id, name, image FROM entries WHERE ballotId = :ballotId ORDER BY entry_id ASC");
			$entrySth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
			$entrySth->execute();
			$entries = $entrySth->fetchAll(PDO::FETCH_ASSOC);

			$data['voteIds'] = json_decode($voteIds, true);
			$data['date_created'] = $vote['date_created'];
			$data['entries'] = $entries;
		}
	}
}

echo json_encode(['data' => $data, 'errors' => $errors]);
?>
