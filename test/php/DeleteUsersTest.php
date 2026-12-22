<?php

require_once __DIR__ . '/ApiTestCase.php';

/**
 * Tests for delete-users.php (admin self-serve multi-user deletion).
 * Distinct from DeleteUserTest which covers the older delete-user.php endpoint.
 */
class DeleteUsersTest extends ApiTestCase
{
    public function testDeletesUserWithCorrectPassword(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'secret']);

        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'secret',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);

        $sth = $this->db->prepare("SELECT COUNT(*) FROM users WHERE id = ?");
        $sth->execute([$userId]);
        $this->assertEquals(0, (int) $sth->fetchColumn());
    }

    public function testRejectsWrongConfirmation(): void
    {
        $userId = $this->seedUser(['username' => 'alice', 'password' => 'secret']);

        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'wrongpassword',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('confirmation', $result['body']['errors']);

        $sth = $this->db->prepare("SELECT COUNT(*) FROM users WHERE id = ?");
        $sth->execute([$userId]);
        $this->assertEquals(1, (int) $sth->fetchColumn(), 'User should not be deleted');
    }

    public function testOAuthUserWithUsernameConfirmsWithUsername(): void
    {
        // OAuth users with a username but no password — confirmation must match username
        $userId = $this->seedUser(['username' => 'oauthuser', 'password' => '']);

        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'oauthuser',
        ]);

        $this->assertTrue($result['body']['data']['success']);
    }

    public function testOAuthUserWithNullUsernameConfirmsWithUserId(): void
    {
        // OAuth users with NULL username — confirmation must match userId
        $userId = $this->seedUser(['username' => null, 'password' => null]);
        $this->seedSocialLogin($userId, 'Google', 'google-123');

        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => (string) $userId,
        ]);

        $this->assertTrue($result['body']['data']['success']);

        // Verify social_logins cleaned up
        $sth = $this->db->prepare("SELECT COUNT(*) FROM social_logins WHERE user_id = ?");
        $sth->execute([$userId]);
        $this->assertEquals(0, (int) $sth->fetchColumn(), 'Social logins should be deleted');
    }

    public function testOAuthUserDeletionCleansSocialLogins(): void
    {
        $userId = $this->seedUser(['username' => 'linked', 'password' => 'pw']);
        $this->seedSocialLogin($userId, 'Google', 'g-456');

        $result = $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'pw',
        ]);

        $this->assertTrue($result['body']['data']['success']);

        $sth = $this->db->prepare("SELECT COUNT(*) FROM social_logins WHERE user_id = ?");
        $sth->execute([$userId]);
        $this->assertEquals(0, (int) $sth->fetchColumn());
    }

    public function testRequiresUserId(): void
    {
        $result = $this->callApi('delete-users.php', [
            'confirmation' => 'secret',
        ]);

        $this->assertArrayHasKey('userId', $result['body']['errors']);
    }

    public function testRequiresConfirmation(): void
    {
        $result = $this->callApi('delete-users.php', [
            'userId'   => 1,
        ]);

        $this->assertArrayHasKey('confirmation', $result['body']['errors']);
    }

    public function testNonExistentUserReturnsError(): void
    {
        $result = $this->callApi('delete-users.php', [
            'userId'       => 99999,
            'confirmation' => 'anything',
        ]);

        $this->assertArrayHasKey('user', $result['body']['errors']);
    }

    public function testBallotsOrphanedNotDeleted(): void
    {
        $userId   = $this->seedUser(['username' => 'alice', 'password' => 'pw']);
        $ballotId = $this->seedBallot(['createdBy' => $userId]);

        $this->callApi('delete-users.php', [
            'userId'       => $userId,
            'confirmation' => 'pw',
        ]);

        $sth = $this->db->prepare("SELECT createdBy FROM ballots WHERE id = ?");
        $sth->execute([$ballotId]);
        $this->assertEquals('guest', $sth->fetchColumn(), 'Ballot should be orphaned to guest');
    }
}
