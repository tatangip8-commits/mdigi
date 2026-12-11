-- ============================================================================
-- mdigi.my.id — Safe Upgrade Migration Script ke v2.9.0 (MySQL 8.0+ / MariaDB 10.4+)
-- ============================================================================
-- AMAN untuk database produksi cPanel yang sudah berjalan:
-- - TIDAK menghapus data tenant, akun user, pesanan, transaksi, maupun lisensi White-Label.
-- - Mengubah mode langganan cloud menjadi Sukarela / Seikhlasnya (1 bulan / 30 hari).
-- - Biaya lisensi Beli Putus White-Label tetap dipertahankan.
-- - Menghapus tabel & relasi Program Affiliate yang sudah ditiadakan secara idempoten.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. PERBARUI TABEL `platform_settings` (Mode Sukarela 1 Bulan)
-- ----------------------------------------------------------------------------
SET @sql_ps_mode = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_settings' AND `COLUMN_NAME` = 'subscription_mode') = 0,
  "ALTER TABLE `platform_settings` ADD COLUMN `subscription_mode` ENUM('voluntary', 'fixed') NOT NULL DEFAULT 'voluntary' COMMENT 'Mode iuran langganan: voluntary (sukarela/seikhlasnya) atau fixed' AFTER `app_version`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_ps_mode; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_ps_days = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_settings' AND `COLUMN_NAME` = 'subscription_duration_days') = 0,
  "ALTER TABLE `platform_settings` ADD COLUMN `subscription_duration_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30 COMMENT 'Durasi perpanjangan sukarela (tetap 30 hari / 1 bulan)' AFTER `subscription_mode`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_ps_days; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE `platform_settings`
  MODIFY COLUMN `app_version` VARCHAR(32) NOT NULL DEFAULT 'v2.9.0',
  MODIFY COLUMN `price_monthly` INT UNSIGNED NOT NULL DEFAULT 0;

UPDATE `platform_settings`
SET `app_version` = 'v2.9.0',
    `subscription_mode` = 'voluntary',
    `subscription_duration_days` = 30,
    `price_monthly` = 0
WHERE `id` = 1;

-- ----------------------------------------------------------------------------
-- 2. PERBARUI TABEL `platform_orders` (Kolom is_voluntary, base_amount, unique_code)
-- ----------------------------------------------------------------------------
SET @sql_po_vol = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_orders' AND `COLUMN_NAME` = 'is_voluntary') = 0,
  "ALTER TABLE `platform_orders` ADD COLUMN `is_voluntary` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = Kontribusi sukarela perawatan web/server (1 bulan)' AFTER `license_qty`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_po_vol; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_po_base = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_orders' AND `COLUMN_NAME` = 'base_amount') = 0,
  "ALTER TABLE `platform_orders` ADD COLUMN `base_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER `is_voluntary`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_po_base; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_po_code = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_orders' AND `COLUMN_NAME` = 'unique_code') = 0,
  "ALTER TABLE `platform_orders` ADD COLUMN `unique_code` SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER `base_amount`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_po_code; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `platform_orders`
SET `base_amount` = `amount`
WHERE `base_amount` = 0 AND `amount` > 0;

UPDATE `platform_orders`
SET `is_voluntary` = IF(`order_type` = 'subscription', 1, 0);

-- Hapus kolom ref_code pada platform_orders bila masih ada
SET @sql_po_drop_ref = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'platform_orders' AND `COLUMN_NAME` = 'ref_code') > 0,
  'ALTER TABLE `platform_orders` DROP COLUMN `ref_code`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_po_drop_ref; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 3. PERBARUI TABEL `tenants` & BERSIHKAN RELASI AFFILIATE
-- ----------------------------------------------------------------------------
ALTER TABLE `tenants`
  MODIFY COLUMN `plan` VARCHAR(80) NOT NULL DEFAULT 'Kontribusi Sukarela (1 Bulan)',
  MODIFY COLUMN `price_monthly` INT UNSIGNED NOT NULL DEFAULT 0;

