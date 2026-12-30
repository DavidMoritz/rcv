<?php

require_once __DIR__ . '/ApiTestCase.php';

class GetFeaturesTest extends ApiTestCase
{
    public function testReturnsDefaultFalseFlags(): void
    {
        $result = $this->callApi('get-features.php');

        $this->assertIsArray($result['body']);
        $this->assertArrayHasKey('data', $result['body']);
        $this->assertFalse($result['body']['data']['strictPasswords']);
        $this->assertFalse($result['body']['data']['requireEmail']);
        $this->assertFalse($result['body']['data']['mfa']);
        $this->assertFalse($result['body']['data']['passwordRecovery']);
    }

    public function testReturnsTrueWhenFeaturesEnabled(): void
    {
        $features = [
            'strictPasswords' => true,
            'requireEmail' => true,
            'mfa' => true,
            'passwordRecovery' => true,
        ];

        $result = $this->callApi('get-features.php', [], [], $features);

        $this->assertIsArray($result['body']);
        $data = $result['body']['data'];
        $this->assertTrue($data['strictPasswords']);
        $this->assertTrue($data['requireEmail']);
        $this->assertTrue($data['mfa']);
        $this->assertTrue($data['passwordRecovery']);
    }
}
