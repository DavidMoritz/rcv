<?php

use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/ApiTestCase.php';

class LookupVoteTest extends ApiTestCase
{
    private function createSecureBallotWithVote(): array
    {
        $ballotId = $this->seedBallot(['key' => 'secure-test', 'isSecure' => 1]);
        $entryIds = $this->seedEntries($ballotId, ['Alice', 'Bob', 'Charlie']);
        $code = $this->seedVoterCode($ballotId, 'abcdef');
        $voteIdStr = implode(',', [$entryIds[1], $entryIds[0], $entryIds[2]]);
        $this->seedVote($ballotId, 'Bob,Alice,Charlie', $voteIdStr, 'abcdef');

        return ['ballotId' => $ballotId, 'entryIds' => $entryIds, 'code' => $code];
    }

    public function testHappyPath(): void
    {
        $setup = $this->createSecureBallotWithVote();

        $result = $this->callApi('lookup-vote.php', [], ['key' => 'secure-test', 'code' => 'abcdef']);

        $this->assertIsArray($result['body']);
        $this->assertEmpty($result['body']['errors']);
        $data = $result['body']['data'];
        $this->assertEquals([$setup['entryIds'][1], $setup['entryIds'][0], $setup['entryIds'][2]], $data['voteIds']);
        $this->assertNotEmpty($data['date_created']);
        $this->assertCount(3, $data['entries']);
        $this->assertEquals('Alice', $data['entries'][0]['name']);
        $this->assertEquals('Bob', $data['entries'][1]['name']);
        $this->assertEquals('Charlie', $data['entries'][2]['name']);
    }

    public function testCodeNormalization(): void
    {
        $ballotId = $this->seedBallot(['key' => 'norm-test', 'isSecure' => 1]);
        $entryIds = $this->seedEntries($ballotId, ['X', 'Y']);
        // Store code with normalized form (o and i instead of 0 and 1)
        $this->seedVoterCode($ballotId, 'abcooi');
        $this->seedVote($ballotId, 'X,Y', implode(',', $entryIds), 'abcooi');

        // Send code with 0s and 1s — should be normalized to o and i
        $result = $this->callApi('lookup-vote.php', [], ['key' => 'norm-test', 'code' => 'ABC00I']);

        $this->assertIsArray($result['body']);
        $this->assertEmpty($result['body']['errors']);
        $this->assertNotEmpty($result['body']['data']['voteIds']);
    }

    public function testUnusedCode(): void
    {
        $ballotId = $this->seedBallot(['key' => 'unused-test', 'isSecure' => 1]);
        $this->seedEntries($ballotId, ['A', 'B']);
        // Assign code but don't vote
        $this->seedVoterCode($ballotId, 'xyzxyz');

        $result = $this->callApi('lookup-vote.php', [], ['key' => 'unused-test', 'code' => 'xyzxyz']);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Vote not found.', $result['body']['errors']['code']);
    }

    public function testNonSecureBallot(): void
    {
        $this->seedBallot(['key' => 'public-test', 'isSecure' => 0]);

        $result = $this->callApi('lookup-vote.php', [], ['key' => 'public-test', 'code' => 'abcdef']);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Vote not found.', $result['body']['errors']['code']);
    }

    public function testMissingParameters(): void
    {
        // Missing both
        $result = $this->callApi('lookup-vote.php', [], []);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Missing required parameters.', $result['body']['errors']['code']);

        // Missing code
        $result = $this->callApi('lookup-vote.php', [], ['key' => 'some-key']);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Missing required parameters.', $result['body']['errors']['code']);

        // Missing key
        $result = $this->callApi('lookup-vote.php', [], ['code' => 'abcdef']);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Missing required parameters.', $result['body']['errors']['code']);
    }

    public function testWrongBallotKey(): void
    {
        $this->createSecureBallotWithVote();

        $result = $this->callApi('lookup-vote.php', [], ['key' => 'nonexistent', 'code' => 'abcdef']);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']);
        $this->assertEquals('Vote not found.', $result['body']['errors']['code']);
    }
}
