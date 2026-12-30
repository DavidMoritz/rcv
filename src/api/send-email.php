<?php
/**
 * Email sending wrapper.
 * Uses Resend HTTP API when RECOVERY_API_KEY is configured in config.php.
 * Falls back to PHP mail() when no API key is set (local dev).
 *
 * Usage:
 *   require_once("send-email.php");
 *   sendEmail($to, $subject, $body);
 */

function sendEmail(string $to, string $subject, string $body): bool
{
    $apiKey = defined('RECOVERY_API_KEY') ? RECOVERY_API_KEY : '';

    // Fall back to mail() if no Resend key configured
    if (empty($apiKey)) {
        $headers = "From: Ranked Choices <noreply@rankedchoices.com>\r\n";
        $headers .= "Content-Type: text/html; charset=UTF-8\r\n";
        return @mail($to, $subject, $body, $headers);
    }

    $payload = json_encode([
        'from'    => 'Ranked Choices <noreply@rankedchoices.com>',
        'to'      => [$to],
        'subject' => $subject,
        'html'    => $body,
    ]);

    $ch = curl_init('https://api.resend.com/emails');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $payload,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => [
            'Authorization: Bearer ' . $apiKey,
            'Content-Type: application/json',
        ],
        CURLOPT_TIMEOUT        => 10,
    ]);

    curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    return $httpCode >= 200 && $httpCode < 300;
}
