<?php
require_once("config.php");

$data = array('valid' => false);

// Accept ballotId or key to identify the ballot
$ballotId = !empty($_GET['ballotId']) ? intval($_GET['ballotId']) : null;
$key = $_GET['key'] ?? null;

if (!empty($_GET['code']) && ($ballotId || $key)) {
	$rawCode = trim($_GET['code']);

	// Look up ballot to check for externalVerifyUrl
	if ($key && !$ballotId) {
		$bSth = $dbh->prepare("SELECT id, externalVerifyUrl FROM ballots WHERE `key` = :key");
		$bSth->bindValue(':key', $key, PDO::PARAM_STR);
	} else {
		$bSth = $dbh->prepare("SELECT id, externalVerifyUrl FROM ballots WHERE id = :id");
		$bSth->bindValue(':id', $ballotId, PDO::PARAM_INT);
	}
	$bSth->execute();
	$ballot = $bSth->fetch(PDO::FETCH_ASSOC);

	if ($ballot) {
		$ballotId = (int) $ballot['id'];

		if (!empty($ballot['externalVerifyUrl'])) {
			// External verification: pass code as-is (no normalization)
			$code = $rawCode;
			$url = $ballot['externalVerifyUrl'] . '?code=' . urlencode($code);
			$ctx = stream_context_create(['http' => ['timeout' => 5, 'ignore_errors' => true]]);
			$resp = @file_get_contents($url, false, $ctx);
			// Only accept HTTP 2xx responses
			$httpOk = false;
			if (isset($http_response_header)) {
				foreach ($http_response_header as $h) {
					if (preg_match('/^HTTP\/\S+\s+2\d\d/', $h)) { $httpOk = true; break; }
				}
			}
			if ($resp !== false && $httpOk) {
				// HTTP 200 = code accepted; any other status = rejected
				$data['valid'] = true;
			}
		} else {
			// Local validation: normalize code (0→o, 1→i)
			$code = strtolower(strtr($rawCode, '01', 'oi'));
			$sth = $dbh->prepare("SELECT id FROM random_codes WHERE code = :code");
			$sth->bindValue(':code', $code, PDO::PARAM_STR);
			$sth->execute();
			$codeRow = $sth->fetch(PDO::FETCH_ASSOC);

			if ($codeRow) {
				$sth = $dbh->prepare("SELECT 1 FROM ballot_codes WHERE ballot_id = :ballotId AND random_code_id = :codeId");
				$sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
				$sth->bindValue(':codeId', $codeRow['id'], PDO::PARAM_INT);
				$sth->execute();

				if ($sth->fetch()) {
					$sth = $dbh->prepare("SELECT 1 FROM votes WHERE ballotId = :ballotId AND name = :code LIMIT 1");
					$sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
					$sth->bindValue(':code', $code, PDO::PARAM_STR);
					$sth->execute();

					if (!$sth->fetch()) {
						$data['valid'] = true;
					}
				}
			}
		}
	}
}

echo json_encode($data);
?>
