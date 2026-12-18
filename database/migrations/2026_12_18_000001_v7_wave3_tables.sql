-- ══════════════════════════════════════════════════════════════════════════
-- Migration: 2026_12_18_000001_v7_wave3_tables.sql
-- Description: V7 Wave 3 Notification queue lifecycle & status parity
-- ══════════════════════════════════════════════════════════════════════════

-- Add queued_at and allow sent_at to remain NULL until actual delivery/provider dispatch
SET @_nl_q = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_logs' AND COLUMN_NAME = 'queued_at');
SET @_nl_qs = IF(@_nl_q = 0, 'ALTER TABLE `notification_logs` ADD COLUMN `queued_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP AFTER `metadata_json`', 'SELECT 1');
PREPARE _nl_q_stmt FROM @_nl_qs;
EXECUTE _nl_q_stmt;
DEALLOCATE PREPARE _nl_q_stmt;

SET @_nl_t = (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_logs');
SET @_nl_ms = IF(@_nl_t > 0, "ALTER TABLE `notification_logs` MODIFY COLUMN `status` ENUM('queued', 'sent', 'delivered', 'read', 'failed', 'unconfigured') NOT NULL DEFAULT 'queued', MODIFY COLUMN `sent_at` DATETIME NULL DEFAULT NULL", 'SELECT 1');
PREPARE _nl_m_stmt FROM @_nl_ms;
EXECUTE _nl_m_stmt;
DEALLOCATE PREPARE _nl_m_stmt;
