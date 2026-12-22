<?php

require_once __DIR__ . '/ApiTestCase.php';

class CachedResultTest extends ApiTestCase
{
    private function createBallotWithVotes(): array
    {
        $key = 'cache-' . uniqid();
        $ballotId = $this->seedBallot(['key' => $key]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        $this->seedVote($ballotId, 'Alice,Bob', implode(',', $entryIds));
        return ['key' => $key, 'ballotId' => $ballotId, 'entryIds' => $entryIds];
    }

    public function testSaveCachedResultStoresJson(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [['id' => 1, 'name' => 'Alice']], 'seats' => 1];

        $result = $this->callApi('save-cached-result.php', [
            'key' => $data['key'],
            'result' => $cached,
        ]);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);

        // Verify it's stored in DB
        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $this->assertNotNull($row['cachedResult']);
        $stored = json_decode($row['cachedResult'], true);
        $this->assertSame('rcv', $stored['type']);
        $this->assertSame(1, $stored['voteCount']);
    }

    public function testSaveCachedResultOnlyWritesWhenNull(): void
    {
        $data = $this->createBallotWithVotes();
        $cached1 = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $cached2 = ['type' => 'rcv', 'voteCount' => 99, 'elected' => [], 'seats' => 1];

        // First save
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached1]);

        // Second save should NOT overwrite (cachedResult is already set)
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached2]);

        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $stored = json_decode($row['cachedResult'], true);
        $this->assertSame(1, $stored['voteCount']); // Still 1, not 99
    }

    public function testSaveCachedResultRequiresKey(): void
    {
        $result = $this->callApi('save-cached-result.php', [
            'result' => ['type' => 'rcv'],
        ]);

        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('key', $result['body']['errors']);
    }

    public function testSaveCachedResultRequiresResult(): void
    {
        $result = $this->callApi('save-cached-result.php', [
            'key' => 'some-key',
        ]);

        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('result', $result['body']['errors']);
    }

    public function testGetVotesReturnsCachedResult(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [['id' => 1, 'name' => 'Alice']], 'seats' => 1];

        // Store cache
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Get votes should return cached result without votes array
        $result = $this->callApi('get-votes.php', [], ['key' => $data['key']]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('cachedResult', $result['body']);
        $this->assertArrayNotHasKey('votes', $result['body']);
        $this->assertSame('rcv', $result['body']['cachedResult']['type']);
        $this->assertSame(1, $result['body']['cachedResult']['voteCount']);
    }

    public function testGetVotesFullParamBypassesCache(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];

        // Store cache
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Get votes with full=1 should bypass cache
        $result = $this->callApi('get-votes.php', [], ['key' => $data['key'], 'full' => '1']);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('votes', $result['body']);
        $this->assertArrayNotHasKey('cachedResult', $result['body']);
    }

    public function testVoteClearsCachedResult(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];

        // Store cache
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Cast a new vote
        $this->callApi('vote.php', [
            'key' => $data['key'],
            'id' => $data['ballotId'],
            'vote' => 'Bob,Alice',
            'voteIds' => implode(',', array_reverse($data['entryIds'])),
        ]);

        // Cache should be cleared
        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $this->assertNull($row['cachedResult']);
    }

    public function testDeleteVotesClearsCachedResult(): void
    {
        $data = $this->createBallotWithVotes();
        $userId = $this->seedUser(['username' => 'owner']);
        // Update ballot createdBy to match user
        $this->db->exec("UPDATE ballots SET createdBy = $userId WHERE id = {$data['ballotId']}");

        // Store cache
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Delete all votes
        $this->callApi('delete-votes.php', [
            'id' => $data['ballotId'],
            'createdBy' => $userId,
        ]);

        // Cache should be cleared
        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $this->assertNull($row['cachedResult']);
    }

    public function testUpdateBallotClearsCachedResultWhenSettingsChange(): void
    {
        $data = $this->createBallotWithVotes();
        $userId = $this->seedUser(['username' => 'owner2']);
        $this->db->exec("UPDATE ballots SET createdBy = $userId WHERE id = {$data['ballotId']}");

        // Store cache
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Update ballot (positions affects results)
        $this->callApi('update-ballot.php', [
            'id' => $data['ballotId'],
            'key' => $data['key'],
            'name' => 'Test Ballot',
            'positions' => 2,
            'createdBy' => $userId,
        ]);

        // Cache should be cleared
        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $this->assertNull($row['cachedResult']);
    }

    public function testNoCacheReturnedWhenNotSet(): void
    {
        $data = $this->createBallotWithVotes();

        // Get votes when no cache is set should return votes normally
        $result = $this->callApi('get-votes.php', [], ['key' => $data['key']]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('votes', $result['body']);
        $this->assertArrayNotHasKey('cachedResult', $result['body']);
    }

    public function testGetVotesReturnsMinutesSinceUpdateInBallot(): void
    {
        $data = $this->createBallotWithVotes();

        $result = $this->callApi('get-votes.php', [], ['key' => $data['key']]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('ballot', $result['body']);
        $this->assertArrayHasKey('minutesSinceUpdate', $result['body']['ballot']);
        $this->assertIsNumeric($result['body']['ballot']['minutesSinceUpdate']);
    }

    public function testCachedResponseIncludesMinutesSinceUpdateInBallot(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        $result = $this->callApi('get-votes.php', [], ['key' => $data['key']]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('cachedResult', $result['body']);
        $this->assertArrayHasKey('minutesSinceUpdate', $result['body']['ballot']);
    }

    public function testAddEntriesClearsCachedResult(): void
    {
        $data = $this->createBallotWithVotes();
        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $data['key'], 'result' => $cached]);

        // Add new entries (replace)
        $this->callApi('add-entries.php', [
            'ballotId' => $data['ballotId'],
            'entries' => ['Alice', 'Bob', 'Charlie'],
            'images' => ['', '', ''],
            'hyperlinks' => ['', '', ''],
        ]);

        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = {$data['ballotId']}")->fetch();
        $this->assertNull($row['cachedResult']);
    }

    public function testWithdrawCandidateClearsCachedResult(): void
    {
        $key = 'withdraw-cache-' . uniqid();
        $userId = $this->seedUser(['username' => 'withdrawer']);
        $ballotId = $this->seedBallot(['key' => $key, 'createdBy' => (string) $userId]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        $this->seedVote($ballotId, 'Alice,Bob', implode(',', $entryIds));

        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $key, 'result' => $cached]);

        $this->callApi('withdraw-candidate.php', [
            'entryId' => $entryIds[0],
            'ballotId' => $ballotId,
            'createdBy' => (string) $userId,
            'withdraw' => true,
            'reason' => 'Dropped out',
        ]);

        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = $ballotId")->fetch();
        $this->assertNull($row['cachedResult']);
    }

    public function testDeleteVoteClearsCachedResult(): void
    {
        $key = 'delvote-cache-' . uniqid();
        $userId = $this->seedUser(['username' => 'delvoter']);
        $ballotId = $this->seedBallot(['key' => $key, 'createdBy' => $userId]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob']);
        $voteId = $this->seedVote($ballotId, 'Alice,Bob', implode(',', $entryIds));

        $cached = ['type' => 'rcv', 'voteCount' => 1, 'elected' => [], 'seats' => 1];
        $this->callApi('save-cached-result.php', ['key' => $key, 'result' => $cached]);

        $this->callApi('delete-vote.php', [
            'shortcode' => $key,
            'createdBy' => $userId,
            'username' => 'delvoter',
            'voteId' => $voteId,
        ]);

        $row = $this->db->query("SELECT cachedResult FROM ballots WHERE id = $ballotId")->fetch();
        $this->assertNull($row['cachedResult']);
    }
}
