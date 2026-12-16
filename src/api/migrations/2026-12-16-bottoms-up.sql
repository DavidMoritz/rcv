-- Add bottomsUp column to ballots table
ALTER TABLE `ballots` ADD COLUMN `bottomsUp` tinyint(1) NOT NULL DEFAULT '0' AFTER `bordaActive`;
