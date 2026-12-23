<?php

require_once __DIR__ . '/ApiTestCase.php';

class SocialVoteTest extends ApiTestCase
{
    private function createSocialBallot(): array
    {
        $key = 'social-' . uniqid();
        $ballotId = $this->seedBallot(['key' => $key, 'requireSignIn' => 1]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob', 'Charlie']);
        $userId = $this->seedUser(['id' => 500001, 'username' => 'voter1']);
        $this->seedSocialLogin($userId, 'Google');
        return ['key' => $key, 'ballotId' => $ballotId, 'entryIds' => $entryIds, 'userId' => $userId];
    }

    public function testSocialVerifiedVoteStoresUserId(): void
    {
        $s = $this->createSocialBallot();

        $result = $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $s['entryIds']),
            'name'    => 'voter1',
            'userId'  => $s['userId'],
        ]);

        $this->assertEquals(0, $result['status']);

        // Verify userId stored
        $sth = $this->db->prepare("SELECT userId, name FROM votes WHERE ballotId = ?");
        $sth->execute([$s['ballotId']]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);
        $this->assertEquals($s['userId'], $row['userId']);
        $this->assertEquals('voter1', $row['name']);
    }

    public function testReVoteBySameUserReplacesVote(): void
    {
        $s = $this->createSocialBallot();

        // First vote
        $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $s['entryIds']),
            'name'    => 'voter1',
            'userId'  => $s['userId'],
        ]);

        // Second vote — should replace
        $result = $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Bob,Charlie',
            'voteIds' => implode(',', array_slice($s['entryIds'], 1)),
            'name'    => 'voter1',
            'userId'  => $s['userId'],
        ]);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['replaced']);

        // Should be only 1 row
        $sth = $this->db->prepare("SELECT COUNT(*) as cnt FROM votes WHERE ballotId = ?");
        $sth->execute([$s['ballotId']]);
        $this->assertEquals(1, $sth->fetch(PDO::FETCH_ASSOC)['cnt']);

        // Vote content should be updated
        $sth = $this->db->prepare("SELECT vote FROM votes WHERE ballotId = ?");
        $sth->execute([$s['ballotId']]);
        $this->assertEquals('Bob,Charlie', $sth->fetch(PDO::FETCH_ASSOC)['vote']);
    }

    public function testRejectsMissingUserIdOnRequireSignInBallot(): void
    {
        $s = $this->createSocialBallot();

        $result = $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $s['entryIds']),
            'name'    => 'anon',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('signIn', $result['body']['errors']);
    }

    public function testRejectsUserWithoutSocialLogin(): void
    {
        $key = 'social-' . uniqid();
        $ballotId = $this->seedBallot(['key' => $key, 'requireSignIn' => 1]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        // User without social login
        $userId = $this->seedUser(['id' => 500002, 'username' => 'nosocial']);

        $result = $this->callApi('vote.php', [
            'key'     => $key,
            'id'      => $ballotId,
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $entryIds),
            'name'    => 'nosocial',
            'userId'  => $userId,
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('signIn', $result['body']['errors']);
    }

    public function testNonRequireSignInBallotStoresUserIdOptionally(): void
    {
        $key = 'normal-' . uniqid();
        $ballotId = $this->seedBallot(['key' => $key, 'requireSignIn' => 0]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        $userId = $this->seedUser(['id' => 500003, 'username' => 'optuser']);
        $this->seedSocialLogin($userId, 'GitHub');

        $result = $this->callApi('vote.php', [
            'key'     => $key,
            'id'      => $ballotId,
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $entryIds),
            'name'    => 'optuser',
            'userId'  => $userId,
        ]);

        $this->assertEquals(0, $result['status']);

        // userId should be stored
        $sth = $this->db->prepare("SELECT userId FROM votes WHERE ballotId = ?");
        $sth->execute([$ballotId]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);
        $this->assertEquals($userId, $row['userId']);
    }

    public function testAbandonVoteClearsIdentity(): void
    {
        $s = $this->createSocialBallot();

        // Cast a vote
        $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $s['entryIds']),
            'name'    => 'voter1',
            'userId'  => $s['userId'],
        ]);

        $sth = $this->db->prepare("SELECT vote_id FROM votes WHERE ballotId = ?");
        $sth->execute([$s['ballotId']]);
        $voteId = $sth->fetch(PDO::FETCH_ASSOC)['vote_id'];
        $sth->closeCursor();

        // Abandon the vote
        $result = $this->callApi('abandon-vote.php', [
            'voteId' => $voteId,
            'userId' => $s['userId'],
        ]);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);

        // Verify: name cleared, abandoned set, userId preserved for dedup, vote data preserved
        $sth = $this->db->prepare("SELECT name, userId, abandoned, vote FROM votes WHERE vote_id = ?");
        $sth->execute([$voteId]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);
        $this->assertEquals('', $row['name']);
        $this->assertEquals($s['userId'], $row['userId']);
        $this->assertEquals(1, (int) $row['abandoned']);
        $this->assertEquals('Alice,Bob', $row['vote']);
    }

    public function testDeleteUserNullsVoteUserIdCorrectly(): void
    {
        $key = 'del-' . uniqid();
        $ballotId = $this->seedBallot(['key' => $key, 'requireSignIn' => 1]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        $userId = $this->seedUser(['id' => 500010, 'username' => 'deluser', 'password' => 'pass123']);
        $this->seedSocialLogin($userId, 'Google');

        // Cast a vote
        $this->callApi('vote.php', [
            'key'     => $key,
            'id'      => $ballotId,
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $entryIds),
            'name'    => 'deluser',
            'userId'  => $userId,
        ]);

        // Delete the user
        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'pass123',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);

        // Verify: userId nulled, vote data preserved
        $sth = $this->db->prepare("SELECT userId, vote FROM votes WHERE ballotId = ?");
        $sth->execute([$ballotId]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);
        $this->assertNull($row['userId']);
        $this->assertEquals('Alice,Bob', $row['vote']);
    }

    public function testGetMyVotesReturnsUserVotes(): void
    {
        $s = $this->createSocialBallot();

        // Cast a vote
        $this->callApi('vote.php', [
            'key'     => $s['key'],
            'id'      => $s['ballotId'],
            'vote'    => 'Alice,Bob',
            'voteIds' => implode(',', $s['entryIds']),
            'name'    => 'voter1',
            'userId'  => $s['userId'],
        ]);

        $result = $this->callApi('get-my-votes.php', [], ['userId' => $s['userId']]);

        $this->assertIsArray($result['body']);
        $this->assertCount(1, $result['body']['data']);
        $this->assertEquals('Test Ballot', $result['body']['data'][0]['ballotName']);
    }

    public function testGetMyVotesReturnsEmptyForNoVotes(): void
    {
        $userId = $this->seedUser(['id' => 500099]);

        $result = $this->callApi('get-my-votes.php', [], ['userId' => $userId]);

        $this->assertIsArray($result['body']);
        $this->assertCount(0, $result['body']['data']);
    }
}
