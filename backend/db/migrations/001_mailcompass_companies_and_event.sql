-- ==============================================================================
-- Migration 001: MailCompass `companies` Table + Scheduled Cleanup Event
-- ==============================================================================
-- Non-destructive migration. Preserves all existing `users`, `sessions`,
-- `oauth_states`, `gmail_connections`, and `user_profiles` records.
--
-- Target: MySQL 8.0+ (verified on FreeDB 8.0.46)
-- All timestamps in `companies` are stored in UTC.
-- ==============================================================================

-- 1. Create `companies` table (temporary imported company records, 24h TTL)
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

-- 2. Verify Event Scheduler status
SHOW VARIABLES LIKE 'event_scheduler';
-- If OFF and you have administrative privileges:
-- SET GLOBAL event_scheduler = ON;

-- 3. Create MySQL Scheduled Event (runs every 5 minutes)
DROP EVENT IF EXISTS `mailcompass_cleanup_expired_companies`;

CREATE EVENT `mailcompass_cleanup_expired_companies`
  ON SCHEDULE EVERY 5 MINUTE
  STARTS UTC_TIMESTAMP()
  ON COMPLETION PRESERVE
  ENABLE
  COMMENT 'MailCompass: delete imported companies expired more than 24h after import (UTC)'
  DO
    DELETE FROM `companies` WHERE `expires_at` <= UTC_TIMESTAMP();

-- 4. Verify event creation
SHOW EVENTS;

SELECT EVENT_NAME, STATUS, EVENT_DEFINITION, INTERVAL_VALUE, INTERVAL_FIELD, LAST_EXECUTED
FROM information_schema.EVENTS
WHERE EVENT_SCHEMA = DATABASE()
  AND EVENT_NAME = 'mailcompass_cleanup_expired_companies';
