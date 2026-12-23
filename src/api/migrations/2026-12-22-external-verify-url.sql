ALTER TABLE ballots ADD COLUMN externalVerifyUrl varchar(2048) DEFAULT NULL AFTER isSecure;
