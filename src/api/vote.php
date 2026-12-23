<?php
require_once("config.php");

$errors = array();
$data = array();
// Getting posted data and decoding json
$_POST = json_decode(file_get_contents('php://input'), true);
$key = $_POST['key'] ?? null;
$id = $_POST['id'] ?? null;

// checking for blank values.
if (empty($key))
	$errors['key'] = 'Key is required.';

if (empty($_POST['vote']))
	$errors['vote'] = 'Vote is required.';

if (empty($_POST['name'])) {
  $inName = '';
	$name = '';
} else {
  $inName = ', `name`';
  $name = ",'" . substr(preg_replace(array('/[^a-zA-Z0-9-]/', '/ +/', '/^-|-$/'), array(' ', ' ', ''), $_POST['name']), 0, 40) . "'";
}

$fingerprint = isset($_POST['fingerprint']) ? substr($_POST['fingerprint'], 0, 64) : '';
$userId = isset($_POST['userId']) ? $_POST['userId'] : '';

if (!empty($errors)) {
	$data['errors']  = $errors;
	$data['post'] = $_POST;
	echo json_encode($data);
} else {
	if (empty($id)) {
		// Need to fetch ballot id from key using secure parameterized query
		$subQuery = "SELECT id FROM ballots WHERE `key` = :key";
		$subSth = $dbh->prepare($subQuery);
		$subSth->bindValue(':key', $key, PDO::PARAM_STR);
		$subSth->execute();
		$result = $subSth->fetch(PDO::FETCH_ASSOC);
		$id = $result['id'] ?? null;
	}

	// Fetch ballot settings
	$ballotQuery = $dbh->prepare("SELECT oneDeviceOneVote, isSecure, requireSignIn, createdBy, voteCutoff, externalVerifyUrl FROM ballots WHERE id = :id");
	$ballotQuery->bindValue(':id', $id, PDO::PARAM_INT);
	$ballotQuery->execute();
	$ballotRow = $ballotQuery->fetch(PDO::FETCH_ASSOC);

	if ($ballotRow && $ballotRow['voteCutoff'] !== null && $ballotRow['voteCutoff'] < gmdate('Y-m-d H:i:s')) {
		echo json_encode(['errors' => ['closed' => 'Voting has closed.']]);
		exit;
	}

	if ($ballotRow && $ballotRow['oneDeviceOneVote'] && !empty($fingerprint)) {
		// Skip check if voter is the ballot creator (kiosk whitelist)
		$isCreator = ($userId && $userId == $ballotRow['createdBy']);
		if (!$isCreator) {
			$dupQuery = $dbh->prepare("SELECT vote_id FROM votes WHERE ballotId = :ballotId AND fingerprint = :fingerprint LIMIT 1");
			$dupQuery->bindValue(':ballotId', $id, PDO::PARAM_INT);
			$dupQuery->bindValue(':fingerprint', $fingerprint, PDO::PARAM_STR);
			$dupQuery->execute();
			if ($dupQuery->fetch()) {
				echo json_encode(['errors' => ['duplicate' => 'This device has already voted on this ballot.']]);
				exit;
			}
		}
	}

	// Social-verified voting: require signed-in user with social login
	$socialVerified = $ballotRow && $ballotRow['requireSignIn'];
	if ($socialVerified) {
		if (empty($userId)) {
			echo json_encode(['errors' => ['signIn' => 'You must sign in with a social account to vote on this ballot.']]);
			exit;
		}
		// Validate userId exists and has a social login
		$userCheck = $dbh->prepare("SELECT u.id FROM users u INNER JOIN social_logins sl ON sl.user_id = u.id WHERE u.id = :userId LIMIT 1");
		$userCheck->bindValue(':userId', $userId, PDO::PARAM_INT);
		$userCheck->execute();
		if (!$userCheck->fetch()) {
			echo json_encode(['errors' => ['signIn' => 'A social login is required to vote on this ballot.']]);
			exit;
		}
	}

	// Secure ballot: validate voter code server-side
	$useExternalVerify = $ballotRow && !empty($ballotRow['externalVerifyUrl']);
	if ($ballotRow && $ballotRow['isSecure']) {
		if ($useExternalVerify) {
			$voterCode = isset($_POST['name']) ? trim($_POST['name']) : '';
		} else {
			$voterCode = isset($_POST['name']) ? strtolower(strtr(trim($_POST['name']), '01', 'oi')) : '';
		}
		$codeValid = false;

		if ($useExternalVerify) {
			// External verification: GET the external URL with the code
			$extUrl = $ballotRow['externalVerifyUrl'] . '?code=' . urlencode($voterCode);
			$ctx = stream_context_create(['http' => ['timeout' => 5, 'ignore_errors' => true]]);
			$resp = @file_get_contents($extUrl, false, $ctx);
			// Only accept HTTP 2xx responses
			$httpOk = false;
			if (isset($http_response_header)) {
				foreach ($http_response_header as $h) {
					if (preg_match('/^HTTP\/\S+\s+2\d\d/', $h)) { $httpOk = true; break; }
				}
			}
			if ($resp !== false && $httpOk) {
				$codeValid = true;
			}
		} else if (strlen($voterCode) === 6) {
			// Local validation: look up code in random_codes
			$codeQuery = $dbh->prepare("SELECT id FROM random_codes WHERE code = :code");
			$codeQuery->bindValue(':code', $voterCode, PDO::PARAM_STR);
			$codeQuery->execute();
			$codeRow = $codeQuery->fetch(PDO::FETCH_ASSOC);

			if ($codeRow) {
				// Check code is assigned to this ballot
				$assignQuery = $dbh->prepare("SELECT 1 FROM ballot_codes WHERE ballot_id = :ballotId AND random_code_id = :codeId");
				$assignQuery->bindValue(':ballotId', $id, PDO::PARAM_INT);
				$assignQuery->bindValue(':codeId', $codeRow['id'], PDO::PARAM_INT);
				$assignQuery->execute();

				if ($assignQuery->fetch()) {
					// Check code hasn't been used
					$usedQuery = $dbh->prepare("SELECT 1 FROM votes WHERE ballotId = :ballotId AND name = :code LIMIT 1");
					$usedQuery->bindValue(':ballotId', $id, PDO::PARAM_INT);
					$usedQuery->bindValue(':code', $voterCode, PDO::PARAM_STR);
					$usedQuery->execute();

					if (!$usedQuery->fetch()) {
						$codeValid = true;
					}
				}
			}
		}

		if (!$codeValid) {
			echo json_encode(['errors' => ['code' => 'This code is not valid.']]);
			exit;
		}
		// Store the normalized code as the vote name
		$_POST['name'] = $voterCode;
	}

	// Handle group_answers for grouped ballots
	$groupAnswers = null;
	if (!empty($_POST['group_answers'])) {
		$groupAnswers = $_POST['group_answers'];
		// If it's already a string (JSON), keep it; if array, encode it
		if (is_array($groupAnswers)) {
			$groupAnswers = json_encode($groupAnswers);
		}
	}

	$sanitizedName = '';
	if (!empty($_POST['name'])) {
		$sanitizedName = substr(preg_replace(array('/[^a-zA-Z0-9-]/', '/ +/', '/^-|-$/'), array(' ', ' ', ''), $_POST['name']), 0, 40);
	}

	// Check for existing vote to replace (external verify by code, or social-verified by userId)
	$existingVoteId = null;
	$replaced = false;
	if ($useExternalVerify && !empty($sanitizedName)) {
		$existQuery = $dbh->prepare("SELECT vote_id FROM votes WHERE ballotId = :ballotId AND name = :code LIMIT 1");
		$existQuery->bindValue(':ballotId', $id, PDO::PARAM_INT);
		$existQuery->bindValue(':code', $sanitizedName, PDO::PARAM_STR);
		$existQuery->execute();
		$existRow = $existQuery->fetch(PDO::FETCH_ASSOC);
		if ($existRow) {
			$existingVoteId = $existRow['vote_id'];
		}
	} else if ($socialVerified && !empty($userId)) {
		$existQuery = $dbh->prepare("SELECT vote_id FROM votes WHERE ballotId = :ballotId AND userId = :userId LIMIT 1");
		$existQuery->bindValue(':ballotId', $id, PDO::PARAM_INT);
		$existQuery->bindValue(':userId', $userId, PDO::PARAM_INT);
		$existQuery->execute();
		$existRow = $existQuery->fetch(PDO::FETCH_ASSOC);
		if ($existRow) {
			$existingVoteId = $existRow['vote_id'];
		}
	}

	if ($existingVoteId) {
		// Replace existing vote
		$sth = $dbh->prepare("
			UPDATE votes SET vote = :vote, voteIds = :voteIds, name = :name, date_created = UTC_TIMESTAMP(),
				ipAddress = :ipAddress, fingerprint = :fingerprint, group_answers = :groupAnswers, abandoned = 0
			WHERE vote_id = :voteId
		");
		$sth->bindValue(':vote', $_POST['vote'], PDO::PARAM_STR);
		$sth->bindValue(':voteIds', $_POST['voteIds'], PDO::PARAM_STR);
		$sth->bindValue(':name', $sanitizedName, PDO::PARAM_STR);
		$sth->bindValue(':ipAddress', $_SERVER['REMOTE_ADDR'], PDO::PARAM_STR);
		$sth->bindValue(':fingerprint', $fingerprint, PDO::PARAM_STR);
		$sth->bindValue(':groupAnswers', $groupAnswers, ($groupAnswers === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
		$sth->bindValue(':voteId', $existingVoteId, PDO::PARAM_INT);
		$sth->execute();
		$replaced = true;
	} else {
		// Insert new vote
		$inFingerprint = ', `fingerprint`';
		$inGroupAnswers = ', `group_answers`';
		$inUserId = !empty($userId) ? ', `userId`' : '';
		$query = "
			INSERT INTO
				votes (`ballotId`, `date_created`, `vote`, `voteIds`, `ipAddress`$inName$inFingerprint$inGroupAnswers$inUserId)
			VALUES
				(:ballotId, UTC_TIMESTAMP(), :vote, :voteIds, :ipAddress" . (empty($_POST['name']) ? "" : ", :name") . ", :fingerprint, :groupAnswers" . (!empty($userId) ? ", :userId" : "") . ")
		";
		$sth = $dbh->prepare($query);
		$sth->bindValue(':ballotId', $id, PDO::PARAM_INT);
		$sth->bindValue(':vote', $_POST['vote'], PDO::PARAM_STR);
		$sth->bindValue(':voteIds', $_POST['voteIds'], PDO::PARAM_STR);
		$sth->bindValue(':ipAddress', $_SERVER['REMOTE_ADDR'], PDO::PARAM_STR);
		$sth->bindValue(':fingerprint', $fingerprint, PDO::PARAM_STR);
		$sth->bindValue(':groupAnswers', $groupAnswers, ($groupAnswers === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
		if (!empty($sanitizedName)) {
			$sth->bindValue(':name', $sanitizedName, PDO::PARAM_STR);
		}
		if (!empty($userId)) {
			$sth->bindValue(':userId', $userId, PDO::PARAM_INT);
		}
		$sth->execute();
	}

	// Update ballot's updatedAt timestamp for badge filtering and clear cached results
	$dbh->prepare("UPDATE ballots SET updatedAt = UTC_TIMESTAMP(), cachedResult = NULL WHERE id = :id")
		->execute([':id' => $id]);

	// External verify: POST notification (fire-and-forget)
	if ($useExternalVerify && !empty($sanitizedName)) {
		$notifyUrl = $ballotRow['externalVerifyUrl'] . '?code=' . urlencode($sanitizedName);
		$notifyBody = json_encode([
			'event'      => 'vote.cast',
			'code'       => $sanitizedName,
			'ballot_key' => $key,
			'vote'       => json_decode($_POST['vote']) ?: explode(',', $_POST['vote']),
			'timestamp'  => gmdate('Y-m-d\TH:i:s\Z'),
		]);
		$notifyCtx = stream_context_create([
			'http' => [
				'method'  => 'POST',
				'timeout' => 3,
				'ignore_errors' => true,
				'header'  => "Content-Type: application/json\r\nContent-Length: " . strlen($notifyBody),
				'content' => $notifyBody,
			]
		]);
		@file_get_contents($notifyUrl, false, $notifyCtx);
	}

	if ($replaced) {
		echo json_encode(['replaced' => true]);
	}
}
?>
