-- V14 Admin Schema Parity Migration
-- Widens product_attributes.type to accept UI display types ('Text Badge / Pill', etc.)
-- and ensures values_json exists so admin/products/attributes/ and api/attributes.php align.

SET @attr_col_exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_attributes' AND COLUMN_NAME = 'values_json'
);
SET @sql_attr_add := IF(
    @attr_col_exists = 0,
    'ALTER TABLE `product_attributes` ADD COLUMN `values_json` TEXT NULL AFTER `type`',
    'SELECT 1'
);
PREPARE stmt_attr_add FROM @sql_attr_add;
EXECUTE stmt_attr_add;
DEALLOCATE PREPARE stmt_attr_add;

ALTER TABLE `product_attributes`
    MODIFY COLUMN `type` VARCHAR(100) NOT NULL DEFAULT 'Text Badge / Pill';

ALTER TABLE `order_returns`
    MODIFY COLUMN `status` ENUM('requested','approved','pickup_scheduled','received','inspecting','inspected','restocked','completed','refunded','replaced','rejected','cancelled') NOT NULL DEFAULT 'requested';
