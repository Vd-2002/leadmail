-- ==============================================================================
-- Rollback for Migration 001: Remove MailCompass `companies` table & event
-- ==============================================================================
-- Note: Dropping `companies` will remove all temporarily imported companies
-- and generated drafts. Permanent `users`, `sessions`, `gmail_connections`,
-- and `user_profiles` are NOT affected.

DROP EVENT IF EXISTS `mailcompass_cleanup_expired_companies`;
DROP TABLE IF EXISTS `companies`;
