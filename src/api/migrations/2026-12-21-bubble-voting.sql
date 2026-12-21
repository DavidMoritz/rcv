ALTER TABLE ballots ADD COLUMN bubbleVoting tinyint(1) NOT NULL DEFAULT '0' AFTER orderedEntries;
