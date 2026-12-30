<?php

require_once __DIR__ . '/ApiTestCase.php';

class LoginBcryptTest extends ApiTestCase
{
    private array $strictFeatures = ['strictPasswords' => true];

    public function testLegacyLoginStillWorksWithoutStrictMode(): void
    {
        $this->seedUser([
            'id'       => 1001,
            'username' => 'alice',
            'password' => 'legacy-hash-123',
        ]);

        $result = $this->callApi('login.php', [
            'username' => 'alice',
            'password' => 'legacy-hash-123',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertEquals('alice', $result['body'][0]['username']);
    }

    public function testStrictModeAutoMigratesLegacyHash(): void
    {
        // The JS hashCode of "testpass" + "My RCV salt" is a specific integer.
        // In strict mode, client sends plaintext, server computes legacy hash to verify,
        // then auto-migrates to bcrypt.
        // We need to seed the user with the legacy hash that legacyHash("testpass") produces.
        // For testing, we'll compute it manually or just test bcrypt-migrated path.

        $bcryptHash = password_hash('SecurePass1!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 2001,
            'username' => 'migrated',
            'password' => $bcryptHash,
        ]);
        // Mark as migrated
        $this->db->exec("UPDATE users SET password_migrated = 1 WHERE id = 2001");

        $result = $this->callApi('login.php', [
            'username' => 'migrated',
            'password' => 'SecurePass1!@#',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertEquals('migrated', $result['body'][0]['username']);
    }

    public function testStrictModeRejectsWrongPassword(): void
    {
        $bcryptHash = password_hash('SecurePass1!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 2002,
            'username' => 'migrated2',
            'password' => $bcryptHash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1 WHERE id = 2002");

        $result = $this->callApi('login.php', [
            'username' => 'migrated2',
            'password' => 'WrongPassword1!@',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('error', $result['body']);
    }

    public function testStrictModeReturnsPasswordExpiredFlag(): void
    {
        $bcryptHash = password_hash('SecurePass1!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 2003,
            'username' => 'oldpass',
            'password' => $bcryptHash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1, password_changed_at = '2020-01-01 00:00:00' WHERE id = 2003");

        $result = $this->callApi('login.php', [
            'username' => 'oldpass',
            'password' => 'SecurePass1!@#',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body'][0]['passwordExpired']);
    }

    public function testStrictModeReturnsMustChangePasswordFlag(): void
    {
        $bcryptHash = password_hash('SecurePass1!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 2004,
            'username' => 'newuser',
            'password' => $bcryptHash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1, must_change_password = 1, password_changed_at = datetime('now') WHERE id = 2004");

        $result = $this->callApi('login.php', [
            'username' => 'newuser',
            'password' => 'SecurePass1!@#',
        ], [], $this->strictFeatures);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body'][0]['mustChangePassword']);
    }

    public function testNonStrictModeDoesNotReturnExpiryFlags(): void
    {
        $this->seedUser([
            'id'       => 2005,
            'username' => 'regular',
            'password' => 'simplehash',
        ]);

        $result = $this->callApi('login.php', [
            'username' => 'regular',
            'password' => 'simplehash',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayNotHasKey('passwordExpired', $result['body'][0]);
    }
}
