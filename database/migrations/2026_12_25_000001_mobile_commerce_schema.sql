-- ══════════════════════════════════════════════════════════════════════════
-- Migration: 2026_12_25_000001_mobile_commerce_schema.sql
-- Description: Additive mobile app schema for Android & iOS native clients.
--              Tables: mobile_devices, mobile_sessions, mobile_config,
--              notification_preferences, user_notification_inbox,
--              referral_ledger, loyalty_ledger.
-- Safety: Strictly CREATE TABLE IF NOT EXISTS. Zero destructive operations.
--         Zero demo seed rows. Requires explicit approval before production run.
-- Rollback (manual, reversible):
--   DROP TABLE IF EXISTS loyalty_ledger, referral_ledger,
--     user_notification_inbox, notification_preferences,
--     mobile_config, mobile_sessions, mobile_devices;
-- ══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS `mobile_devices` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NULL,
    `device_id` VARCHAR(128) NOT NULL,
    `platform` VARCHAR(20) NOT NULL,
    `push_token` VARCHAR(512) NOT NULL,
    `app_version` VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    `marketing_consent` TINYINT(1) NOT NULL DEFAULT 1,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `last_seen_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_mobile_devices_device_platform` (`device_id`, `platform`),
    INDEX `idx_mobile_devices_user` (`user_id`),
    INDEX `idx_mobile_devices_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mobile_sessions` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NOT NULL,
    `user_type` VARCHAR(24) NOT NULL DEFAULT 'customer',
    `device_id` VARCHAR(128) NOT NULL DEFAULT '',
    `refresh_token_hash` VARCHAR(128) NOT NULL,
    `expires_at` DATETIME NOT NULL,
    `revoked_at` DATETIME NULL,
    `rotated_from_id` BIGINT UNSIGNED NULL,
    `ip_address` VARCHAR(64) NOT NULL DEFAULT '',
    `user_agent` VARCHAR(255) NOT NULL DEFAULT '',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_mobile_sessions_token_hash` (`refresh_token_hash`),
    INDEX `idx_mobile_sessions_user` (`user_id`, `user_type`),
    INDEX `idx_mobile_sessions_expires` (`expires_at`),
    INDEX `idx_mobile_sessions_revoked` (`revoked_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mobile_config` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `platform` VARCHAR(20) NOT NULL DEFAULT 'all',
    `config_status` VARCHAR(20) NOT NULL DEFAULT 'draft',
    `min_version` VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    `recommended_version` VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    `maintenance_mode` TINYINT(1) NOT NULL DEFAULT 0,
    `maintenance_message` TEXT NULL,
    `primary_color` VARCHAR(16) NOT NULL DEFAULT '#8A681F',
    `accent_color` VARCHAR(16) NOT NULL DEFAULT '#D4AF37',
    `feature_flags_json` TEXT NULL,
    `home_layout_json` TEXT NULL,
    `updated_by` INT UNSIGNED NULL,
    `published_at` DATETIME NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_mobile_config_platform_status` (`platform`, `config_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notification_preferences` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NOT NULL,
    `orders_enabled` TINYINT(1) NOT NULL DEFAULT 1,
    `offers_enabled` TINYINT(1) NOT NULL DEFAULT 1,
    `whatsapp_enabled` TINYINT(1) NOT NULL DEFAULT 1,
    `email_enabled` TINYINT(1) NOT NULL DEFAULT 1,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_notif_prefs_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_notification_inbox` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `body` TEXT NOT NULL,
    `category` VARCHAR(40) NOT NULL DEFAULT 'general',
    `deep_link` VARCHAR(255) NULL,
    `is_read` TINYINT(1) NOT NULL DEFAULT 0,
    `read_at` DATETIME NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_user_notif_user_read` (`user_id`, `is_read`),
    INDEX `idx_user_notif_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `referral_ledger` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `referrer_user_id` INT UNSIGNED NOT NULL,
    `referred_user_id` INT UNSIGNED NULL,
    `order_number` VARCHAR(64) NULL,
    `event_type` VARCHAR(32) NOT NULL,
    `amount_paise` BIGINT NOT NULL DEFAULT 0,
    `status` VARCHAR(24) NOT NULL DEFAULT 'pending',
    `notes` VARCHAR(255) NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_referral_referrer` (`referrer_user_id`),
    INDEX `idx_referral_order` (`order_number`),
    INDEX `idx_referral_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `loyalty_ledger` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT UNSIGNED NOT NULL,
    `order_number` VARCHAR(64) NULL,
    `coins_delta` INT NOT NULL,
    `balance_after` INT NOT NULL,
    `reason` VARCHAR(160) NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_loyalty_user` (`user_id`),
    INDEX `idx_loyalty_order` (`order_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
