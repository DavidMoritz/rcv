<?php
/**
 * PHP reproduction of JS String.prototype.hashCode()
 * used for verifying passwords hashed client-side with:
 *   (password + 'My RCV salt').hashCode()
 *
 * The JS function produces a signed 32-bit integer.
 */

function legacyHash(string $password): string
{
    $str = $password . 'My RCV salt';
    $hash = 0;
    $len = strlen($str);

    for ($i = 0; $i < $len; $i++) {
        $char = ord($str[$i]);
        // hash = ((hash << 5) - hash) + char  →  hash * 31 + char
        // Must stay within 32-bit signed int range
        $hash = intval(($hash * 31 + $char) & 0xFFFFFFFF);
        // Convert unsigned 32-bit to signed 32-bit (match JS behavior)
        if ($hash > 0x7FFFFFFF) {
            $hash -= 0x100000000;
        }
    }

    return (string) $hash;
}
