<?php

require_once __DIR__ . '/ApiTestCase.php';

class AddUserStrictTest extends ApiTestCase
{
    private array $strictFeatures = ['strictPasswords' => true];
    private array $emailFeatures = ['requireEmail' => true];

    public function testStrictModeHashesPasswordWithBcrypt(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'alice',
            'password' => 'StrongPass1!@#',
        ], [], $this->strictFeatures);

        $this->assertArrayHasKey('id', $result['body']);

        // Verify bcrypt hash is stored
        $sth = $this->db->prepare("SELECT password, password_migrated FROM users WHERE id = ?");
        $sth->execute([$result['body']['id']]);
        $user = $sth->fetch(\PDO::FETCH_ASSOC);
        $this->assertTrue(password_verify('StrongPass1!@#', $user['password']));
        $this->assertEquals(1, $user['password_migrated']);
    }

    public function testStrictModeRejectsWeakPassword(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'bob',
            'password' => 'weak',
        ], [], $this->strictFeatures);

        $this->assertArrayHasKey('error', $result['body']);
        $this->assertArrayHasKey('policyErrors', $result['body']);
    }

    public function testRequireEmailRejectsNoEmail(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'carol',
            'password' => 'password',
        ], [], $this->emailFeatures);

        $this->assertArrayHasKey('error', $result['body']);
        $this->assertStringContainsString('email', $result['body']['error']);
    }

    public function testRequireEmailAcceptsValidEmail(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'dave',
            'password' => 'password',
            'email'    => 'dave@example.com',
        ], [], $this->emailFeatures);

        $this->assertArrayHasKey('id', $result['body']);
    }

    public function testNonStrictModeStoresPasswordDirectly(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'eve',
            'password' => 'simplehash',
        ]);

        $this->assertArrayHasKey('id', $result['body']);

        $sth = $this->db->prepare("SELECT password, password_migrated FROM users WHERE id = ?");
        $sth->execute([$result['body']['id']]);
        $user = $sth->fetch(\PDO::FETCH_ASSOC);
        $this->assertEquals('simplehash', $user['password']);
        $this->assertEquals(0, $user['password_migrated']);
    }

    public function testStrictModeStoresPasswordHistory(): void
    {
        $result = $this->callApi('add-user.php', [
            'username' => 'frank',
            'password' => 'StrongPass1!@#',
        ], [], $this->strictFeatures);

        $sth = $this->db->prepare("SELECT password_history FROM users WHERE id = ?");
        $sth->execute([$result['body']['id']]);
        $history = json_decode($sth->fetchColumn(), true);
        $this->assertIsArray($history);
        $this->assertCount(1, $history);
    }
}
