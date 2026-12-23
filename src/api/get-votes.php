<?php
require_once("config.php");

$key = $_GET['key'] ?? null;

if(!empty($key)) {
	$sth = $dbh->prepare("SET time_zone = '+0:00'");
	$sth->execute();

	// Fetch ballot metadata separately
	$ballotQuery = "
		SELECT
			id, name AS 'ballotName', positions, register, resultsRelease, voteCutoff,
			hideNames, hideDetails, privateResults, allowCustom, showGraph, tieBreak, graphUpdated,
			isSecure, requireSignIn, allowGrouping, bordaActive, bottomsUp, createdBy, rcvisId, rcvisSlug, externalVerifyUrl,
			TIMESTAMPDIFF(MINUTE, updatedAt, UTC_TIMESTAMP()) AS minutesSinceUpdate, cachedResult
		FROM ballots
		WHERE `key` = :key
	";
	$ballotSth = $dbh->prepare($ballotQuery);
	$ballotSth->bindValue(':key', $key, PDO::PARAM_STR);
	$ballotSth->execute();
	$ballot = $ballotSth->fetch(PDO::FETCH_ASSOC);

	if (!$ballot) {
		echo "Shortcode not found.";
	} else {
		if (strpos($ballot['createdBy'], 'native:') === 0) {
			$ballot['createdBy'] = 'guest';
		}

		$ballotId = $ballot['id'];
		$fullData = isset($_GET['full']) && $_GET['full'] == '1';

		// Return cached result if available and full data not requested
		if (!$fullData && !empty($ballot['cachedResult'])) {
			$cachedResult = json_decode($ballot['cachedResult'], true);
			unset($ballot['cachedResult']);
			print json_encode([
				'ballot' => $ballot,
				'cachedResult' => $cachedResult
			]);
			exit;
		}
		unset($ballot['cachedResult']);

		// Fetch votes (vote data only, no ballot metadata on each row)
		$voteQuery = "
			SELECT vote_id, voteIds, name, date_created, group_answers, abandoned
			FROM votes
			WHERE ballotId = :ballotId
			ORDER BY " . ($ballot['isSecure'] == 1 ? "name" : "vote_id") . " ASC
		";
		$voteSth = $dbh->prepare($voteQuery);
		$voteSth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
		$voteSth->execute();
		$votes = $voteSth->fetchAll(PDO::FETCH_ASSOC);

		// Normalize voteIds to JSON array format (e.g. "[1,2,3]")
		foreach ($votes as &$v) {
			if (!empty($v['voteIds']) && $v['voteIds'][0] !== '[') {
				$v['voteIds'] = '[' . $v['voteIds'] . ']';
			}
		}
		unset($v);

		if (empty($votes)) {
			echo "No one has voted yet on this ballot.";
		} else {
			// Fetch entries
			$entrySth = $dbh->prepare("SELECT entry_id, name, image, color, hyperlink, description, hideDesc, withdrawnAt, withdrawnReason FROM entries WHERE ballotId = :ballotId ORDER BY entry_id ASC");
			$entrySth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
			$entrySth->execute();
			$entries = $entrySth->fetchAll(PDO::FETCH_ASSOC);

			// Fetch group fields if grouping is enabled
			$groupFields = [];
			if ($ballot['allowGrouping'] == 1) {
				$fieldSth = $dbh->prepare("SELECT id, title, question_text, type, required, sort_order FROM voter_group_fields WHERE ballot_id = :ballotId ORDER BY sort_order ASC");
				$fieldSth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
				$fieldSth->execute();
				$groupFields = $fieldSth->fetchAll(PDO::FETCH_ASSOC);

				$optionSth = $dbh->prepare("SELECT id, label, sort_order FROM voter_group_options WHERE field_id = :fieldId ORDER BY sort_order ASC");
				foreach ($groupFields as &$field) {
					$optionSth->bindValue(':fieldId', $field['id'], PDO::PARAM_INT);
					$optionSth->execute();
					$field['options'] = $optionSth->fetchAll(PDO::FETCH_ASSOC);
				}
			}

			print json_encode([
				'ballot' => $ballot,
				'votes' => $votes,
				'entries' => $entries,
				'groupFields' => $groupFields
			]);
		}
	}
} else {
	echo "Failed to supply key";
}
?>
