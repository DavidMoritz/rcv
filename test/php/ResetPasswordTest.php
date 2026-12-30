<?php

require_once __DIR__ . '/ApiTestCase.php';

class ResetPasswordTest extends ApiTestCase
{
    private array $features = ['passwordRecovery' => true, 'strictPasswords' => true];

    private function seedResetToken(int $userId, string $token, ?string $createdAt = null): void
    {
        $digest = hash('sha256', $token);
        $sth = $this->db->prepare("
            INSERT INTO auth_tokens (user_id, token_type, token_digest, created_at)
            VALUES (?, 'password_reset', ?, ?)
        ");
        $sth->execute([$userId, $digest, $createdAt ?? date('Y-m-d H:i:s')]);
    }

    public function testResetsPasswordWithValidToken(): void
    {
        $this->seedUser([
            'id'       => 5001,
            'username' => 'alice',
            'password' => 'old',
        ]);

        $token = bin2hex(random_bytes(32));
        $this->seedResetToken(5001, $token);

        $result = $this->callApi('reset-password.php', [
            'token'       => $token,
            'newPassword' => 'NewSecure1!@#',
        ], [], $this->features);

        $this->assertTrue($result['body']['data']['success']);

        // Verify new password
        $sth = $this->db->prepare("SELECT password, password_migrated FROM users WHERE id = 5001");
        $sth->execute();
        $user = $sth->fetch(\PDO::FETCH_ASSOC);
        $this->assertTrue(password_verify('NewSecure1!@#', $user['password']));
        $this->assertEquals(1, $user['password_migrated']);
    }

    public function testRejectsInvalidToken(): void
    {
        $result = $this->callApi('reset-password.php', [
            'token'       => 'bogus-token',
            'newPassword' => 'NewSecure1!@#',
        ], [], $this->features);

        $this->assertNotEmpty($result['body']['errors']['token']);
    }

    public function testRejectsExpiredToken(): void
    {
        $this->seedUser(['id' => 5002, 'username' => 'bob', 'password' => 'old']);

        $token = bin2hex(random_bytes(32));
        $this->seedResetToken(5002, $token, '2020-01-01 00:00:00');

        $result = $this->callApi('reset-password.php', [
            'token'       => $token,
            'newPassword' => 'NewSecure1!@#',
        ], [], $this->features);

        $this->assertNotEmpty($result['body']['errors']['token']);
        $this->assertStringContainsString('expired', $result['body']['errors']['token']);
    }

    public function testRejectsAlreadyUsedToken(): void
    {
        $this->seedUser(['id' => 5003, 'username' => 'carol', 'password' => 'old']);

        $token = bin2hex(random_bytes(32));
        $this->seedResetToken(5003, $token);
        // Mark as used
        $digest = hash('sha256', $token);
        $this->db->prepare("UPDATE auth_tokens SET used_at = datetime('now') WHERE token_digest = ?")
            ->execute([$digest]);

        $result = $this->callApi('reset-password.php', [
            'token'       => $token,
            'newPassword' => 'NewSecure1!@#',
        ], [], $this->features);

        $this->assertNotEmpty($result['body']['errors']['token']);
    }

    public function testEnforcesPasswordPolicyOnReset(): void
    {
        $this->seedUser(['id' => 5004, 'username' => 'dave', 'password' => 'old']);

        $token = bin2hex(random_bytes(32));
        $this->seedResetToken(5004, $token);

        $result = $this->callApi('reset-password.php', [
            'token'       => $token,
            'newPassword' => 'weak',
        ], [], $this->features);

        $this->assertNotEmpty($result['body']['errors']['newPassword']);
    }

    public function testFailsWhenFeatureDisabled(): void
    {
        $result = $this->callApi('reset-password.php', [
            'token'       => 'anything',
            'newPassword' => 'NewSecure1!@#',
        ]);

        $this->assertNotEmpty($result['body']['errors']['feature']);
    }
}
