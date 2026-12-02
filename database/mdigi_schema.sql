-- ============================================================================
-- mdigi.my.id — Platform Multi-Tenant Database Schema (MySQL 8.0+ / MariaDB 10.4+)
-- Mencakup: SuperAdmin, Multi-Tenant (18 Modul Aplikasi), Affiliate & Lisensi White-Label
-- Siap di-import langsung melalui phpMyAdmin di Hosting cPanel atau MySQL CLI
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
  `price_buyout` INT UNSIGNED NOT NULL DEFAULT 199000,
  `yearly_months` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `warning_days` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `demo_public_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `announcement_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `announcement_text` TEXT NULL,
  `announcement_tone` ENUM('info', 'success', 'warning') NOT NULL DEFAULT 'info',
  `enabled_apps_json` JSON NULL,
  `app_prices_json` JSON NULL,
  `app_buyout_prices_json` JSON NULL,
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
  `subscription_commission_enabled` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Aktifkan komisi affiliate langganan SaaS',
  `subscription_commission_type` ENUM('flat', 'percent') NOT NULL DEFAULT 'flat' COMMENT 'Tipe komisi langganan (flat Rp atau persen)',
  `subscription_commission_flat` INT UNSIGNED NOT NULL DEFAULT 10000 COMMENT 'Komisi flat per penjualan aplikasi langganan (Rp)',
  `default_commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 20.00 COMMENT 'Komisi persen langganan jika mode percent',
  `commission_mode` ENUM('recurring', 'first_only') NOT NULL DEFAULT 'recurring',
  `whitelabel_commission_enabled` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Aktifkan komisi affiliate jual lisensi white-label',
  `whitelabel_commission_type` ENUM('flat', 'percent') NOT NULL DEFAULT 'flat' COMMENT 'Tipe komisi jual lisensi (flat Rp atau persen)',
  `whitelabel_commission_flat` INT UNSIGNED NOT NULL DEFAULT 10000 COMMENT 'Komisi flat per lisensi white-label terjual (Rp)',
  `whitelabel_commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00 COMMENT 'Komisi persen jual lisensi jika mode percent',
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
  `subscription_commission_type` ENUM('flat', 'percent') NOT NULL DEFAULT 'flat',
  `subscription_commission_flat` INT UNSIGNED NOT NULL DEFAULT 10000 COMMENT 'Komisi flat per penjualan langganan untuk mitra ini (Rp)',
  `commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 20.00 COMMENT 'Komisi persen langganan untuk mitra ini',
  `whitelabel_commission_type` ENUM('flat', 'percent') NOT NULL DEFAULT 'flat',
  `whitelabel_commission_flat` INT UNSIGNED NOT NULL DEFAULT 10000 COMMENT 'Komisi flat per lisensi white-label untuk mitra ini (Rp)',
  `whitelabel_commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00 COMMENT 'Komisi persen jual lisensi untuk mitra ini',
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
  `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'
  ) NOT NULL,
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
  `operating_hours` VARCHAR(120) NULL,
  `public_bio` TEXT NULL,
  `public_page_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `principal_name` VARCHAR(150) NULL,
  `treasurer_name` VARCHAR(150) NULL,
  `footer_note` VARCHAR(255) NULL,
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
  `license_id` VARCHAR(64) NULL,
  `tenant_name` VARCHAR(180) NOT NULL,
  `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'
  ) NOT NULL,
  `event_type` VARCHAR(120) NOT NULL,
  `commission_source` ENUM('subscription', 'whitelabel') NOT NULL DEFAULT 'subscription',
  `commission_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'flat',
  `sale_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `commission_amount` BIGINT UNSIGNED NOT NULL DEFAULT 10000,
  `status` ENUM('pending', 'paid') NOT NULL DEFAULT 'pending',
  `payout_ref` VARCHAR(100) NULL,
  `paid_at` DATE NULL,
  `created_at` DATE NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_comm_affiliate` (`affiliate_id`),
  KEY `idx_comm_tenant` (`tenant_id`),
  KEY `idx_comm_license` (`license_id`),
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

