<?php
/**
 * Server-side password policy enforcement.
 * Only active when strictPasswords feature is enabled.
 *
 * Requirements:
 * - 12+ characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 * - At least one special character
 * - Not in last 12 password history entries
 */

require_once(__DIR__ . '/feature-check.php');

/**
 * Validate a plaintext password against the strict policy.
 * Returns an array of error strings (empty = valid).
 */
function validatePassword(string $password): array
{
    $errors = [];

    if (strlen($password) < 12) {
        $errors[] = 'Password must be at least 12 characters';
    }
    if (!preg_match('/[A-Z]/', $password)) {
        $errors[] = 'Password must contain an uppercase letter';
    }
    if (!preg_match('/[a-z]/', $password)) {
        $errors[] = 'Password must contain a lowercase letter';
    }
    if (!preg_match('/[0-9]/', $password)) {
        $errors[] = 'Password must contain a number';
    }
    if (!preg_match('/[^A-Za-z0-9]/', $password)) {
        $errors[] = 'Password must contain a special character';
    }

    return $errors;
}

/**
 * Check if a plaintext password matches any of the user's previous hashes.
 * $historyJson is the JSON-encoded array of previous bcrypt hashes.
 * Returns true if the password was used before.
 */
function passwordInHistory(string $password, ?string $historyJson): bool
{
    if (empty($historyJson)) {
        return false;
    }

    $history = json_decode($historyJson, true);
    if (!is_array($history)) {
        return false;
    }

    foreach ($history as $oldHash) {
        if (password_verify($password, $oldHash)) {
            return true;
        }
    }

    return false;
}

/**
 * Add a bcrypt hash to the history array and return updated JSON.
 * Keeps at most 12 entries.
 */
function addToPasswordHistory(?string $historyJson, string $bcryptHash): string
{
    $history = [];
    if (!empty($historyJson)) {
        $decoded = json_decode($historyJson, true);
        if (is_array($decoded)) {
            $history = $decoded;
        }
    }

    array_unshift($history, $bcryptHash);
    $history = array_slice($history, 0, 12);

    return json_encode($history);
}
