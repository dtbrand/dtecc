-- ============================================================================
-- Migration: 2026_12_17_000002_v14_variant_status_and_returns_parity.sql
-- Purpose:   Ensure product_variants.status and returns QC tracking columns
--            match D1 SQLite & OrderManager::processReturnInspection()
-- ============================================================================

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='product_variants' AND COLUMN_NAME='status');
SET @_s = IF(@_x=0, "ALTER TABLE `product_variants` ADD COLUMN `status` VARCHAR(32) NOT NULL DEFAULT 'active'", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='order_item_id');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `order_item_id` INT NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='inspected_by');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `inspected_by` VARCHAR(120) NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='inspected_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `inspected_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;
