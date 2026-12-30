# ************************************************************
# RCV Database Setup - Production Schema
# Based on production dump from rankedchoices.com
# Last synced: 2026-02-05
# ************************************************************

-- Create database and user
CREATE DATABASE IF NOT EXISTS rcv_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'rcv_user'@'localhost' IDENTIFIED BY 'rcv_password';
GRANT ALL PRIVILEGES ON rcv_db.* TO 'rcv_user'@'localhost';
FLUSH PRIVILEGES;

USE rcv_db;

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
SET NAMES utf8mb4;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE='NO_AUTO_VALUE_ON_ZERO', SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;


# Dump of table ballots
# ------------------------------------------------------------

CREATE TABLE `ballots` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(64) NOT NULL,
  `key` varchar(255) NOT NULL DEFAULT '',
  `positions` smallint NOT NULL DEFAULT 1,
  `rcvisSlug` varchar(255) DEFAULT NULL,
  `rcvisId` int DEFAULT NULL,
  `createdBy` varchar(64) NOT NULL DEFAULT 'guest',
  `requireSignIn` tinyint(1) NOT NULL DEFAULT 0,
  `maxVotes` smallint NOT NULL DEFAULT 1,
  `hideNames` tinyint(1) NOT NULL DEFAULT '0',
  `hideDetails` tinyint(1) DEFAULT '0',
  `privateResults` tinyint(1) DEFAULT '0',
  `tieBreak` varchar(24) NOT NULL DEFAULT 'weighted',
  `voteCutoff` datetime DEFAULT NULL,
  `resultsRelease` datetime DEFAULT NULL,
  `timeCreated` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  `updatedAt` datetime DEFAULT (UTC_TIMESTAMP()),
  `cachedResult` text DEFAULT NULL,
  `register` int DEFAULT '0',
  `allowCustom` tinyint(1) NOT NULL DEFAULT '0',
  `showGraph` tinyint(1) NOT NULL DEFAULT '0',
  `graphUpdated` datetime DEFAULT NULL,
  `kickbackUrl` varchar(2048) DEFAULT NULL,
  `iframeUrl` varchar(2048) DEFAULT NULL,
  `oneDeviceOneVote` tinyint(1) NOT NULL DEFAULT '0',
  `isSecure` tinyint(1) NOT NULL DEFAULT '0',
  `orderedEntries` tinyint(1) NOT NULL DEFAULT '0',
  `bubbleVoting` tinyint(1) NOT NULL DEFAULT '0',
  `allowGrouping` tinyint(1) NOT NULL DEFAULT '0',
  `bordaActive` tinyint(1) NOT NULL DEFAULT '0',
  `bottomsUp` tinyint(1) NOT NULL DEFAULT '0',
  `customHtml` mediumtext DEFAULT NULL,
  `externalVerifyUrl` varchar(2048) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `key` (`key`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb3;



# Dump of table contributions
# ------------------------------------------------------------

CREATE TABLE `contributions` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `message` text COLLATE utf8mb4_general_ci,
  `value` float DEFAULT NULL,
  `date` date DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;



# Dump of table entries
# ------------------------------------------------------------

CREATE TABLE `entries` (
  `ballotId` int NOT NULL,
  `name` varchar(256) NOT NULL DEFAULT '',
  `entry_id` int NOT NULL AUTO_INCREMENT,
  `image` varchar(15600) NOT NULL DEFAULT '',
  `color` varchar(6) DEFAULT NULL,
  `hyperlink` varchar(1024) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci NOT NULL DEFAULT '',
  `description` varchar(1024) DEFAULT NULL,
  `hideDesc` tinyint(1) NOT NULL DEFAULT 0,
  `withdrawnAt` datetime DEFAULT NULL,
  `withdrawnReason` varchar(256) NOT NULL DEFAULT '',
  PRIMARY KEY (`entry_id`),
  KEY `ballotId_on_entries` (`ballotId`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb3;



# Dump of table random_codes
# ------------------------------------------------------------

CREATE TABLE `random_codes` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(6) COLLATE utf8mb4_general_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;



# Dump of table ballot_codes
# ------------------------------------------------------------

CREATE TABLE `ballot_codes` (
  `ballot_id` int NOT NULL,
  `random_code_id` int NOT NULL,
  `label` varchar(256) DEFAULT '',
  PRIMARY KEY (`ballot_id`, `random_code_id`),
  KEY `random_code_idx` (`random_code_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;



# Dump of table ballot_management_tokens
# ------------------------------------------------------------

CREATE TABLE `ballot_management_tokens` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `ballot_id` int NOT NULL,
  `token_digest` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  `claimed_at` datetime DEFAULT NULL,
  `revoked_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `token_digest` (`token_digest`),
  KEY `ballot_id` (`ballot_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



# Dump of table users
# ------------------------------------------------------------

CREATE TABLE `users` (
  `id` bigint NOT NULL,
  `username` varchar(64) DEFAULT NULL,
  `createdAt` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  `email` varchar(64) DEFAULT NULL,
  `image` varchar(256) DEFAULT NULL,
  `role` varchar(64) DEFAULT NULL,
  `clearance` smallint NOT NULL DEFAULT '0',
  `password` varchar(255) DEFAULT NULL,
  `rcvisInfo` text DEFAULT NULL,
  `badgesChecked` datetime DEFAULT NULL,
  `password_migrated` tinyint NOT NULL DEFAULT 0,
  `password_changed_at` datetime DEFAULT NULL,
  `password_history` text DEFAULT NULL,
  `must_change_password` tinyint NOT NULL DEFAULT 0,
  `totp_secret` varchar(255) DEFAULT NULL,
  `totp_enabled` tinyint NOT NULL DEFAULT 0,
  `totp_recovery_codes` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `id` (`id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb3;



# Dump of table social_logins
# ------------------------------------------------------------

CREATE TABLE `social_logins` (
  `user_id` bigint NOT NULL,
  `provider` varchar(32) NOT NULL,
  `provider_id` varchar(128) NOT NULL,
  PRIMARY KEY (`provider`, `provider_id`),
  KEY `user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



# Dump of table auth_tokens
# ------------------------------------------------------------

CREATE TABLE `auth_tokens` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` bigint NOT NULL,
  `token_type` varchar(16) NOT NULL,
  `token_digest` char(64) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  `used_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `token_digest` (`token_digest`),
  KEY `user_id_token_type` (`user_id`, `token_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



# Dump of table user_badges
# ------------------------------------------------------------

CREATE TABLE `user_badges` (
  `user_id` bigint NOT NULL,
  `badge_key` varchar(32) NOT NULL,
  `ballot_id` int NOT NULL DEFAULT 0,
  `earned_at` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (`user_id`, `badge_key`, `ballot_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



# Dump of table votes
# ------------------------------------------------------------

CREATE TABLE `votes` (
  `ballotId` int NOT NULL,
  `vote` text NOT NULL,
  `voteIds` text,
  `ipAddress` varchar(64) NOT NULL,
  `vote_id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(40) NOT NULL DEFAULT '',
  `date_created` datetime DEFAULT (UTC_TIMESTAMP()),
  `fingerprint` varchar(64) NOT NULL DEFAULT '',
  `group_answers` json DEFAULT NULL,
  `requestKey` varchar(64) DEFAULT NULL,
  `requestHash` char(64) DEFAULT NULL,
  `userId` bigint DEFAULT NULL,
  `abandoned` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`vote_id`),
  UNIQUE KEY `NoDuplicates` (`ballotId`,`voteIds`(25),`name`,`ipAddress`,`date_created`),
  UNIQUE KEY `idx_ballot_request` (`ballotId`,`requestKey`),
  KEY `idx_ballot_fingerprint` (`ballotId`,`fingerprint`),
  KEY `idx_votes_userId` (`userId`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb3;





# Dump of table cached_info
# ------------------------------------------------------------

CREATE TABLE `cached_info` (
  `key` varchar(64) NOT NULL,
  `value` json NOT NULL,
  `updated` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



# Dump of table voter_group_fields
# ------------------------------------------------------------

CREATE TABLE `voter_group_fields` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ballot_id` int NOT NULL,
  `title` varchar(64) NOT NULL,
  `question_text` varchar(256) NOT NULL,
  `type` varchar(16) NOT NULL DEFAULT 'select',
  `required` tinyint(1) NOT NULL DEFAULT 1,
  `sort_order` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_ballot` (`ballot_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;



# Dump of table voter_group_options
# ------------------------------------------------------------

CREATE TABLE `voter_group_options` (
  `id` int NOT NULL AUTO_INCREMENT,
  `field_id` int NOT NULL,
  `label` varchar(128) NOT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_field` (`field_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;



# Dump of table schema_migrations
# ------------------------------------------------------------

CREATE TABLE `schema_migrations` (
  `filename` varchar(255) NOT NULL,
  `applied_at` datetime NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (`filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pre-populate with all existing migrations so fresh installs
-- don't try to re-run them.
INSERT INTO `schema_migrations` (`filename`) VALUES
  ('2026-08-16-vote-idempotency.sql'),
  ('2026-09-06-ballot-management-tokens.sql'),
  ('2026-09-14-candidate-withdrawal.sql'),
  ('2026-11-09-users-created-at.sql'),
  ('2026-11-13-cached-info.sql'),
  ('2026-12-13-user-badges.sql'),
  ('2026-12-16-bottoms-up.sql'),
  ('2026-12-18-entry-description.sql'),
  ('2026-12-18-entry-hide-desc.sql'),
  ('2026-12-21-private-results.sql'),
  ('2026-12-21-bubble-voting.sql'),
  ('2026-12-21-social-logins.sql'),
  ('2026-12-22-cached-result.sql'),
  ('2026-12-22-updatedAt-datetime.sql'),
  ('2026-12-22-external-verify-url.sql'),
  ('2026-12-23-votes-userId.sql'),
  ('2026-12-23-votes-abandoned.sql'),
  ('2026-12-25-ballots-requireSignIn.sql'),
  ('2026-12-28-password-bcrypt.sql');



/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;
/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