CREATE TABLE IF NOT EXISTS `tenant_push_subscriptions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_tenant_push_endpoint` (`tenant_id`, `endpoint`(255)),
  KEY `idx_tenant_push_tenant` (`tenant_id`, `is_active`),
  KEY `idx_tenant_push_user` (`user_id`),
  CONSTRAINT `fk_tenant_push_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 4. MANAJEMEN LISENSI STANDALONE WHITE-LABEL (UUID / ALPHANUMERIC + ECDSA P-256)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `standalone_signing_keys` (
  `key_id` VARCHAR(80) NOT NULL,
  `algorithm` VARCHAR(40) NOT NULL DEFAULT 'ECDSA-P256-SHA256',
  `public_jwk_json` JSON NOT NULL,
  `private_jwk_encrypted` TEXT NULL COMMENT 'Simpan hanya di server SuperAdmin dalam kondisi terenkripsi',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`key_id`),
  KEY `idx_signing_keys_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `standalone_licenses` (
  `id` VARCHAR(64) NOT NULL,
  `license_id` VARCHAR(60) NOT NULL,
  `key_format` ENUM('alphanumeric', 'uuid') NOT NULL DEFAULT 'alphanumeric',
  `serial_key` VARCHAR(80) NOT NULL COMMENT 'Kode lisensi UUID v4 atau AlphaNumeric (MDG-APP-XXXX-XXXX-XXXX)',
  `source_tenant_id` VARCHAR(64) NULL,
  `brand_name` VARCHAR(180) NOT NULL,
  `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice'
  ) NOT NULL,
  `domain` VARCHAR(180) NOT NULL,
  `buyer_name` VARCHAR(180) NOT NULL,
  `buyer_wa` VARCHAR(30) NULL,
  `support_wa` VARCHAR(30) NULL,
  `buyout_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `license_tier` ENUM('lifetime', 'timed', 'annual') NOT NULL DEFAULT 'lifetime',
  `duration_days` INT UNSIGNED NULL COMMENT 'NULL jika lifetime; jumlah hari aktif jika berjangka',
  `expires_at` DATE NULL,
  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#059669',
  `logo_url` TEXT NULL,
  `white_label` TINYINT(1) NOT NULL DEFAULT 1,
  `allow_localhost` TINYINT(1) NOT NULL DEFAULT 1,
  `referred_by` VARCHAR(64) NULL,
  `referred_code` VARCHAR(40) NULL,
  `affiliate_commission_recorded` TINYINT(1) NOT NULL DEFAULT 0,
  `status` ENUM('active', 'pending', 'revoked') NOT NULL DEFAULT 'active',
  `revision` INT UNSIGNED NOT NULL DEFAULT 1,
  `license_key` TEXT NOT NULL COMMENT 'Token kriptografi ECDSA P-256 (MDIGI1.<payload>.<sig>)',
  `public_jwk_json` JSON NULL,
  `key_id` VARCHAR(80) NULL,
  `issued_at` DATE NOT NULL,
  `activated_at` DATE NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wl_license_id` (`license_id`),
  UNIQUE KEY `uq_wl_serial_key` (`serial_key`),
  KEY `idx_wl_domain` (`domain`),
  KEY `idx_wl_app_status` (`app_type`, `status`),
  KEY `idx_wl_expires` (`expires_at`),
  KEY `idx_wl_referred_by` (`referred_by`),
  CONSTRAINT `fk_wl_source_tenant`
    FOREIGN KEY (`source_tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_wl_affiliate`
    FOREIGN KEY (`referred_by`) REFERENCES `affiliates` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_wl_signing_key`
    FOREIGN KEY (`key_id`) REFERENCES `standalone_signing_keys` (`key_id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `standalone_license_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `license_ref_id` VARCHAR(64) NOT NULL,
  `action` ENUM('issued', 'activated', 'reissued', 'status_changed', 'revoked', 'verified', 'zip_exported') NOT NULL,
  `actor_username` VARCHAR(150) NULL,
  `client_domain` VARCHAR(180) NULL,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_wl_logs_lic` (`license_ref_id`, `created_at`),
  CONSTRAINT `fk_wl_logs_license`
    FOREIGN KEY (`license_ref_id`) REFERENCES `standalone_licenses` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. MODUL 1: SEKOLAH (SPP, TABUNGAN SISWA, GAJI GURU)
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
-- 6. MODUL 2: PERCETAKAN (BAHAN, FINISHING, ORDER PRODUKSI)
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
-- 7. MODUL 3: TOKO / KASIR POS (PRODUK, TRANSAKSI, DETAIL ITEM)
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
-- 8. MODUL 4: LAUNDRY (LAYANAN, PARFUM, NOTA ORDER & ITEM)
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
-- 9. MODUL 5: APOTEK (OBAT/BATCH/ED, PENJUALAN & RESEP)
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
-- 10. MODUL 6: KLINIK & BIDAN (PASIEN RM, LAYANAN, KUNJUNGAN)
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
-- 11. MODUL 7: BENGKEL (JASA, SPAREPART, WORK ORDER)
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
-- 12. MODUL 8: BIMBEL & KURSUS (PAKET, SISWA, TENTOR, SESI, PEMBAYARAN, HONOR)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `bimbel_packages` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `program` VARCHAR(100) NOT NULL,
  `sessions` INT UNSIGNED NOT NULL DEFAULT 8,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bimbel_pkg_tenant` (`tenant_id`),
  CONSTRAINT `fk_bimbel_pkg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_students` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `level` VARCHAR(80) NOT NULL,
  `program` VARCHAR(100) NOT NULL,
  `package_name` VARCHAR(180) NULL,
  `quota_total` INT UNSIGNED NOT NULL DEFAULT 0,
  `quota_remaining` INT UNSIGNED NOT NULL DEFAULT 0,
  `parent_name` VARCHAR(150) NULL,
  `parent_wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bimbel_stu_tenant` (`tenant_id`),
  CONSTRAINT `fk_bimbel_stu_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_tutors` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `subject` VARCHAR(150) NOT NULL,
  `rate_per_session` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bimbel_tut_tenant` (`tenant_id`),
  CONSTRAINT `fk_bimbel_tut_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_sessions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_bimbel_ses_date` (`tenant_id`, `session_date`),
  CONSTRAINT `fk_bimbel_ses_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bimbel_ses_student`
    FOREIGN KEY (`student_id`) REFERENCES `bimbel_students` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bimbel_ses_tutor`
    FOREIGN KEY (`tutor_id`) REFERENCES `bimbel_tutors` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_payments` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_bimbel_pay_receipt` (`tenant_id`, `receipt_no`),
  CONSTRAINT `fk_bimbel_pay_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bimbel_pay_student`
    FOREIGN KEY (`student_id`) REFERENCES `bimbel_students` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bimbel_tutor_payouts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_bimbel_payout_slip` (`tenant_id`, `slip_no`),
  CONSTRAINT `fk_bimbel_payout_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bimbel_payout_tutor`
    FOREIGN KEY (`tutor_id`) REFERENCES `bimbel_tutors` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 13. MODUL 9: PESANTREN & TAHFIDZ (SANTRI, SYAHRIAH, SETORAN, DOMPET, PERIZINAN)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pesantren_santri` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `nis` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `kamar` VARCHAR(100) NULL,
  `halaqah` VARCHAR(120) NULL,
  `current_juz` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `wali` VARCHAR(150) NULL,
  `wa` VARCHAR(30) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pesantren_nis` (`tenant_id`, `nis`),
  CONSTRAINT `fk_pesantren_santri_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_bills` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_pesantren_bills_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_pesantren_bills_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_pesantren_bills_santri`
    FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_tahfidz` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_pesantren_thf_santri` (`tenant_id`, `santri_id`),
  CONSTRAINT `fk_pesantren_thf_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_pesantren_thf_santri`
    FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_wallet_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `tx_date` DATE NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `type` ENUM('topup', 'spend') NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `note` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pesantren_wtx_santri` (`tenant_id`, `santri_id`),
  CONSTRAINT `fk_pesantren_wtx_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_pesantren_wtx_santri`
    FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pesantren_permits` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `santri_id` VARCHAR(64) NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `picker` VARCHAR(150) NOT NULL,
  `date_out` DATE NOT NULL,
  `date_return` DATE NULL,
  `status` ENUM('Di Luar Pondok', 'Sudah Kembali') NOT NULL DEFAULT 'Di Luar Pondok',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pesantren_prm_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_pesantren_prm_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_pesantren_prm_santri`
    FOREIGN KEY (`santri_id`) REFERENCES `pesantren_santri` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 14. MODUL 10: PAUD & DAYCARE (ANAK, LOG HARIAN, ANTAR-JEMPUT, TAGIHAN)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `paud_children` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `group_name` VARCHAR(80) NOT NULL,
  `age_label` VARCHAR(40) NULL,
  `parent_name` VARCHAR(150) NULL,
  `parent_wa` VARCHAR(30) NULL,
  `authorized_pickups` TEXT NULL,
  `allergies` VARCHAR(255) NULL,
  `monthly_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_paud_child_tenant` (`tenant_id`),
  CONSTRAINT `fk_paud_child_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_daily_logs` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_paud_logs_date` (`tenant_id`, `log_date`),
  CONSTRAINT `fk_paud_logs_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_paud_logs_child`
    FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_pickups` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_paud_pickup_date` (`tenant_id`, `pickup_date`),
  CONSTRAINT `fk_paud_pickup_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_paud_pickup_child`
    FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paud_bills` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_paud_bills_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_paud_bills_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_paud_bills_child`
    FOREIGN KEY (`child_id`) REFERENCES `paud_children` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 15. MODUL 11: CUCI MOBIL & MOTOR (TIM CUCI, LAYANAN, MEMBER LOYALTI, ORDER)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cucimobil_washers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `role_label` VARCHAR(100) NULL,
  `commission_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
  `commission_value` INT UNSIGNED NOT NULL DEFAULT 25,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cw_washer_tenant` (`tenant_id`),
  CONSTRAINT `fk_cw_washer_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `vehicle_size` VARCHAR(60) NOT NULL DEFAULT 'Semua',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `is_addon` TINYINT(1) NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cw_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_cw_srv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_cw_member_plate` (`tenant_id`, `plate_no`),
  CONSTRAINT `fk_cw_member_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cucimobil_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_cw_order_receipt` (`tenant_id`, `receipt_no`),
  KEY `idx_cw_order_stage` (`tenant_id`, `stage`),
  CONSTRAINT `fk_cw_order_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_cw_order_washer`
    FOREIGN KEY (`washer_id`) REFERENCES `cucimobil_washers` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 16. MODUL 12: BARBERSHOP & SALON (CAPSTER, LAYANAN, PRODUK, BOOKING, TRANSAKSI)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `barbershop_capsters` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(150) NULL,
  `service_comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 35.00,
  `product_comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bb_cap_tenant` (`tenant_id`),
  CONSTRAINT `fk_bb_cap_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Haircut',
  `duration_label` VARCHAR(30) NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bb_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_bb_srv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_products` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bb_prd_tenant` (`tenant_id`),
  CONSTRAINT `fk_bb_prd_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_bookings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_bb_bk_date` (`tenant_id`, `booking_date`),
  CONSTRAINT `fk_bb_bk_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bb_bk_capster`
    FOREIGN KEY (`capster_id`) REFERENCES `barbershop_capsters` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_customers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `wa` VARCHAR(30) NULL,
  `favorite_capster` VARCHAR(150) NULL,
  `last_style` VARCHAR(180) NULL,
  `last_visit` DATE NULL,
  `visits` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bb_cust_tenant` (`tenant_id`),
  CONSTRAINT `fk_bb_cust_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `barbershop_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_bb_tx_receipt` (`tenant_id`, `receipt_no`),
  KEY `idx_bb_tx_date` (`tenant_id`, `tx_date`),
  CONSTRAINT `fk_bb_tx_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bb_tx_capster`
    FOREIGN KEY (`capster_id`) REFERENCES `barbershop_capsters` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 17. MODUL 13: SERVIS HP & LAPTOP (TEKNISI, SPAREPART, TIKET SERVIS & GARANSI)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `servishp_technicians` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(180) NULL,
  `comm_pct` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sh_tech_tenant` (`tenant_id`),
  CONSTRAINT `fk_sh_tech_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `servishp_parts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sh_part_sku` (`tenant_id`, `sku`),
  CONSTRAINT `fk_sh_part_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `servishp_tickets` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_sh_ticket_no` (`tenant_id`, `ticket_no`),
  KEY `idx_sh_ticket_stage` (`tenant_id`, `stage`),
  CONSTRAINT `fk_sh_ticket_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_sh_ticket_tech`
    FOREIGN KEY (`tech_id`) REFERENCES `servishp_technicians` (`id`)
    ON DELETE SET NULL,
  CONSTRAINT `fk_sh_ticket_part`
    FOREIGN KEY (`part_id`) REFERENCES `servishp_parts` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 18. MODUL 14: RENTAL MOBIL, KAMERA & ALAT (UNIT ARMADA & TRANSAKSI SEWA)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `rental_units` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(60) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Mobil',
  `daily_rate` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `late_fee_per_hour` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `default_deposit` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Tersedia', 'Disewa', 'Servis') NOT NULL DEFAULT 'Tersedia',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_rnt_unit_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_rnt_unit_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rental_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_rnt_order_code` (`tenant_id`, `code`),
  KEY `idx_rnt_order_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_rnt_order_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_rnt_order_unit`
    FOREIGN KEY (`unit_id`) REFERENCES `rental_units` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 19. MODUL 15: TOKO ONLINE & KATALOG UMKM (CONFIG, PRODUK, ORDER & ITEM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `tokoonline_settings` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `tagline` VARCHAR(255) NULL,
  `open_hours` VARCHAR(80) NULL,
  `free_shipping_min` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `local_courier_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `expedition_fee` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `allow_cod` TINYINT(1) NOT NULL DEFAULT 1,
  `media_config_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_to_settings_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tokoonline_products` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_to_prd_sku` (`tenant_id`, `sku`),
  CONSTRAINT `fk_to_prd_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tokoonline_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_to_order_no` (`tenant_id`, `order_no`),
  KEY `idx_to_order_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_to_order_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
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
  KEY `idx_to_items_order` (`order_id`),
  CONSTRAINT `fk_to_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `tokoonline_orders` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_to_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `tokoonline_products` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 20. MODUL 16: UNDANGAN DIGITAL PERNIKAHAN & ACARA RESMI INSTANSI
-- ============================================================================

CREATE TABLE IF NOT EXISTS `undangan_events` (
  `tenant_id` VARCHAR(64) NOT NULL,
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
  `event_config_json` JSON NULL COMMENT 'Data mempelai, kop surat instansi, sesi acara, cerita & amplop digital',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_und_event_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_gallery` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `caption` VARCHAR(180) NULL,
  `image_url` MEDIUMTEXT NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_und_gal_tenant` (`tenant_id`),
  CONSTRAINT `fk_und_gal_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_guests` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_und_guest_ticket` (`tenant_id`, `ticket_code`),
  KEY `idx_und_guest_rsvp` (`tenant_id`, `rsvp_status`),
  CONSTRAINT `fk_und_guest_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `undangan_wishes` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `guest_name` VARCHAR(150) NOT NULL,
  `status` ENUM('Hadir', 'Ragu', 'Tidak Hadir') NOT NULL DEFAULT 'Hadir',
  `message` TEXT NOT NULL,
  `wish_date` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_und_wish_tenant` (`tenant_id`, `wish_date`),
  CONSTRAINT `fk_und_wish_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 21. MODUL: HRIS, ABSENSI GPS & PAYROLL UMKM (MULTI-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `hris_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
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
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_hris_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_shifts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `start_time` VARCHAR(10) NOT NULL DEFAULT '08:00',
  `end_time` VARCHAR(10) NOT NULL DEFAULT '17:00',
  `break_min` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  PRIMARY KEY (`id`),
  KEY `idx_hris_shift_tenant` (`tenant_id`),
  CONSTRAINT `fk_hris_shift_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_employees` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_hris_emp_nik` (`tenant_id`, `nik`),
  KEY `idx_hris_emp_div` (`tenant_id`, `division`, `status`),
  CONSTRAINT `fk_hris_emp_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_attendance` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_hris_att_date` (`tenant_id`, `att_date`, `employee_id`),
  CONSTRAINT `fk_hris_att_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_hris_att_emp`
    FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_leaves` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_hris_lv_status` (`tenant_id`, `status`, `start_date`),
  CONSTRAINT `fk_hris_lv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_hris_lv_emp`
    FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hris_payrolls` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_hris_pay_period_emp` (`tenant_id`, `period`, `employee_id`),
  CONSTRAINT `fk_hris_pay_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_hris_pay_emp`
    FOREIGN KEY (`employee_id`) REFERENCES `hris_employees` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22. MODUL: E-OFFICE, PERSURATAN & ARSIP DIGITAL (MULTI-TENANT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `eoffice_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `org_code` VARCHAR(30) NOT NULL DEFAULT 'SKN',
  `city` VARCHAR(100) NOT NULL DEFAULT 'Jakarta',
  `signer_name` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  `signer_title` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  `signer_nip` VARCHAR(60) NULL,
  `letterhead_sub` VARCHAR(255) NULL,
  `units_json` JSON NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_eo_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_classifications` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `retention_years` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (`tenant_id`, `code`),
  CONSTRAINT `fk_eo_cls_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_incoming` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_eo_in_agenda` (`tenant_id`, `agenda_no`),
  KEY `idx_eo_in_status` (`tenant_id`, `status`, `received_date`),
  CONSTRAINT `fk_eo_in_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_outgoing` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_eo_out_no` (`tenant_id`, `letter_no`),
  KEY `idx_eo_out_status` (`tenant_id`, `status`, `letter_date`),
  CONSTRAINT `fk_eo_out_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_dispositions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_eo_disp_status` (`tenant_id`, `status`, `deadline`),
  CONSTRAINT `fk_eo_disp_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_eo_disp_in`
    FOREIGN KEY (`incoming_id`) REFERENCES `eoffice_incoming` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_archives` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_eo_arc_class` (`tenant_id`, `classification`, `retention_until`),
  CONSTRAINT `fk_eo_arc_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_minutes` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_eo_mom_date` (`tenant_id`, `meeting_date`),
  CONSTRAINT `fk_eo_mom_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eoffice_memos` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_eo_memo_no` (`tenant_id`, `memo_no`),
  CONSTRAINT `fk_eo_memo_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 23. DATA AWAL PLATFORM (18 APLIKASI AKTIF, TANPA KATA SANDI HARDCODED)
-- ============================================================================

INSERT INTO `platform_settings` (
  `id`, `brand_name`, `owner_name`, `owner_email`, `owner_wa`,
  `price_monthly`, `price_buyout`, `yearly_months`, `warning_days`, `demo_public_enabled`,
  `enabled_apps_json`, `app_buyout_prices_json`, `owner_initialized`
) VALUES (
  1, 'mdigi.my.id', 'Admin mdigi.my.id', 'halo@mdigi.my.id', '6281234567890',
  29000, 199000, 10, 5, 1,
  JSON_OBJECT(
    'sekolah', TRUE, 'percetakan', TRUE, 'toko', TRUE, 'laundry', TRUE,
    'apotek', TRUE, 'klinik', TRUE, 'bengkel', TRUE, 'bimbel', TRUE,
    'pesantren', TRUE, 'paud', TRUE, 'cucimobil', TRUE, 'barbershop', TRUE,
    'servishp', TRUE, 'rental', TRUE, 'tokoonline', TRUE, 'undangan', TRUE,
    'hris', TRUE, 'eoffice', TRUE
  ),
  JSON_OBJECT(
    'sekolah', 199000, 'percetakan', 199000, 'toko', 199000, 'laundry', 199000,
    'apotek', 199000, 'klinik', 199000, 'bengkel', 199000, 'bimbel', 199000,
    'pesantren', 199000, 'paud', 199000, 'cucimobil', 199000, 'barbershop', 199000,
    'servishp', 199000, 'rental', 199000, 'tokoonline', 199000, 'undangan', 199000,
    'hris', 199000, 'eoffice', 199000
  ),
  0
) ON DUPLICATE KEY UPDATE
  `enabled_apps_json` = VALUES(`enabled_apps_json`),
  `price_buyout` = VALUES(`price_buyout`),
  `app_buyout_prices_json` = VALUES(`app_buyout_prices_json`);

INSERT INTO `affiliate_settings` (
  `id`,
  `subscription_commission_enabled`, `subscription_commission_type`, `subscription_commission_flat`, `default_commission_pct`, `commission_mode`,
  `whitelabel_commission_enabled`, `whitelabel_commission_type`, `whitelabel_commission_flat`, `whitelabel_commission_pct`,
  `min_payout`
) VALUES (
  1,
  1, 'flat', 10000, 20.00, 'recurring',
  1, 'flat', 10000, 10.00,
  50000
) ON DUPLICATE KEY UPDATE
  `subscription_commission_enabled` = VALUES(`subscription_commission_enabled`),
  `subscription_commission_type` = VALUES(`subscription_commission_type`),
  `subscription_commission_flat` = VALUES(`subscription_commission_flat`),
  `default_commission_pct` = VALUES(`default_commission_pct`),
  `whitelabel_commission_enabled` = VALUES(`whitelabel_commission_enabled`),
  `whitelabel_commission_type` = VALUES(`whitelabel_commission_type`),
  `whitelabel_commission_flat` = VALUES(`whitelabel_commission_flat`),
  `whitelabel_commission_pct` = VALUES(`whitelabel_commission_pct`);

SET FOREIGN_KEY_CHECKS = 1;
