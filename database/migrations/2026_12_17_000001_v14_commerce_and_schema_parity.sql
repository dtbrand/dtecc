-- ============================================================================
-- Migration: 2026_12_17_000001_v14_commerce_and_schema_parity.sql
-- Purpose:   V14 Core Commerce Invariants, Schema Parity & Restore Integrity:
--            1. Fix integrations.status ENUM to include 'unconfigured'/'degraded' (F06)
--            2. Idempotency & payload-hash conflict table + orders columns (C08)
--            3. Atomic stock_reservations lifecycle table (held/consumed/released/expired) (C05/C11)
--            4. Bounded payment_refunds ledger & unique refund references (C12)
--            5. Optimistic version columns on products, product_variants, orders (C06/C10/A04)
--            6. RMA inspection & single-restock tracking columns on returns/order_returns (C13)
-- ============================================================================

-- 1. Fix integrations.status ENUM truncation bug blocking clean SQL restore (F06)
ALTER TABLE `integrations`
    MODIFY COLUMN `status` ENUM('active', 'inactive', 'testing', 'error', 'unconfigured', 'degraded') DEFAULT 'unconfigured';
UPDATE `integrations` SET `status` = 'unconfigured' WHERE `status` = '' OR `status` IS NULL;

-- 2. Orders: idempotency hash, separate order_state, quote/hold expiry, optimistic version, cancellation & refund totals
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='idempotency_hash');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `idempotency_hash` VARCHAR(64) NULL DEFAULT NULL AFTER `idempotency_key`', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='order_state');
SET @_s = IF(@_x=0, "ALTER TABLE `orders` ADD COLUMN `order_state` VARCHAR(32) NOT NULL DEFAULT 'awaiting_payment' AFTER `fulfillment_status`", 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='version');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `version` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='expires_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `expires_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='refunded_amount');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `refunded_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='cancelled_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `cancelled_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='cancelled_reason');
SET @_s = IF(@_x=0, 'ALTER TABLE `orders` ADD COLUMN `cancelled_reason` VARCHAR(255) NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 3. Products & Product Variants: optimistic locking version + explicit MCQ component ratio
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='version');
SET @_s = IF(@_x=0, 'ALTER TABLE `products` ADD COLUMN `version` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='product_variants' AND COLUMN_NAME='version');
SET @_s = IF(@_x=0, 'ALTER TABLE `product_variants` ADD COLUMN `version` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='product_variants' AND COLUMN_NAME='mcq_ratio');
SET @_s = IF(@_x=0, 'ALTER TABLE `product_variants` ADD COLUMN `mcq_ratio` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

-- 4. Order Idempotency Table (strict actor + scope + key uniqueness + payload hash conflict guard)
CREATE TABLE IF NOT EXISTS `order_idempotency` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `scope` VARCHAR(48) NOT NULL DEFAULT 'checkout',
    `actor_key` VARCHAR(128) NOT NULL,
    `idempotency_key` VARCHAR(128) NOT NULL,
    `payload_hash` CHAR(64) NOT NULL,
    `order_id` INT NULL,
    `order_number` VARCHAR(64) NULL,
    `response_json` LONGTEXT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'committed',
    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_order_idem_scope_actor_key` (`scope`, `actor_key`, `idempotency_key`),
    INDEX `idx_order_idem_order` (`order_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Stock Reservations Ledger (atomic all-or-none assortment holds, consumed/released/expired once)
CREATE TABLE IF NOT EXISTS `stock_reservations` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `order_id` INT NOT NULL,
    `order_number` VARCHAR(64) NOT NULL,
    `product_id` INT NOT NULL,
    `variant_id` INT NULL DEFAULT NULL,
    `sku` VARCHAR(80) NOT NULL DEFAULT '',
    `qty_pieces` INT NOT NULL,
    `status` ENUM('held', 'consumed', 'released', 'expired') NOT NULL DEFAULT 'held',
    `expires_at` DATETIME NULL DEFAULT NULL,
    `consumed_at` DATETIME NULL DEFAULT NULL,
    `released_at` DATETIME NULL DEFAULT NULL,
    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_res_order` (`order_number`, `status`),
    INDEX `idx_res_prod_var` (`product_id`, `variant_id`, `status`),
    INDEX `idx_res_expiry` (`status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Bounded Refunds Ledger (exact paise cap & duplicate callback dedupe)
CREATE TABLE IF NOT EXISTS `payment_refunds` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `order_id` INT NULL,
    `order_number` VARCHAR(64) NOT NULL,
    `transaction_id` INT NULL,
    `gateway` VARCHAR(48) NOT NULL DEFAULT 'manual',
    `refund_reference` VARCHAR(128) NOT NULL,
    `amount` DECIMAL(12,2) NOT NULL,
    `amount_paise` BIGINT NOT NULL,
    `status` ENUM('pending', 'completed', 'failed', 'unknown') NOT NULL DEFAULT 'pending',
    `reason` VARCHAR(255) DEFAULT '',
    `initiated_by` VARCHAR(120) DEFAULT 'Admin',
    `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_payment_refund_ref` (`refund_reference`),
    INDEX `idx_payment_refund_ord` (`order_number`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Order Returns / RMA inspection & single-restock tracking
SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='order_item_id');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `order_item_id` INT NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='return_qty');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `return_qty` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='inspection_disposition');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `inspection_disposition` VARCHAR(40) NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='inspected_by');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `inspected_by` VARCHAR(120) NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='inspected_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `inspected_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_returns' AND COLUMN_NAME='restocked_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `order_returns` ADD COLUMN `restocked_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='restocked_at');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `restocked_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='inspection_disposition');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `inspection_disposition` VARCHAR(40) NULL DEFAULT NULL', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;

SET @_x = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='returns' AND COLUMN_NAME='return_qty');
SET @_s = IF(@_x=0, 'ALTER TABLE `returns` ADD COLUMN `return_qty` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE _st FROM @_s; EXECUTE _st; DEALLOCATE PREPARE _st;
