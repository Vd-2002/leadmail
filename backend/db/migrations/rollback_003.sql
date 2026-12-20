-- ==============================================================================
-- Rollback for Migration 003: Drop permanent email conversation tables
-- ==============================================================================
-- WARNING: DESTRUCTIVE. Only run if rolling back Migration 003 explicitly.

DROP TABLE IF EXISTS `followup_jobs`;
DROP TABLE IF EXISTS `email_messages`;
DROP TABLE IF EXISTS `email_conversations`;
