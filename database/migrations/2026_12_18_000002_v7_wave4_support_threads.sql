-- ══════════════════════════════════════════════════════════════════════════
-- Migration: 2026_12_18_000002_v7_wave4_support_threads.sql
-- Description: V7 Wave 4 Append-Only Support Threads, Soft-Delete & Versioning
-- ══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS `support_messages` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `ticket_id` INT NOT NULL,
    `sender_role` VARCHAR(24) NOT NULL DEFAULT 'admin',
    `sender_id` INT NULL DEFAULT NULL,
    `sender_name` VARCHAR(120) NOT NULL DEFAULT 'Support Agent',
    `message` TEXT NOT NULL,
    `is_internal` TINYINT(1) NOT NULL DEFAULT 0,
    `delivery_status` VARCHAR(32) NOT NULL DEFAULT 'recorded',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_sup_msg_ticket` (`ticket_id`),
    INDEX `idx_sup_msg_internal` (`ticket_id`, `is_internal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @_st_a = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'assigned_admin_id');
SET @_st_as = IF(@_st_a = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `assigned_admin_id` INT NULL DEFAULT NULL AFTER `customer_id`', 'SELECT 1');
PREPARE _st_a_stmt FROM @_st_as;
EXECUTE _st_a_stmt;
DEALLOCATE PREPARE _st_a_stmt;

SET @_st_v = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'version');
SET @_st_vs = IF(@_st_v = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `version` INT NOT NULL DEFAULT 1 AFTER `admin_reply`', 'SELECT 1');
PREPARE _st_v_stmt FROM @_st_vs;
EXECUTE _st_v_stmt;
DEALLOCATE PREPARE _st_v_stmt;

SET @_st_ar = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'is_archived');
SET @_st_ars = IF(@_st_ar = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `is_archived` TINYINT(1) NOT NULL DEFAULT 0 AFTER `version`', 'SELECT 1');
PREPARE _st_ar_stmt FROM @_st_ars;
EXECUTE _st_ar_stmt;
DEALLOCATE PREPARE _st_ar_stmt;

SET @_st_at = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'archived_at');
SET @_st_ats = IF(@_st_at = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `archived_at` DATETIME NULL DEFAULT NULL AFTER `is_archived`', 'SELECT 1');
PREPARE _st_at_stmt FROM @_st_ats;
EXECUTE _st_at_stmt;
DEALLOCATE PREPARE _st_at_stmt;

SET @_st_ab = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'archived_by');
SET @_st_abs = IF(@_st_ab = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `archived_by` INT NULL DEFAULT NULL AFTER `archived_at`', 'SELECT 1');
PREPARE _st_ab_stmt FROM @_st_abs;
EXECUTE _st_ab_stmt;
DEALLOCATE PREPARE _st_ab_stmt;

SET @_st_dl = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_tickets' AND COLUMN_NAME = 'deleted_at');
SET @_st_dls = IF(@_st_dl = 0, 'ALTER TABLE `support_tickets` ADD COLUMN `deleted_at` DATETIME NULL DEFAULT NULL AFTER `archived_by`', 'SELECT 1');
PREPARE _st_dl_stmt FROM @_st_dls;
EXECUTE _st_dl_stmt;
DEALLOCATE PREPARE _st_dl_stmt;
