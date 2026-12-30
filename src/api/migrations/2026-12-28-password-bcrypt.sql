-- Widen password column for bcrypt hashes (60 chars) with headroom
ALTER TABLE users MODIFY COLUMN password VARCHAR(255) DEFAULT NULL;

-- Track whether the user's password has been migrated from legacy hash to bcrypt
ALTER TABLE users ADD COLUMN password_migrated TINYINT NOT NULL DEFAULT 0;

-- Track when the password was last changed (for 90-day rotation policy)
ALTER TABLE users ADD COLUMN password_changed_at DATETIME DEFAULT NULL;

-- JSON array of previous bcrypt hashes (for history check, up to 12)
ALTER TABLE users ADD COLUMN password_history TEXT DEFAULT NULL;

-- Force user to change password on next login
ALTER TABLE users ADD COLUMN must_change_password TINYINT NOT NULL DEFAULT 0;

-- Auth tokens: password resets and MFA challenges (single-table inheritance)
CREATE TABLE auth_tokens (
  id INT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  token_type VARCHAR(16) NOT NULL,    -- 'password_reset' or 'mfa_challenge'
  token_digest CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  used_at DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY (token_digest),
  KEY (user_id, token_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- TOTP MFA columns on users table
ALTER TABLE users ADD COLUMN totp_secret VARCHAR(255) DEFAULT NULL;
ALTER TABLE users ADD COLUMN totp_enabled TINYINT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_recovery_codes TEXT DEFAULT NULL;
