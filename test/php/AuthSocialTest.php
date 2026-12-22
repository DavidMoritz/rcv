<?php

require_once __DIR__ . '/ApiTestCase.php';

/**
 * Tests for social login DB operations and the get-linked-providers endpoint.
 *
 * Note: auth-social.php itself cannot be tested as a subprocess because
 * HybridAuth initiates an OAuth redirect. These tests verify the DB layer
 * and supporting endpoints that the OAuth flow depends on.
 */
class AuthSocialTest extends ApiTestCase
{
    public function testSocialLoginTableAcceptsInsert(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'pw']);
        $this->seedSocialLogin($userId, 'Google', 'google-abc-123');

        $sth = $this->db->prepare("SELECT * FROM social_logins WHERE user_id = ?");
        $sth->execute([$userId]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);

        $this->assertEquals($userId, $row['user_id']);
        $this->assertEquals('Google', $row['provider']);
        $this->assertEquals('google-abc-123', $row['provider_id']);
    }

    public function testSocialLoginPrimaryKeyPreventsProviderDuplicates(): void
    {
        $user1 = $this->seedUser(['username' => 'alice', 'password' => 'pw']);
        $user2 = $this->seedUser(['username' => 'bob', 'password' => 'pw']);

        $this->seedSocialLogin($user1, 'Google', 'same-id');

        // Same provider + provider_id for different user should fail
        $this->expectException(PDOException::class);
        $this->seedSocialLogin($user2, 'Google', 'same-id');
    }

    public function testUserCanHaveMultipleProviders(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'pw']);
        $this->seedSocialLogin($userId, 'Google', 'g-123');
        $this->seedSocialLogin($userId, 'GitHub', 'gh-456');

        $sth = $this->db->prepare("SELECT provider FROM social_logins WHERE user_id = ? ORDER BY provider");
        $sth->execute([$userId]);
        $providers = $sth->fetchAll(PDO::FETCH_COLUMN);

        $this->assertEquals(['GitHub', 'Google'], $providers);
    }

    public function testUserWithNullUsernameCanBeCreated(): void
    {
        // OAuth users have NULL username and password
        $userId = $this->seedUser(['username' => null, 'password' => null]);

        $sth = $this->db->prepare("SELECT username, password FROM users WHERE id = ?");
        $sth->execute([$userId]);
        $row = $sth->fetch(PDO::FETCH_ASSOC);

        $this->assertNull($row['username']);
        $this->assertNull($row['password']);
    }

    public function testGetLinkedProvidersReturnsProviders(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'pw']);
        $this->seedSocialLogin($userId, 'Google', 'g-123');

        $result = $this->callApi('get-linked-providers.php', [], ['userId' => $userId]);

        $this->assertIsArray($result['body']);
        $this->assertEquals(['Google'], $result['body']['data']['providers']);
        $this->assertTrue($result['body']['data']['hasPassword']);
    }

    public function testGetLinkedProvidersShowsNoPasswordForOAuthUser(): void
    {
        $userId = $this->seedUser(['username' => null, 'password' => null]);
        $this->seedSocialLogin($userId, 'Google', 'g-123');

        $result = $this->callApi('get-linked-providers.php', [], ['userId' => $userId]);

        $this->assertEquals(['Google'], $result['body']['data']['providers']);
        $this->assertFalse($result['body']['data']['hasPassword']);
    }

    public function testGetLinkedProvidersEmptyForNewUser(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'pw']);

        $result = $this->callApi('get-linked-providers.php', [], ['userId' => $userId]);

        $this->assertEquals([], $result['body']['data']['providers']);
        $this->assertTrue($result['body']['data']['hasPassword']);
    }

    public function testGetLinkedProvidersRequiresUserId(): void
    {
        $result = $this->callApi('get-linked-providers.php', [], []);

        $this->assertArrayHasKey('userId', $result['body']['errors']);
    }
}
