-- ══════════════════════════════════════════════════════════════════════════
-- Migration: 2026_12_22_000001_admin_audit_schema_parity.sql
-- Description: Additive schema parity for tables referenced by PHP admin/APIs
--              and Cloudflare D1 (shipments, customer_notes, whatsapp_campaigns,
--              media_files, password_resets, rate_limits, shipping_zone_rates).
-- Safety: Strictly CREATE TABLE IF NOT EXISTS; zero destructive changes or demo rows.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS `shipments` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `order_number` VARCHAR(64) NOT NULL,
    `carrier` VARCHAR(100) NOT NULL DEFAULT 'Delhivery Express',
    `awb_number` VARCHAR(120) NOT NULL,
    `status` VARCHAR(50) NOT NULL DEFAULT 'manifested',
    `tracking_url` VARCHAR(500) NOT NULL DEFAULT '',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_shipments_order_number` (`order_number`),
    INDEX `idx_shipments_awb` (`awb_number`),
    INDEX `idx_shipments_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `customer_notes` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `customer_id` INT UNSIGNED NOT NULL,
    `author_id` INT UNSIGNED NULL,
    `author_name` VARCHAR(150) NOT NULL DEFAULT 'Admin',
    `note_text` TEXT NOT NULL,
    `is_important` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_cust_notes_customer` (`customer_id`),
    INDEX `idx_cust_notes_important` (`is_important`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `whatsapp_campaigns` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `title` VARCHAR(200) NOT NULL,
    `segment` VARCHAR(64) NOT NULL DEFAULT 'all',
    `message` TEXT NOT NULL,
    `recipients_count` INT NOT NULL DEFAULT 0,
    `status` VARCHAR(40) NOT NULL DEFAULT 'draft',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_wa_camp_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `media_files` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `file_key` VARCHAR(191) NOT NULL UNIQUE,
    `filename` VARCHAR(255) NOT NULL,
    `content_type` VARCHAR(120) NOT NULL,
    `size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
    `storage_backend` VARCHAR(64) NOT NULL DEFAULT 'local',
    `public_url` VARCHAR(500) NOT NULL,
    `uploaded_by` VARCHAR(120) NOT NULL DEFAULT 'admin',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_media_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_resets` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NULL,
    `email` VARCHAR(191) NOT NULL DEFAULT '',
    `phone` VARCHAR(32) NOT NULL DEFAULT '',
    `token` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME NOT NULL,
    `used_at` DATETIME NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_pw_resets_user` (`user_id`),
    INDEX `idx_pw_resets_email` (`email`),
    INDEX `idx_pw_resets_token` (`token`),
    INDEX `idx_pw_resets_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rate_limits` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `key_name` VARCHAR(191) NOT NULL,
    `hits` INT NOT NULL DEFAULT 1,
    `window_start` BIGINT NOT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_rate_limits_key` (`key_name`),
    INDEX `idx_rate_limits_window` (`window_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shipping_zone_rates` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `zone_code` VARCHAR(32) NOT NULL,
    `zone_name` VARCHAR(120) NOT NULL,
    `coverage` VARCHAR(255) NOT NULL DEFAULT '',
    `base_rate` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `per_unit_rate` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `free_threshold` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `sla` VARCHAR(64) NOT NULL DEFAULT '2-4 Days',
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_shipping_zone_rates_code` (`zone_code`),
    INDEX `idx_szr_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