SET @sql_t_fk = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`TABLE_CONSTRAINTS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'tenants' AND `CONSTRAINT_NAME` = 'fk_tenants_affiliate') > 0,
  'ALTER TABLE `tenants` DROP FOREIGN KEY `fk_tenants_affiliate`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_t_fk; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_t_idx = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`STATISTICS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'tenants' AND `INDEX_NAME` = 'idx_tenants_referred_by') > 0,
  'ALTER TABLE `tenants` DROP INDEX `idx_tenants_referred_by`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_t_idx; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_t_col1 = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'tenants' AND `COLUMN_NAME` = 'referred_by') > 0,
  'ALTER TABLE `tenants` DROP COLUMN `referred_by`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_t_col1; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_t_col2 = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'tenants' AND `COLUMN_NAME` = 'referred_code') > 0,
  'ALTER TABLE `tenants` DROP COLUMN `referred_code`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_t_col2; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 4. BERSIHKAN RELASI AFFILIATE PADA `standalone_licenses` (LISENSI TETAP AMAN)
-- ----------------------------------------------------------------------------
SET @sql_wl_fk = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`TABLE_CONSTRAINTS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'standalone_licenses' AND `CONSTRAINT_NAME` = 'fk_wl_affiliate') > 0,
  'ALTER TABLE `standalone_licenses` DROP FOREIGN KEY `fk_wl_affiliate`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_wl_fk; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_wl_idx = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`STATISTICS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'standalone_licenses' AND `INDEX_NAME` = 'idx_wl_referred_by') > 0,
  'ALTER TABLE `standalone_licenses` DROP INDEX `idx_wl_referred_by`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_wl_idx; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_wl_col1 = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'standalone_licenses' AND `COLUMN_NAME` = 'referred_by') > 0,
  'ALTER TABLE `standalone_licenses` DROP COLUMN `referred_by`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_wl_col1; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_wl_col2 = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'standalone_licenses' AND `COLUMN_NAME` = 'referred_code') > 0,
  'ALTER TABLE `standalone_licenses` DROP COLUMN `referred_code`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_wl_col2; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql_wl_col3 = IF(
  (SELECT COUNT(*) FROM `INFORMATION_SCHEMA`.`COLUMNS`
   WHERE `TABLE_SCHEMA` = DATABASE() AND `TABLE_NAME` = 'standalone_licenses' AND `COLUMN_NAME` = 'affiliate_commission_recorded') > 0,
  'ALTER TABLE `standalone_licenses` DROP COLUMN `affiliate_commission_recorded`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_wl_col3; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 5. HAPUS TABEL PROGRAM AFFILIATE
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `affiliate_commissions`;
DROP TABLE IF EXISTS `affiliates`;
DROP TABLE IF EXISTS `affiliate_settings`;

-- ----------------------------------------------------------------------------
-- 6. CATATAN RILIS v2.9.0
-- ----------------------------------------------------------------------------
INSERT INTO `platform_releases` (
  `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json`, `is_published`
) VALUES (
  'rel-v2-9-0',
  'v2.9.0',
  '2026-12-11',
  'Program Pengabdian Masyarakat — Kontribusi Sukarela 1 Bulan',
  'Seluruh 28 aplikasi cloud mdigi.my.id kini dapat digunakan dengan kontribusi sukarela seikhlasnya setiap 1 bulan (30 hari) demi perawatan website & server. Biaya lisensi Beli Putus White-Label tetap.',
  JSON_ARRAY(
    'Langganan cloud 28 aplikasi berubah menjadi Kontribusi Sukarela / Seikhlasnya tiap 1 bulan (30 hari)',
    'Pesan pengabdian masyarakat untuk mendukung UMKM, sekolah, pesantren, klinik, tempat ibadah & komunitas',
    'Modul Stok Opname fisik, MikroTik REST API langsung, ICD-10 & SOAP Klinik, Rooming List & QR Koper Umroh, serta PPDB/PSB Online',
    'Penghapusan program affiliate dan penyederhanaan masa aktif menjadi 1 periode bulanan (30 hari)'
  ),
  JSON_ARRAY(
    'Optimalisasi pemesanan sukarela Rp 0 langsung aktivasi tanpa hambatan QRIS',
    'Pembaruan skema database MySQL agar lebih ringan tanpa tabel komisi affiliate'
  ),
  1
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `summary` = VALUES(`summary`),
  `new_features_json` = VALUES(`new_features_json`),
  `bug_fixes_json` = VALUES(`bug_fixes_json`);

SET FOREIGN_KEY_CHECKS = 1;
