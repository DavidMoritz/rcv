<?php
require_once("config.php");

$_POST = json_decode(file_get_contents('php://input'), true);
$userId = isset($_POST['id']) ? $_POST['id'] : null;
$data = [];
$errors = [];

if (empty($userId)) {
    $errors['user'] = 'User ID required';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

// Get badgesChecked timestamp
$sth = $dbh->prepare("SELECT badgesChecked FROM users WHERE id = :userId");
$sth->bindValue(':userId', $userId, PDO::PARAM_STR);
$sth->execute();
$user = $sth->fetch(PDO::FETCH_ASSOC);

if (!$user) {
    $errors['user'] = 'User not found';
    echo json_encode(['data' => $data, 'errors' => $errors]);
    exit;
}

$lastChecked = $user['badgesChecked'];
$now = gmdate('Y-m-d H:i:s');

// --- Tier 1: Scan ballots and award per-ballot badges ---

$query = "
    SELECT b.id, b.name, b.positions, b.isSecure, b.bordaActive, b.bottomsUp, b.showGraph, b.rcvisSlug,
           b.voteCutoff, b.allowGrouping, b.allowCustom, b.register, b.updatedAt,
           b.kickbackUrl, b.customHtml,
           COUNT(v.vote_id) AS votes,
           COUNT(DISTINCT v.ipAddress) AS unique_ips,
           COUNT(DISTINCT v.fingerprint) AS unique_fingerprints,
           TIMESTAMPDIFF(MINUTE, MIN(v.date_created), MAX(v.date_created)) AS vote_span_minutes,
           (SELECT COUNT(*) FROM entries e WHERE e.ballotId = b.id) AS entry_count,
           (SELECT AVG(LENGTH(e.name)) FROM entries e WHERE e.ballotId = b.id) AS avg_entry_length,
           (SELECT SUM(e.image != '') FROM entries e WHERE e.ballotId = b.id) AS image_count,
           (SELECT SUM(e.hyperlink != '') FROM entries e WHERE e.ballotId = b.id) AS link_count
    FROM ballots b
    JOIN votes v ON v.ballotId = b.id
    WHERE b.createdBy = :userId";

// Incremental: only re-check ballots updated since last badge check
if ($lastChecked) {
    $query .= " AND b.updatedAt > :lastChecked";
}

$query .= " GROUP BY b.id";

$sth = $dbh->prepare($query);
$sth->bindValue(':userId', $userId, PDO::PARAM_STR);
if ($lastChecked) {
    $sth->bindValue(':lastChecked', $lastChecked, PDO::PARAM_STR);
}
$sth->execute();
$ballotStats = $sth->fetchAll(PDO::FETCH_ASSOC);

// Keyword patterns for title-based badges
$titleKeywords = [
    'gamer'       => ['game'],
    'movie_lover' => ['movie'],
    'book_worm'   => ['book'],
    'foody'       => ['food', 'lunch', 'meal', 'eat', 'dinner', 'restaurant', 'culinary']
];

// Evaluate tier-1 badge criteria for each ballot with votes
foreach ($ballotStats as $b) {
    $ballotId = (int)$b['id'];
    $votes = (int)$b['votes'];
    $ips = (int)$b['unique_ips'];
    $uniqueFP = (int)$b['unique_fingerprints'];
    $voteSpan = (int)$b['vote_span_minutes'];
    $entries = (int)$b['entry_count'];
    $avgEntryLen = (float)$b['avg_entry_length'];
    $imageCount = (int)$b['image_count'];
    $linkCount = (int)$b['link_count'];
    $titleLower = strtolower($b['name']);

    // Quality score replaces rigid IP threshold
    if ($votes < 5) {
        $qualified = false;
    } else {
        $score = 0;

        // IP diversity (0-3 points)
        if ($ips >= 5) $score += 3;
        elseif ($ips >= 3) $score += 2;
        elseif ($ips >= 2) $score += 1;

        // Vote time spread (0-3 points)
        if ($voteSpan >= 1440) $score += 3;       // 24+ hours
        elseif ($voteSpan >= 60) $score += 2;      // 1+ hour
        elseif ($voteSpan >= 10) $score += 1;      // 10+ minutes

        // Entry name quality (0-2 points)
        if ($avgEntryLen >= 8) $score += 2;
        elseif ($avgEntryLen >= 4) $score += 1;

        // Fingerprint diversity (0-2 points)
        if ($uniqueFP >= 5) $score += 2;
        elseif ($uniqueFP >= 3) $score += 1;

        // Penalty: short ballot names are likely tests
        if (strlen($b['name']) <= 10) $score -= 2;

        // Penalty: ballot name contains test keywords (harsher for short names)
        if (preg_match('/\b(test|asdf|demo|tmp)\b/i', $b['name'])) {
            $nameLen = strlen($b['name']);
            if ($nameLen <= 10) $score -= 4;
            elseif ($nameLen <= 20) $score -= 2;
            else $score -= 1;
        }

        // Need 4+ points to qualify (max possible: 10)
        $qualified = ($score >= 4);
    }

    $badgesForBallot = [];

    if ($qualified) {
        $badgesForBallot[] = 'qualified';
    }
    if ($qualified && $votes >= 50) {
        $badgesForBallot[] = 'packed_house';
    }
    if ($qualified && $votes >= 100) {
        $badgesForBallot[] = 'full_house';
    }
    if ($qualified && $votes >= 250) {
        $badgesForBallot[] = 'crowd_favorite';
    }
    if ($qualified && $b['isSecure'] == 1) {
        $badgesForBallot[] = 'locksmith';
    }
    if ($qualified && (int)$b['positions'] > 1) {
        $badgesForBallot[] = 'multi_seat';
    }
    if ($qualified && $b['bordaActive'] == 1) {
        $badgesForBallot[] = 'borda_explorer';
    }
    if ($qualified && $b['bottomsUp'] == 1 && (int)$b['positions'] > 1) {
        $badgesForBallot[] = 'bottoms_up';
    }
    if ($qualified && !empty($b['rcvisSlug'])) {
        $badgesForBallot[] = 'graph_enthusiast';
    }
    if ($qualified && $b['voteCutoff']) {
        $badgesForBallot[] = 'timekeeper';
    }
    if ($qualified && $b['allowGrouping'] == 1) {
        $badgesForBallot[] = 'prompt_master';
    }
    if ($qualified && $b['allowCustom'] == 1) {
        $badgesForBallot[] = 'open_door';
    }
    if ($qualified && $b['register'] == 2) {
        $badgesForBallot[] = 'incognito';
    }
    if ($qualified && $entries >= 20) {
        $badgesForBallot[] = 'so_many_choices';
    }
    if ($qualified && ($b['kickbackUrl'] || $b['customHtml'])) {
        $badgesForBallot[] = 'tinkerer';
    }
    if ($qualified && $imageCount >= 5) {
        $badgesForBallot[] = 'shutterbug';
    }
    if ($qualified && $linkCount >= 5) {
        $badgesForBallot[] = 'linker';
    }

    // Title-based badges
    if ($qualified) {
        foreach ($titleKeywords as $badgeKey => $keywords) {
            foreach ($keywords as $kw) {
                if (strpos($titleLower, $kw) !== false) {
                    $badgesForBallot[] = $badgeKey;
                    break;
                }
            }
        }
    }

    // Insert each badge for this ballot (check-then-insert)
    $earnedAt = $b['updatedAt'] ?: $now;
    foreach ($badgesForBallot as $badgeKey) {
        $sth = $dbh->prepare("SELECT 1 FROM user_badges WHERE user_id = :userId AND badge_key = :badgeKey AND ballot_id = :ballotId");
        $sth->bindValue(':userId', $userId, PDO::PARAM_STR);
        $sth->bindValue(':badgeKey', $badgeKey, PDO::PARAM_STR);
        $sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
        $sth->execute();
        if (!$sth->fetch()) {
            $sth = $dbh->prepare("INSERT INTO user_badges (user_id, badge_key, ballot_id, earned_at) VALUES (:userId, :badgeKey, :ballotId, :earnedAt)");
            $sth->bindValue(':userId', $userId, PDO::PARAM_STR);
            $sth->bindValue(':badgeKey', $badgeKey, PDO::PARAM_STR);
            $sth->bindValue(':ballotId', $ballotId, PDO::PARAM_INT);
            $sth->bindValue(':earnedAt', $earnedAt, PDO::PARAM_STR);
            $sth->execute();
        }
    }
}

// --- Tier 2: Progress badges (derived from tier-1 counts) ---

$progressBadges = [
    'serial_crafter'      => ['requires' => 'qualified', 'target' => 10],
    'pollster'            => ['requires' => 'qualified', 'target' => 25],
    'big_time_gamer'      => ['requires' => 'gamer',          'target' => 15],
    'big_time_movie_lover'=> ['requires' => 'movie_lover',    'target' => 15]
];

// Get counts of tier-1 badges
$sth = $dbh->prepare("SELECT badge_key, COUNT(*) AS cnt FROM user_badges WHERE user_id = :userId AND ballot_id > 0 GROUP BY badge_key");
$sth->bindValue(':userId', $userId, PDO::PARAM_STR);
$sth->execute();
$tier1Counts = [];
while ($row = $sth->fetch(PDO::FETCH_ASSOC)) {
    $tier1Counts[$row['badge_key']] = (int)$row['cnt'];
}

foreach ($progressBadges as $badgeKey => $def) {
    $count = isset($tier1Counts[$def['requires']]) ? $tier1Counts[$def['requires']] : 0;
    if ($count >= $def['target']) {
        // Check if already awarded (ballot_id = 0 for progress badges)
        $sth = $dbh->prepare("SELECT 1 FROM user_badges WHERE user_id = :userId AND badge_key = :badgeKey AND ballot_id = 0");
        $sth->bindValue(':userId', $userId, PDO::PARAM_STR);
        $sth->bindValue(':badgeKey', $badgeKey, PDO::PARAM_STR);
        $sth->execute();
        if (!$sth->fetch()) {
            $sth = $dbh->prepare("INSERT INTO user_badges (user_id, badge_key, ballot_id, earned_at) VALUES (:userId, :badgeKey, 0, :earnedAt)");
            $sth->bindValue(':userId', $userId, PDO::PARAM_STR);
            $sth->bindValue(':badgeKey', $badgeKey, PDO::PARAM_STR);
            $sth->bindValue(':earnedAt', $now, PDO::PARAM_STR);
            $sth->execute();
        }
    }
}

// Update badgesChecked timestamp
$sth = $dbh->prepare("UPDATE users SET badgesChecked = :now WHERE id = :userId");
$sth->bindValue(':now', $now, PDO::PARAM_STR);
$sth->bindValue(':userId', $userId, PDO::PARAM_STR);
$sth->execute();

// Return badge counts and earliest earned dates
$sth = $dbh->prepare("SELECT badge_key, COUNT(*) AS count, MIN(earned_at) AS earned_at FROM user_badges WHERE user_id = :userId GROUP BY badge_key");
$sth->bindValue(':userId', $userId, PDO::PARAM_STR);
$sth->execute();
$badges = [];
while ($row = $sth->fetch(PDO::FETCH_ASSOC)) {
    $badges[$row['badge_key']] = [
        'count' => (int)$row['count'],
        'earned_at' => $row['earned_at']
    ];
}

echo json_encode(['badges' => $badges, 'errors' => $errors]);
?>
