-- ============================================================================
-- APLIKASI STANDALONE WHITE-LABEL — DATABASE SCHEMA (MySQL 8.0+ / MariaDB 10.4+)
-- Single-Tenant Mandiri (Tanpa Tabel Multi-Tenant, SuperAdmin, maupun Affiliate)
-- Siap di-import langsung melalui phpMyAdmin di Hosting cPanel atau MySQL CLI
-- Charset: utf8mb4_unicode_ci | Engine: InnoDB
-- ============================================================================
-- CATATAN PENTING:
-- 1. File ini memuat tabel INTI Standalone + 7 Fitur Pro + seluruh tabel 36 modul vertikal
--    sebagai template referensi master (v2.13.0).
-- 2. Saat SuperAdmin mengekspor paket ZIP untuk pembeli, ZIP tersebut sudah
--    otomatis menyertakan file `database-standalone-<aplikasi>.sql` yang
--    HANYA berisi tabel inti + tabel 1 modul aplikasi yang dibeli beserta
--    akun login default PBKDF2-SHA256 khusus untuk domain pembeli.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================================
-- 1. TABEL INTI APLIKASI STANDALONE (WAJIB DI-IMPORT UNTUK SEMUA PAKET)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `app_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost', 'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'
  ) NOT NULL DEFAULT 'toko',
  `brand_name` VARCHAR(180) NOT NULL DEFAULT 'Aplikasi Bisnis Mandiri',
  `domain` VARCHAR(180) NOT NULL DEFAULT 'app.domainanda.com',
  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#ea580c',
  `app_version` VARCHAR(32) NOT NULL DEFAULT 'v2.13.0',
  `white_label` TINYINT(1) NOT NULL DEFAULT 1,
  `address` TEXT NULL,
  `admin_wa` VARCHAR(30) NULL,
  `support_wa` VARCHAR(30) NULL,
  `bank_account` VARCHAR(255) NULL,
  `logo_url` MEDIUMTEXT NULL,
  `qris_static` TEXT NULL,
  `operating_hours` VARCHAR(120) NULL,
  `public_bio` TEXT NULL,
  `public_page_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `footer_note` VARCHAR(255) NULL,
  `role_permissions_json` JSON NULL,
  `auth_initialized` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_license_state` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `license_id` VARCHAR(60) NOT NULL,
  `key_format` ENUM('alphanumeric', 'uuid') NOT NULL DEFAULT 'alphanumeric',
  `serial_key` VARCHAR(80) NOT NULL COMMENT 'Kode Lisensi UUID v4 atau AlphaNumeric (MDG-APP-XXXX-XXXX-XXXX)',
  `license_key` TEXT NULL COMMENT 'Token kriptografi ECDSA P-256 (MDIGI1.<payload>.<sig>)',
  `public_jwk_json` JSON NULL COMMENT 'Kunci publik verifikasi ECDSA P-256 (tanpa private key)',
  `bound_domain` VARCHAR(180) NOT NULL,
  `allow_localhost` TINYINT(1) NOT NULL DEFAULT 1,
  `app_type` VARCHAR(40) NOT NULL,
  `license_tier` ENUM('lifetime', 'timed', 'annual') NOT NULL DEFAULT 'lifetime',
  `duration_days` INT UNSIGNED NULL,
  `expires_at` DATE NULL,
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('active', 'pending', 'revoked') NOT NULL DEFAULT 'pending',
  `activated_at` DATETIME NULL,
  `last_verified_at` DATETIME NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_app_license_id` (`license_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `username` VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'PBKDF2-SHA256 (100.000 iterasi)',
  `password_salt` VARCHAR(128) NOT NULL,
  `role` VARCHAR(40) NOT NULL DEFAULT 'owner',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_app_users_username` (`username`),
  KEY `idx_app_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_sessions` (
  `id` VARCHAR(128) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_app_sessions_token` (`token_hash`),
  KEY `idx_app_sessions_user` (`user_id`),
  KEY `idx_app_sessions_exp` (`expires_at`),
  CONSTRAINT `fk_app_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `app_users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_cashflows` (
  `id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `type` ENUM('in', 'out') NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `ref_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_app_cf_date` (`tx_date`),
  KEY `idx_app_cf_type` (`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_push_subscriptions` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `role` VARCHAR(40) NULL,
  `endpoint` VARCHAR(512) NOT NULL,
  `p256dh` VARCHAR(255) NOT NULL,
  `auth_key` VARCHAR(128) NOT NULL,
  `user_agent` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_app_push_endpoint` (`endpoint`(255)),
  KEY `idx_app_push_user` (`user_id`),
  KEY `idx_app_push_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 2. MODUL 1: SEKOLAH (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `sekolah_students` (
  `id` VARCHAR(64) NOT NULL,
  `nis` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `kelas` VARCHAR(40) NOT NULL,
  `wali` VARCHAR(150) NULL,
  `wa` VARCHAR(30) NULL,
  `spp_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sekolah_nis` (`nis`),
  KEY `idx_st_sekolah_kelas` (`kelas`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_bills` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `kind` ENUM('rutin', 'bebas') NOT NULL DEFAULT 'rutin',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  `paid_at` DATE NULL,
  `method` VARCHAR(40) NULL,
  `receipt_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_sekolah_bills_stu` (`student_id`),
  CONSTRAINT `fk_st_sekolah_bills_stu` FOREIGN KEY (`student_id`) REFERENCES `sekolah_students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_savings` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `type` ENUM('setor', 'tarik') NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_sekolah_sav_stu` FOREIGN KEY (`student_id`) REFERENCES `sekolah_students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_teachers` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `role_title` VARCHAR(150) NOT NULL,
  `gaji_pokok` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `tunjangan` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `honor_per_jam` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `jam_mengajar` INT UNSIGNED NOT NULL DEFAULT 0,
  `potongan` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `last_paid_month` VARCHAR(10) NULL,
  `last_slip_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 3. MODUL 2: PERCETAKAN (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `percetakan_materials` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `mode` ENUM('area', 'sheet') NOT NULL DEFAULT 'area',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'm²',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `percetakan_finishings` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `percetakan_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(60) NOT NULL,
  `order_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `material_name` VARCHAR(180) NOT NULL,
  `mode` ENUM('area', 'sheet') NOT NULL DEFAULT 'area',
  `length_m` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `width_m` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `qty` INT UNSIGNED NOT NULL DEFAULT 1,
  `unit_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `finishing_notes` VARCHAR(255) NULL,
  `finishing_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `status` ENUM('Antrean Desain', 'Proses Cetak', 'Siap Diambil', 'Selesai') NOT NULL DEFAULT 'Antrean Desain',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_percetakan_no` (`order_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 4. MODUL 3: TOKO / KASIR POS (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `toko_products` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_toko_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `toko_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(60) NOT NULL,
  `tx_date` DATE NOT NULL,
  `tx_time` VARCHAR(10) NOT NULL,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT NOT NULL DEFAULT 0,
  `cash_received` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `change_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_toko_receipt` (`receipt_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `toko_transaction_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `transaction_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NULL,
  `sku` VARCHAR(60) NOT NULL,
  `product_name` VARCHAR(180) NOT NULL,
  `qty` INT UNSIGNED NOT NULL DEFAULT 1,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_toko_items_tx` FOREIGN KEY (`transaction_id`) REFERENCES `toko_transactions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_st_toko_items_prd` FOREIGN KEY (`product_id`) REFERENCES `toko_products` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. MODUL 4: LAUNDRY (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `laundry_services` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `est_label` VARCHAR(50) NOT NULL DEFAULT '2 Hari',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `laundry_parfums` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_laundry_parfum` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `laundry_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(60) NOT NULL,
  `order_date` DATE NOT NULL,
  `est_date` DATE NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `parfum` VARCHAR(100) NULL,
  `notes` TEXT NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `status` ENUM('Antrean Cuci', 'Proses Cuci', 'Setrika & Packing', 'Siap Diambil', 'Selesai / Diambil') NOT NULL DEFAULT 'Antrean Cuci',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_laundry_no` (`order_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `laundry_order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` VARCHAR(64) NOT NULL,
  `service_id` VARCHAR(64) NULL,
  `service_name` VARCHAR(180) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `qty` DECIMAL(8,2) NOT NULL DEFAULT 1.00,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_laundry_items_ord` FOREIGN KEY (`order_id`) REFERENCES `laundry_orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_st_laundry_items_srv` FOREIGN KEY (`service_id`) REFERENCES `laundry_services` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 6. MODUL 5: APOTEK (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `apotek_medicines` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Obat Bebas',
  `unit` VARCHAR(30) NOT NULL DEFAULT 'strip',
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `batch_no` VARCHAR(60) NULL,
  `exp_date` DATE NULL,
  `default_dosage` VARCHAR(180) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_apotek_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `apotek_sales` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(60) NOT NULL,
  `sale_date` DATE NOT NULL,
  `tx_mode` ENUM('otc', 'resep') NOT NULL DEFAULT 'otc',
  `patient_name` VARCHAR(150) NULL,
  `patient_wa` VARCHAR(30) NULL,
  `doctor_name` VARCHAR(150) NULL,
  `recipe_no` VARCHAR(60) NULL,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `embalase` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `cash_received` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_apotek_receipt` (`receipt_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `apotek_sale_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sale_id` VARCHAR(64) NOT NULL,
  `medicine_id` VARCHAR(64) NULL,
  `medicine_name` VARCHAR(180) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'strip',
  `qty` INT UNSIGNED NOT NULL DEFAULT 1,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `dosage` VARCHAR(180) NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_apotek_items_sale` FOREIGN KEY (`sale_id`) REFERENCES `apotek_sales` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_st_apotek_items_med` FOREIGN KEY (`medicine_id`) REFERENCES `apotek_medicines` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 7. MODUL 6: KLINIK & BIDAN (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `klinik_patients` (
  `id` VARCHAR(64) NOT NULL,
  `rm_no` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `age` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `gender` ENUM('L', 'P') NOT NULL DEFAULT 'P',
  `wa` VARCHAR(30) NULL,
  `allergy` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_klinik_rm` (`rm_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `klinik_services` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Poli Umum / Dokter',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `klinik_visits` (
  `id` VARCHAR(64) NOT NULL,
  `patient_id` VARCHAR(64) NULL,
  `queue_no` VARCHAR(40) NOT NULL,
  `visit_date` DATE NOT NULL,
  `poli` VARCHAR(80) NOT NULL,
  `practitioner` VARCHAR(150) NULL,
  `complaint` TEXT NULL,
  `bp` VARCHAR(30) NULL,
  `temp` VARCHAR(20) NULL,
  `weight` VARCHAR(20) NULL,
  `diagnosis` TEXT NULL,
  `prescription_notes` TEXT NULL,
  `next_control` DATE NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_status` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  `payment_method` VARCHAR(40) NULL,
  `status` ENUM('Menunggu', 'Diperiksa', 'Menunggu Bayar', 'Selesai') NOT NULL DEFAULT 'Menunggu',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_klinik_queue` (`queue_no`),
  CONSTRAINT `fk_st_klinik_visit_pat` FOREIGN KEY (`patient_id`) REFERENCES `klinik_patients` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 8. MODUL 7: BENGKEL (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `bengkel_services` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bengkel_parts` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bengkel_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bengkel_orders` (
  `id` VARCHAR(64) NOT NULL,
  `wo_no` VARCHAR(40) NOT NULL,
  `order_date` DATE NOT NULL,
  `plate_no` VARCHAR(30) NOT NULL,
  `vehicle_model` VARCHAR(120) NOT NULL,
  `odometer` VARCHAR(30) NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `mechanic` VARCHAR(100) NULL,
  `warranty` VARCHAR(40) NULL,
  `complaint` TEXT NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `status` ENUM('Antrean', 'Pengecekan', 'Dikerjakan', 'Siap Diambil', 'Selesai / Diambil') NOT NULL DEFAULT 'Antrean',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bengkel_wo` (`wo_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 9. MODUL 8: BIMBEL & KURSUS (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `bimbel_packages` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `program` VARCHAR(100) NOT NULL,
  `sessions` INT UNSIGNED NOT NULL DEFAULT 8,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_students` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `level` VARCHAR(80) NOT NULL,
  `program` VARCHAR(100) NOT NULL,
  `package_name` VARCHAR(180) NULL,
  `quota_total` INT UNSIGNED NOT NULL DEFAULT 0,
  `quota_remaining` INT UNSIGNED NOT NULL DEFAULT 0,
  `parent_name` VARCHAR(150) NULL,
  `parent_wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_tutors` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `subject` VARCHAR(150) NOT NULL,
  `rate_per_session` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_sessions` (
  `id` VARCHAR(64) NOT NULL,
  `session_date` DATE NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `tutor_id` VARCHAR(64) NULL,
  `tutor_name` VARCHAR(150) NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'Hadir',
  `topic` VARCHAR(255) NULL,
  `quota_after` INT UNSIGNED NOT NULL DEFAULT 0,
  `tutor_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_to_tutor` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_bimbel_ses_stu` FOREIGN KEY (`student_id`) REFERENCES `bimbel_students` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_st_bimbel_ses_tut` FOREIGN KEY (`tutor_id`) REFERENCES `bimbel_tutors` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_payments` (
  `id` VARCHAR(64) NOT NULL,
  `pay_date` DATE NOT NULL,
  `receipt_no` VARCHAR(60) NOT NULL,
  `student_id` VARCHAR(64) NULL,
  `student_name` VARCHAR(150) NOT NULL,
  `parent_wa` VARCHAR(30) NULL,
  `package_name` VARCHAR(180) NOT NULL,
  `sessions` INT UNSIGNED NOT NULL DEFAULT 0,
  `quota_after` INT UNSIGNED NOT NULL DEFAULT 0,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Transfer',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bimbel_pay` (`receipt_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_tutor_payouts` (
  `id` VARCHAR(64) NOT NULL,
  `slip_no` VARCHAR(60) NOT NULL,
  `payout_date` DATE NOT NULL,
  `tutor_id` VARCHAR(64) NULL,
  `tutor_name` VARCHAR(150) NOT NULL,
  `tutor_wa` VARCHAR(30) NULL,
  `subject` VARCHAR(150) NULL,
  `session_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bimbel_payout` (`slip_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 10. MODUL 9: PESANTREN & TAHFIDZ (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pesantren_santri` (
  `id` VARCHAR(64) NOT NULL,
  `nis` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `kamar` VARCHAR(100) NULL,
  `halaqah` VARCHAR(120) NULL,
  `current_juz` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `wali` VARCHAR(150) NULL,
  `wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pesantren_nis` (`nis`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_bills` (
  `id` VARCHAR(64) NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `kind` VARCHAR(80) NOT NULL DEFAULT 'Syahriah Bulanan',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  `paid_at` DATE NULL,
  `method` VARCHAR(40) NULL,
  `receipt_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_pesantren_bill_snt` FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_tahfidz` (
  `id` VARCHAR(64) NOT NULL,
  `log_date` DATE NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `type` VARCHAR(40) NOT NULL DEFAULT 'Ziyadah',
  `juz` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `surah` VARCHAR(180) NOT NULL,
  `grade` VARCHAR(60) NULL,
  `ustadz` VARCHAR(150) NULL,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_pesantren_thf_snt` FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_wallet_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `type` ENUM('topup', 'spend') NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_pesantren_wtx_snt` FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_permits` (
  `id` VARCHAR(64) NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `picker` VARCHAR(150) NOT NULL,
  `date_out` DATE NOT NULL,
  `date_return` DATE NULL,
  `status` ENUM('Di Luar Pondok', 'Sudah Kembali') NOT NULL DEFAULT 'Di Luar Pondok',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_pesantren_prm_snt` FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 11. MODUL 10: PAUD & DAYCARE (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `paud_children` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `group_name` VARCHAR(80) NOT NULL,
  `age_label` VARCHAR(40) NULL,
  `parent_name` VARCHAR(150) NULL,
  `parent_wa` VARCHAR(30) NULL,
  `authorized_pickups` TEXT NULL,
  `allergies` VARCHAR(255) NULL,
  `monthly_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_daily_logs` (
  `id` VARCHAR(64) NOT NULL,
  `log_date` DATE NOT NULL,
  `child_id` VARCHAR(64) NOT NULL,
  `mood` VARCHAR(80) NULL,
  `temp_c` DECIMAL(4,1) NULL,
  `meal` VARCHAR(120) NULL,
  `nap` VARCHAR(120) NULL,
  `activity` TEXT NULL,
  `note` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_paud_log_ch` FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_pickups` (
  `id` VARCHAR(64) NOT NULL,
  `pickup_date` DATE NOT NULL,
  `child_id` VARCHAR(64) NOT NULL,
  `check_in` VARCHAR(10) NULL,
  `dropped_by` VARCHAR(150) NULL,
  `check_out` VARCHAR(10) NULL,
  `picked_by` VARCHAR(150) NULL,
  `late_minutes` INT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `billed` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_paud_pk_ch` FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_bills` (
  `id` VARCHAR(64) NOT NULL,
  `child_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `kind` VARCHAR(80) NOT NULL DEFAULT 'SPP Bulanan',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  `paid_at` DATE NULL,
  `method` VARCHAR(40) NULL,
  `receipt_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_paud_bill_ch` FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 12. MODUL 11: CUCI MOBIL & MOTOR (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cucimobil_washers` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `role_label` VARCHAR(100) NULL,
  `commission_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
  `commission_value` INT UNSIGNED NOT NULL DEFAULT 25,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_services` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `vehicle_size` VARCHAR(60) NOT NULL DEFAULT 'Semua',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `is_addon` TINYINT(1) NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_members` (
  `id` VARCHAR(64) NOT NULL,
  `plate_no` VARCHAR(30) NOT NULL,
  `vehicle_name` VARCHAR(120) NULL,
  `vehicle_size` VARCHAR(60) NULL,
  `name` VARCHAR(150) NOT NULL,
  `wa` VARCHAR(30) NULL,
  `stamps` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_visits` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `last_visit` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_cw_plate` (`plate_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_orders` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(60) NOT NULL,
  `order_date` DATE NOT NULL,
  `order_time` VARCHAR(10) NULL,
  `plate_no` VARCHAR(30) NOT NULL,
  `vehicle_size` VARCHAR(60) NULL,
  `vehicle_name` VARCHAR(120) NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `washer_id` VARCHAR(64) NULL,
  `washer_name` VARCHAR(150) NULL,
  `commission_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_paid` TINYINT(1) NOT NULL DEFAULT 0,
  `items_json` JSON NULL,
  `discount_loyalty` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `used_free_wash` TINYINT(1) NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `stage` ENUM('Antre', 'Dicuci', 'Siap Ambil', 'Selesai') NOT NULL DEFAULT 'Antre',
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_cw_receipt` (`receipt_no`),
  CONSTRAINT `fk_st_cw_ord_wsh` FOREIGN KEY (`washer_id`) REFERENCES `cucimobil_washers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 13. MODUL 12: BARBERSHOP & SALON (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `barbershop_capsters` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(150) NULL,
  `service_comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 35.00,
  `product_comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_services` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Haircut',
  `duration_label` VARCHAR(30) NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_products` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_bookings` (
  `id` VARCHAR(64) NOT NULL,
  `booking_date` DATE NOT NULL,
  `slot_time` VARCHAR(10) NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `capster_id` VARCHAR(64) NULL,
  `capster_name` VARCHAR(150) NULL,
  `service_id` VARCHAR(64) NULL,
  `service_name` VARCHAR(180) NULL,
  `status` ENUM('Menunggu', 'Dilayani', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_bb_bk_cap` FOREIGN KEY (`capster_id`) REFERENCES `barbershop_capsters` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_customers` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `wa` VARCHAR(30) NULL,
  `favorite_capster` VARCHAR(150) NULL,
  `last_style` VARCHAR(180) NULL,
  `last_visit` DATE NULL,
  `visits` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(60) NOT NULL,
  `tx_date` DATE NOT NULL,
  `tx_time` VARCHAR(10) NULL,
  `capster_id` VARCHAR(64) NULL,
  `capster_name` VARCHAR(150) NULL,
  `customer_name` VARCHAR(150) NULL,
  `customer_wa` VARCHAR(30) NULL,
  `style_note` VARCHAR(180) NULL,
  `items_json` JSON NULL,
  `service_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `product_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_service` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_product` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_paid` TINYINT(1) NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bb_receipt` (`receipt_no`),
  CONSTRAINT `fk_st_bb_tx_cap` FOREIGN KEY (`capster_id`) REFERENCES `barbershop_capsters` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 14. MODUL 13: SERVIS HP & LAPTOP (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `servishp_technicians` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(180) NULL,
  `comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `servishp_parts` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sh_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `servishp_tickets` (
  `id` VARCHAR(64) NOT NULL,
  `ticket_no` VARCHAR(60) NOT NULL,
  `ticket_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Smartphone',
  `device_model` VARCHAR(150) NOT NULL,
  `serial_no` VARCHAR(100) NULL,
  `accessories` VARCHAR(255) NULL,
  `issue` TEXT NULL,
  `tech_id` VARCHAR(64) NULL,
  `tech_name` VARCHAR(150) NULL,
  `tech_comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  `estimated_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `final_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `part_id` VARCHAR(64) NULL,
  `part_name` VARCHAR(180) NULL,
  `part_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `tech_commission` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_paid` TINYINT(1) NOT NULL DEFAULT 0,
  `dp_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `stage` ENUM('Masuk / Cek', 'Konfirmasi Biaya', 'Pengerjaan', 'Siap Ambil', 'Selesai', 'Batal') NOT NULL DEFAULT 'Masuk / Cek',
  `warranty_days` INT UNSIGNED NOT NULL DEFAULT 30,
  `warranty_until` DATE NULL,
  `completed_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sh_ticket` (`ticket_no`),
  CONSTRAINT `fk_st_sh_tkt_tech` FOREIGN KEY (`tech_id`) REFERENCES `servishp_technicians` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_st_sh_tkt_part` FOREIGN KEY (`part_id`) REFERENCES `servishp_parts` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 15. MODUL 14: RENTAL MOBIL, KAMERA & ALAT (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `rental_units` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Mobil',
  `daily_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee_per_hour` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `default_deposit` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Tersedia', 'Disewa', 'Servis') NOT NULL DEFAULT 'Tersedia',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_rnt_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rental_orders` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(60) NOT NULL,
  `order_date` DATE NOT NULL,
  `unit_id` VARCHAR(64) NULL,
  `unit_name` VARCHAR(180) NOT NULL,
  `unit_code` VARCHAR(60) NULL,
  `category` VARCHAR(80) NULL,
  `daily_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee_per_hour` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `end_time` VARCHAR(10) NULL,
  `days` INT UNSIGNED NOT NULL DEFAULT 1,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `collateral` VARCHAR(180) NULL,
  `deposit` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_hours` INT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `damage_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `status` ENUM('Booking', 'Disewa', 'Selesai', 'Batal') NOT NULL DEFAULT 'Disewa',
  `condition_note` TEXT NULL,
  `returned_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_rnt_ord_code` (`code`),
  CONSTRAINT `fk_st_rnt_ord_unit` FOREIGN KEY (`unit_id`) REFERENCES `rental_units` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 16. MODUL 15: TOKO ONLINE & KATALOG UMKM (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `tokoonline_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `tagline` VARCHAR(255) NULL,
  `open_hours` VARCHAR(80) NULL,
  `free_shipping_min` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `local_courier_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `expedition_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `allow_cod` TINYINT(1) NOT NULL DEFAULT 1,
  `media_config_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tokoonline_products` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `compare_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `weight_gram` INT UNSIGNED NOT NULL DEFAULT 0,
  `variants_json` JSON NULL,
  `description` TEXT NULL,
  `image_url` MEDIUMTEXT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_to_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tokoonline_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(60) NOT NULL,
  `order_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `shipping_address` TEXT NULL,
  `shipping_method` VARCHAR(80) NULL,
  `shipping_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `courier_name` VARCHAR(80) NULL,
  `tracking_no` VARCHAR(80) NULL,
  `payment_method` VARCHAR(60) NULL,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT NOT NULL DEFAULT 0,
  `paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Menunggu Bayar', 'Diproses', 'Dikirim', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu Bayar',
  `cashflow_logged` TINYINT(1) NOT NULL DEFAULT 0,
  `note` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_to_ord` (`order_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tokoonline_order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NULL,
  `product_name` VARCHAR(180) NOT NULL,
  `variant` VARCHAR(120) NULL,
  `qty` INT UNSIGNED NOT NULL DEFAULT 1,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_st_to_items_ord` FOREIGN KEY (`order_id`) REFERENCES `tokoonline_orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_st_to_items_prd` FOREIGN KEY (`product_id`) REFERENCES `tokoonline_products` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 17. MODUL 16: UNDANGAN DIGITAL PERNIKAHAN & ACARA RESMI INSTANSI (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `undangan_events` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `mode` ENUM('wedding', 'instansi') NOT NULL DEFAULT 'wedding',
  `theme` VARCHAR(60) NOT NULL DEFAULT 'royal-ivory',
  `title` VARCHAR(180) NOT NULL,
  `subtitle` TEXT NULL,
  `event_date` DATE NULL,
  `start_time` VARCHAR(10) NULL,
  `end_time` VARCHAR(10) NULL,
  `timezone` VARCHAR(10) NOT NULL DEFAULT 'WIB',
  `venue_name` VARCHAR(180) NULL,
  `venue_address` TEXT NULL,
  `maps_url` TEXT NULL,
  `dresscode` VARCHAR(180) NULL,
  `cover_image` MEDIUMTEXT NULL,
  `event_config_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_gallery` (
  `id` VARCHAR(64) NOT NULL,
  `caption` VARCHAR(180) NULL,
  `image_url` MEDIUMTEXT NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_guests` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `org` VARCHAR(180) NULL,
  `wa` VARCHAR(30) NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Umum',
  `table_no` VARCHAR(40) NULL,
  `ticket_code` VARCHAR(40) NOT NULL,
  `rsvp_status` ENUM('Hadir', 'Ragu', 'Tidak Hadir') NOT NULL DEFAULT 'Hadir',
  `pax` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `checked_in` TINYINT(1) NOT NULL DEFAULT 0,
  `checkin_time` VARCHAR(10) NULL,
  `souvenir_taken` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_und_ticket` (`ticket_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_wishes` (
  `id` VARCHAR(64) NOT NULL,
  `guest_name` VARCHAR(150) NOT NULL,
  `status` ENUM('Hadir', 'Ragu', 'Tidak Hadir') NOT NULL DEFAULT 'Hadir',
  `message` TEXT NOT NULL,
  `wish_date` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 18. MODUL: HRIS, ABSENSI GPS & PAYROLL UMKM (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `hris_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `office_name` VARCHAR(180) NOT NULL DEFAULT 'Kantor Pusat',
  `office_lat` DECIMAL(10,7) NOT NULL DEFAULT -6.2088000,
  `office_lng` DECIMAL(10,7) NOT NULL DEFAULT 106.8456000,
  `geofence_radius_m` INT UNSIGNED NOT NULL DEFAULT 150,
  `work_days_per_month` TINYINT UNSIGNED NOT NULL DEFAULT 22,
  `late_tolerance_min` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  `late_penalty_per_min` INT UNSIGNED NOT NULL DEFAULT 1000,
  `overtime_mode` ENUM('pp35', 'flat') NOT NULL DEFAULT 'pp35',
  `overtime_flat_rate` INT UNSIGNED NOT NULL DEFAULT 35000,
  `bpjs_kes_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `bpjs_tk_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `pph21_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `default_annual_leave` TINYINT UNSIGNED NOT NULL DEFAULT 12,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_shifts` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `start_time` VARCHAR(10) NOT NULL DEFAULT '08:00',
  `end_time` VARCHAR(10) NOT NULL DEFAULT '17:00',
  `break_min` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_employees` (
  `id` VARCHAR(64) NOT NULL,
  `nik` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `position` VARCHAR(120) NOT NULL,
  `division` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  `contract_type` ENUM('PKWTT', 'PKWT', 'Magang', 'Freelance') NOT NULL DEFAULT 'PKWTT',
  `join_date` DATE NULL,
  `contract_end` DATE NULL,
  `shift_id` VARCHAR(64) NULL,
  `base_salary` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `fixed_allowance` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `meal_transport_daily` INT UNSIGNED NOT NULL DEFAULT 0,
  `ptkp` VARCHAR(10) NOT NULL DEFAULT 'TK/0',
  `annual_leave_balance` SMALLINT UNSIGNED NOT NULL DEFAULT 12,
  `phone` VARCHAR(30) NULL,
  `bank_account` VARCHAR(150) NULL,
  `bpjs_kes_active` TINYINT(1) NOT NULL DEFAULT 1,
  `bpjs_tk_active` TINYINT(1) NOT NULL DEFAULT 1,
  `status` ENUM('Aktif', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_hris_nik` (`nik`),
  KEY `idx_st_hris_emp_div` (`division`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_attendance` (
  `id` VARCHAR(64) NOT NULL,
  `employee_id` VARCHAR(64) NOT NULL,
  `employee_name` VARCHAR(150) NOT NULL,
  `att_date` DATE NOT NULL,
  `clock_in` VARCHAR(10) NULL,
  `clock_out` VARCHAR(10) NULL,
  `work_mode` ENUM('WFO', 'WFH', 'Dinas Luar') NOT NULL DEFAULT 'WFO',
  `lat` DECIMAL(10,7) NULL,
  `lng` DECIMAL(10,7) NULL,
  `distance_m` INT UNSIGNED NULL,
  `geofence_ok` TINYINT(1) NOT NULL DEFAULT 1,
  `late_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `selfie_url` MEDIUMTEXT NULL,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_hris_att_date` (`att_date`, `employee_id`),
  CONSTRAINT `fk_st_hris_att_emp` FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_leaves` (
  `id` VARCHAR(64) NOT NULL,
  `employee_id` VARCHAR(64) NOT NULL,
  `employee_name` VARCHAR(150) NOT NULL,
  `kind` ENUM('Cuti Tahunan', 'Sakit', 'Izin Khusus', 'Izin Unpaid', 'Lembur') NOT NULL DEFAULT 'Cuti Tahunan',
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `days` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `overtime_hours` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `overtime_multiplier` DECIMAL(4,2) NOT NULL DEFAULT 1.50,
  `reason` TEXT NULL,
  `status` ENUM('Menunggu', 'Disetujui', 'Ditolak') NOT NULL DEFAULT 'Menunggu',
  `reviewed_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_hris_lv_status` (`status`, `start_date`),
  CONSTRAINT `fk_st_hris_lv_emp` FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_payrolls` (
  `id` VARCHAR(64) NOT NULL,
  `period` CHAR(7) NOT NULL,
  `employee_id` VARCHAR(64) NOT NULL,
  `employee_name` VARCHAR(150) NOT NULL,
  `employee_nik` VARCHAR(40) NOT NULL,
  `position` VARCHAR(120) NULL,
  `division` VARCHAR(100) NULL,
  `base_salary` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `fixed_allowance` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `daily_allowance_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `overtime_hours` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `overtime_pay` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `bonus` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `gross_income` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `bpjs_kes_emp` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `bpjs_tk_emp` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `pph21` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_deduction` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `unpaid_leave_deduction` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `kasbon` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `other_deduction` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_deductions` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `take_home_pay` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Draft', 'Dibayar') NOT NULL DEFAULT 'Draft',
  `paid_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_hris_pay_period_emp` (`period`, `employee_id`),
  CONSTRAINT `fk_st_hris_pay_emp` FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19. MODUL: E-OFFICE, PERSURATAN & ARSIP DIGITAL (SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `eoffice_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `org_code` VARCHAR(30) NOT NULL DEFAULT 'SKN',
  `city` VARCHAR(100) NOT NULL DEFAULT 'Jakarta',
  `signer_name` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  `signer_title` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  `signer_nip` VARCHAR(60) NULL,
  `letterhead_sub` VARCHAR(255) NULL,
  `units_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_classifications` (
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `retention_years` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_incoming` (
  `id` VARCHAR(64) NOT NULL,
  `agenda_no` VARCHAR(60) NOT NULL,
  `letter_no` VARCHAR(120) NOT NULL,
  `letter_date` DATE NOT NULL,
  `received_date` DATE NOT NULL,
  `sender` VARCHAR(180) NOT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `classification` VARCHAR(20) NOT NULL DEFAULT '000',
  `priority` ENUM('Biasa', 'Penting', 'Segera', 'Sangat Segera', 'Rahasia') NOT NULL DEFAULT 'Biasa',
  `summary` TEXT NULL,
  `attachment_url` TEXT NULL,
  `attachment_image` MEDIUMTEXT NULL,
  `status` ENUM('Baru', 'Didisposisikan', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_eo_in_agenda` (`agenda_no`),
  KEY `idx_st_eo_in_status` (`status`, `received_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_outgoing` (
  `id` VARCHAR(64) NOT NULL,
  `letter_no` VARCHAR(120) NOT NULL,
  `letter_date` DATE NOT NULL,
  `recipient` VARCHAR(180) NOT NULL,
  `recipient_org` VARCHAR(180) NULL,
  `subject` VARCHAR(255) NOT NULL,
  `classification` VARCHAR(20) NOT NULL DEFAULT '000',
  `priority` ENUM('Biasa', 'Penting', 'Segera', 'Rahasia') NOT NULL DEFAULT 'Biasa',
  `attachment_note` VARCHAR(120) NULL,
  `cc_list` VARCHAR(255) NULL,
  `body` MEDIUMTEXT NOT NULL,
  `signer_name` VARCHAR(150) NOT NULL,
  `signer_title` VARCHAR(150) NOT NULL,
  `status` ENUM('Draft', 'Menunggu TTE', 'Disetujui & Terbit', 'Ditolak') NOT NULL DEFAULT 'Draft',
  `verify_code` VARCHAR(40) NULL,
  `signed_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_eo_out_no` (`letter_no`),
  KEY `idx_st_eo_out_status` (`status`, `letter_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_dispositions` (
  `id` VARCHAR(64) NOT NULL,
  `incoming_id` VARCHAR(64) NOT NULL,
  `agenda_no` VARCHAR(60) NOT NULL,
  `letter_subject` VARCHAR(255) NOT NULL,
  `from_role` VARCHAR(120) NOT NULL,
  `to_unit` VARCHAR(120) NOT NULL,
  `to_person` VARCHAR(150) NULL,
  `to_wa` VARCHAR(30) NULL,
  `instruction` VARCHAR(120) NOT NULL,
  `urgency` ENUM('Biasa', 'Segera', 'Sangat Segera') NOT NULL DEFAULT 'Biasa',
  `deadline` DATE NOT NULL,
  `note` TEXT NULL,
  `status` ENUM('Menunggu', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Menunggu',
  `followup_note` TEXT NULL,
  `completed_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_eo_disp_status` (`status`, `deadline`),
  CONSTRAINT `fk_st_eo_disp_in` FOREIGN KEY (`incoming_id`) REFERENCES `eoffice_incoming` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_archives` (
  `id` VARCHAR(64) NOT NULL,
  `doc_no` VARCHAR(120) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `classification` VARCHAR(20) NOT NULL DEFAULT '000',
  `doc_date` DATE NOT NULL,
  `retention_until` DATE NOT NULL,
  `physical_location` VARCHAR(180) NULL,
  `access_level` ENUM('Umum', 'Terbatas', 'Rahasia') NOT NULL DEFAULT 'Umum',
  `file_url` TEXT NULL,
  `notes` TEXT NULL,
  `status` ENUM('Aktif', 'Inaktif', 'Musnah') NOT NULL DEFAULT 'Aktif',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_eo_arc_class` (`classification`, `retention_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_minutes` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `meeting_date` DATE NOT NULL,
  `meeting_time` VARCHAR(60) NULL,
  `location` VARCHAR(180) NULL,
  `chair` VARCHAR(150) NULL,
  `attendees` TEXT NULL,
  `decisions` MEDIUMTEXT NULL,
  `action_items_json` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_eo_mom_date` (`meeting_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_memos` (
  `id` VARCHAR(64) NOT NULL,
  `memo_no` VARCHAR(60) NOT NULL,
  `memo_date` DATE NOT NULL,
  `author` VARCHAR(150) NOT NULL,
  `target_unit` VARCHAR(150) NOT NULL,
  `priority` ENUM('Biasa', 'Penting', 'Segera') NOT NULL DEFAULT 'Biasa',
  `title` VARCHAR(255) NOT NULL,
  `content` MEDIUMTEXT NOT NULL,
  `read_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_eo_memo_no` (`memo_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19B. MODUL CAFE, RESTO & KEDAI KOPI (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cafe_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `pb1_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `service_pct` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `wifi_name` VARCHAR(120) NULL,
  `wifi_pass` VARCHAR(120) NULL,
  `auto_print_kitchen` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_tables` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `zone` VARCHAR(60) NOT NULL DEFAULT 'Indoor',
  `capacity` SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  `status` ENUM('Kosong', 'Terisi', 'Reservasi') NOT NULL DEFAULT 'Kosong',
  `active_order_id` VARCHAR(64) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_cafe_table_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_ingredients` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'gr',
  `stock` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `min_stock` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `cost_per_unit` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_menus` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Makanan Utama',
  `station` ENUM('Bar Kopi', 'Dapur') NOT NULL DEFAULT 'Dapur',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `available` TINYINT(1) NOT NULL DEFAULT 1,
  `variants_json` JSON NULL,
  `recipe_json` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_st_cafe_menu_cat` (`category`, `available`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(40) NOT NULL,
  `order_date` DATE NOT NULL,
  `order_time` VARCHAR(10) NULL,
  `order_type` ENUM('Dine-In', 'Takeaway', 'Delivery') NOT NULL DEFAULT 'Dine-In',
  `table_id` VARCHAR(64) NULL,
  `table_name` VARCHAR(80) NULL,
  `customer_name` VARCHAR(150) NULL,
  `customer_wa` VARCHAR(30) NULL,
  `source` ENUM('POS', 'QR Self-Order') NOT NULL DEFAULT 'POS',
  `items_json` JSON NOT NULL,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `service_charge` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `pb1_tax` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `payment_status` ENUM('Belum Bayar', 'Lunas', 'Batal') NOT NULL DEFAULT 'Belum Bayar',
  `kitchen_status` ENUM('Menunggu', 'Dimasak', 'Siap Saji', 'Disajikan') NOT NULL DEFAULT 'Menunggu',
  `split_count` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_cafe_order_no` (`order_no`),
  KEY `idx_st_cafe_order_date` (`order_date`, `payment_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19C. MODUL KOST & KONTRAKAN (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `kost_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `kwh_rate` INT UNSIGNED NOT NULL DEFAULT 1700,
  `water_flat` INT UNSIGNED NOT NULL DEFAULT 50000,
  `trash_wifi_fee` INT UNSIGNED NOT NULL DEFAULT 50000,
  `late_fee_per_day` INT UNSIGNED NOT NULL DEFAULT 25000,
  `grace_days` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `house_rules` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_rooms` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `floor` VARCHAR(60) NOT NULL DEFAULT 'Lantai 1',
  `type` VARCHAR(120) NOT NULL DEFAULT 'Deluxe AC + KM Dalam',
  `monthly_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `facilities` TEXT NULL,
  `status` ENUM('Kosong', 'Terisi', 'Booking', 'Perbaikan') NOT NULL DEFAULT 'Kosong',
  `resident_id` VARCHAR(64) NULL,
  `resident_name` VARCHAR(150) NULL,
  `last_kwh` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_kost_room_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_residents` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `ktp_no` VARCHAR(40) NULL,
  `emergency_contact` VARCHAR(180) NULL,
  `room_id` VARCHAR(64) NULL,
  `room_code` VARCHAR(30) NULL,
  `monthly_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `check_in` DATE NOT NULL,
  `check_out` DATE NULL,
  `billing_day` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `deposit_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `deposit_status` VARCHAR(120) NOT NULL DEFAULT 'Ditahan',
  `status` ENUM('Aktif', 'Keluar') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  KEY `idx_st_kost_res_status` (`status`, `room_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_invoices` (
  `id` VARCHAR(64) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL,
  `room_id` VARCHAR(64) NULL,
  `room_code` VARCHAR(30) NOT NULL,
  `resident_id` VARCHAR(64) NULL,
  `resident_name` VARCHAR(150) NOT NULL,
  `resident_wa` VARCHAR(30) NULL,
  `period` CHAR(7) NOT NULL,
  `due_date` DATE NOT NULL,
  `rent_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `kwh_prev` INT UNSIGNED NOT NULL DEFAULT 0,
  `kwh_curr` INT UNSIGNED NOT NULL DEFAULT 0,
  `kwh_used` INT UNSIGNED NOT NULL DEFAULT 0,
  `electric_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `water_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `other_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Belum Bayar', 'Lunas') NOT NULL DEFAULT 'Belum Bayar',
  `paid_date` DATE NULL,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_kost_inv_no` (`invoice_no`),
  KEY `idx_st_kost_inv_period` (`period`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_complaints` (
  `id` VARCHAR(64) NOT NULL,
  `room_code` VARCHAR(30) NOT NULL,
  `reporter_name` VARCHAR(150) NULL,
  `category` VARCHAR(80) NOT NULL,
  `priority` ENUM('Normal', 'Mendesak') NOT NULL DEFAULT 'Normal',
  `description` TEXT NOT NULL,
  `report_date` DATE NOT NULL,
  `status` ENUM('Baru', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  `repair_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_st_kost_cmp_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19D. MODUL BILLING WIFI / RT-RW NET (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `wifi_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `due_day` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `grace_days` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `psb_fee` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  `isolir_profile` VARCHAR(80) NOT NULL DEFAULT 'isolir-tagihan',
  `mikrotik_host` VARCHAR(80) NULL,
  `cs_hours` VARCHAR(80) NULL,
  `wa_footer` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_packages` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `speed_label` VARCHAR(60) NOT NULL,
  `monthly_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `mikrotik_profile` VARCHAR(80) NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_odps` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `area` VARCHAR(150) NOT NULL,
  `location_note` VARCHAR(255) NULL,
  `total_ports` SMALLINT UNSIGNED NOT NULL DEFAULT 8,
  `status` ENUM('Normal', 'Penuh', 'Gangguan') NOT NULL DEFAULT 'Normal',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_wifi_odp_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_customers` (
  `id` VARCHAR(64) NOT NULL,
  `customer_code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `pppoe_user` VARCHAR(100) NULL,
  `address` TEXT NULL,
  `package_id` VARCHAR(64) NULL,
  `package_name` VARCHAR(120) NULL,
  `mikrotik_profile` VARCHAR(80) NULL,
  `monthly_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `odp_code` VARCHAR(40) NULL,
  `ont_sn` VARCHAR(80) NULL,
  `join_date` DATE NOT NULL,
  `due_day` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `status` ENUM('Aktif', 'Isolir', 'Putus') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_wifi_cust_code` (`customer_code`),
  KEY `idx_st_wifi_cust_status` (`status`, `odp_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_invoices` (
  `id` VARCHAR(64) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL,
  `customer_id` VARCHAR(64) NULL,
  `customer_code` VARCHAR(40) NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `pppoe_user` VARCHAR(100) NULL,
  `package_name` VARCHAR(120) NULL,
  `period` CHAR(7) NOT NULL,
  `due_date` DATE NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `other_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Belum Bayar', 'Lunas') NOT NULL DEFAULT 'Belum Bayar',
  `paid_date` DATE NULL,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_wifi_inv_no` (`invoice_no`),
  KEY `idx_st_wifi_inv_period` (`period`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_vouchers` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `profile_name` VARCHAR(80) NOT NULL,
  `duration_label` VARCHAR(40) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Tersedia', 'Terjual') NOT NULL DEFAULT 'Tersedia',
  `sold_date` DATE NULL,
  `created_date` DATE NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_wifi_vch_code` (`code`),
  KEY `idx_st_wifi_vch_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_tickets` (
  `id` VARCHAR(64) NOT NULL,
  `customer_code` VARCHAR(40) NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `priority` ENUM('Normal', 'Mendesak') NOT NULL DEFAULT 'Normal',
  `description` TEXT NOT NULL,
  `report_date` DATE NOT NULL,
  `technician` VARCHAR(100) NULL,
  `status` ENUM('Baru', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  `material_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_st_wifi_tk_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19E. MODUL BOOKING LAPANGAN OLAHRAGA (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `sport_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `open_hour` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `close_hour` TINYINT UNSIGNED NOT NULL DEFAULT 23,
  `prime_start_hour` TINYINT UNSIGNED NOT NULL DEFAULT 17,
  `dp_min_pct` TINYINT UNSIGNED NOT NULL DEFAULT 50,
  `cancel_cutoff_hours` TINYINT UNSIGNED NOT NULL DEFAULT 6,
  `wa_footer` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_courts` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(140) NOT NULL,
  `sport_type` ENUM('Padel', 'Badminton', 'Futsal', 'Mini Soccer', 'Tenis') NOT NULL DEFAULT 'Padel',
  `surface` VARCHAR(150) NULL,
  `rate_regular` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `rate_prime` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Perawatan') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sport_court_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_addons` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(140) NOT NULL,
  `category` ENUM('Sewa Alat', 'Minuman & Kantin', 'Perlengkapan') NOT NULL DEFAULT 'Sewa Alat',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT UNSIGNED NOT NULL DEFAULT 0,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pcs',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_members` (
  `id` VARCHAR(64) NOT NULL,
  `member_code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `club_name` VARCHAR(150) NULL,
  `sport_type` VARCHAR(40) NOT NULL DEFAULT 'Badminton',
  `routine_schedule` VARCHAR(180) NULL,
  `quota_hours` INT UNSIGNED NOT NULL DEFAULT 10,
  `used_hours` INT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATE NULL,
  `status` ENUM('Aktif', 'Habis') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sport_mbr_code` (`member_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_bookings` (
  `id` VARCHAR(64) NOT NULL,
  `booking_no` VARCHAR(50) NOT NULL,
  `booking_date` DATE NOT NULL,
  `start_hour` TINYINT UNSIGNED NOT NULL,
  `duration_hours` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `end_hour` TINYINT UNSIGNED NOT NULL,
  `court_id` VARCHAR(64) NOT NULL,
  `court_code` VARCHAR(30) NOT NULL,
  `court_name` VARCHAR(140) NOT NULL,
  `sport_type` VARCHAR(40) NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_wa` VARCHAR(30) NULL,
  `member_id` VARCHAR(64) NULL,
  `court_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `addon_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `addons_json` JSON NULL,
  `discount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `dp_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `status` ENUM('Menunggu DP', 'DP Masuk', 'Lunas', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu DP',
  `notes` VARCHAR(255) NULL,
  `created_at` DATE NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sport_bk_no` (`booking_no`),
  KEY `idx_st_sport_bk_slot` (`booking_date`, `court_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_addon_sales` (
  `id` VARCHAR(64) NOT NULL,
  `sale_no` VARCHAR(50) NOT NULL,
  `sale_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `booking_no` VARCHAR(50) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_sport_sale_no` (`sale_no`),
  KEY `idx_st_sport_sale_date` (`sale_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19F. MODUL KOPERASI SIMPAN PINJAM (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `ksp_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `simpanan_pokok` BIGINT UNSIGNED NOT NULL DEFAULT 100000,
  `simpanan_wajib` BIGINT UNSIGNED NOT NULL DEFAULT 50000,
  `interest_rate_pct` DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  `interest_type` ENUM('Flat', 'Menurun') NOT NULL DEFAULT 'Flat',
  `admin_fee_pct` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `late_fee_pct_day` DECIMAL(5,2) NOT NULL DEFAULT 0.20,
  `shu_modal_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `shu_usaha_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_members` (
  `id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `nik` VARCHAR(32) NULL,
  `phone` VARCHAR(30) NULL,
  `address` TEXT NULL,
  `occupation` VARCHAR(120) NULL,
  `join_date` DATE NOT NULL,
  `simpanan_pokok` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `simpanan_wajib` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `simpanan_sukarela` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Keluar') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ksp_member_no` (`member_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_savings_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tx_no` VARCHAR(50) NOT NULL,
  `tx_date` DATE NOT NULL,
  `member_id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `member_name` VARCHAR(150) NOT NULL,
  `saving_type` ENUM('Pokok', 'Wajib', 'Sukarela') NOT NULL DEFAULT 'Wajib',
  `direction` ENUM('Setor', 'Tarik') NOT NULL DEFAULT 'Setor',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ksp_sav_no` (`tx_no`),
  KEY `idx_st_ksp_sav_date` (`tx_date`, `member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_loans` (
  `id` VARCHAR(64) NOT NULL,
  `loan_no` VARCHAR(50) NOT NULL,
  `member_id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `member_name` VARCHAR(150) NOT NULL,
  `member_wa` VARCHAR(30) NULL,
  `apply_date` DATE NOT NULL,
  `disburse_date` DATE NULL,
  `principal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `interest_rate_pct` DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  `interest_type` ENUM('Flat', 'Menurun') NOT NULL DEFAULT 'Flat',
  `tenor_months` TINYINT UNSIGNED NOT NULL DEFAULT 12,
  `admin_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `monthly_installment` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_payable` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `remaining_principal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_installments` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `collateral` VARCHAR(180) NULL,
  `purpose` VARCHAR(200) NULL,
  `status` ENUM('Menunggu', 'Berjalan', 'Lunas', 'Ditolak') NOT NULL DEFAULT 'Menunggu',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ksp_loan_no` (`loan_no`),
  KEY `idx_st_ksp_loan_status` (`status`, `member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_installments` (
  `id` VARCHAR(64) NOT NULL,
  `installment_no` VARCHAR(50) NOT NULL,
  `loan_id` VARCHAR(64) NOT NULL,
  `loan_no` VARCHAR(50) NOT NULL,
  `member_id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `member_name` VARCHAR(150) NOT NULL,
  `member_wa` VARCHAR(30) NULL,
  `period_no` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `due_date` DATE NOT NULL,
  `principal_part` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `interest_part` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_due` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Belum Bayar', 'Lunas') NOT NULL DEFAULT 'Belum Bayar',
  `paid_date` DATE NULL,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ksp_inst_no` (`installment_no`),
  KEY `idx_st_ksp_inst_due` (`due_date`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_shu_periods` (
  `id` VARCHAR(64) NOT NULL,
  `fiscal_year` SMALLINT UNSIGNED NOT NULL,
  `total_shu` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `shu_modal_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `shu_usaha_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `status` ENUM('Draft', 'Dibagikan') NOT NULL DEFAULT 'Draft',
  `distributed_date` DATE NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ksp_shu_year` (`fiscal_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19G. MODUL GYM, FITNESS & STUDIO (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `gym_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `open_hours` VARCHAR(80) NOT NULL DEFAULT '06:00 - 22:00 WIB',
  `daily_pass_price` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  `max_freeze_days` SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  `remind_before_days` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `studio_rooms` VARCHAR(255) NULL,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_plans` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Gym Membership',
  `duration_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  `visit_quota` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gym_plan_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_trainers` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(150) NULL,
  `phone` VARCHAR(30) NULL,
  `pt_rate_per_session` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  `class_fee` BIGINT UNSIGNED NOT NULL DEFAULT 120000,
  `sessions_done` INT UNSIGNED NOT NULL DEFAULT 0,
  `classes_taught` INT UNSIGNED NOT NULL DEFAULT 0,
  `commission_unpaid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Cuti', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_members` (
  `id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `gender` VARCHAR(20) NOT NULL DEFAULT 'Wanita',
  `plan_id` VARCHAR(64) NULL,
  `plan_name` VARCHAR(150) NULL,
  `join_date` DATE NOT NULL,
  `expires_at` DATE NULL,
  `remaining_visits` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `pt_trainer_id` VARCHAR(64) NULL,
  `pt_trainer_name` VARCHAR(150) NULL,
  `pt_sessions_left` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `freeze_days_used` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Freeze', 'Expired') NOT NULL DEFAULT 'Aktif',
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gym_member_no` (`member_no`),
  KEY `idx_st_gym_member_exp` (`status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_classes` (
  `id` VARCHAR(64) NOT NULL,
  `class_code` VARCHAR(40) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Pilates',
  `trainer_id` VARCHAR(64) NULL,
  `trainer_name` VARCHAR(150) NULL,
  `room` VARCHAR(100) NULL,
  `schedule_date` DATE NOT NULL,
  `start_time` VARCHAR(10) NOT NULL,
  `duration_min` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  `capacity` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  `booked_members_json` JSON NULL,
  `status` ENUM('Terjadwal', 'Selesai', 'Batal') NOT NULL DEFAULT 'Terjadwal',
  PRIMARY KEY (`id`),
  KEY `idx_st_gym_class_date` (`schedule_date`, `start_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_checkins` (
  `id` VARCHAR(64) NOT NULL,
  `checkin_no` VARCHAR(40) NOT NULL,
  `checkin_date` DATE NOT NULL,
  `checkin_time` VARCHAR(10) NOT NULL,
  `member_id` VARCHAR(64) NULL,
  `member_no` VARCHAR(40) NULL,
  `member_name` VARCHAR(150) NOT NULL,
  `entry_type` VARCHAR(60) NOT NULL DEFAULT 'Gym Check-In',
  `note` VARCHAR(255) NULL,
  `trainer_id` VARCHAR(64) NULL,
  `fee_paid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_st_gym_checkin_date` (`checkin_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_payments` (
  `id` VARCHAR(64) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL,
  `tx_date` DATE NOT NULL,
  `member_id` VARCHAR(64) NULL,
  `member_no` VARCHAR(40) NULL,
  `member_name` VARCHAR(150) NOT NULL,
  `plan_name` VARCHAR(150) NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Membership',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gym_pay_inv` (`invoice_no`),
  KEY `idx_st_gym_pay_date` (`tx_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19H. MODUL KAS RT/RW, IURAN WARGA & DKM MASJID (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `warga_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `rt_rw_label` VARCHAR(80) NOT NULL DEFAULT 'RT 05 / RW 02',
  `kelurahan` VARCHAR(150) NULL,
  `ketua_rt` VARCHAR(120) NULL,
  `bendahara_rt` VARCHAR(120) NULL,
  `ketua_dkm` VARCHAR(120) NULL,
  `mosque_name` VARCHAR(150) NULL,
  `security_fee` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  `trash_fee` BIGINT UNSIGNED NOT NULL DEFAULT 35000,
  `kas_fee` BIGINT UNSIGNED NOT NULL DEFAULT 40000,
  `due_day` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_households` (
  `id` VARCHAR(64) NOT NULL,
  `house_no` VARCHAR(30) NOT NULL,
  `block_name` VARCHAR(30) NULL,
  `kk_no` VARCHAR(40) NULL,
  `head_name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `members_count` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `occupancy_status` ENUM('Pemilik','Kontrak','Kosong') NOT NULL DEFAULT 'Pemilik',
  `notes` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_warga_house_no` (`house_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_dues` (
  `id` VARCHAR(64) NOT NULL,
  `bill_no` VARCHAR(50) NOT NULL,
  `period_month` CHAR(7) NOT NULL,
  `household_id` VARCHAR(64) NOT NULL,
  `house_no` VARCHAR(30) NOT NULL,
  `head_name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `security_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `trash_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `kas_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `other_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `due_date` DATE NOT NULL,
  `status` ENUM('Belum Bayar','Lunas') NOT NULL DEFAULT 'Belum Bayar',
  `paid_date` DATE NULL,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_warga_bill_no` (`bill_no`),
  KEY `idx_st_warga_dues_period` (`period_month`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_letters` (
  `id` VARCHAR(64) NOT NULL,
  `letter_no` VARCHAR(80) NOT NULL,
  `issue_date` DATE NOT NULL,
  `household_id` VARCHAR(64) NULL,
  `house_no` VARCHAR(30) NULL,
  `resident_name` VARCHAR(150) NOT NULL,
  `nik` VARCHAR(32) NULL,
  `letter_type` VARCHAR(120) NOT NULL,
  `purpose` VARCHAR(255) NOT NULL,
  `status` ENUM('Menunggu','Disetujui') NOT NULL DEFAULT 'Menunggu',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_warga_letter_no` (`letter_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_dkm_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tx_no` VARCHAR(50) NOT NULL,
  `tx_date` DATE NOT NULL,
  `fund_type` VARCHAR(80) NOT NULL DEFAULT 'Kas Operasional Masjid',
  `direction` ENUM('Masuk','Keluar') NOT NULL DEFAULT 'Masuk',
  `donor_or_payee` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `category` VARCHAR(100) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_warga_dkm_no` (`tx_no`),
  KEY `idx_st_warga_dkm_date` (`tx_date`, `fund_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_announcements` (
  `id` VARCHAR(64) NOT NULL,
  `publish_date` DATE NOT NULL,
  `event_date` DATE NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Rapat Warga',
  `title` VARCHAR(180) NOT NULL,
  `location` VARCHAR(150) NULL,
  `content` TEXT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_reports` (
  `id` VARCHAR(64) NOT NULL,
  `report_date` DATE NOT NULL,
  `house_no` VARCHAR(30) NULL,
  `reporter_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Lingkungan',
  `description` TEXT NOT NULL,
  `status` ENUM('Baru','Diproses','Selesai') NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19I. MODUL PET SHOP, GROOMING & PET HOTEL (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pet_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `open_hours` VARCHAR(80) NOT NULL DEFAULT '08:00 - 20:00 WIB',
  `groomer_commission_pct` TINYINT UNSIGNED NOT NULL DEFAULT 20,
  `late_pickup_fee` BIGINT UNSIGNED NOT NULL DEFAULT 25000,
  `vaccine_remind_days` TINYINT UNSIGNED NOT NULL DEFAULT 14,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_products` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(40) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Pakan Kucing',
  `cost_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `sell_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT UNSIGNED NOT NULL DEFAULT 0,
  `min_stock` INT UNSIGNED NOT NULL DEFAULT 3,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pack',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_prod_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_profiles` (
  `id` VARCHAR(64) NOT NULL,
  `pet_code` VARCHAR(40) NOT NULL,
  `pet_name` VARCHAR(120) NOT NULL,
  `species` VARCHAR(40) NOT NULL DEFAULT 'Kucing',
  `breed` VARCHAR(100) NULL,
  `gender` VARCHAR(20) NOT NULL DEFAULT 'Betina',
  `weight_kg` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `owner_name` VARCHAR(150) NOT NULL,
  `owner_wa` VARCHAR(30) NULL,
  `last_vaccine_date` DATE NULL,
  `next_vaccine_date` DATE NULL,
  `allergies` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_code` (`pet_code`),
  KEY `idx_st_pet_vaccine` (`next_vaccine_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_groomings` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(50) NOT NULL,
  `groom_date` DATE NOT NULL,
  `pet_id` VARCHAR(64) NULL,
  `pet_name` VARCHAR(120) NOT NULL,
  `species` VARCHAR(40) NOT NULL DEFAULT 'Kucing',
  `owner_name` VARCHAR(150) NOT NULL,
  `owner_wa` VARCHAR(30) NULL,
  `service_name` VARCHAR(160) NOT NULL,
  `groomer_name` VARCHAR(100) NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stage` ENUM('Antre','Mandi & Treatment','Siap Jemput','Selesai') NOT NULL DEFAULT 'Antre',
  `payment_status` ENUM('Belum Bayar','Lunas') NOT NULL DEFAULT 'Belum Bayar',
  `payment_method` VARCHAR(40) NULL,
  `paid_date` DATE NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_grm_no` (`order_no`),
  KEY `idx_st_pet_grm_stage` (`stage`, `groom_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_kennels` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `pet_type` VARCHAR(60) NOT NULL DEFAULT 'Kucing',
  `nightly_rate` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  `status` ENUM('Tersedia','Terisi','Sterilisasi') NOT NULL DEFAULT 'Tersedia',
  `current_pet_name` VARCHAR(120) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_kennel_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_hotel_stays` (
  `id` VARCHAR(64) NOT NULL,
  `stay_no` VARCHAR(50) NOT NULL,
  `kennel_id` VARCHAR(64) NULL,
  `kennel_code` VARCHAR(30) NOT NULL,
  `pet_id` VARCHAR(64) NULL,
  `pet_name` VARCHAR(120) NOT NULL,
  `owner_name` VARCHAR(150) NOT NULL,
  `owner_wa` VARCHAR(30) NULL,
  `check_in` DATE NOT NULL,
  `check_out` DATE NOT NULL,
  `nights` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `nightly_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `addon_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `dp_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Menginap','Selesai','Batal') NOT NULL DEFAULT 'Menginap',
  `payment_method` VARCHAR(40) NULL,
  `paid_date` DATE NULL,
  `notes` VARCHAR(255) NULL,
  `daily_logs_json` JSON NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_stay_no` (`stay_no`),
  KEY `idx_st_pet_stay_status` (`status`, `check_out`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_sales` (
  `id` VARCHAR(64) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL,
  `tx_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NULL,
  `items_summary` VARCHAR(255) NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pet_sale_inv` (`invoice_no`),
  KEY `idx_st_pet_sale_date` (`tx_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19J. MODUL TRAVEL UMROH & TOUR ORGANIZER (STANDALONE SINGLE-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `umroh_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `ppiu_license` VARCHAR(160) NULL,
  `office_hours` VARCHAR(80) NOT NULL DEFAULT '08:30 - 17:00 WIB',
  `default_agent_fee` BIGINT UNSIGNED NOT NULL DEFAULT 1500000,
  `passport_min_months` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `pelunasan_days_before` TINYINT UNSIGNED NOT NULL DEFAULT 30,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_packages` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Umroh Reguler',
  `departure_date` DATE NOT NULL,
  `duration_days` TINYINT UNSIGNED NOT NULL DEFAULT 9,
  `airline` VARCHAR(100) NULL,
  `departure_airport` VARCHAR(60) NULL,
  `hotel_makkah` VARCHAR(140) NULL,
  `hotel_madinah` VARCHAR(140) NULL,
  `price_quad` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price_triple` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price_double` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `quota` SMALLINT UNSIGNED NOT NULL DEFAULT 45,
  `booked_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `muthawwif_name` VARCHAR(120) NULL,
  `status` ENUM('Buka','Penuh','Berangkat','Selesai') NOT NULL DEFAULT 'Buka',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_umroh_pkg_code` (`code`),
  KEY `idx_st_umroh_pkg_dep` (`departure_date`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_pilgrims` (
  `id` VARCHAR(64) NOT NULL,
  `reg_no` VARCHAR(40) NOT NULL,
  `package_id` VARCHAR(64) NULL,
  `package_code` VARCHAR(40) NULL,
  `package_name` VARCHAR(180) NULL,
  `departure_date` DATE NULL,
  `full_name` VARCHAR(160) NOT NULL,
  `gender` VARCHAR(20) NOT NULL DEFAULT 'Laki-laki',
  `phone_wa` VARCHAR(30) NULL,
  `room_type` ENUM('Quad','Triple','Double') NOT NULL DEFAULT 'Quad',
  `room_group` VARCHAR(40) NULL,
  `package_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `passport_no` VARCHAR(40) NULL,
  `passport_expiry` DATE NULL,
  `doc_ktp` TINYINT(1) NOT NULL DEFAULT 0,
  `doc_kk` TINYINT(1) NOT NULL DEFAULT 0,
  `doc_passport` TINYINT(1) NOT NULL DEFAULT 0,
  `doc_vaccine` TINYINT(1) NOT NULL DEFAULT 0,
  `doc_visa` ENUM('Belum','Proses','Terbit') NOT NULL DEFAULT 'Belum',
  `kit_status` ENUM('Belum Ambil','Sudah Ambil') NOT NULL DEFAULT 'Belum Ambil',
  `agent_id` VARCHAR(64) NULL,
  `agent_name` VARCHAR(120) NULL,
  `agent_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_umroh_reg_no` (`reg_no`),
  KEY `idx_st_umroh_plg_pkg` (`package_id`, `doc_visa`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_payments` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(50) NOT NULL,
  `pay_date` DATE NOT NULL,
  `pilgrim_id` VARCHAR(64) NULL,
  `reg_no` VARCHAR(40) NULL,
  `pilgrim_name` VARCHAR(160) NOT NULL,
  `package_name` VARCHAR(180) NULL,
  `payment_type` VARCHAR(60) NOT NULL DEFAULT 'Cicilan Tabungan',
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_umroh_pay_no` (`receipt_no`),
  KEY `idx_st_umroh_pay_date` (`pay_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_agents` (
  `id` VARCHAR(64) NOT NULL,
  `agent_code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `city` VARCHAR(80) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `bank_info` VARCHAR(180) NULL,
  `fee_per_pax` BIGINT UNSIGNED NOT NULL DEFAULT 1500000,
  `total_pax` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_commission` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `paid_commission` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif','Nonaktif') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_umroh_agent_code` (`agent_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_agent_payouts` (
  `id` VARCHAR(64) NOT NULL,
  `payout_no` VARCHAR(50) NOT NULL,
  `payout_date` DATE NOT NULL,
  `agent_id` VARCHAR(64) NULL,
  `agent_name` VARCHAR(150) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_umroh_po_no` (`payout_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_manasik` (
  `id` VARCHAR(64) NOT NULL,
  `package_id` VARCHAR(64) NULL,
  `package_code` VARCHAR(40) NULL,
  `event_date` DATE NOT NULL,
  `event_time` VARCHAR(60) NULL,
  `title` VARCHAR(180) NOT NULL,
  `location` VARCHAR(180) NULL,
  `speaker` VARCHAR(120) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_st_umroh_mnk_date` (`event_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19K. MODUL MANAJEMEN GEREJA & JEMAAT / ChMS (app_type = 'gereja')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `gereja_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `denomination` VARCHAR(160) NULL,
  `pastor_name` VARCHAR(120) NULL,
  `church_motto` VARCHAR(255) NULL,
  `sunday_schedule` VARCHAR(255) NULL,
  `wa_footer` VARCHAR(255) NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_members` (
  `id` VARCHAR(64) NOT NULL,
  `member_no` VARCHAR(40) NOT NULL,
  `family_code` VARCHAR(40) NULL,
  `full_name` VARCHAR(160) NOT NULL,
  `gender` VARCHAR(10) NULL,
  `birth_date` DATE NULL,
  `phone_wa` VARCHAR(30) NULL,
  `address` VARCHAR(255) NULL,
  `sector` VARCHAR(100) NULL,
  `family_role` VARCHAR(60) NULL,
  `status_baptis` VARCHAR(40) NOT NULL DEFAULT 'Sudah Baptis',
  `status_sidi` VARCHAR(40) NOT NULL DEFAULT 'Belum',
  `ministry_role` VARCHAR(80) NOT NULL DEFAULT 'Jemaat',
  `status` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gereja_member_no` (`member_no`),
  KEY `idx_st_gereja_sector` (`sector`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_services` (
  `id` VARCHAR(64) NOT NULL,
  `service_code` VARCHAR(40) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `service_date` DATE NOT NULL,
  `service_time` VARCHAR(60) NULL,
  `location` VARCHAR(140) NULL,
  `theme` VARCHAR(255) NULL,
  `preacher` VARCHAR(120) NULL,
  `liturgist` VARCHAR(120) NULL,
  `musicians` VARCHAR(255) NULL,
  `ushers` VARCHAR(255) NULL,
  `attendance_adult` INT UNSIGNED NOT NULL DEFAULT 0,
  `attendance_youth` INT UNSIGNED NOT NULL DEFAULT 0,
  `offering_total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Terjadwal',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gereja_srv_code` (`service_code`),
  KEY `idx_st_gereja_srv_date` (`service_date`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_offerings` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(40) NOT NULL,
  `offering_date` DATE NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `donor_name` VARCHAR(140) NULL,
  `member_id` VARCHAR(64) NULL,
  `service_id` VARCHAR(64) NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(60) NOT NULL DEFAULT 'QRIS Dinamis 0%',
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gereja_off_no` (`receipt_no`),
  KEY `idx_st_gereja_off_date` (`offering_date`, `category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_bulletins` (
  `id` VARCHAR(64) NOT NULL,
  `edition_no` VARCHAR(40) NOT NULL,
  `publish_date` DATE NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Warta Mingguan',
  `title` VARCHAR(180) NOT NULL,
  `bible_verse` VARCHAR(255) NULL,
  `content` TEXT NOT NULL,
  `is_pinned` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_st_gereja_bul_date` (`publish_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_pastoral` (
  `id` VARCHAR(64) NOT NULL,
  `ticket_no` VARCHAR(40) NOT NULL,
  `request_date` DATE NOT NULL,
  `requester_name` VARCHAR(140) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `request_type` VARCHAR(80) NOT NULL,
  `details` TEXT NOT NULL,
  `assigned_to` VARCHAR(120) NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
  `is_confidential` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gereja_pst_no` (`ticket_no`),
  KEY `idx_st_gereja_pst_status` (`status`, `request_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19L. MODUL ZISWAF & LAZ — ZAKAT, INFAQ, SHADAQAH & WAKAF PSAK 109 (app_type = 'ziswaf')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `ziswaf_config` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `institution_type` VARCHAR(150) NULL,
  `sk_number` VARCHAR(150) NULL,
  `chairman_name` VARCHAR(150) NULL,
  `treasurer_name` VARCHAR(150) NULL,
  `gold_price_gram` BIGINT NOT NULL DEFAULT 1450000,
  `fitrah_nominal` BIGINT NOT NULL DEFAULT 45000,
  `amil_pct_zakat` DECIMAL(5,2) NOT NULL DEFAULT 12.50,
  `amil_pct_infaq` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `wa_footer` VARCHAR(255) NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_muzakki` (
  `id` VARCHAR(64) NOT NULL,
  `npwz` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `muzakki_type` VARCHAR(60) NOT NULL DEFAULT 'Perorangan',
  `region` VARCHAR(120) NULL,
  `join_date` DATE NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_ziswaf_npwz` (`npwz`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_mustahik` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_mst_no` (`mustahik_no`),
  KEY `idx_st_ziswaf_asnaf` (`asnaf`, `survey_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_collections` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_bsz` (`bsz_no`),
  KEY `idx_st_ziswaf_col_date` (`trans_date`, `fund_pool`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_koin_boxes` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_box_code` (`box_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_koin_pickups` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_knp` (`receipt_no`),
  KEY `idx_st_ziswaf_knp_period` (`period_month`, `box_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_distributions` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_bast` (`bast_no`),
  KEY `idx_st_ziswaf_dist_date` (`dist_date`, `pillar`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ziswaf_wakaf` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_ziswaf_cert` (`cert_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19M. 7 FITUR PRO STANDALONE (SHIFT KASIR, PRINTER BLUETOOTH, HUTANG/PIUTANG,
--      AUDIT LOG STAF, LOYALITAS MEMBER & VOUCHER)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `app_cashier_shifts` (
  `id` VARCHAR(64) NOT NULL,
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
  KEY `idx_st_shifts_status` (`status`, `opened_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_printer_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `paper_width` ENUM('58mm', '80mm') NOT NULL DEFAULT '58mm',
  `device_name` VARCHAR(120) NULL,
  `auto_cut` TINYINT(1) NOT NULL DEFAULT 1,
  `open_drawer` TINYINT(1) NOT NULL DEFAULT 0,
  `header_note` VARCHAR(255) NULL,
  `footer_note` VARCHAR(255) NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_debts` (
  `id` VARCHAR(64) NOT NULL,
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
  KEY `idx_st_debts_kind` (`kind`, `status`),
  KEY `idx_st_debts_due` (`due_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_debt_payments` (
  `id` VARCHAR(64) NOT NULL,
  `debt_id` VARCHAR(64) NOT NULL,
  `pay_date` DATE NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  `note` VARCHAR(255) NULL,
  `sync_cashflow` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_debt_pay` (`debt_id`, `pay_date`),
  CONSTRAINT `fk_st_debt_pay_debt`
    FOREIGN KEY (`debt_id`) REFERENCES `app_debts` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_audit_logs` (
  `id` VARCHAR(64) NOT NULL,
  `actor_name` VARCHAR(150) NOT NULL,
  `actor_role` VARCHAR(40) NOT NULL DEFAULT 'admin',
  `action` VARCHAR(80) NOT NULL,
  `summary` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_st_audit_time` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_loyalty_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `spend_per_point_rp` INT UNSIGNED NOT NULL DEFAULT 10000,
  `point_value_rp` INT UNSIGNED NOT NULL DEFAULT 500,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_loyalty_members` (
  `id` VARCHAR(64) NOT NULL,
  `member_code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `points` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `last_tx_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_loyalty_member_code` (`member_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_loyalty_vouchers` (
  `id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_st_loyalty_voucher_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19M–19R. MODUL PAMSIMAS, BRILINK, BANK SAMPAH, CATERING, KONTRAKTOR & GALON/GAS (v2.12.0)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pamsimas_tariffs` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `admin_fee` BIGINT NOT NULL DEFAULT 0,
  `tier1_max` INT NOT NULL DEFAULT 10,
  `tier1_rate` BIGINT NOT NULL DEFAULT 2000,
  `tier2_max` INT NOT NULL DEFAULT 20,
  `tier2_rate` BIGINT NOT NULL DEFAULT 2500,
  `tier3_rate` BIGINT NOT NULL DEFAULT 3500,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pamsimas_customers` (
  `id` VARCHAR(64) NOT NULL,
  `sr_no` VARCHAR(40) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `block` VARCHAR(100) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `tariff_code` VARCHAR(20) NOT NULL DEFAULT 'RT',
  `last_meter` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pam_sr` (`sr_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pamsimas_readings` (
  `id` VARCHAR(64) NOT NULL,
  `bill_no` VARCHAR(40) NOT NULL,
  `period` VARCHAR(10) NOT NULL,
  `customer_id` VARCHAR(64) NOT NULL,
  `sr_no` VARCHAR(40) NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `prev_meter` INT NOT NULL DEFAULT 0,
  `curr_meter` INT NOT NULL DEFAULT 0,
  `usage_m3` INT NOT NULL DEFAULT 0,
  `total` BIGINT NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Belum Lunas',
  `read_date` DATE NOT NULL,
  `paid_date` DATE NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_pam_bill` (`bill_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `brilink_wallets` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `type` VARCHAR(30) NOT NULL,
  `account_no` VARCHAR(80) NULL,
  `balance` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `brilink_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `ref_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `service_type` VARCHAR(60) NOT NULL,
  `customer_name` VARCHAR(150) NULL,
  `target_info` VARCHAR(180) NULL,
  `wallet_id` VARCHAR(64) NOT NULL,
  `nominal` BIGINT NOT NULL DEFAULT 0,
  `customer_fee` BIGINT NOT NULL DEFAULT 0,
  `bank_cost` BIGINT NOT NULL DEFAULT 0,
  `net_profit` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bri_ref` (`ref_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bs_categories` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `unit` VARCHAR(20) NOT NULL DEFAULT 'kg',
  `buy_price` BIGINT NOT NULL DEFAULT 0,
  `sell_price` BIGINT NOT NULL DEFAULT 0,
  `stock_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bs_members` (
  `id` VARCHAR(64) NOT NULL,
  `account_no` VARCHAR(40) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `rt_rw` VARCHAR(60) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `balance` BIGINT NOT NULL DEFAULT 0,
  `total_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bs_acc` (`account_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bs_deposits` (
  `id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `member_id` VARCHAR(64) NOT NULL,
  `total_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_amount` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_bs_dep` (`receipt_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cat_menus` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(60) NOT NULL,
  `price` BIGINT NOT NULL DEFAULT 0,
  `hpp` BIGINT NOT NULL DEFAULT 0,
  `ingredients_json` JSON NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cat_orders` (
  `id` VARCHAR(64) NOT NULL,
  `po_no` VARCHAR(40) NOT NULL,
  `delivery_date` DATE NOT NULL,
  `delivery_time` VARCHAR(16) NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `phone_wa` VARCHAR(30) NULL,
  `menu_id` VARCHAR(64) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `total` BIGINT NOT NULL DEFAULT 0,
  `dp_paid` BIGINT NOT NULL DEFAULT 0,
  `status` VARCHAR(40) NOT NULL DEFAULT 'PO Diterima',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_cat_po` (`po_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `knt_projects` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `client_name` VARCHAR(150) NOT NULL,
  `client_wa` VARCHAR(30) NULL,
  `contract_value` BIGINT NOT NULL DEFAULT 0,
  `rab_budget` BIGINT NOT NULL DEFAULT 0,
  `progress_pct` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Berjalan',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_knt_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `knt_termins` (
  `id` VARCHAR(64) NOT NULL,
  `inv_no` VARCHAR(40) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  `due_date` DATE NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Belum Lunas',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_knt_inv` (`inv_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `knt_expenses` (
  `id` VARCHAR(64) NOT NULL,
  `ref_no` VARCHAR(40) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `trans_date` DATE NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `vendor` VARCHAR(150) NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gg_products` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `container_type` VARCHAR(40) NOT NULL,
  `price_retail` BIGINT NOT NULL DEFAULT 0,
  `price_warung` BIGINT NOT NULL DEFAULT 0,
  `cost` BIGINT NOT NULL DEFAULT 0,
  `stock_full` INT NOT NULL DEFAULT 0,
  `stock_empty` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gg_customers` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `customer_type` VARCHAR(40) NOT NULL DEFAULT 'Rumah Tangga',
  `phone_wa` VARCHAR(30) NULL,
  `loyalty_stamps` INT NOT NULL DEFAULT 0,
  `borrowed_galon` INT NOT NULL DEFAULT 0,
  `borrowed_lpg3` INT NOT NULL DEFAULT 0,
  `borrowed_lpg12` INT NOT NULL DEFAULT 0,
  `debt` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gg_orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `customer_id` VARCHAR(64) NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `total` BIGINT NOT NULL DEFAULT 0,
  `delivery_status` VARCHAR(40) NOT NULL DEFAULT 'Selesai',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_st_gg_ord` (`order_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_profiles` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `template_id` VARCHAR(40) NOT NULL DEFAULT 'corporate-navy',
  `accent_color` VARCHAR(20) NOT NULL DEFAULT '#1d4ed8',
  `company_name` VARCHAR(180) NOT NULL,
  `tagline` VARCHAR(255) NULL,
  `hero_headline` VARCHAR(255) NULL,
  `hero_subheadline` TEXT NULL,
  `hero_cta_label` VARCHAR(80) NULL,
  `hero_image` MEDIUMTEXT NULL,
  `about_title` VARCHAR(180) NULL,
  `about_body` TEXT NULL,
  `vision` TEXT NULL,
  `mission` TEXT NULL,
  `founded_year` VARCHAR(16) NULL,
  `legal_info` VARCHAR(255) NULL,
  `email` VARCHAR(150) NULL,
  `phone` VARCHAR(40) NULL,
  `whatsapp` VARCHAR(30) NULL,
  `address` TEXT NULL,
  `maps_embed_url` VARCHAR(512) NULL,
  `stats_json` JSON NULL,
  `clients_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_services` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `tag` VARCHAR(80) NULL,
  `icon` VARCHAR(40) NULL,
  `description` TEXT NULL,
  `highlights_json` JSON NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_portfolio` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NULL,
  `client` VARCHAR(150) NULL,
  `year` VARCHAR(20) NULL,
  `summary` TEXT NULL,
  `image` MEDIUMTEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_team` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `role` VARCHAR(120) NULL,
  `bio` TEXT NULL,
  `photo` MEDIUMTEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_testimonials` (
  `id` VARCHAR(64) NOT NULL,
  `author` VARCHAR(150) NOT NULL,
  `company` VARCHAR(160) NULL,
  `quote` TEXT NOT NULL,
  `rating` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_faqs` (
  `id` VARCHAR(64) NOT NULL,
  `question` VARCHAR(255) NOT NULL,
  `answer` TEXT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_leads` (
  `id` VARCHAR(64) NOT NULL,
  `created_at` DATE NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `company` VARCHAR(160) NULL,
  `phone` VARCHAR(30) NULL,
  `email` VARCHAR(150) NULL,
  `service` VARCHAR(160) NULL,
  `message` TEXT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 20. DATA AWAL STANDALONE v2.13.0 (AUTH SIAP DIAKTIFKAN PADA LOGIN PERTAMA)
-- ============================================================================

INSERT INTO `app_settings` (
  `id`, `app_type`, `brand_name`, `domain`, `theme_color`, `app_version`, `white_label`, `auth_initialized`
) VALUES (
  1, 'toko', 'Aplikasi Bisnis Mandiri', 'app.domainanda.com', '#ea580c', 'v2.13.0', 1, 0
) ON DUPLICATE KEY UPDATE
  `theme_color` = VALUES(`theme_color`),
  `app_version` = VALUES(`app_version`);

SET FOREIGN_KEY_CHECKS = 1;
