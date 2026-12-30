<?php
/**
 * Database migration runner.
 *
 * Usage:
 *   php src/api/migrate.php --config=src/api/config.php
 *   php src/api/migrate.php --config=clients/santa-monica/config.php
 *   php src/api/migrate.php --config=src/api/config.php --dry-run
 *   php src/api/migrate.php --config=src/api/config.php --backfill
 */

// --- Parse CLI arguments ---------------------------------------------------

$options = getopt('', ['config:', 'dry-run', 'backfill']);

if (!isset($options['config'])) {
    fwrite(STDERR, "Usage: php migrate.php --config=<path-to-config.php> [--dry-run] [--backfill]\n");
    exit(1);
}

$configPath = $options['config'];
if (!file_exists($configPath)) {
    fwrite(STDERR, "Config file not found: $configPath\n");
    exit(1);
}

$dryRun = isset($options['dry-run']);
$backfill = isset($options['backfill']);

// --- Connect to database via config ----------------------------------------

require_once($configPath);

if (!isset($dbh) || !($dbh instanceof PDO)) {
    fwrite(STDERR, "Config file did not provide a \$dbh PDO connection.\n");
    exit(1);
}

$dbh->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

// --- Ensure schema_migrations table exists ---------------------------------

$dbh->exec("
    CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) NOT NULL PRIMARY KEY,
        applied_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP())
    )
");

// --- Discover migration files ----------------------------------------------

$migrationsDir = __DIR__ . '/migrations';

if (!is_dir($migrationsDir)) {
    echo "No migrations directory found at $migrationsDir\n";
    exit(0);
}

$files = glob($migrationsDir . '/*.sql');
sort($files); // alphabetical = chronological with date-prefixed names

// --- Determine which migrations are pending --------------------------------

$applied = [];
$stmt = $dbh->query("SELECT filename FROM schema_migrations");
while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
    $applied[$row['filename']] = true;
}

$pending = [];
foreach ($files as $file) {
    $basename = basename($file);
    if (!isset($applied[$basename])) {
        $pending[] = $file;
    }
}

if (empty($pending)) {
    echo "All migrations are up to date.\n";
    exit(0);
}

// --- Backfill: record all migrations as applied without running them -------

if ($backfill) {
    $insertStmt = $dbh->prepare("INSERT INTO schema_migrations (filename) VALUES (:filename)");
    foreach ($pending as $file) {
        $basename = basename($file);
        $insertStmt->execute(['filename' => $basename]);
        echo "Recorded $basename\n";
    }
    echo "Backfill complete — " . count($pending) . " migration(s) marked as applied.\n";
    exit(0);
}

// --- Dry run: just list pending --------------------------------------------

if ($dryRun) {
    echo "Pending migrations (" . count($pending) . "):\n";
    foreach ($pending as $file) {
        echo "  " . basename($file) . "\n";
    }
    exit(0);
}

// --- Apply pending migrations ----------------------------------------------

$insertStmt = $dbh->prepare("INSERT INTO schema_migrations (filename) VALUES (:filename)");

foreach ($pending as $file) {
    $basename = basename($file);
    echo "Applying $basename... ";

    $sql = file_get_contents($file);
    if ($sql === false) {
        echo "FAILED (could not read file)\n";
        exit(1);
    }

    try {
        $dbh->beginTransaction();
        $dbh->exec($sql);
        $insertStmt->execute(['filename' => $basename]);
        $dbh->commit();
        echo "done\n";
    } catch (PDOException $e) {
        $dbh->rollBack();
        echo "FAILED\n";
        fwrite(STDERR, "  Error: " . $e->getMessage() . "\n");
        exit(1);
    }
}

echo "All migrations applied successfully.\n";
