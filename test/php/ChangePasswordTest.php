<?php

require_once __DIR__ . '/ApiTestCase.php';

class ChangePasswordTest extends ApiTestCase
{
    private array $strictFeatures = ['strictPasswords' => true];

    private function seedBcryptUser(int $id, string $username, string $plaintext): void
    {
        $hash = password_hash($plaintext, PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => $id,
            'username' => $username,
            'password' => $hash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1, password_changed_at = datetime('now') WHERE id = $id");
    }

    public function testChangesPasswordSuccessfully(): void
    {
        $this->seedBcryptUser(3001, 'alice', 'OldPass123!@#');

        $result = $this->callApi('change-password.php', [
            'userId'          => 3001,
            'currentPassword' => 'OldPass123!@#',
            'newPassword'     => 'NewPass456!@#',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);

        // Verify new password works
        $sth = $this->db->prepare("SELECT password FROM users WHERE id = 3001");
        $sth->execute();
        $newHash = $sth->fetchColumn();
        $this->assertTrue(password_verify('NewPass456!@#', $newHash));
    }

    public function testRejectsWrongCurrentPassword(): void
    {
        $this->seedBcryptUser(3002, 'bob', 'Correct123!@#');

        $result = $this->callApi('change-password.php', [
            'userId'          => 3002,
            'currentPassword' => 'Wrong123!@#xx',
            'newPassword'     => 'NewPass456!@#',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']['currentPassword']);
    }

    public function testEnforcesPolicyInStrictMode(): void
    {
        $this->seedBcryptUser(3003, 'carol', 'OldPass123!@#');

        $result = $this->callApi('change-password.php', [
            'userId'          => 3003,
            'currentPassword' => 'OldPass123!@#',
            'newPassword'     => 'short',  // Too short, no special chars, etc.
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']['newPassword']);
    }

    public function testClearsMustChangePasswordFlag(): void
    {
        $this->seedBcryptUser(3004, 'dave', 'OldPass123!@#');
        $this->db->exec("UPDATE users SET must_change_password = 1 WHERE id = 3004");

        $this->callApi('change-password.php', [
            'userId'          => 3004,
            'currentPassword' => 'OldPass123!@#',
            'newPassword'     => 'NewPass456!@#',
        ], [], $this->strictFeatures);

        $sth = $this->db->prepare("SELECT must_change_password FROM users WHERE id = 3004");
        $sth->execute();
        $this->assertEquals(0, $sth->fetchColumn());
    }

    public function testRejectsPasswordInHistory(): void
    {
        $oldHash = password_hash('OldPass123!@#', PASSWORD_BCRYPT);
        $this->seedBcryptUser(3005, 'eve', 'OldPass123!@#');
        $this->db->prepare("UPDATE users SET password_history = ? WHERE id = 3005")
            ->execute([json_encode([$oldHash])]);

        $result = $this->callApi('change-password.php', [
            'userId'          => 3005,
            'currentPassword' => 'OldPass123!@#',
            'newPassword'     => 'OldPass123!@#',  // Same as current/history
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']['newPassword']);
        $this->assertStringContainsString('recently', $result['body']['errors']['newPassword']);
    }

    public function testRequiresAllFields(): void
    {
        $result = $this->callApi('change-password.php', [], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']);
    }
}
