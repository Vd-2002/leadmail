-- ==============================================================================
-- LeadMail MySQL Database Schema
-- ==============================================================================
-- Target database: b32_43572659_leadmail
-- Note: On shared hosting (e.g. ByetHost), the database is pre-created.
-- Run CREATE DATABASE only if your MySQL user has CREATE privileges.

CREATE DATABASE IF NOT EXISTS `b32_43572659_leadmail`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `b32_43572659_leadmail`;

CREATE TABLE IF NOT EXISTS `users` (
  `sub` VARCHAR(128) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL DEFAULT '',
  `avatar_url` TEXT NULL,
  `password_hash` VARCHAR(255) NULL,
  `onboarding_completed` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  `last_login_at` BIGINT NOT NULL,
  PRIMARY KEY (`sub`),
  UNIQUE KEY `uniq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  `sid` VARCHAR(128) NOT NULL,
  `user_sub` VARCHAR(128) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL DEFAULT '',
  `created_at` BIGINT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`sid`),
  KEY `idx_sessions_user_sub` (`user_sub`),
  KEY `idx_sessions_expires_at` (`expires_at`),
  CONSTRAINT `fk_sessions_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `oauth_states` (
  `state_hash` VARCHAR(128) NOT NULL,
  `payload_json` TEXT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`state_hash`),
  KEY `idx_oauth_states_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gmail_connections` (
  `user_sub` VARCHAR(128) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `encrypted_refresh_token` TEXT NOT NULL,
  `encrypted_access_token` TEXT NOT NULL,
  `access_token_expires_at` BIGINT NOT NULL,
  `scopes_json` TEXT NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'disconnected',
  `last_error` TEXT NULL,
  `connected_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_sub`),
  CONSTRAINT `fk_gmail_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_profiles` (
  `user_sub` VARCHAR(128) NOT NULL,
  `profile_json` MEDIUMTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_sub`),
  CONSTRAINT `fk_profile_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_workspaces` (
  `user_sub` VARCHAR(128) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL DEFAULT '',
  `leads_json` LONGTEXT NOT NULL,
  `stats_json` TEXT NOT NULL,
  `emails_json` LONGTEXT NOT NULL,
  `sent_ids_json` TEXT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_sub`),
  CONSTRAINT `fk_workspace_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `suppressions` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `user_sub` VARCHAR(128) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_suppression_user_email` (`user_sub`, `email`),
  CONSTRAINT `fk_suppression_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unsubscribe_tokens` (
  `token_hash` VARCHAR(128) NOT NULL,
  `user_sub` VARCHAR(128) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`token_hash`),
  KEY `idx_unsub_user_sub` (`user_sub`),
  CONSTRAINT `fk_unsub_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `campaigns` (
  `user_sub` VARCHAR(128) NOT NULL,
  `id` VARCHAR(128) NOT NULL,
  `data_json` LONGTEXT NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_sub`, `id`),
  CONSTRAINT `fk_campaign_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `send_dedupes` (
  `dedupe_key` VARCHAR(191) NOT NULL,
  `user_sub` VARCHAR(128) NOT NULL,
  `created_at` BIGINT NOT NULL,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`dedupe_key`),
  KEY `idx_dedupe_user` (`user_sub`),
  CONSTRAINT `fk_dedupe_user`
    FOREIGN KEY (`user_sub`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rate_limits` (
  `rate_key` VARCHAR(191) NOT NULL,
  `count_val` INT NOT NULL DEFAULT 0,
  `expires_at` BIGINT NOT NULL,
  PRIMARY KEY (`rate_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
