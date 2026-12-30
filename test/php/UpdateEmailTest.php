<?php

require_once __DIR__ . '/ApiTestCase.php';

class UpdateEmailTest extends ApiTestCase
{
    private int $userId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->userId = $this->seedUser(['username' => 'emailtester', 'password' => 'pass']);
    }

    public function testValidEmailSaves(): void
    {
        $result = $this->callApi('update-email.php', [
            'userId' => $this->userId,
            'email'  => 'test@example.com',
        ]);

        $this->assertSame(0, $result['status']);
        $this->assertTrue($result['body']['data']['success']);
        $this->assertSame('test@example.com', $result['body']['data']['email']);

        // Verify in DB
        $sth = $this->db->prepare("SELECT email FROM users WHERE id = :id");
        $sth->execute([':id' => $this->userId]);
        $this->assertSame('test@example.com', $sth->fetchColumn());
    }

    public function testInvalidEmailRejected(): void
    {
        $result = $this->callApi('update-email.php', [
            'userId' => $this->userId,
            'email'  => 'not-an-email',
        ]);

        $this->assertSame(0, $result['status']);
        $this->assertNotEmpty($result['body']['errors']['email']);
        $this->assertArrayNotHasKey('success', $result['body']['data']);
    }

    public function testEmptyEmailRejected(): void
    {
        $result = $this->callApi('update-email.php', [
            'userId' => $this->userId,
            'email'  => '',
        ]);

        $this->assertSame(0, $result['status']);
        $this->assertNotEmpty($result['body']['errors']['email']);
    }

    public function testMissingUserIdRejected(): void
    {
        $result = $this->callApi('update-email.php', [
            'email' => 'test@example.com',
        ]);

        $this->assertSame(0, $result['status']);
        $this->assertNotEmpty($result['body']['errors']['userId']);
    }

    public function testEmailUpdatesExistingValue(): void
    {
        // Set initial email
        $this->callApi('update-email.php', [
            'userId' => $this->userId,
            'email'  => 'first@example.com',
        ]);

        // Update to new email
        $result = $this->callApi('update-email.php', [
            'userId' => $this->userId,
            'email'  => 'second@example.com',
        ]);

        $this->assertTrue($result['body']['data']['success']);
        $this->assertSame('second@example.com', $result['body']['data']['email']);

        $sth = $this->db->prepare("SELECT email FROM users WHERE id = :id");
        $sth->execute([':id' => $this->userId]);
        $this->assertSame('second@example.com', $sth->fetchColumn());
    }
}
