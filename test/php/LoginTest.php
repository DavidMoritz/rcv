<?php

require_once __DIR__ . '/ApiTestCase.php';

class LoginTest extends ApiTestCase
{
    public function testValidCredentialsReturnsUser(): void
    {
        $this->seedUser([
            'id'       => 1001,
            'username' => 'alice',
            'password' => 'secret123',
        ]);

        $result = $this->callApi('login.php', [
            'username' => 'alice',
            'password' => 'secret123',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertEquals('alice', $result['body'][0]['username']);
    }

    public function testWrongPasswordReturnsError(): void
    {
        $this->seedUser([
            'id'       => 1002,
            'username' => 'bob',
            'password' => 'correct',
        ]);

        $result = $this->callApi('login.php', [
            'username' => 'bob',
            'password' => 'wrong',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('error', $result['body']);
        $this->assertStringContainsString('Incorrect', $result['body']['error']);
    }

    public function testMissingFieldsReturnsErrors(): void
    {
        $result = $this->callApi('login.php', []);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('username', $result['body']['errors']);
        $this->assertArrayHasKey('password', $result['body']['errors']);
    }

    public function testMissingPasswordReturnsError(): void
    {
        $result = $this->callApi('login.php', [
            'username' => 'alice',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('errors', $result['body']);
        $this->assertArrayHasKey('password', $result['body']['errors']);
    }

    public function testNumericHashLoginWorks(): void
    {
        // The browser sends hashCode() as a JSON number (int), but the DB stores it as a string.
        // This test ensures the legacy comparison handles the type mismatch.
        $this->seedUser([
            'id'       => 1003,
            'username' => 'charlie',
            'password' => '1028448454',
        ]);

        $result = $this->callApi('login.php', [
            'username' => 'charlie',
            'password' => 1028448454,  // int, as JSON would decode it
        ]);

        $this->assertIsArray($result['body']);
        $this->assertEquals('charlie', $result['body'][0]['username']);
    }

    public function testUnknownUserReturnsError(): void
    {
        $result = $this->callApi('login.php', [
            'username' => 'nonexistent',
            'password' => 'whatever',
        ]);

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('error', $result['body']);
    }
}
