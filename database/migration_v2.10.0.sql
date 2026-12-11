-- ============================================================================
-- mdigi.my.id — Safe Upgrade Migration Script ke v2.10.0 (MySQL 8.0+ / MariaDB 10.4+)
-- ============================================================================
-- AMAN untuk database produksi cPanel yang sudah berjalan:
-- - TIDAK menghapus data tenant, akun user, pesanan, transaksi, maupun lisensi White-Label.
-- - Menambahkan modul aplikasi #29: `ziswaf` (mdigi ZISWAF & LAZ standar PSAK 109).
-- - Menambahkan nilai ENUM 'ziswaf' pada `tenants.app_type` & `standalone_licenses.app_type`.
-- - Membuat 8 tabel multi-tenant `ziswaf_*` secara idempoten (IF NOT EXISTS).
-- - Memperbarui `platform_settings` (app_version = v2.10.0, enabled_apps_json, app_buyout_prices_json).
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. TAMBAH NILAI ENUM 'ziswaf' PADA `tenants` & `standalone_licenses`
-- ----------------------------------------------------------------------------
ALTER TABLE `tenants`
  MODIFY COLUMN `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf'
  ) NOT NULL;

ALTER TABLE `standalone_licenses`
  MODIFY COLUMN `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf'
  ) NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. BUAT 8 TABEL MULTI-TENANT MODUL ZISWAF & LAZ (PSAK 109)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ziswaf_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `institution_type` VARCHAR(150) NULL,
  `sk_number` VARCHAR(150) NULL,
  `chairman_name` VARCHAR(150) NULL,
  `treasurer_name` VARCHAR(150) NULL,
  `gold_price_gram` BIGINT NOT NULL DEFAULT 1450000,
  `fitrah_nominal` BIGINT NOT NULL DEFAULT 45000,
  `amil_pct_zakat` DECIMAL(5,2) NOT NULL DEFAULT 12.50,
  `amil_pct_infaq` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `wa_footer` VARCHAR(255) NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_ziswaf_config_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_muzakki` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `npwz` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `muzakki_type` VARCHAR(60) NOT NULL DEFAULT 'Perorangan',
  `region` VARCHAR(120) NULL,
  `join_date` DATE NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_npwz` (`tenant_id`, `npwz`),
  KEY `idx_ziswaf_muzakki_region` (`tenant_id`, `region`),
  CONSTRAINT `fk_ziswaf_muzakki_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_mustahik` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `mustahik_no` VARCHAR(40) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `nik` VARCHAR(32) NULL,
  `region` VARCHAR(120) NULL,
  `asnaf` VARCHAR(40) NOT NULL DEFAULT 'Fakir',
  `dependents` INT NOT NULL DEFAULT 1,
  `monthly_income` BIGINT NOT NULL DEFAULT 0,
  `survey_status` VARCHAR(40) NOT NULL DEFAULT 'Terverifikasi',
  `survey_notes` TEXT NULL,
  `created_at` DATE NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_mst_no` (`tenant_id`, `mustahik_no`),
  KEY `idx_ziswaf_asnaf` (`tenant_id`, `asnaf`, `survey_status`),
  CONSTRAINT `fk_ziswaf_mustahik_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_collections` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `bsz_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `muzakki_id` VARCHAR(64) NULL,
  `muzakki_name` VARCHAR(150) NOT NULL,
  `muzakki_npwz` VARCHAR(50) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `fund_pool` VARCHAR(50) NOT NULL DEFAULT 'Dana Zakat',
  `sub_type` VARCHAR(100) NOT NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  `amil_share` BIGINT NOT NULL DEFAULT 0,
  `net_fund` BIGINT NOT NULL DEFAULT 0,
  `method` VARCHAR(60) NOT NULL DEFAULT 'QRIS Dinamis 0%',
  `program_note` VARCHAR(255) NULL,
  `collector` VARCHAR(120) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_bsz` (`tenant_id`, `bsz_no`),
  KEY `idx_ziswaf_col_date` (`tenant_id`, `trans_date`, `fund_pool`),
  CONSTRAINT `fk_ziswaf_collections_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_koin_boxes` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `box_code` VARCHAR(40) NOT NULL,
  `holder_name` VARCHAR(150) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `region` VARCHAR(120) NULL,
  `collector_name` VARCHAR(120) NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  `installed_date` DATE NULL,
  `total_collected` BIGINT NOT NULL DEFAULT 0,
  `last_pickup_date` DATE NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_box_code` (`tenant_id`, `box_code`),
  KEY `idx_ziswaf_box_status` (`tenant_id`, `status`, `region`),
  CONSTRAINT `fk_ziswaf_koin_boxes_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_koin_pickups` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(40) NOT NULL,
  `box_id` VARCHAR(64) NOT NULL,
  `box_code` VARCHAR(40) NOT NULL,
  `holder_name` VARCHAR(150) NOT NULL,
  `region` VARCHAR(120) NULL,
  `collector_name` VARCHAR(120) NULL,
  `pickup_date` DATE NOT NULL,
  `period_month` CHAR(7) NOT NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_knp` (`tenant_id`, `receipt_no`),
  KEY `idx_ziswaf_knp_period` (`tenant_id`, `period_month`, `box_id`),
  CONSTRAINT `fk_ziswaf_koin_pickups_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_distributions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `bast_no` VARCHAR(40) NOT NULL,
  `dist_date` DATE NOT NULL,
  `fund_pool` VARCHAR(50) NOT NULL DEFAULT 'Dana Zakat',
  `pillar` VARCHAR(80) NOT NULL,
  `dist_type` VARCHAR(60) NOT NULL DEFAULT 'Konsumtif',
  `asnaf` VARCHAR(40) NOT NULL DEFAULT 'Fakir',
  `mustahik_id` VARCHAR(64) NULL,
  `recipient_name` VARCHAR(150) NOT NULL,
  `beneficiaries_count` INT NOT NULL DEFAULT 1,
  `amount` BIGINT NOT NULL DEFAULT 0,
  `program_name` VARCHAR(180) NOT NULL,
  `officer_name` VARCHAR(120) NULL,
  `notes` TEXT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_bast` (`tenant_id`, `bast_no`),
  KEY `idx_ziswaf_dist_date` (`tenant_id`, `dist_date`, `pillar`),
  CONSTRAINT `fk_ziswaf_distributions_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_wakaf` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `cert_no` VARCHAR(40) NOT NULL,
  `wakaf_date` DATE NOT NULL,
  `wakif_name` VARCHAR(150) NOT NULL,
  `wakif_phone` VARCHAR(30) NULL,
  `wakaf_type` VARCHAR(100) NOT NULL,
  `nazhir_name` VARCHAR(150) NOT NULL,
  `asset_desc` VARCHAR(255) NOT NULL,
  `nominal_value` BIGINT NOT NULL DEFAULT 0,
  `annual_yield` BIGINT NOT NULL DEFAULT 0,
  `mauquf_alaih` VARCHAR(255) NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'Aktif Produktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ziswaf_cert` (`tenant_id`, `cert_no`),
  KEY `idx_ziswaf_wakaf_type` (`tenant_id`, `wakaf_type`, `status`),
  CONSTRAINT `fk_ziswaf_wakaf_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. PERBARUI `platform_settings` & AKTIFKAN MODUL `ziswaf`
-- ----------------------------------------------------------------------------
ALTER TABLE `platform_settings`
  MODIFY COLUMN `app_version` VARCHAR(32) NOT NULL DEFAULT 'v2.10.0';

UPDATE `platform_settings`
SET `app_version` = 'v2.10.0',
    `enabled_apps_json` = JSON_SET(COALESCE(`enabled_apps_json`, JSON_OBJECT()), '$.ziswaf', TRUE),
    `app_buyout_prices_json` = JSON_SET(COALESCE(`app_buyout_prices_json`, JSON_OBJECT()), '$.ziswaf', 199000)
WHERE `id` = 1;

-- ----------------------------------------------------------------------------
-- 4. CATATAN RILIS v2.10.0
-- ----------------------------------------------------------------------------
INSERT INTO `platform_releases` (
  `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json`, `is_published`
) VALUES (
  'rel-v2-10-0',
  'v2.10.0',
  '2026-12-12',
  'Aplikasi Baru #29: mdigi ZISWAF & LAZ (Standar PSAK 109)',
  'Hadir sistem manajemen Zakat, Infaq, Shadaqah & Wakaf ala SIMBA BAZNAS, LAZISNU & LAZISMU lengkap pemisahan dana PSAK 109, Bukti Setor Zakat (BSZ), Gerakan Koin Infaq UPZIS, 8 Asnaf Mustahik, 5 Pilar Penyaluran & Kalkulator Zakat.',
  JSON_ARRAY(
    'Akuntansi Pemisahan Dana PSAK 109 otomatis (Dana Zakat, Infaq/Sedekah, Wakaf, DSKL & Hak Amil maks 12,5% Zakat / 20% Infaq)',
    'Penghimpunan QRIS Dinamis 0% + cetak Bukti Setor Zakat (BSZ) pengurang PPh A5/58mm & kirim WA Muzakki',
    'Modul Gerakan Kotak Infaq / KOIN UPZIS per ranting/kolektor dengan rekap penarikan bulanan',
    'Database Mustahik 8 Asnaf + Survei Kelayakan, 5 Pilar Penyaluran + BAST A4, Register Wakaf + Sertifikat A4 & Portal Kalkulator Zakat'
  ),
  JSON_ARRAY(
    'Pembaruan skema MySQL multi-tenant & standalone dengan 8 tabel modul ZISWAF',
    'Penyelarasan tombol mobile ergonomis dan tombol Fitur Aplikasi di katalog utama'
  ),
  1
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `summary` = VALUES(`summary`),
  `new_features_json` = VALUES(`new_features_json`),
  `bug_fixes_json` = VALUES(`bug_fixes_json`);

SET FOREIGN_KEY_CHECKS = 1;
