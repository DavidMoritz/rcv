-- Social sign-in support: add social_logins table and make username/password nullable

CREATE TABLE `social_logins` (
  `user_id` bigint NOT NULL,
  `provider` varchar(32) NOT NULL,
  `provider_id` varchar(128) NOT NULL,
  PRIMARY KEY (`provider`, `provider_id`),
  KEY `user_idx` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE users MODIFY `username` varchar(64) DEFAULT NULL;
ALTER TABLE users MODIFY `password` varchar(64) DEFAULT NULL;
