-- User achievement badges (two-tier model)
-- Backfill happens automatically: badgesChecked starts NULL,
-- so the first get-badges.php call scans all ballots for each user.
--
-- Tier 1 (ballot badges): one row per qualifying ballot (ballot_id = ballot's ID)
-- Tier 2 (progress badges): one row per threshold met (ballot_id = 0)

-- If upgrading from the original single-row schema, drop and recreate:
DROP TABLE IF EXISTS `user_badges`;

CREATE TABLE `user_badges` (
  `user_id` bigint NOT NULL,
  `badge_key` varchar(32) NOT NULL,
  `ballot_id` int NOT NULL DEFAULT 0,
  `earned_at` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (`user_id`, `badge_key`, `ballot_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reset badgesChecked so all users get a full re-scan with the new model
UPDATE `users` SET `badgesChecked` = NULL WHERE `badgesChecked` IS NOT NULL;

ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `badgesChecked` datetime DEFAULT NULL;

ALTER TABLE `ballots` ADD COLUMN `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP AFTER `timeCreated`;
