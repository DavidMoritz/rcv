<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);

$ballotShortcode = $_POST['shortcode'];
$createdBy = $_POST['createdBy'];
$username = isset($_POST['username']) ? $_POST['username'] : '';
$providerId = isset($_POST['providerId']) ? $_POST['providerId'] : '';
$voteId = $_POST['voteId'];

if(!empty($voteId)) {

  if(!empty($ballotShortcode)) {
  // remove specific vote.
  // Verify ownership via username (local users) or provider_id (social users).
    if (!empty($username)) {
      $query = "
        DELETE FROM
          `votes`
        WHERE
          `ballotId` = (
          SELECT
            ballots.id
          FROM
            ballots
          INNER JOIN
            users
            ON users.id = ballots.createdBy
          WHERE
            `createdBy` = :createdBy
          AND
            `key` = :ballotShortcode
          AND
            `username` = :username
        )
        AND votes.vote_id = :voteId
      ;";
      $sth = $dbh->prepare($query);
      $sth->bindValue(':createdBy', $createdBy, PDO::PARAM_INT);
      $sth->bindValue(':ballotShortcode', $ballotShortcode, PDO::PARAM_STR);
      $sth->bindValue(':username', $username, PDO::PARAM_STR);
      $sth->bindValue(':voteId', $voteId, PDO::PARAM_INT);
    } elseif (!empty($providerId)) {
      $query = "
        DELETE FROM
          `votes`
        WHERE
          `ballotId` = (
          SELECT
            ballots.id
          FROM
            ballots
          INNER JOIN
            social_logins
            ON social_logins.user_id = ballots.createdBy
          WHERE
            `createdBy` = :createdBy
          AND
            `key` = :ballotShortcode
          AND
            social_logins.provider_id = :providerId
        )
        AND votes.vote_id = :voteId
      ;";
      $sth = $dbh->prepare($query);
      $sth->bindValue(':createdBy', $createdBy, PDO::PARAM_INT);
      $sth->bindValue(':ballotShortcode', $ballotShortcode, PDO::PARAM_STR);
      $sth->bindValue(':providerId', $providerId, PDO::PARAM_STR);
      $sth->bindValue(':voteId', $voteId, PDO::PARAM_INT);
    } else {
      echo json_encode(['errors' => ['auth' => 'Authentication required.']]);
      exit;
    }
    $sth->execute();
    $results=$sth->fetchAll(PDO::FETCH_ASSOC);
  // Update graph and clear cached results.
    $query2 = "
      UPDATE
        `ballots`
      SET
        `graphUpdated` = NULL,
        `cachedResult` = NULL
      WHERE
        `key` = :ballotShortcode
		AND NOT EXISTS (
			SELECT 1 FROM ballot_management_tokens
			WHERE ballot_management_tokens.ballot_id = ballots.id
		)
    ;";
    $sth2 = $dbh->prepare($query2);
    $sth2->bindValue(':ballotShortcode', $ballotShortcode, PDO::PARAM_STR);
    $sth2->execute();
    $results2=$sth2->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(['success' => true]);
  } else {
    echo json_encode(['errors' => ['ballotId' => 'Failed to supply ballotId.']]);
  }
}
?>
