<?php

require_once __DIR__ . '/ApiTestCase.php';

class DeleteUsersStrictTest extends ApiTestCase
{
    private array $strictFeatures = ['strictPasswords' => true];

    public function testDeletesBcryptUserWithPlaintextConfirmation(): void
    {
        $hash = password_hash('MyPass123!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 6001,
            'username' => 'alice',
            'password' => $hash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1 WHERE id = 6001");

        $result = $this->callApi('delete-users.php', [
            'userId'       => 6001,
            'confirmation' => 'MyPass123!@#',
        ], [], $this->strictFeatures);

        $this->assertTrue($result['body']['data']['success']);

        $sth = $this->db->prepare("SELECT COUNT(*) FROM users WHERE id = 6001");
        $sth->execute();
        $this->assertEquals(0, $sth->fetchColumn());
    }

    public function testRejectsBcryptUserWithWrongPassword(): void
    {
        $hash = password_hash('MyPass123!@#', PASSWORD_BCRYPT);
        $this->seedUser([
            'id'       => 6002,
            'username' => 'bob',
            'password' => $hash,
        ]);
        $this->db->exec("UPDATE users SET password_migrated = 1 WHERE id = 6002");

        $result = $this->callApi('delete-users.php', [
            'userId'       => 6002,
            'confirmation' => 'WrongPass!',
        ], [], $this->strictFeatures);

        $this->assertNotEmpty($result['body']['errors']['confirmation']);
    }

    public function testLegacyDeleteStillWorks(): void
    {
        $this->seedUser([
            'id'       => 6003,
            'username' => 'carol',
            'password' => 'legacy-hash',
        ]);

        $result = $this->callApi('delete-users.php', [
            'userId'       => 6003,
            'confirmation' => 'legacy-hash',
        ]);

        $this->assertTrue($result['body']['data']['success']);
    }

    public function testOAuthUserDeleteStillWorks(): void
    {
        $this->seedUser([
            'id'       => 6004,
            'username' => null,
            'password' => null,
        ]);

        $result = $this->callApi('delete-users.php', [
            'userId'       => 6004,
            'confirmation' => '6004',
        ], [], $this->strictFeatures);

        $this->assertTrue($result['body']['data']['success']);
    }
}
