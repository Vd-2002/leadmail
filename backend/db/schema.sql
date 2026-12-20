-- ==============================================================================
-- MailCompass MySQL Database Schema
-- ==============================================================================
-- Note: On managed/shared hosts (e.g. FreeDB), the database is pre-created.
-- Use UTC consistently for all DATETIME columns.

CREATE TABLE IF NOT EXISTS `users` (
  `sub` VARCHAR(128) NOT NULL COMMENT 'Verified stable Google account identifier (OIDC sub)',
  `email` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL DEFAULT '',
  `avatar_url` TEXT NULL,
  `password_hash` VARCHAR(255) NULL COMMENT 'Deprecated/unused for Google OAuth; retained for backward compatibility',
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
  `encrypted_refresh_token` TEXT NOT NULL COMMENT 'AES-256-GCM encrypted with user_sub AAD',
  `encrypted_access_token` TEXT NOT NULL COMMENT 'AES-256-GCM encrypted with user_sub AAD',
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

CREATE TABLE IF NOT EXISTS `companies` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(128) NOT NULL,
  `company_name` VARCHAR(255) NOT NULL DEFAULT '',
  `email` VARCHAR(255) NOT NULL DEFAULT '',
  `website` VARCHAR(512) NULL,
  `contact_name` VARCHAR(255) NULL,
  `address` VARCHAR(512) NULL,
  `additional_data` JSON NULL,
  `generated_subject` VARCHAR(500) NULL,
  `generated_email` LONGTEXT NULL,
  `generated_meta` JSON NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'imported',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `expires_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_companies_user_id` (`user_id`),
  KEY `idx_companies_expires_at` (`expires_at`),
  KEY `idx_companies_user_expires` (`user_id`, `expires_at`),
  KEY `idx_companies_user_email` (`user_id`, `email`),
  CONSTRAINT `fk_companies_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Automatic 24-hour expiration cleanup event (runs every 5 minutes using UTC_TIMESTAMP())
CREATE EVENT IF NOT EXISTS `mailcompass_cleanup_expired_companies`
  ON SCHEDULE EVERY 5 MINUTE
  STARTS UTC_TIMESTAMP()
  ON COMPLETION PRESERVE
  ENABLE
  COMMENT 'MailCompass: delete imported companies expired more than 24h after import (UTC)'
  DO
    DELETE FROM `companies` WHERE `expires_at` <= UTC_TIMESTAMP();
