<?php
/**
 * Feature flag helper.
 *
 * Usage:
 *   require_once("feature-check.php");
 *   if (featureEnabled('strictPasswords')) { ... }
 */

function featureEnabled(string $flag): bool
{
    global $features;
    return !empty($features) && !empty($features[$flag]);
}
