-- ============================================================================
-- APLIKASI STANDALONE WHITE-LABEL — DATABASE SCHEMA (MySQL 8.0+ / MariaDB 10.4+)
-- Single-Tenant Mandiri (Tanpa Tabel Multi-Tenant, SuperAdmin, maupun Affiliate)
-- Siap di-import langsung melalui phpMyAdmin di Hosting cPanel atau MySQL CLI
-- Charset: utf8mb4_unicode_ci | Engine: InnoDB
-- ============================================================================
-- CATATAN PENTING:
-- 1. File ini memuat tabel INTI Standalone + seluruh tabel 18 modul vertikal
--    sebagai template referensi master.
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
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'
  ) NOT NULL DEFAULT 'toko',
  `brand_name` VARCHAR(180) NOT NULL DEFAULT 'Aplikasi Bisnis Mandiri',
  `domain` VARCHAR(180) NOT NULL DEFAULT 'app.domainanda.com',
  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#059669',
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
-- 20. DATA AWAL STANDALONE (AUTH SIAP DIAKTIFKAN PADA LOGIN PERTAMA)
-- ============================================================================

INSERT INTO `app_settings` (
  `id`, `app_type`, `brand_name`, `domain`, `theme_color`, `white_label`, `auth_initialized`
) VALUES (
  1, 'toko', 'Aplikasi Bisnis Mandiri', 'app.domainanda.com', '#059669', 1, 0
) ON DUPLICATE KEY UPDATE `brand_name` = VALUES(`brand_name`);

SET FOREIGN_KEY_CHECKS = 1;
