-- ============================================================================
-- mdigi.my.id — Skrip Migrasi Aman ke v2.8.0 (MySQL 8.0+ / MariaDB 10.4+)
-- Gunakan file ini JIKA database cPanel Anda SUDAH berisi data lama,
-- sehingga seluruh data pelanggan, transaksi & lisensi tetap AMAN tanpa terhapus.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Tambah kolom baru pada platform_settings secara idempoten (hanya jika tabel sudah ada)
SET @db := DATABASE();

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings') = 1
  AND (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings' AND COLUMN_NAME = 'theme_color') = 0,
  'ALTER TABLE `platform_settings` ADD COLUMN `theme_color` VARCHAR(20) NOT NULL DEFAULT ''#ea580c'' AFTER `owner_qris_static`',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings') = 1
  AND (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings' AND COLUMN_NAME = 'app_version') = 0,
  'ALTER TABLE `platform_settings` ADD COLUMN `app_version` VARCHAR(32) NOT NULL DEFAULT ''v2.8.0'' AFTER `theme_color`',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings') = 1
  AND (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings' AND COLUMN_NAME = 'release_notes_json') = 0,
  'ALTER TABLE `platform_settings` ADD COLUMN `release_notes_json` JSON NULL AFTER `faqs_json`',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Pastikan seluruh 28 modul tersedia pada ENUM app_type (hanya jika tabel sudah ada)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenants') = 1,
  'ALTER TABLE `tenants` MODIFY COLUMN `app_type` ENUM(''sekolah'',''percetakan'',''toko'',''laundry'',''apotek'',''klinik'',''bengkel'',''bimbel'',''pesantren'',''paud'',''cucimobil'',''barbershop'',''servishp'',''rental'',''tokoonline'',''undangan'',''hris'',''eoffice'',''caferesto'',''kost'',''rtrwnet'',''olahraga'',''koperasi'',''gym'',''warga'',''petshop'',''umroh'',''gereja'') NOT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'affiliate_commissions') = 1,
  'ALTER TABLE `affiliate_commissions` MODIFY COLUMN `app_type` ENUM(''sekolah'',''percetakan'',''toko'',''laundry'',''apotek'',''klinik'',''bengkel'',''bimbel'',''pesantren'',''paud'',''cucimobil'',''barbershop'',''servishp'',''rental'',''tokoonline'',''undangan'',''hris'',''eoffice'',''caferesto'',''kost'',''rtrwnet'',''olahraga'',''koperasi'',''gym'',''warga'',''petshop'',''umroh'',''gereja'') NOT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'standalone_licenses') = 1,
  'ALTER TABLE `standalone_licenses` MODIFY COLUMN `app_type` ENUM(''sekolah'',''percetakan'',''toko'',''laundry'',''apotek'',''klinik'',''bengkel'',''bimbel'',''pesantren'',''paud'',''cucimobil'',''barbershop'',''servishp'',''rental'',''tokoonline'',''undangan'',''hris'',''eoffice'',''caferesto'',''kost'',''rtrwnet'',''olahraga'',''koperasi'',''gym'',''warga'',''petshop'',''umroh'',''gereja'') NOT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Tabel 7 Fitur Pro Lintas 28 Aplikasi
CREATE TABLE IF NOT EXISTS `tenant_cashier_shifts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `cashier_name` VARCHAR(150) NOT NULL,
  `actor_role` VARCHAR(40) NOT NULL DEFAULT 'kasir',
  `opened_at` DATETIME NOT NULL,
  `closed_at` DATETIME NULL,
  `opening_cash` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cash_in` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cash_out` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `non_cash_in` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `expected_cash` BIGINT NOT NULL DEFAULT 0,
  `actual_cash` BIGINT NULL,
  `variance` BIGINT NOT NULL DEFAULT 0,
  `status` ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  `notes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_shifts_tenant_status` (`tenant_id`, `status`, `opened_at`),
  CONSTRAINT `fk_shifts_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_printer_settings` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `paper_width` ENUM('58mm', '80mm') NOT NULL DEFAULT '58mm',
  `device_name` VARCHAR(120) NULL,
  `auto_cut` TINYINT(1) NOT NULL DEFAULT 1,
  `open_drawer` TINYINT(1) NOT NULL DEFAULT 0,
  `header_note` VARCHAR(255) NULL,
  `footer_note` VARCHAR(255) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_printer_settings_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_debts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `kind` ENUM('piutang', 'hutang') NOT NULL DEFAULT 'piutang',
  `party_name` VARCHAR(160) NOT NULL,
  `party_wa` VARCHAR(30) NULL,
  `description` VARCHAR(255) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `due_date` DATE NULL,
  `status` ENUM('belum', 'sebagian', 'lunas') NOT NULL DEFAULT 'belum',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_debts_tenant_kind` (`tenant_id`, `kind`, `status`),
  KEY `idx_debts_due` (`tenant_id`, `due_date`),
  CONSTRAINT `fk_debts_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_debt_payments` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `debt_id` VARCHAR(64) NOT NULL,
  `pay_date` DATE NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `note` VARCHAR(255) NULL,
  `sync_cashflow` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_debt_pay_debt` (`tenant_id`, `debt_id`, `pay_date`),
  CONSTRAINT `fk_debt_pay_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_debt_pay_debt`
    FOREIGN KEY (`debt_id`) REFERENCES `tenant_debts` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_audit_logs` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `actor_name` VARCHAR(150) NOT NULL,
  `actor_role` VARCHAR(40) NOT NULL DEFAULT 'admin',
  `action` VARCHAR(80) NOT NULL,
  `summary` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_tenant_time` (`tenant_id`, `created_at`),
  CONSTRAINT `fk_audit_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_loyalty_settings` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `spend_per_point_rp` INT UNSIGNED NOT NULL DEFAULT 10000,
  `point_value_rp` INT UNSIGNED NOT NULL DEFAULT 500,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_loyalty_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_loyalty_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `member_code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `points` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `last_tx_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_loyalty_member_code` (`tenant_id`, `member_code`),
  KEY `idx_loyalty_member_wa` (`tenant_id`, `phone_wa`),
  CONSTRAINT `fk_loyalty_members_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_loyalty_vouchers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `discount_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
  `discount_value` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `min_spend` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `max_uses` INT UNSIGNED NOT NULL DEFAULT 100,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `valid_until` DATE NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_loyalty_voucher_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_loyalty_vouchers_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabel Catatan Rilis Bulanan & Request Aplikasi Custom
CREATE TABLE IF NOT EXISTS `platform_releases` (
  `id` VARCHAR(64) NOT NULL,
  `version` VARCHAR(32) NOT NULL,
  `release_date` DATE NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `summary` TEXT NULL,
  `new_features_json` JSON NULL,
  `bug_fixes_json` JSON NULL,
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_release_ver` (`version`),
  KEY `idx_platform_release_date` (`release_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_custom_app_requests` (
  `id` VARCHAR(64) NOT NULL,
  `requester_name` VARCHAR(160) NOT NULL,
  `app_idea` VARCHAR(200) NOT NULL,
  `plan_pref` VARCHAR(80) NOT NULL DEFAULT 'Konsultasi Dulu',
  `features` TEXT NOT NULL,
  `requester_wa` VARCHAR(30) NULL,
  `status` ENUM('baru', 'dihubungi', 'diproses', 'selesai') NOT NULL DEFAULT 'baru',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_custom_req_status` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_code` VARCHAR(40) NOT NULL,
  `order_type` ENUM('subscription', 'buyout') NOT NULL DEFAULT 'subscription',
  `app_type` VARCHAR(40) NOT NULL,
  `plan_period` VARCHAR(40) NOT NULL DEFAULT 'monthly',
  `license_qty` INT UNSIGNED NOT NULL DEFAULT 1,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `business_name` VARCHAR(180) NOT NULL,
  `target_domain` VARCHAR(180) NULL,
  `customer_name` VARCHAR(160) NULL,
  `customer_wa` VARCHAR(30) NOT NULL,
  `ref_code` VARCHAR(40) NULL,
  `note` TEXT NULL,
  `payment_method` VARCHAR(40) NOT NULL DEFAULT 'wa_manual',
  `status` ENUM('baru', 'menunggu_bayar', 'lunas', 'aktif', 'batal') NOT NULL DEFAULT 'baru',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_order_code` (`order_code`),
  KEY `idx_platform_orders_status` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_state_blobs` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `payload_json` LONGTEXT NOT NULL,
  `version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_state_blobs` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  `version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `api_rate_limits` (
  `rate_key` VARCHAR(128) NOT NULL,
  `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `window_start` DATETIME NOT NULL,
  PRIMARY KEY (`rate_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Sinkronisasi Versi, Warna Tema, Nomor WA Admin & Data Rilis v2.8.0
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'platform_settings') = 1,
  'UPDATE `platform_settings` SET `owner_wa` = ''6285946000019'', `theme_color` = ''#ea580c'', `app_version` = ''v2.8.0'' WHERE `id` = 1',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

INSERT INTO `platform_releases` (
  `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json`, `is_published`
) VALUES (
  'rel-v2-8-0',
  'v2.8.0',
  '2026-12-01',
  '7 Fitur Pro Lintas 28 Aplikasi & Tampilan Konversi Baru',
  'Pembaruan bulanan gratis khusus member langganan aktif untuk seluruh 28 aplikasi mdigi.my.id.',
  JSON_ARRAY(
    'Cetak langsung ke Printer Thermal Bluetooth ESC/POS 58mm & 80mm tanpa aplikasi tambahan',
    'Shift Kasir & Rekonsiliasi Laci Harian otomatis dengan deteksi selisih kas',
    'Ekspor Excel (.xls)/CSV universal & Impor massal data dari Excel/CSV',
    'Scanner Barcode & QR via kamera HP dan scanner USB/Bluetooth',
    'Buku Hutang & Piutang terpusat lengkap pengingat WA & sinkron BKU',
    'Audit Trail aktivitas staf otomatis & Poin Loyalitas Member + Kode Voucher',
    'Bagian Request Aplikasi Custom di landing page & palet warna konversi tinggi'
  ),
  JSON_ARRAY(
    'Perbaikan verifikasi domain & meta SEO untuk 28 aplikasi',
    'Optimalisasi kontras mode gelap (WCAG AA) pada seluruh tabel & tombol aksi',
    'Pembersihan tombol melayang agar isi halaman web terbaca utuh di layar HP'
  ),
  1
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `summary` = VALUES(`summary`),
  `new_features_json` = VALUES(`new_features_json`),
  `bug_fixes_json` = VALUES(`bug_fixes_json`);

SET FOREIGN_KEY_CHECKS = 1;
