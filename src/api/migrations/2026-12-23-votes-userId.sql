ALTER TABLE votes ADD COLUMN userId bigint DEFAULT NULL;
CREATE INDEX idx_votes_userId ON votes (userId);
