-- ============================================================================
-- mdigi.my.id — Database Schema Script (MySQL 8.0+ / MariaDB 10.4+)
-- Siap di-import langsung melalui phpMyAdmin di Hosting cPanel
-- Charset: utf8mb4_unicode_ci | Engine: InnoDB
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================================
-- 1. KONFIGURASI PLATFORM & AUTENTIKASI SUPER ADMIN (/admin)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `platform_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `brand_name` VARCHAR(100) NOT NULL DEFAULT 'mdigi.my.id',
  `owner_name` VARCHAR(150) NOT NULL DEFAULT 'Admin mdigi.my.id',
  `owner_email` VARCHAR(150) NOT NULL DEFAULT 'halo@mdigi.my.id',
  `owner_wa` VARCHAR(30) NOT NULL DEFAULT '6281234567890',
  `owner_bank` VARCHAR(255) NOT NULL DEFAULT '',
  `owner_qris_static` TEXT NULL,
  `price_monthly` INT UNSIGNED NOT NULL DEFAULT 29000,
  `yearly_months` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `warning_days` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `demo_public_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `announcement_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `announcement_text` TEXT NULL,
  `announcement_tone` ENUM('info', 'success', 'warning') NOT NULL DEFAULT 'info',
  `enabled_apps_json` JSON NULL,
  `app_taglines_json` JSON NULL,
  `faqs_json` JSON NULL,
  `role_permissions_json` JSON NULL,
  `owner_initialized` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `username` VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `password_salt` VARCHAR(128) NOT NULL,
  `role` ENUM('owner', 'admin_ops', 'finance') NOT NULL DEFAULT 'admin_ops',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_users_username` (`username`),
  KEY `idx_platform_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_sessions` (
  `id` VARCHAR(128) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_sessions_token` (`token_hash`),
  KEY `idx_platform_sessions_user` (`user_id`),
  KEY `idx_platform_sessions_exp` (`expires_at`),
  CONSTRAINT `fk_platform_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `platform_users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 2. PROGRAM MITRA AFFILIATE & KOMISI
-- ============================================================================

CREATE TABLE IF NOT EXISTS `affiliate_settings` (
  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `default_commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `commission_mode` ENUM('recurring', 'first_only') NOT NULL DEFAULT 'recurring',
  `min_payout` INT UNSIGNED NOT NULL DEFAULT 50000,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `affiliates` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `wa` VARCHAR(30) NOT NULL,
  `bank` VARCHAR(255) NOT NULL DEFAULT '',
  `commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `status` ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  `clicks` INT UNSIGNED NOT NULL DEFAULT 0,
  `note` TEXT NULL,
  `joined_at` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_affiliates_code` (`code`),
  KEY `idx_affiliates_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 3. MULTI-TENANT PELANGGAN, SUBDOMAIN AUTH & BUKU KAS UMUM
-- ============================================================================

CREATE TABLE IF NOT EXISTS `tenants` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `subdomain` VARCHAR(60) NOT NULL,
  `app_type` ENUM('sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel') NOT NULL,
  `plan` VARCHAR(80) NOT NULL DEFAULT 'Langganan Penuh',
  `price_monthly` INT UNSIGNED NOT NULL DEFAULT 29000,
  `referred_by` VARCHAR(64) NULL,
  `referred_code` VARCHAR(40) NULL,
  `expired_date` DATE NOT NULL,
  `suspended` TINYINT(1) NOT NULL DEFAULT 0,
  `address` TEXT NULL,
  `admin_wa` VARCHAR(30) NULL,
  `bank_account` VARCHAR(255) NULL,
  `logo_url` MEDIUMTEXT NULL,
  `qris_static` TEXT NULL,
  `principal_name` VARCHAR(150) NULL,
  `treasurer_name` VARCHAR(150) NULL,
  `role_permissions_json` JSON NULL,
  `auth_initialized` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tenants_subdomain` (`subdomain`),
  KEY `idx_tenants_app_type` (`app_type`),
  KEY `idx_tenants_expired` (`expired_date`),
  KEY `idx_tenants_referred_by` (`referred_by`),
  CONSTRAINT `fk_tenants_affiliate`
    FOREIGN KEY (`referred_by`) REFERENCES `affiliates` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `affiliate_commissions` (
  `id` VARCHAR(64) NOT NULL,
  `affiliate_id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NULL,
  `tenant_name` VARCHAR(180) NOT NULL,
  `app_type` ENUM('sekolah', 'percetakan', 'toko', 'laundry') NOT NULL,
  `event_type` VARCHAR(120) NOT NULL,
  `sale_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `commission_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('pending', 'paid') NOT NULL DEFAULT 'pending',
  `payout_ref` VARCHAR(100) NULL,
  `paid_at` DATE NULL,
  `created_at` DATE NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_comm_affiliate` (`affiliate_id`),
  KEY `idx_comm_tenant` (`tenant_id`),
  KEY `idx_comm_status` (`status`),
  CONSTRAINT `fk_comm_affiliate`
    FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_comm_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_users` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `username` VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `password_salt` VARCHAR(128) NOT NULL,
  `role` VARCHAR(40) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tenant_users_scope` (`tenant_id`, `username`),
  KEY `idx_tenant_users_role` (`tenant_id`, `role`),
  CONSTRAINT `fk_tenant_users_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_sessions` (
  `id` VARCHAR(128) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tenant_sessions_token` (`token_hash`),
  KEY `idx_tenant_sessions_user` (`tenant_id`, `user_id`),
  KEY `idx_tenant_sessions_exp` (`expires_at`),
  CONSTRAINT `fk_tenant_sessions_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_tenant_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `tenant_users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tenant_cashflows` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `type` ENUM('in', 'out') NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `ref_no` VARCHAR(80) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cashflow_tenant_date` (`tenant_id`, `tx_date`),
  KEY `idx_cashflow_tenant_type` (`tenant_id`, `type`),
  CONSTRAINT `fk_cashflow_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 4. MODUL 1: MDIGI SEKOLAH (SPP, TABUNGAN SISWA, GAJI GURU)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `sekolah_students` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `nis` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `kelas` VARCHAR(40) NOT NULL,
  `wali` VARCHAR(150) NULL,
  `wa` VARCHAR(30) NULL,
  `spp_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sekolah_students_nis` (`tenant_id`, `nis`),
  KEY `idx_sekolah_students_kelas` (`tenant_id`, `kelas`),
  CONSTRAINT `fk_sekolah_students_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_bills` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_sekolah_bills_student` (`tenant_id`, `student_id`),
  KEY `idx_sekolah_bills_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_sekolah_bills_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_sekolah_bills_student`
    FOREIGN KEY (`student_id`) REFERENCES `sekolah_students` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_savings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `type` ENUM('setor', 'tarik') NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sekolah_savings_student` (`tenant_id`, `student_id`),
  CONSTRAINT `fk_sekolah_savings_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_sekolah_savings_student`
    FOREIGN KEY (`student_id`) REFERENCES `sekolah_students` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sekolah_teachers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sekolah_teachers_tenant` (`tenant_id`),
  CONSTRAINT `fk_sekolah_teachers_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. MODUL 2: MDIGI PERCETAKAN (BAHAN, FINISHING, ORDER PRODUKSI)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `percetakan_materials` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `mode` ENUM('area', 'sheet') NOT NULL DEFAULT 'area',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'm²',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_percetakan_mat_tenant` (`tenant_id`),
  CONSTRAINT `fk_percetakan_mat_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `percetakan_finishings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_percetakan_fin_tenant` (`tenant_id`),
  CONSTRAINT `fk_percetakan_fin_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `percetakan_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_percetakan_orders_no` (`tenant_id`, `order_no`),
  KEY `idx_percetakan_orders_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_percetakan_orders_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 6. MODUL 3: MDIGI TOKO / KASIR POS (PRODUK, TRANSAKSI, DETAIL ITEM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `toko_products` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_toko_products_sku` (`tenant_id`, `sku`),
  KEY `idx_toko_products_cat` (`tenant_id`, `category`),
  CONSTRAINT `fk_toko_products_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `toko_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_toko_tx_receipt` (`tenant_id`, `receipt_no`),
  KEY `idx_toko_tx_date` (`tenant_id`, `tx_date`),
  CONSTRAINT `fk_toko_tx_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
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
  KEY `idx_toko_items_tx` (`transaction_id`),
  CONSTRAINT `fk_toko_items_tx`
    FOREIGN KEY (`transaction_id`) REFERENCES `toko_transactions` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_toko_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `toko_products` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 7. MODUL 4: MDIGI LAUNDRY (LAYANAN, PARFUM, NOTA ORDER & ITEM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `laundry_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `est_label` VARCHAR(50) NOT NULL DEFAULT '2 Hari',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_laundry_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_laundry_srv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `laundry_parfums` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_laundry_parfum` (`tenant_id`, `name`),
  CONSTRAINT `fk_laundry_parfum_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `laundry_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_laundry_orders_no` (`tenant_id`, `order_no`),
  KEY `idx_laundry_orders_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_laundry_orders_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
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
  KEY `idx_laundry_items_order` (`order_id`),
  CONSTRAINT `fk_laundry_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `laundry_orders` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_laundry_items_service`
    FOREIGN KEY (`service_id`) REFERENCES `laundry_services` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 8. MODUL 5: MDIGI APOTEK (OBAT/BATCH/ED, PENJUALAN & RESEP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `apotek_medicines` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_apotek_med_code` (`tenant_id`, `code`),
  KEY `idx_apotek_med_exp` (`tenant_id`, `exp_date`),
  CONSTRAINT `fk_apotek_med_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `apotek_sales` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_apotek_sales_no` (`tenant_id`, `receipt_no`),
  KEY `idx_apotek_sales_date` (`tenant_id`, `sale_date`),
  CONSTRAINT `fk_apotek_sales_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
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
  KEY `idx_apotek_items_sale` (`sale_id`),
  CONSTRAINT `fk_apotek_items_sale`
    FOREIGN KEY (`sale_id`) REFERENCES `apotek_sales` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_apotek_items_med`
    FOREIGN KEY (`medicine_id`) REFERENCES `apotek_medicines` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 9. MODUL 6: MDIGI KLINIK & BIDAN (PASIEN RM, LAYANAN, KUNJUNGAN)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `klinik_patients` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `rm_no` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `age` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `gender` ENUM('L', 'P') NOT NULL DEFAULT 'P',
  `wa` VARCHAR(30) NULL,
  `allergy` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_klinik_pat_rm` (`tenant_id`, `rm_no`),
  CONSTRAINT `fk_klinik_pat_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `klinik_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Poli Umum / Dokter',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_klinik_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_klinik_srv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `klinik_visits` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_klinik_visit_no` (`tenant_id`, `queue_no`),
  KEY `idx_klinik_visit_date` (`tenant_id`, `visit_date`),
  CONSTRAINT `fk_klinik_visit_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_klinik_visit_patient`
    FOREIGN KEY (`patient_id`) REFERENCES `klinik_patients` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 10. MODUL 7: MDIGI BENGKEL (JASA, SPAREPART, WORK ORDER & ITEM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `bengkel_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bengkel_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_bengkel_srv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bengkel_parts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bengkel_part_sku` (`tenant_id`, `sku`),
  CONSTRAINT `fk_bengkel_part_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bengkel_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_bengkel_wo_no` (`tenant_id`, `wo_no`),
  KEY `idx_bengkel_wo_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_bengkel_wo_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 11. DATA AWAL STANDAR (TANPA KATA SANDI HARDCODED)
-- ============================================================================

INSERT INTO `platform_settings` (
  `id`, `brand_name`, `owner_name`, `owner_email`, `owner_wa`,
  `price_monthly`, `yearly_months`, `warning_days`, `demo_public_enabled`,
  `enabled_apps_json`, `owner_initialized`
) VALUES (
  1, 'mdigi.my.id', 'Admin mdigi.my.id', 'halo@mdigi.my.id', '6281234567890',
  29000, 10, 5, 1,
  JSON_OBJECT('sekolah', TRUE, 'percetakan', TRUE, 'toko', TRUE, 'laundry', TRUE, 'apotek', TRUE, 'klinik', TRUE, 'bengkel', TRUE),
  0
) ON DUPLICATE KEY UPDATE `brand_name` = VALUES(`brand_name`);

INSERT INTO `affiliate_settings` (
  `id`, `default_commission_pct`, `commission_mode`, `min_payout`
) VALUES (
  1, 20.00, 'recurring', 50000
) ON DUPLICATE KEY UPDATE `default_commission_pct` = VALUES(`default_commission_pct`);

SET FOREIGN_KEY_CHECKS = 1;
