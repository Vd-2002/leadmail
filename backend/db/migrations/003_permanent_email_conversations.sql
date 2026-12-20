-- ==============================================================================
-- Migration 003: Permanent Email Conversations, Messages & Follow-up Jobs
-- ==============================================================================
-- Non-destructive migration. Completely separate from temporary `companies` table.
-- Deleting a company or running `mailcompass_cleanup_expired_companies` will
-- NEVER delete any row from these tables.
--
-- Reuses existing `users` (sub PK), `gmail_connections`, `sessions`, `oauth_states`,
-- and `user_profiles`. No duplicate auth or token tables are created.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `email_conversations` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(128) NOT NULL,
  `gmail_thread_id` VARCHAR(128) NULL,
  `recipient_email` VARCHAR(255) NOT NULL,
  `recipient_name` VARCHAR(255) NOT NULL DEFAULT '',
  `company_name` VARCHAR(255) NOT NULL DEFAULT '',
  `company_website` VARCHAR(512) NULL,
  `company_snapshot` JSON NULL COMMENT 'Snapshot of company info & initial research preserved after companies expires',
  `subject` VARCHAR(500) NOT NULL DEFAULT '',
  `conversation_status` VARCHAR(32) NOT NULL DEFAULT 'awaiting_reply'
    COMMENT 'awaiting_reply | replied | followup_due | followup_sent | closed | unsubscribed',
  `followup_count` INT NOT NULL DEFAULT 0,
  `next_followup_at` DATETIME NULL,
  `last_message_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_sent_at` DATETIME NULL,
  `last_received_at` DATETIME NULL,
  `last_reply_preview` VARCHAR(500) NULL,
  `unread_count` INT NOT NULL DEFAULT 0,
  `last_rfc_message_id` VARCHAR(512) NULL,
  `last_references` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_conv_user_thread` (`user_id`, `gmail_thread_id`),
  KEY `idx_conv_user_status` (`user_id`, `conversation_status`),
  KEY `idx_conv_user_last_msg` (`user_id`, `last_message_at`),
  KEY `idx_conv_user_unread` (`user_id`, `unread_count`),
  KEY `idx_conv_user_followup` (`user_id`, `next_followup_at`),
  KEY `idx_conv_user_recipient` (`user_id`, `recipient_email`),
  CONSTRAINT `fk_conv_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_messages` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(128) NOT NULL,
  `conversation_id` BIGINT NOT NULL,
  `gmail_message_id` VARCHAR(128) NULL,
  `gmail_thread_id` VARCHAR(128) NULL,
  `rfc_message_id` VARCHAR(512) NULL,
  `in_reply_to` VARCHAR(512) NULL,
  `direction` VARCHAR(16) NOT NULL COMMENT 'incoming | outgoing',
  `sender_email` VARCHAR(255) NOT NULL DEFAULT '',
  `recipient_email` VARCHAR(255) NOT NULL DEFAULT '',
  `subject` VARCHAR(500) NOT NULL DEFAULT '',
  `body_text` LONGTEXT NOT NULL,
  `body_html` LONGTEXT NULL,
  `sent_at` DATETIME NULL,
  `received_at` DATETIME NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 1,
  `message_type` VARCHAR(24) NOT NULL DEFAULT 'initial' COMMENT 'initial | reply | followup',
  `is_auto_reply` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_msg_user_gmail_id` (`user_id`, `gmail_message_id`),
  KEY `idx_msg_conversation` (`conversation_id`, `created_at`),
  KEY `idx_msg_user_direction` (`user_id`, `direction`, `is_read`),
  KEY `idx_msg_user_thread` (`user_id`, `gmail_thread_id`),
  CONSTRAINT `fk_msg_conversation`
    FOREIGN KEY (`conversation_id`) REFERENCES `email_conversations` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_msg_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `followup_jobs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(128) NOT NULL,
  `conversation_id` BIGINT NOT NULL,
  `scheduled_at` DATETIME NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'pending'
    COMMENT 'pending | draft_ready | sent | failed | skipped | cancelled',
  `draft_subject` VARCHAR(500) NULL,
  `draft_body` LONGTEXT NULL,
  `attempt_count` INT NOT NULL DEFAULT 0,
  `error_message` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `completed_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `idx_fjob_user_status` (`user_id`, `status`),
  KEY `idx_fjob_conversation` (`conversation_id`),
  CONSTRAINT `fk_fjob_conversation`
    FOREIGN KEY (`conversation_id`) REFERENCES `email_conversations` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_fjob_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`sub`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Extend existing tables without creating duplicate settings/token tables:
-- Run only if columns do not already exist:
ALTER TABLE `gmail_connections` ADD COLUMN `last_sync_at` DATETIME NULL;
ALTER TABLE `user_profiles` ADD COLUMN `followup_settings_json` JSON NULL;
