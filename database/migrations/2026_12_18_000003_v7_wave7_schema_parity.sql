-- ══════════════════════════════════════════════════════════════════════════
-- Migration: 2026_12_18_000003_v7_wave7_schema_parity.sql
-- Description: Widen addresses.address_type ENUM to include office/shipping/billing
-- ══════════════════════════════════════════════════════════════════════════

ALTER TABLE `addresses`
    MODIFY COLUMN `address_type` ENUM('home', 'work', 'office', 'warehouse', 'shipping', 'billing') DEFAULT 'home';
