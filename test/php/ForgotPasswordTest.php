<?php

require_once __DIR__ . '/ApiTestCase.php';

class ForgotPasswordTest extends ApiTestCase
{
    private array $features = ['passwordRecovery' => true, 'strictPasswords' => true];

    public function testReturnsSuccessEvenForUnknownEmail(): void
    {
        $result = $this->callApi('forgot-password.php', [
            'email' => 'unknown@example.com',
        ], [], $this->features);

        $this->assertIsArray($result['body']);
        $this->assertTrue($result['body']['data']['success']);
    }

    public function testCreatesTokenForKnownEmail(): void
    {
        $this->seedUser([
            'id'       => 4001,
            'username' => 'alice',
            'password' => 'whatever',
            'email'    => 'alice@example.com',
        ]);

        $result = $this->callApi('forgot-password.php', [
            'email' => 'alice@example.com',
        ], [], $this->features);

        $this->assertTrue($result['body']['data']['success']);

        // Verify token was created
        $sth = $this->db->prepare("SELECT COUNT(*) FROM auth_tokens WHERE user_id = 4001");
        $sth->execute();
        $this->assertEquals(1, $sth->fetchColumn());
    }

    public function testFailsWhenFeatureDisabled(): void
    {
        $result = $this->callApi('forgot-password.php', [
            'email' => 'alice@example.com',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertNotEmpty($result['body']['errors']['feature']);
    }

    public function testRequiresEmail(): void
    {
        $result = $this->callApi('forgot-password.php', [], [], $this->features);

        $this->assertNotEmpty($result['body']['errors']['email']);
    }
}
