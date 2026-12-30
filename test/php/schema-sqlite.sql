-- SQLite-compatible schema adapted from src/api/setup-database-prod.sql

CREATE TABLE ballots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name varchar(64) NOT NULL,
  `key` varchar(255) NOT NULL DEFAULT '',
  positions smallint NOT NULL DEFAULT 1,
  rcvisSlug varchar(255) DEFAULT NULL,
  rcvisId int DEFAULT NULL,
  createdBy varchar(64) NOT NULL DEFAULT 'guest',
  requireSignIn tinyint NOT NULL DEFAULT 0,
  maxVotes smallint DEFAULT 0,
  hideNames tinyint NOT NULL DEFAULT 0,
  hideDetails tinyint DEFAULT 0,
  privateResults tinyint DEFAULT 0,
  tieBreak varchar(24) NOT NULL DEFAULT 'weighted',
  voteCutoff datetime DEFAULT NULL,
  resultsRelease datetime DEFAULT NULL,
  timeCreated datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt datetime DEFAULT CURRENT_TIMESTAMP,
  cachedResult text DEFAULT NULL,
  register int DEFAULT 0,
  allowCustom tinyint NOT NULL DEFAULT 0,
  showGraph tinyint NOT NULL DEFAULT 0,
  graphUpdated datetime DEFAULT NULL,
  kickbackUrl varchar(2048) DEFAULT NULL,
  iframeUrl varchar(2048) DEFAULT NULL,
  oneDeviceOneVote tinyint NOT NULL DEFAULT 0,
  isSecure tinyint NOT NULL DEFAULT 0,
  orderedEntries tinyint NOT NULL DEFAULT 0,
  bubbleVoting tinyint NOT NULL DEFAULT 0,
  allowGrouping tinyint NOT NULL DEFAULT 0,
  bordaActive tinyint NOT NULL DEFAULT 0,
  bottomsUp tinyint NOT NULL DEFAULT 0,
  customHtml text DEFAULT NULL,
  externalVerifyUrl varchar(2048) DEFAULT NULL,
  UNIQUE (key)
);

CREATE TABLE contributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name varchar(255) DEFAULT NULL,
  message text,
  value float DEFAULT NULL,
  date date DEFAULT NULL
);

CREATE TABLE entries (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  ballotId int NOT NULL,
  name varchar(256) NOT NULL DEFAULT '',
  image varchar(15600) NOT NULL DEFAULT '',
  color varchar(6) DEFAULT NULL,
  hyperlink varchar(1024) NOT NULL DEFAULT '',
  description varchar(1024) DEFAULT NULL,
  hideDesc tinyint NOT NULL DEFAULT 0,
  withdrawnAt datetime DEFAULT NULL,
  withdrawnReason varchar(256) NOT NULL DEFAULT ''
);
CREATE INDEX ballotId_on_entries ON entries (ballotId);

CREATE TABLE random_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code varchar(6) DEFAULT NULL,
  UNIQUE (code)
);

CREATE TABLE ballot_codes (
  ballot_id int NOT NULL,
  random_code_id int NOT NULL,
  label varchar(256) DEFAULT '',
  PRIMARY KEY (ballot_id, random_code_id)
);
CREATE INDEX random_code_idx ON ballot_codes (random_code_id);

CREATE TABLE ballot_management_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ballot_id int NOT NULL,
  token_digest char(64) NOT NULL,
  created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  claimed_at datetime DEFAULT NULL,
  revoked_at datetime DEFAULT NULL,
  UNIQUE (token_digest)
);
CREATE INDEX ballot_management_token_ballot_id ON ballot_management_tokens (ballot_id);

CREATE TABLE users (
  id bigint NOT NULL,
  username varchar(64) DEFAULT NULL,
  createdAt datetime DEFAULT NULL,
  email varchar(64) DEFAULT NULL,
  image varchar(256) DEFAULT NULL,
  role varchar(64) DEFAULT NULL,
  clearance smallint NOT NULL DEFAULT 0,
  password varchar(255) DEFAULT NULL,
  rcvisInfo text DEFAULT NULL,
  badgesChecked datetime DEFAULT NULL,
  password_migrated tinyint NOT NULL DEFAULT 0,
  password_changed_at datetime DEFAULT NULL,
  password_history text DEFAULT NULL,
  must_change_password tinyint NOT NULL DEFAULT 0,
  totp_secret varchar(255) DEFAULT NULL,
  totp_enabled tinyint NOT NULL DEFAULT 0,
  totp_recovery_codes text DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE (username)
);

CREATE TABLE social_logins (
  user_id bigint NOT NULL,
  provider varchar(32) NOT NULL,
  provider_id varchar(128) NOT NULL,
  PRIMARY KEY (provider, provider_id)
);
CREATE INDEX user_idx ON social_logins (user_id);

CREATE TABLE user_badges (
  user_id bigint NOT NULL,
  badge_key varchar(32) NOT NULL,
  ballot_id int NOT NULL DEFAULT 0,
  earned_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, badge_key, ballot_id)
);

CREATE TABLE votes (
  vote_id INTEGER PRIMARY KEY AUTOINCREMENT,
  ballotId int NOT NULL,
  vote text NOT NULL,
  voteIds text,
  ipAddress varchar(64) NOT NULL,
  name varchar(40) NOT NULL DEFAULT '',
  date_created datetime DEFAULT CURRENT_TIMESTAMP,
  fingerprint varchar(64) NOT NULL DEFAULT '',
  group_answers text DEFAULT NULL,
  requestKey varchar(64) DEFAULT NULL,
  requestHash char(64) DEFAULT NULL,
  userId bigint DEFAULT NULL,
  abandoned tinyint NOT NULL DEFAULT 0,
  UNIQUE (ballotId, requestKey)
);
CREATE INDEX idx_ballot_fingerprint ON votes (ballotId, fingerprint);
CREATE INDEX idx_votes_userId ON votes (userId);

CREATE TABLE auth_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id bigint NOT NULL,
  token_type varchar(16) NOT NULL,
  token_digest char(64) NOT NULL,
  created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at datetime DEFAULT NULL,
  UNIQUE (token_digest)
);
CREATE INDEX idx_auth_tokens_user_type ON auth_tokens (user_id, token_type);

CREATE TABLE cached_info (
  `key` varchar(64) NOT NULL,
  value text NOT NULL DEFAULT '{}',
  updated datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`key`)
);

CREATE TABLE voter_group_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ballot_id int NOT NULL,
  title varchar(64) NOT NULL,
  question_text varchar(256) NOT NULL,
  type varchar(16) NOT NULL DEFAULT 'select',
  required tinyint NOT NULL DEFAULT 1,
  sort_order int NOT NULL DEFAULT 0
);
CREATE INDEX idx_vgf_ballot ON voter_group_fields (ballot_id);

CREATE TABLE voter_group_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  field_id int NOT NULL,
  label varchar(128) NOT NULL,
  sort_order int NOT NULL DEFAULT 0
);
CREATE INDEX idx_vgo_field ON voter_group_options (field_id);

CREATE TABLE schema_migrations (
  filename varchar(255) NOT NULL,
  applied_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (filename)
);
