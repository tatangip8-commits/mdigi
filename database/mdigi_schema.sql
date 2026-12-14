-- ============================================================================
-- mdigi.my.id — Platform Multi-Tenant Database Schema v2.12.0 (MySQL 8.0+ / MariaDB 10.4+)
-- Mencakup: SuperAdmin, Analitik Visitor Web, Multi-Tenant (35 Modul Aplikasi),
--           Kontribusi Sukarela 1 Bulan (Pengabdian Masyarakat), Catatan Rilis,
--           Artikel Blog SEO, Request Aplikasi Custom & Lisensi White-Label Beli Putus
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
  `owner_wa` VARCHAR(30) NOT NULL DEFAULT '6285946000019',
  `office_address` VARCHAR(255) NOT NULL DEFAULT 'Jl. Sumberkepuh Ds.Butuh Kec.Kras Kab.Kediri Jawa Timur 64172',
  `owner_bank` VARCHAR(255) NOT NULL DEFAULT '',
  `owner_qris_static` TEXT NULL,
  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#ea580c',
  `app_version` VARCHAR(32) NOT NULL DEFAULT 'v2.12.0',
  `subscription_mode` ENUM('voluntary', 'fixed') NOT NULL DEFAULT 'voluntary' COMMENT 'Mode iuran langganan: voluntary (sukarela/seikhlasnya) atau fixed',
  `subscription_duration_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30 COMMENT 'Durasi perpanjangan sukarela (tetap 30 hari / 1 bulan)',
  `price_monthly` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0 = Sukarela / Seikhlasnya untuk perawatan web & server',
  `price_buyout` INT UNSIGNED NOT NULL DEFAULT 199000 COMMENT 'Biaya lisensi Beli Putus White-Label tetap',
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
  `release_notes_json` JSON NULL,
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
-- 2. MULTI-TENANT PELANGGAN, SUBDOMAIN AUTH & BUKU KAS UMUM
-- ============================================================================

CREATE TABLE IF NOT EXISTS `tenants` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `subdomain` VARCHAR(60) NOT NULL,
  `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost', 'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'
  ) NOT NULL,
  `plan` VARCHAR(80) NOT NULL DEFAULT 'Kontribusi Sukarela (1 Bulan)',
  `price_monthly` INT UNSIGNED NOT NULL DEFAULT 0,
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
  KEY `idx_tenants_expired` (`expired_date`)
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
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost', 'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'
  ) NOT NULL,
  `domain` VARCHAR(180) NOT NULL,
  `buyer_name` VARCHAR(180) NOT NULL,
  `buyer_wa` VARCHAR(30) NULL,
  `support_wa` VARCHAR(30) NULL,
  `buyout_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `license_tier` ENUM('lifetime', 'timed', 'annual') NOT NULL DEFAULT 'lifetime',
  `duration_days` INT UNSIGNED NULL COMMENT 'NULL jika lifetime; jumlah hari aktif jika berjangka',
  `expires_at` DATE NULL,
  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#ea580c',
  `logo_url` TEXT NULL,
  `white_label` TINYINT(1) NOT NULL DEFAULT 1,
  `allow_localhost` TINYINT(1) NOT NULL DEFAULT 1,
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
  CONSTRAINT `fk_wl_source_tenant`
    FOREIGN KEY (`source_tenant_id`) REFERENCES `tenants` (`id`)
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
-- 22B. MODUL CAFE, RESTO & KEDAI KOPI (F&B POS, MEJA, KDS, QR ORDER & RESEP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cafe_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `pb1_pct` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `service_pct` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `wifi_name` VARCHAR(120) NULL,
  `wifi_pass` VARCHAR(120) NULL,
  `auto_print_kitchen` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_cafe_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_tables` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `zone` VARCHAR(60) NOT NULL DEFAULT 'Indoor',
  `capacity` SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  `status` ENUM('Kosong', 'Terisi', 'Reservasi') NOT NULL DEFAULT 'Kosong',
  `active_order_id` VARCHAR(64) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cafe_table_code` (`tenant_id`, `code`),
  KEY `idx_cafe_table_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_cafe_table_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_ingredients` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'gr',
  `stock` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `min_stock` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `cost_per_unit` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `idx_cafe_ing_tenant` (`tenant_id`),
  CONSTRAINT `fk_cafe_ing_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_menus` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Makanan Utama',
  `station` ENUM('Bar Kopi', 'Dapur') NOT NULL DEFAULT 'Dapur',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `available` TINYINT(1) NOT NULL DEFAULT 1,
  `variants_json` JSON NULL,
  `recipe_json` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cafe_menu_cat` (`tenant_id`, `category`, `available`),
  CONSTRAINT `fk_cafe_menu_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cafe_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_cafe_order_no` (`tenant_id`, `order_no`),
  KEY `idx_cafe_order_date` (`tenant_id`, `order_date`, `payment_status`),
  KEY `idx_cafe_order_kds` (`tenant_id`, `kitchen_status`),
  CONSTRAINT `fk_cafe_order_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22C. MODUL KOST & KONTRAKAN (DENAH KAMAR, TAGIHAN KWH/AIR, DEPOSIT & KOMPLAIN)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `kost_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `kwh_rate` INT UNSIGNED NOT NULL DEFAULT 1700,
  `water_flat` INT UNSIGNED NOT NULL DEFAULT 50000,
  `trash_wifi_fee` INT UNSIGNED NOT NULL DEFAULT 50000,
  `late_fee_per_day` INT UNSIGNED NOT NULL DEFAULT 25000,
  `grace_days` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `house_rules` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_kost_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_rooms` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_kost_room_code` (`tenant_id`, `code`),
  KEY `idx_kost_room_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_kost_room_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_residents` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_kost_res_status` (`tenant_id`, `status`, `room_code`),
  CONSTRAINT `fk_kost_res_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_invoices` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_kost_inv_no` (`tenant_id`, `invoice_no`),
  KEY `idx_kost_inv_period` (`tenant_id`, `period`, `status`),
  KEY `idx_kost_inv_due` (`tenant_id`, `due_date`, `status`),
  CONSTRAINT `fk_kost_inv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kost_complaints` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `room_code` VARCHAR(30) NOT NULL,
  `reporter_name` VARCHAR(150) NULL,
  `category` VARCHAR(80) NOT NULL,
  `priority` ENUM('Normal', 'Mendesak') NOT NULL DEFAULT 'Normal',
  `description` TEXT NOT NULL,
  `report_date` DATE NOT NULL,
  `status` ENUM('Baru', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  `repair_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_kost_cmp_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_kost_cmp_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22D. MODUL BILLING WIFI / RT-RW NET (PPPoE, TAGIHAN, AUTO-ISOLIR MIKROTIK, VOUCHER & ODP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `wifi_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `due_day` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  `grace_days` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `psb_fee` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  `isolir_profile` VARCHAR(80) NOT NULL DEFAULT 'isolir-tagihan',
  `mikrotik_host` VARCHAR(80) NULL,
  `cs_hours` VARCHAR(80) NULL,
  `wa_footer` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_wifi_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_packages` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `speed_label` VARCHAR(60) NOT NULL,
  `monthly_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `mikrotik_profile` VARCHAR(80) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_wifi_pkg_tenant` (`tenant_id`),
  CONSTRAINT `fk_wifi_pkg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_odps` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `area` VARCHAR(150) NOT NULL,
  `location_note` VARCHAR(255) NULL,
  `total_ports` SMALLINT UNSIGNED NOT NULL DEFAULT 8,
  `status` ENUM('Normal', 'Penuh', 'Gangguan') NOT NULL DEFAULT 'Normal',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wifi_odp_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_wifi_odp_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_customers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_wifi_cust_code` (`tenant_id`, `customer_code`),
  KEY `idx_wifi_cust_status` (`tenant_id`, `status`, `odp_code`),
  CONSTRAINT `fk_wifi_cust_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_invoices` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_wifi_inv_no` (`tenant_id`, `invoice_no`),
  KEY `idx_wifi_inv_period` (`tenant_id`, `period`, `status`),
  KEY `idx_wifi_inv_due` (`tenant_id`, `due_date`, `status`),
  CONSTRAINT `fk_wifi_inv_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_vouchers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `profile_name` VARCHAR(80) NOT NULL,
  `duration_label` VARCHAR(40) NOT NULL,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Tersedia', 'Terjual') NOT NULL DEFAULT 'Tersedia',
  `sold_date` DATE NULL,
  `created_date` DATE NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wifi_vch_code` (`tenant_id`, `code`),
  KEY `idx_wifi_vch_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_wifi_vch_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wifi_tickets` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_wifi_tk_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_wifi_tk_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22E. MODUL BOOKING LAPANGAN OLAHRAGA (PADEL, BADMINTON, FUTSAL & MINI SOCCER)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `sport_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `open_hour` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `close_hour` TINYINT UNSIGNED NOT NULL DEFAULT 23,
  `prime_start_hour` TINYINT UNSIGNED NOT NULL DEFAULT 17,
  `dp_min_pct` TINYINT UNSIGNED NOT NULL DEFAULT 50,
  `cancel_cutoff_hours` TINYINT UNSIGNED NOT NULL DEFAULT 6,
  `wa_footer` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_sport_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_courts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(140) NOT NULL,
  `sport_type` ENUM('Padel', 'Badminton', 'Futsal', 'Mini Soccer', 'Tenis') NOT NULL DEFAULT 'Padel',
  `surface` VARCHAR(150) NULL,
  `rate_regular` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `rate_prime` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Perawatan') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sport_court_code` (`tenant_id`, `code`),
  KEY `idx_sport_court_type` (`tenant_id`, `sport_type`, `status`),
  CONSTRAINT `fk_sport_court_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_addons` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(140) NOT NULL,
  `category` ENUM('Sewa Alat', 'Minuman & Kantin', 'Perlengkapan') NOT NULL DEFAULT 'Sewa Alat',
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT UNSIGNED NOT NULL DEFAULT 0,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pcs',
  PRIMARY KEY (`id`),
  KEY `idx_sport_addon_cat` (`tenant_id`, `category`),
  CONSTRAINT `fk_sport_addon_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_sport_mbr_code` (`tenant_id`, `member_code`),
  KEY `idx_sport_mbr_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_sport_mbr_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_bookings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_sport_bk_no` (`tenant_id`, `booking_no`),
  KEY `idx_sport_bk_slot` (`tenant_id`, `booking_date`, `court_id`, `status`),
  CONSTRAINT `fk_sport_bk_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sport_addon_sales` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sale_no` VARCHAR(50) NOT NULL,
  `sale_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  `booking_no` VARCHAR(50) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sport_sale_no` (`tenant_id`, `sale_no`),
  KEY `idx_sport_sale_date` (`tenant_id`, `sale_date`),
  CONSTRAINT `fk_sport_sale_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22F. MODUL KOPERASI SIMPAN PINJAM (KSP) — SIMPANAN, PINJAMAN, ANGSURAN & SHU
-- ============================================================================

CREATE TABLE IF NOT EXISTS `ksp_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `simpanan_pokok` BIGINT UNSIGNED NOT NULL DEFAULT 100000,
  `simpanan_wajib` BIGINT UNSIGNED NOT NULL DEFAULT 50000,
  `interest_rate_pct` DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  `interest_type` ENUM('Flat', 'Menurun') NOT NULL DEFAULT 'Flat',
  `admin_fee_pct` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `late_fee_pct_day` DECIMAL(5,2) NOT NULL DEFAULT 0.20,
  `shu_modal_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `shu_usaha_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_ksp_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_ksp_member_no` (`tenant_id`, `member_no`),
  KEY `idx_ksp_member_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_ksp_member_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_savings_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_ksp_sav_no` (`tenant_id`, `tx_no`),
  KEY `idx_ksp_sav_date` (`tenant_id`, `tx_date`, `member_id`),
  CONSTRAINT `fk_ksp_sav_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_loans` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_ksp_loan_no` (`tenant_id`, `loan_no`),
  KEY `idx_ksp_loan_status` (`tenant_id`, `status`, `member_id`),
  CONSTRAINT `fk_ksp_loan_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_installments` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_ksp_inst_no` (`tenant_id`, `installment_no`),
  KEY `idx_ksp_inst_due` (`tenant_id`, `due_date`, `status`),
  CONSTRAINT `fk_ksp_inst_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ksp_shu_periods` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `fiscal_year` SMALLINT UNSIGNED NOT NULL,
  `total_shu` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `shu_modal_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `shu_usaha_pct` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  `status` ENUM('Draft', 'Dibagikan') NOT NULL DEFAULT 'Draft',
  `distributed_date` DATE NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ksp_shu_year` (`tenant_id`, `fiscal_year`),
  CONSTRAINT `fk_ksp_shu_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22G. MODUL GYM, FITNESS & STUDIO (PILATES / YOGA)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `gym_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `open_hours` VARCHAR(80) NOT NULL DEFAULT '06:00 - 22:00 WIB',
  `daily_pass_price` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  `max_freeze_days` SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  `remind_before_days` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `studio_rooms` VARCHAR(255) NULL,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_gym_config_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_plans` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Gym Membership',
  `duration_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  `visit_quota` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gym_plan_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_gym_plans_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_trainers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `specialty` VARCHAR(150) NULL,
  `phone` VARCHAR(30) NULL,
  `pt_rate_per_session` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  `class_fee` BIGINT UNSIGNED NOT NULL DEFAULT 120000,
  `sessions_done` INT UNSIGNED NOT NULL DEFAULT 0,
  `classes_taught` INT UNSIGNED NOT NULL DEFAULT 0,
  `commission_unpaid` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` ENUM('Aktif', 'Cuti', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  KEY `idx_gym_trainers_tenant` (`tenant_id`, `status`),
  CONSTRAINT `fk_gym_trainers_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gym_member_no` (`tenant_id`, `member_no`),
  KEY `idx_gym_member_exp` (`tenant_id`, `status`, `expires_at`),
  CONSTRAINT `fk_gym_members_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_classes` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_gym_class_date` (`tenant_id`, `schedule_date`, `start_time`),
  CONSTRAINT `fk_gym_classes_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_checkins` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  KEY `idx_gym_checkin_date` (`tenant_id`, `checkin_date`),
  CONSTRAINT `fk_gym_checkins_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gym_payments` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gym_pay_inv` (`tenant_id`, `invoice_no`),
  KEY `idx_gym_pay_date` (`tenant_id`, `tx_date`),
  CONSTRAINT `fk_gym_payments_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22H. MODUL KAS RT/RW, IURAN WARGA & DKM MASJID (IPL, SURAT PENGANTAR & 4 POS KAS DKM)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `warga_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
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
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_warga_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_households` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_warga_house_no` (`tenant_id`, `house_no`),
  KEY `idx_warga_house_status` (`tenant_id`, `occupancy_status`, `is_active`),
  CONSTRAINT `fk_warga_households_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_dues` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_warga_bill_no` (`tenant_id`, `bill_no`),
  KEY `idx_warga_dues_period` (`tenant_id`, `period_month`, `status`),
  KEY `idx_warga_dues_due` (`tenant_id`, `due_date`, `status`),
  CONSTRAINT `fk_warga_dues_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_letters` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_warga_letter_no` (`tenant_id`, `letter_no`),
  KEY `idx_warga_letters_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_warga_letters_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_dkm_tx` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_warga_dkm_no` (`tenant_id`, `tx_no`),
  KEY `idx_warga_dkm_date` (`tenant_id`, `tx_date`, `fund_type`),
  CONSTRAINT `fk_warga_dkm_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_announcements` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `publish_date` DATE NOT NULL,
  `event_date` DATE NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Rapat Warga',
  `title` VARCHAR(180) NOT NULL,
  `location` VARCHAR(150) NULL,
  `content` TEXT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_warga_ann_date` (`tenant_id`, `publish_date`),
  CONSTRAINT `fk_warga_ann_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warga_reports` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `report_date` DATE NOT NULL,
  `house_no` VARCHAR(30) NULL,
  `reporter_name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Lingkungan',
  `description` TEXT NOT NULL,
  `status` ENUM('Baru','Diproses','Selesai') NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (`id`),
  KEY `idx_warga_rep_status` (`tenant_id`, `status`),
  CONSTRAINT `fk_warga_rep_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22I. MODUL PET SHOP, GROOMING & PET HOTEL (app_type = 'petshop')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pet_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `open_hours` VARCHAR(80) NOT NULL DEFAULT '08:00 - 20:00 WIB',
  `groomer_commission_pct` TINYINT UNSIGNED NOT NULL DEFAULT 20,
  `late_pickup_fee` BIGINT UNSIGNED NOT NULL DEFAULT 25000,
  `vaccine_remind_days` TINYINT UNSIGNED NOT NULL DEFAULT 14,
  `wa_footer` TEXT NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_pet_cfg_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_products` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(40) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT 'Pakan Kucing',
  `cost_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `sell_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `stock` INT UNSIGNED NOT NULL DEFAULT 0,
  `min_stock` INT UNSIGNED NOT NULL DEFAULT 3,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pack',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pet_prod_sku` (`tenant_id`, `sku`),
  KEY `idx_pet_prod_stock` (`tenant_id`, `stock`),
  CONSTRAINT `fk_pet_prod_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_profiles` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_pet_code` (`tenant_id`, `pet_code`),
  KEY `idx_pet_vaccine` (`tenant_id`, `next_vaccine_date`),
  CONSTRAINT `fk_pet_profiles_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_groomings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_pet_grm_no` (`tenant_id`, `order_no`),
  KEY `idx_pet_grm_stage` (`tenant_id`, `stage`, `groom_date`),
  CONSTRAINT `fk_pet_grm_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_kennels` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `pet_type` VARCHAR(60) NOT NULL DEFAULT 'Kucing',
  `nightly_rate` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  `status` ENUM('Tersedia','Terisi','Sterilisasi') NOT NULL DEFAULT 'Tersedia',
  `current_pet_name` VARCHAR(120) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pet_kennel_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_pet_kennels_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_hotel_stays` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_pet_stay_no` (`tenant_id`, `stay_no`),
  KEY `idx_pet_stay_status` (`tenant_id`, `status`, `check_out`),
  CONSTRAINT `fk_pet_stays_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_sales` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL,
  `tx_date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NULL,
  `items_summary` VARCHAR(255) NULL,
  `items_json` JSON NULL,
  `total` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `profit` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(40) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pet_sale_inv` (`tenant_id`, `invoice_no`),
  KEY `idx_pet_sale_date` (`tenant_id`, `tx_date`),
  CONSTRAINT `fk_pet_sales_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22J. MODUL TRAVEL UMROH & TOUR ORGANIZER (app_type = 'umroh')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `umroh_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `ppiu_license` VARCHAR(160) NULL,
  `office_hours` VARCHAR(80) NOT NULL DEFAULT '08:30 - 17:00 WIB',
  `default_agent_fee` BIGINT UNSIGNED NOT NULL DEFAULT 1500000,
  `passport_min_months` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  `pelunasan_days_before` TINYINT UNSIGNED NOT NULL DEFAULT 30,
  `wa_footer` TEXT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_umroh_config_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_packages` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_umroh_pkg_code` (`tenant_id`, `code`),
  KEY `idx_umroh_pkg_dep` (`tenant_id`, `departure_date`, `status`),
  CONSTRAINT `fk_umroh_packages_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_pilgrims` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_umroh_reg_no` (`tenant_id`, `reg_no`),
  KEY `idx_umroh_plg_pkg` (`tenant_id`, `package_id`, `doc_visa`),
  CONSTRAINT `fk_umroh_pilgrims_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_payments` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_umroh_pay_no` (`tenant_id`, `receipt_no`),
  KEY `idx_umroh_pay_date` (`tenant_id`, `pay_date`),
  CONSTRAINT `fk_umroh_payments_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_agents` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_umroh_agent_code` (`tenant_id`, `agent_code`),
  CONSTRAINT `fk_umroh_agents_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_agent_payouts` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `payout_no` VARCHAR(50) NOT NULL,
  `payout_date` DATE NOT NULL,
  `agent_id` VARCHAR(64) NULL,
  `agent_name` VARCHAR(150) NOT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `method` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_umroh_po_no` (`tenant_id`, `payout_no`),
  KEY `idx_umroh_po_date` (`tenant_id`, `payout_date`),
  CONSTRAINT `fk_umroh_agent_payouts_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `umroh_manasik` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `package_id` VARCHAR(64) NULL,
  `package_code` VARCHAR(40) NULL,
  `event_date` DATE NOT NULL,
  `event_time` VARCHAR(60) NULL,
  `title` VARCHAR(180) NOT NULL,
  `location` VARCHAR(180) NULL,
  `speaker` VARCHAR(120) NULL,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_umroh_mnk_date` (`tenant_id`, `event_date`),
  CONSTRAINT `fk_umroh_manasik_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22K. MODUL MANAJEMEN GEREJA & JEMAAT / ChMS (app_type = 'gereja')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `gereja_config` (
  `tenant_id` VARCHAR(64) NOT NULL,
  `denomination` VARCHAR(160) NULL,
  `pastor_name` VARCHAR(120) NULL,
  `church_motto` VARCHAR(255) NULL,
  `sunday_schedule` VARCHAR(255) NULL,
  `wa_footer` VARCHAR(255) NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_gereja_config_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gereja_member_no` (`tenant_id`, `member_no`),
  KEY `idx_gereja_sector` (`tenant_id`, `sector`, `status`),
  CONSTRAINT `fk_gereja_members_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gereja_srv_code` (`tenant_id`, `service_code`),
  KEY `idx_gereja_srv_date` (`tenant_id`, `service_date`, `status`),
  CONSTRAINT `fk_gereja_services_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_offerings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gereja_off_no` (`tenant_id`, `receipt_no`),
  KEY `idx_gereja_off_date` (`tenant_id`, `offering_date`, `category`),
  CONSTRAINT `fk_gereja_offerings_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_bulletins` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `edition_no` VARCHAR(40) NOT NULL,
  `publish_date` DATE NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'Warta Mingguan',
  `title` VARCHAR(180) NOT NULL,
  `bible_verse` VARCHAR(255) NULL,
  `content` TEXT NOT NULL,
  `is_pinned` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_gereja_bul_date` (`tenant_id`, `publish_date`),
  CONSTRAINT `fk_gereja_bulletins_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gereja_pastoral` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_gereja_pst_no` (`tenant_id`, `ticket_no`),
  KEY `idx_gereja_pst_status` (`tenant_id`, `status`, `request_date`),
  CONSTRAINT `fk_gereja_pastoral_tenant`
    FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22L. MODUL ZISWAF & LAZ — ZAKAT, INFAQ, SHADAQAH & WAKAF PSAK 109 (app_type = 'ziswaf')
-- ============================================================================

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

-- ============================================================================
-- 22M. MODUL PAMSIMAS / HIPPAM AIR DESA (app_type = 'pamsimas')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `pamsimas_tariffs` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `admin_fee` BIGINT NOT NULL DEFAULT 0,
  `tier1_max` INT NOT NULL DEFAULT 10,
  `tier1_rate` BIGINT NOT NULL DEFAULT 2000,
  `tier2_max` INT NOT NULL DEFAULT 20,
  `tier2_rate` BIGINT NOT NULL DEFAULT 2500,
  `tier3_rate` BIGINT NOT NULL DEFAULT 3500,
  PRIMARY KEY (`id`),
  KEY `idx_pam_tariffs_tenant` (`tenant_id`),
  CONSTRAINT `fk_pam_tariffs_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pamsimas_customers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `sr_no` VARCHAR(40) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `block` VARCHAR(100) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `tariff_code` VARCHAR(20) NOT NULL DEFAULT 'RT',
  `last_meter` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pam_sr` (`tenant_id`, `sr_no`),
  CONSTRAINT `fk_pam_customers_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pamsimas_readings` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_pam_bill` (`tenant_id`, `bill_no`),
  CONSTRAINT `fk_pam_readings_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22N. MODUL AGEN BRILINK & KONTER PPOB (app_type = 'brilink')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `brilink_wallets` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `type` VARCHAR(30) NOT NULL,
  `account_no` VARCHAR(80) NULL,
  `balance` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_bri_wallets_tenant` (`tenant_id`),
  CONSTRAINT `fk_bri_wallets_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `brilink_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_bri_ref` (`tenant_id`, `ref_no`),
  CONSTRAINT `fk_bri_tx_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22O. MODUL BANK SAMPAH DIGITAL BSU/BSI (app_type = 'banksampah')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `bs_categories` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `unit` VARCHAR(20) NOT NULL DEFAULT 'kg',
  `buy_price` BIGINT NOT NULL DEFAULT 0,
  `sell_price` BIGINT NOT NULL DEFAULT 0,
  `stock_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `idx_bs_cat_tenant` (`tenant_id`),
  CONSTRAINT `fk_bs_cat_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bs_members` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `account_no` VARCHAR(40) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `rt_rw` VARCHAR(60) NULL,
  `phone_wa` VARCHAR(30) NULL,
  `balance` BIGINT NOT NULL DEFAULT 0,
  `total_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bs_acc` (`tenant_id`, `account_no`),
  CONSTRAINT `fk_bs_members_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bs_deposits` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `receipt_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `member_id` VARCHAR(64) NOT NULL,
  `total_kg` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_amount` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bs_dep` (`tenant_id`, `receipt_no`),
  CONSTRAINT `fk_bs_dep_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22P. MODUL CATERING, NASI BOX & BAKERY PO (app_type = 'catering')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cat_menus` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(60) NOT NULL,
  `price` BIGINT NOT NULL DEFAULT 0,
  `hpp` BIGINT NOT NULL DEFAULT 0,
  `ingredients_json` JSON NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cat_menus_tenant` (`tenant_id`),
  CONSTRAINT `fk_cat_menus_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cat_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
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
  UNIQUE KEY `uq_cat_po` (`tenant_id`, `po_no`),
  CONSTRAINT `fk_cat_orders_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22Q. MODUL KONTRAKTOR, KAS PROYEK & RAB (app_type = 'kontraktor')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `knt_projects` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `client_name` VARCHAR(150) NOT NULL,
  `client_wa` VARCHAR(30) NULL,
  `contract_value` BIGINT NOT NULL DEFAULT 0,
  `rab_budget` BIGINT NOT NULL DEFAULT 0,
  `progress_pct` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Berjalan',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_knt_code` (`tenant_id`, `code`),
  CONSTRAINT `fk_knt_projects_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `knt_termins` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `inv_no` VARCHAR(40) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  `due_date` DATE NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Belum Lunas',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_knt_inv` (`tenant_id`, `inv_no`),
  CONSTRAINT `fk_knt_termins_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `knt_expenses` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `ref_no` VARCHAR(40) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `trans_date` DATE NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `vendor` VARCHAR(150) NULL,
  `amount` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_knt_exp_tenant` (`tenant_id`, `project_id`),
  CONSTRAINT `fk_knt_exp_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22R. MODUL DEPOT AIR GALON & PANGKALAN GAS LPG (app_type = 'galongas')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `gg_products` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `container_type` VARCHAR(40) NOT NULL,
  `price_retail` BIGINT NOT NULL DEFAULT 0,
  `price_warung` BIGINT NOT NULL DEFAULT 0,
  `cost` BIGINT NOT NULL DEFAULT 0,
  `stock_full` INT NOT NULL DEFAULT 0,
  `stock_empty` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_gg_prod_tenant` (`tenant_id`),
  CONSTRAINT `fk_gg_prod_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gg_customers` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `customer_type` VARCHAR(40) NOT NULL DEFAULT 'Rumah Tangga',
  `phone_wa` VARCHAR(30) NULL,
  `loyalty_stamps` INT NOT NULL DEFAULT 0,
  `borrowed_galon` INT NOT NULL DEFAULT 0,
  `borrowed_lpg3` INT NOT NULL DEFAULT 0,
  `borrowed_lpg12` INT NOT NULL DEFAULT 0,
  `debt` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_gg_cust_tenant` (`tenant_id`),
  CONSTRAINT `fk_gg_cust_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gg_orders` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `order_no` VARCHAR(40) NOT NULL,
  `trans_date` DATE NOT NULL,
  `customer_id` VARCHAR(64) NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `total` BIGINT NOT NULL DEFAULT 0,
  `delivery_status` VARCHAR(40) NOT NULL DEFAULT 'Selesai',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gg_ord` (`tenant_id`, `order_no`),
  CONSTRAINT `fk_gg_ord_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 22S. MODUL WEB PROFIL PERUSAHAAN (app_type = 'companyprofile')
-- ============================================================================

CREATE TABLE IF NOT EXISTS `cp_profiles` (
  `tenant_id` VARCHAR(64) NOT NULL,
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
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_cp_profile_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_services` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `tag` VARCHAR(80) NULL,
  `icon` VARCHAR(40) NULL,
  `description` TEXT NULL,
  `highlights_json` JSON NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_cp_srv_tenant` (`tenant_id`),
  CONSTRAINT `fk_cp_srv_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_portfolio` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `category` VARCHAR(80) NULL,
  `client` VARCHAR(150) NULL,
  `year` VARCHAR(20) NULL,
  `summary` TEXT NULL,
  `image` MEDIUMTEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_cp_port_tenant` (`tenant_id`),
  CONSTRAINT `fk_cp_port_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_team` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `role` VARCHAR(120) NULL,
  `bio` TEXT NULL,
  `photo` MEDIUMTEXT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_cp_team_tenant` (`tenant_id`),
  CONSTRAINT `fk_cp_team_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_testimonials` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `author` VARCHAR(150) NOT NULL,
  `company` VARCHAR(160) NULL,
  `quote` TEXT NOT NULL,
  `rating` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (`id`),
  KEY `idx_cp_testi_tenant` (`tenant_id`),
  CONSTRAINT `fk_cp_testi_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_faqs` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `question` VARCHAR(255) NOT NULL,
  `answer` TEXT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_cp_faq_tenant` (`tenant_id`),
  CONSTRAINT `fk_cp_faq_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cp_leads` (
  `id` VARCHAR(64) NOT NULL,
  `tenant_id` VARCHAR(64) NOT NULL,
  `created_at` DATE NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `company` VARCHAR(160) NULL,
  `phone` VARCHAR(30) NULL,
  `email` VARCHAR(150) NULL,
  `service` VARCHAR(160) NULL,
  `message` TEXT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (`id`),
  KEY `idx_cp_leads_tenant` (`tenant_id`, `status`),
  CONSTRAINT `fk_cp_leads_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 23. ANALITIK PENGUNJUNG WEB PLATFORM (VISITOR WEB DASHBOARD /admin)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `platform_web_visitor_daily` (
  `visit_date` DATE NOT NULL,
  `visitors` INT UNSIGNED NOT NULL DEFAULT 0,
  `sessions` INT UNSIGNED NOT NULL DEFAULT 0,
  `pageviews` INT UNSIGNED NOT NULL DEFAULT 0,
  `demo_clicks` INT UNSIGNED NOT NULL DEFAULT 0,
  `conversions` INT UNSIGNED NOT NULL DEFAULT 0,
  `bounces` INT UNSIGNED NOT NULL DEFAULT 0,
  `avg_duration_sec` INT UNSIGNED NOT NULL DEFAULT 0,
  `source_organic` INT UNSIGNED NOT NULL DEFAULT 0,
  `source_whatsapp` INT UNSIGNED NOT NULL DEFAULT 0,
  `source_direct` INT UNSIGNED NOT NULL DEFAULT 0,
  `source_social` INT UNSIGNED NOT NULL DEFAULT 0,
  `source_referral` INT UNSIGNED NOT NULL DEFAULT 0,
  `device_mobile` INT UNSIGNED NOT NULL DEFAULT 0,
  `device_desktop` INT UNSIGNED NOT NULL DEFAULT 0,
  `device_tablet` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_web_visitor_pages` (
  `path` VARCHAR(180) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `views` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `uniques` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `avg_sec` INT UNSIGNED NOT NULL DEFAULT 0,
  `bounce_rate` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `demo_starts` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`path`),
  KEY `idx_web_pages_views` (`views`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_web_visitor_regions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `city` VARCHAR(100) NOT NULL,
  `province` VARCHAR(100) NOT NULL DEFAULT '',
  `visitors` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `conversions` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_web_region_city` (`city`, `province`),
  KEY `idx_web_region_visitors` (`visitors`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_web_visitor_events` (
  `id` VARCHAR(64) NOT NULL,
  `visited_at` DATETIME NOT NULL,
  `visitor_id` VARCHAR(64) NULL,
  `session_id` VARCHAR(64) NULL,
  `path` VARCHAR(180) NOT NULL,
  `title` VARCHAR(180) NULL,
  `source` ENUM('organic', 'whatsapp', 'direct', 'social', 'referral') NOT NULL DEFAULT 'direct',
  `device` ENUM('mobile', 'desktop', 'tablet') NOT NULL DEFAULT 'mobile',
  `browser` VARCHAR(80) NULL,
  `city` VARCHAR(100) NULL,
  `referrer_url` VARCHAR(512) NULL,
  `utm_source` VARCHAR(80) NULL,
  `ref_code` VARCHAR(40) NULL,
  `is_new` TINYINT(1) NOT NULL DEFAULT 0,
  `is_demo` TINYINT(1) NOT NULL DEFAULT 0,
  `is_conversion` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_web_events_time` (`visited_at`),
  KEY `idx_web_events_source` (`source`, `visited_at`),
  KEY `idx_web_events_path` (`path`(120), `visited_at`),
  KEY `idx_web_events_ref` (`ref_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 23B. 7 FITUR PRO LINTAS 28 APLIKASI (SHIFT KASIR, PRINTER BLUETOOTH,
--      HUTANG/PIUTANG, AUDIT LOG STAF, LOYALITAS MEMBER & VOUCHER)
-- ============================================================================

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

-- ============================================================================
-- 23C. CATATAN RILIS BULANAN (KHUSUS MEMBER LANGGANAN) & REQUEST APLIKASI CUSTOM
-- ============================================================================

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
  `is_voluntary` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = Kontribusi sukarela perawatan web/server (1 bulan)',
  `base_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `unique_code` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `business_name` VARCHAR(180) NOT NULL,
  `target_domain` VARCHAR(180) NULL,
  `customer_name` VARCHAR(160) NULL,
  `customer_wa` VARCHAR(30) NOT NULL,
  `note` TEXT NULL,
  `payment_method` VARCHAR(40) NOT NULL DEFAULT 'wa_manual',
  `status` ENUM('baru', 'menunggu_bayar', 'lunas', 'aktif', 'batal') NOT NULL DEFAULT 'baru',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_order_code` (`order_code`),
  KEY `idx_platform_orders_status` (`status`, `created_at`),
  KEY `idx_platform_orders_amount_code` (`amount`, `unique_code`)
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

-- ============================================================================
-- 24. DATA AWAL PLATFORM (35 APLIKASI AKTIF v2.12.0, TANPA KATA SANDI HARDCODED)
-- ============================================================================

INSERT INTO `platform_settings` (
  `id`, `brand_name`, `owner_name`, `owner_email`, `owner_wa`, `office_address`,
  `theme_color`, `app_version`, `subscription_mode`, `subscription_duration_days`,
  `price_monthly`, `price_buyout`, `warning_days`, `demo_public_enabled`,
  `enabled_apps_json`, `app_buyout_prices_json`, `owner_initialized`
) VALUES (
  1, 'mdigi.my.id', 'Admin mdigi.my.id', 'halo@mdigi.my.id', '6285946000019',
  'Jl. Sumberkepuh Ds.Butuh Kec.Kras Kab.Kediri Jawa Timur 64172',
  '#ea580c', 'v2.13.0', 'voluntary', 30,
  0, 199000, 5, 1,
  JSON_OBJECT(
    'sekolah', TRUE, 'percetakan', TRUE, 'toko', TRUE, 'laundry', TRUE,
    'apotek', TRUE, 'klinik', TRUE, 'bengkel', TRUE, 'bimbel', TRUE,
    'pesantren', TRUE, 'paud', TRUE, 'cucimobil', TRUE, 'barbershop', TRUE,
    'servishp', TRUE, 'rental', TRUE, 'tokoonline', TRUE, 'undangan', TRUE,
    'hris', TRUE, 'eoffice', TRUE, 'caferesto', TRUE, 'kost', TRUE, 'rtrwnet', TRUE, 'olahraga', TRUE, 'koperasi', TRUE, 'gym', TRUE, 'warga', TRUE, 'petshop', TRUE, 'umroh', TRUE, 'gereja', TRUE, 'ziswaf', TRUE,
    'pamsimas', TRUE, 'brilink', TRUE, 'banksampah', TRUE, 'catering', TRUE, 'kontraktor', TRUE, 'galongas', TRUE, 'companyprofile', TRUE
  ),
  JSON_OBJECT(
    'sekolah', 199000, 'percetakan', 199000, 'toko', 199000, 'laundry', 199000,
    'apotek', 199000, 'klinik', 199000, 'bengkel', 199000, 'bimbel', 199000,
    'pesantren', 199000, 'paud', 199000, 'cucimobil', 199000, 'barbershop', 199000,
    'servishp', 199000, 'rental', 199000, 'tokoonline', 199000, 'undangan', 199000,
    'hris', 199000, 'eoffice', 199000, 'caferesto', 199000, 'kost', 199000, 'rtrwnet', 199000, 'olahraga', 199000, 'koperasi', 199000, 'gym', 199000, 'warga', 199000, 'petshop', 199000, 'umroh', 199000, 'gereja', 199000, 'ziswaf', 199000,
    'pamsimas', 199000, 'brilink', 199000, 'banksampah', 199000, 'catering', 199000, 'kontraktor', 199000, 'galongas', 199000, 'companyprofile', 199000
  ),
  0
) ON DUPLICATE KEY UPDATE
  `owner_wa` = VALUES(`owner_wa`),
  `office_address` = VALUES(`office_address`),
  `theme_color` = VALUES(`theme_color`),
  `app_version` = VALUES(`app_version`),
  `subscription_mode` = VALUES(`subscription_mode`),
  `subscription_duration_days` = VALUES(`subscription_duration_days`),
  `price_monthly` = VALUES(`price_monthly`),
  `enabled_apps_json` = VALUES(`enabled_apps_json`),
  `price_buyout` = VALUES(`price_buyout`),
  `app_buyout_prices_json` = VALUES(`app_buyout_prices_json`);

INSERT INTO `platform_releases` (
  `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json`, `is_published`
) VALUES (
  'rel-v2-13-0',
  'v2.13.0',
  '2026-12-14',
  'Aplikasi Web Profil Perusahaan (#36) — 5 Template Modern Responsive & Ekspor HTML Statis',
  'Peluncuran Aplikasi Web Profil Perusahaan siap pakai dengan 5 pilihan template modern responsif (Corporate Navy, Editorial Studio, Obsidian Tech, Industrial Amber, Minimal Emerald), editor konten & portofolio WebP, kotak masuk prospek RFQ + WhatsApp, dan ekspor 1 file HTML statis.',
  JSON_ARRAY(
    '5 template website perusahaan modern responsif + 7 preset warna aksen dan pratinjau langsung Desktop, Tablet & Mobile',
    'CMS lengkap: Profil & Hero, Layanan, Portofolio Foto (auto-kompres WebP), Tim, Testimoni, FAQ & Kotak Masuk Prospek RFQ + WA + CSV',
    'Ekspor 1 file HTML statis siap unggah ke domain sendiri atau jalankan langsung di subdomain'
  ),
  JSON_ARRAY(
    'Pembaruan skema database MySQL multi-tenant & standalone v2.13.0 serta dukungan White-Label untuk 36 aplikasi',
    'OpenGraph thumbnail khusus produk per aplikasi saat dibagikan ke WhatsApp & media sosial'
  ),
  1
), (
  'rel-v2-12-0',
  'v2.12.0',
  '2026-12-12',
  '6 Aplikasi Baru (#30-#35) + 6 Artikel SEO Baru (Total 35 Aplikasi & 20 Artikel)',
  'Peluncuran 6 aplikasi paling banyak dicari di Google Indonesia: PAMSIMAS/HIPPAM Air Desa, Agen BRILink & Konter PPOB, Bank Sampah Digital (BSU/BSI), Catering Nasi Box & Bakery PO, Kas Proyek Kontraktor & RAB, serta Depot Air Galon & Pangkalan Gas LPG lengkap 6 artikel panduan SEO GRATIS.',
  JSON_ARRAY(
    'mdigi PAMSIMAS & Air Desa (HIPPAM): catat meter m³, tarif progresif 3 blok otomatis, tagihan WA 1-klik, struk Bluetooth 58mm & QRIS 0%',
    'mdigi Agen BRILink & Konter PPOB: multi-kantong saldo Laci Tunai vs EDC/Bank/E-Wallet, tarif admin otomatis & tutup shift anti selisih',
    'mdigi Bank Sampah Digital (BSU/BSI): timbang pilah sampah, buku tabungan nasabah otomatis, tarik tunai/tukar sembako & jual ke pengepul',
    'mdigi Catering PO, Kontraktor RAB & Depot Galon/Gas LPG: belanja pasar otomatis dari HPP, invoice termin A4, kasbon tukang & kupon 10x gratis 1x'
  ),
  JSON_ARRAY(
    'Penambahan 6 artikel panduan SEO GRATIS (total 20 artikel) dan pembaruan sitemap & Schema.org untuk 35 aplikasi',
    'Pembaruan skema MySQL multi-tenant & standalone serta paket White-Label untuk 35 modul aplikasi'
  ),
  1
), (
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
), (
  'rel-v2-9-0',
  'v2.9.0',
  '2026-12-11',
  'Program Pengabdian Masyarakat — Kontribusi Sukarela 1 Bulan',
  'Seluruh aplikasi cloud mdigi.my.id dapat digunakan dengan kontribusi sukarela seikhlasnya setiap 1 bulan (30 hari) demi perawatan website & server. Biaya lisensi Beli Putus White-Label tetap.',
  JSON_ARRAY(
    'Langganan cloud berubah menjadi Kontribusi Sukarela / Seikhlasnya tiap 1 bulan (30 hari)',
    'Pesan pengabdian masyarakat untuk mendukung UMKM, sekolah, pesantren, klinik, tempat ibadah & komunitas',
    'Modul Stok Opname fisik, MikroTik REST API langsung, ICD-10 & SOAP Klinik, Rooming List & QR Koper Umroh, serta PPDB/PSB Online',
    'Penghapusan program affiliate dan penyederhanaan masa aktif menjadi 1 periode bulanan (30 hari)'
  ),
  JSON_ARRAY(
    'Optimalisasi pemesanan kontribusi sukarela bulanan dengan pilihan cepat mulai Rp 10.000',
    'Pembaruan skema database MySQL agar lebih ringan tanpa tabel komisi affiliate'
  ),
  1
), (
  'rel-v2-8-0',
  'v2.8.0',
  '2026-12-01',
  '7 Fitur Pro Lintas 28 Aplikasi & Tampilan Konversi Baru',
  'Pembaruan bulanan gratis khusus member aktif untuk seluruh 28 aplikasi mdigi.my.id.',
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

-- ============================================================================
-- 25. ARTIKEL & BLOG SEO PLATFORM (v2.11.0)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `platform_articles` (
  `id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(140) NOT NULL,
  `title` VARCHAR(220) NOT NULL,
  `excerpt` VARCHAR(500) NOT NULL DEFAULT '',
  `content` LONGTEXT NOT NULL,
  `category` VARCHAR(40) NOT NULL DEFAULT 'umkm',
  `related_app` VARCHAR(40) NOT NULL DEFAULT 'toko',
  `cover_image` VARCHAR(255) NULL,
  `author_name` VARCHAR(120) NOT NULL DEFAULT 'Tim Redaksi mdigi.my.id',
  `read_time` VARCHAR(30) NOT NULL DEFAULT '5 mnt baca',
  `seo_keywords` VARCHAR(500) NULL,
  `published_at` DATE NOT NULL,
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_platform_articles_slug` (`slug`),
  KEY `idx_platform_articles_pub` (`is_published`, `published_at`),
  KEY `idx_platform_articles_cat` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `platform_articles` (
  `id`, `slug`, `title`, `excerpt`, `content`, `category`, `related_app`,
  `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`
) VALUES
(
  'art-kasir-pos-gratis-umkm',
  'cara-memilih-aplikasi-kasir-pos-gratis-android-umkm',
  'Cara Memilih Aplikasi Kasir POS Gratis di Android untuk UMKM Tanpa Potongan Tersembunyi',
  'Panduan lengkap memilih aplikasi kasir POS Android gratis coba untuk warung, toko kelontong, dan UMKM: cek fitur cetak Bluetooth 58mm, QRIS 0% potongan, shift kasir, hingga stok opname.',
  'Memilih aplikasi kasir (POS) yang tepat untuk warung, toko kelontong, maupun ritel UMKM sering kali membingungkan. Pastikan aplikasi menyediakan Demo Gratis tanpa login, dukungan cetak struk thermal Bluetooth 58mm/80mm, QRIS Dinamis 0% potongan, Shift Kasir & Tutup Buku Harian, serta Stok Opname fisik.\n\n## 1. Pastikan Bisa Dicoba Gratis Tanpa Ribet\nUji langsung transaksi, scan barcode, hingga cetak struk sebelum memindahkan data toko.\n\n## 2. Gunakan QRIS Dinamis 0% Potongan Tambahan\nNominal terkunci otomatis langsung masuk ke rekening usaha Anda.\n\n## 3. Wajib Ada Shift Kasir & Stok Opname\nRekonsiliasi laci harian dan pengecekan stok rak menjaga arus kas tetap aman.',
  'umkm', 'toko', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir gratis, aplikasi kasir android gratis, aplikasi pos umkm gratis, cetak struk bluetooth 58mm, qris 0 persen potongan',
  '2026-12-12', 1
),
(
  'art-akuntansi-ziswaf-psak-109',
  'panduan-akuntansi-ziswaf-psak-109-laz-baznas-lazisnu',
  'Panduan Pencatatan ZISWAF Standar PSAK 109 untuk BAZNAS, LAZISNU, LAZISMU & UPZIS',
  'Cara rapi memisahkan Dana Zakat, Infaq/Sedekah, Wakaf, DSKL, dan Hak Amil sesuai PSAK 109, menerbitkan Bukti Setor Zakat (BSZ), hingga mengelola Gerakan Kotak Infaq (KOIN) secara transparan.',
  'Kepercayaan muzakki adalah aset utama setiap Lembaga Amil Zakat (LAZ), BAZNAS, UPZIS, maupun DKM Masjid. Terapkan pemisahan ledger dana PSAK 109 (Dana Zakat, Infaq/Sedekah, Wakaf, DSKL, dan Dana Amil), terbitkan Bukti Setor Zakat (BSZ) resmi, serta digitalisasi Gerakan Kotak Infaq (KOIN) dan penyaluran 8 Asnaf.\n\n## 1. Pemisahan Ledger Dana PSAK 109\nDana Zakat, Infaq, Wakaf, DSKL, dan Hak Amil tidak boleh tercampur.\n\n## 2. Terbitkan Bukti Setor Zakat (BSZ)\nBukti setor bernomor resmi siap cetak A5/58mm dan kirim via WhatsApp.',
  'lembaga', 'ziswaf', 'Tim Pengabdian mdigi.my.id', '6 mnt baca',
  'aplikasi lembaga zakat gratis, panduan akuntansi psak 109, software lazisnu lazismu baznas, bukti setor zakat bsz, aplikasi koin infaq upzis',
  '2026-12-12', 1
),
(
  'art-stok-opname-toko-apotek',
  'cara-stok-opname-toko-dan-apotek-anti-selisih',
  'Cara Stok Opname Toko & Apotek Anti Selisih + Cek Obat Mendekati Kedaluwarsa (ED)',
  'Langkah praktis melakukan stok opname fisik tanpa harus menutup toko seharian, memantau batch & tanggal kedaluwarsa obat (FEFO), serta memperbaiki selisih stok secara rapi.',
  'Terapkan metode cycle counting per rak, pantau nomor batch & tanggal kedaluwarsa (FEFO), dan gunakan scanner barcode kamera HP untuk menghitung fisik stok tanpa menutup layanan apotek.\n\n## 1. Cycle Counting Per Kategori\nCek obat keras, OTC, alkes, dan audit ED secara berkala setiap pekan.\n\n## 2. Pantau Batch & Tanggal ED Otomatis\nHindari kerugian obat kedaluwarsa dengan notifikasi dini sebelum masa edar berakhir.',
  'kesehatan', 'apotek', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'cara stok opname apotek, aplikasi apotek stok opname gratis, cara cek obat kadaluarsa fefo, manajemen stok obat batch ed',
  '2026-12-11', 1
),
(
  'art-billing-wifi-rtrwnet-mikrotik',
  'cara-kelola-tagihan-wifi-rt-rw-net-mikrotik-otomatis',
  'Cara Kelola Tagihan WiFi RT/RW Net & MikroTik Tanpa Pusing Pelanggan Telat Bayar',
  'Tips praktis menata billing pelanggan PPPoE RT/RW Net: generate tagihan bulanan massal, pengingat WA sebelum jatuh tempo, auto-isolir MikroTik REST API, dan cetak voucher hotspot 58mm.',
  'Kelola puluhan hingga ratusan pelanggan PPPoE dengan generator tagihan bulanan massal 1-klik, pengingat WhatsApp H-3 lengkap QRIS Dinamis, auto-isolir MikroTik REST API, pemetaan port ODP, serta cetak batch voucher hotspot 58mm.',
  'jasa', 'rtrwnet', 'Tim Teknis mdigi.my.id', '5 mnt baca',
  'aplikasi billing rt rw net gratis, billing mikrotik rest api, cara isolir pelanggan pppoe otomatis, aplikasi tagihan wifi bulanan qris',
  '2026-12-11', 1
),
(
  'art-rekam-medis-soap-icd10-klinik',
  'panduan-rekam-medis-soap-icd-10-klinik-dan-bidan',
  'Panduan Penerapan Rekam Medis Elektronik SOAP & ICD-10 di Klinik Pratama dan Praktik Bidan',
  'Memahami alur rekam medis elektronik standar SOAP dan kode diagnosa ICD-10 yang cepat dipakai dokter & bidan, antrean poli rapi, hingga kasir tindakan dan obat terintegrasi.',
  'Standar catatan medis SOAP (Subjective, Objective, Assessment berbasis ICD-10, Plan) membantu dokter dan bidan mencatat riwayat pasien cepat dan terintegrasi langsung ke kasir tindakan/obat serta pengingat jadwal kontrol WhatsApp.',
  'kesehatan', 'klinik', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi klinik gratis, rekam medis elektronik soap icd 10, aplikasi bidan praktik mandiri gratis, software klinik pratama qris',
  '2026-12-10', 1
),
(
  'art-ppdb-online-spp-sekolah-pesantren',
  'cara-mengatur-ppdb-online-dan-spp-sekolah-pesantren',
  'Cara Mengatur PPDB Online, Pembayaran SPP & Tabungan Siswa agar Bendahara Sekolah Bebas Lembur',
  'Panduan digitalisasi administrasi sekolah, madrasah, dan pesantren: formulir PPDB/PSB Online tanpa tumpukan berkas, tagihan SPP otomatis via WA + QRIS, dan transparansi BKU untuk kepala sekolah.',
  'Digitalisasi PPDB/PSB Online, pemisahan tagihan SPP rutin dan bebas, Portal Wali Murid cek NIS mandiri, tabungan siswa digital, serta Buku Kas Umum (BKU) Read-Only untuk Kepala Sekolah atau Ketua Yayasan.',
  'pendidikan', 'sekolah', 'Tim Pengabdian mdigi.my.id', '5 mnt baca',
  'aplikasi spp sekolah gratis, aplikasi ppdb online gratis, aplikasi pesantren tahfidz psb online, aplikasi tabungan siswa dan bku',
  '2026-12-10', 1
),
(
  'art-qr-menu-self-order-cafe-resto',
  'cara-membuat-qr-menu-self-order-cafe-resto-gratis',
  'Cara Membuat QR Menu Self-Order & Layar Dapur (KDS) untuk Cafe dan Resto Tanpa Biaya Mahal',
  'Panduan lengkap menata cafe & kedai kopi modern: QR Self-Order langsung dari meja, Open Bill & Split Bill, Layar Dapur/Barista (KDS), serta kontrol stok bahan baku berbasis resep.',
  'Pasang QR Menu Self-Order di setiap meja, kelola Denah Meja, Open Bill & Split Bill, Layar Dapur & Barista (KDS), serta potong stok bahan baku berbasis resep secara otomatis.',
  'umkm', 'caferesto', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir cafe gratis, qr menu self order gratis, aplikasi resto kds split bill, cara buat menu barcode meja cafe, kasir coffee shop android',
  '2026-12-12', 1
),
(
  'art-kelola-bisnis-kost-tagihan-wa',
  'cara-kelola-bisnis-kost-dan-tagihan-sewa-otomatis-whatsapp',
  'Cara Kelola Bisnis Kost & Kontrakan: Hitung Listrik kWh, Tagihan Sewa WA & Surat Kontrak',
  'Strategi pemilik kost & kontrakan agar arus kas selalu lancar: denah kamar per lantai, hitung otomatis meteran listrik kWh & air, denda telat, deposit, hingga kirim tagihan 1-klik ke WhatsApp.',
  'Pantau okupansi lewat denah kamar interaktif per lantai, generate tagihan bulanan massal plus kalkulator listrik kWh & air, kirim invoice QRIS 0% ke WhatsApp, dan cetak Surat Kontrak A4.',
  'jasa', 'kost', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi pengelola kost android gratis, cara kelola bisnis kost anti nunggak, tagihan kost otomatis whatsapp, hitung listrik kwh kost, surat kontrak sewa kost',
  '2026-12-12', 1
),
(
  'art-booking-lapangan-padel-futsal',
  'cara-sistem-booking-lapangan-padel-futsal-badminton-anti-bentrok',
  'Cara Mengatur Jadwal Booking Lapangan Padel, Futsal & Badminton Anti Double-Booking',
  'Panduan pengelola GOR & arena olahraga: matriks jadwal per jam anti bentrok, pisahkan tarif Reguler vs Prime-Time, kelola DP QRIS, member kuota jam, hingga kasir sewa raket & kantin.',
  'Gunakan matriks jadwal per jam anti double-booking, bedakan tarif Reguler vs Prime-Time otomatis, kunci slot dengan DP QRIS 0%, serta kelola member kuota jam dan kantin mini.',
  'jasa', 'olahraga', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi booking lapangan padel gratis, sistem booking lapangan futsal badminton, tarif prime time lapangan olahraga, jadwal lapangan anti bentrok, kasir gor olahraga',
  '2026-12-11', 1
),
(
  'art-laporan-kas-rtrw-dkm-masjid',
  'cara-membuat-laporan-kas-rt-rw-dan-dkm-masjid-transparan-online',
  'Cara Membuat Laporan Kas RT/RW, Iuran Warga (IPL) & Keuangan DKM Masjid yang Transparan via HP',
  'Panduan pengurus RT/RW, perumahan, dan DKM Masjid: buat tagihan IPL bulanan massal 1-klik, pisahkan 4 pos kas masjid, cetak Surat Pengantar A4 bernomor, dan buka Portal Transparansi Warga.',
  'Generate tagihan IPL bulanan massal 1-klik lengkap QRIS 0%, pisahkan 4 pos kas DKM Masjid, cetak Surat Pengantar RT/RW A4 bernomor resmi, dan bagikan Portal Transparansi Warga.',
  'lembaga', 'warga', 'Tim Pengabdian mdigi.my.id', '5 mnt baca',
  'aplikasi kas rt rw gratis, aplikasi iuran warga ipl qris, contoh laporan keuangan dkm masjid transparan, surat pengantar rt rw digital, aplikasi perumahan warga',
  '2026-12-11', 1
),
(
  'art-manifest-rooming-travel-umroh',
  'cara-mengatur-manifest-jamaah-rooming-list-travel-umroh',
  'Cara Mengatur Manifest Jamaah, Rooming List, Label Koper QR & Cicilan Tabungan Travel Umroh',
  'Panduan operasional biro travel umroh & halal tour (PPIU): cek paspor kedaluwarsa < 7 bulan otomatis, atur Rooming List hotel Quad/Triple/Double, cetak Label Koper QR, dan hitung komisi agen syiar.',
  'Pantau checklist dokumen & deteksi paspor < 7 bulan otomatis, susun Rooming List hotel Quad/Triple/Double, cetak Manifest A4 & Label Koper QR, serta kelola tabungan cicilan & komisi agen syiar.',
  'jasa', 'umroh', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi travel umroh gratis, cara buat rooming list umroh, sistem manifest jamaah dan paspor umroh, label koper qr umroh, aplikasi tabungan umroh',
  '2026-12-10', 1
),
(
  'art-hitung-gaji-bpjs-pph21-ter-umkm',
  'panduan-hitung-gaji-karyawan-bpjs-pph-21-ter-umkm',
  'Panduan Praktis Hitung Gaji Karyawan UMKM, Potongan BPJS & PPh 21 TER + Absensi GPS Online',
  'Cara mudah menghitung payroll karyawan setiap bulan: rekap absensi GPS & swafoto, lembur/cuti, potongan BPJS Kesehatan & Ketenagakerjaan, PPh 21 Tarif Efektif Rata-rata (TER), hingga kirim slip gaji ke WA.',
  'Rekap absensi GPS Geofencing & swafoto, approval cuti/lembur digital, hitung payroll otomatis lengkap BPJS & PPh 21 TER, serta kirim Slip Gaji PDF 1-klik ke WhatsApp karyawan.',
  'lembaga', 'hris', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi hris payroll gratis, cara hitung pph 21 ter karyawan umkm, aplikasi absensi gps swafoto gratis, slip gaji karyawan whatsapp, software penggajian umkm',
  '2026-12-10', 1
),
(
  'art-kelola-laundry-kiloan-anti-tertukar',
  'cara-meningkatkan-omzet-laundry-kiloan-nota-whatsapp-otomatis',
  '7 Cara Mengelola Usaha Laundry Kiloan Anti Tertukar + Kirim Nota & Status Cucian ke WA',
  'Tips praktis pemilik laundry kiloan & satuan: sistem tracking 4 tahap cucian, cetak nota thermal 58mm, pengingat WA otomatis saat cucian siap ambil, hingga paket deposit/member pelanggan.',
  'Catat jumlah helai & catatan khusus sejak terima order, pantau papan tracking 4 tahap, cetak struk thermal Bluetooth 58mm, dan kirim nota + pemberitahuan cucian siap ambil ke WhatsApp.',
  'umkm', 'laundry', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi kasir laundry gratis, cara kelola usaha laundry kiloan anti tertukar, nota laundry whatsapp otomatis, cetak struk laundry 58mm, aplikasi laundry android',
  '2026-12-09', 1
),
(
  'art-hitung-shu-rat-koperasi-ksp',
  'cara-hitung-shu-rat-dan-angsuran-koperasi-simpan-pinjam',
  'Cara Menghitung Bunga Pinjaman Flat vs Menurun dan Pembagian SHU RAT Koperasi Simpan Pinjam',
  'Panduan pengurus Koperasi Simpan Pinjam (KSP): kelola Simpanan Pokok, Wajib & Sukarela, bandingkan simulasi bunga Flat vs Menurun/Anuitas, cetak Akad Pinjaman A4, dan hitung SHU RAT otomatis.',
  'Tertibkan Simpanan Pokok/Wajib/Sukarela dengan batch tagihan bulanan, simulasi bunga pinjaman Flat vs Menurun + cetak Akad A4, kalkulator pembagian SHU RAT otomatis, dan Portal Anggota mandiri.',
  'lembaga', 'koperasi', 'Tim Pengabdian mdigi.my.id', '6 mnt baca',
  'aplikasi koperasi simpan pinjam ksp gratis, cara hitung shu rat koperasi, rumus bunga flat vs menurun koperasi, buku tabungan anggota koperasi digital, surat akad pinjaman koperasi',
  '2026-12-09', 1
),
(
  'art-pamsimas-air-desa-gratis',
  'aplikasi-pamsimas-hippam-gratis-catat-meter-air-desa',
  'Aplikasi PAMSIMAS & HIPPAM Gratis Coba: Cara Catat Meteran Air Desa di HP & Tagih via WhatsApp',
  'Panduan lengkap pengurus KPSPAMS, PAMSIMAS, HIPPAM & PAMDes mengelola tagihan air warga: catat meteran m³ lewat HP, hitung tarif progresif 3 blok otomatis, cetak struk Bluetooth 58mm, dan terima bayar QRIS 0% gratis potongan.',
  'Catat meteran air di HP Android, hitung tarif progresif 3 blok otomatis, kirim tagihan ke WhatsApp warga 1-klik, dan cetak struk Bluetooth 58mm lengkap QRIS 0% potongan.',
  'lembaga', 'pamsimas', 'Tim Pengabdian mdigi.my.id', '6 mnt baca',
  'aplikasi pamsimas gratis, aplikasi hippam android gratis, aplikasi catat meter air desa, aplikasi tagihan air pamdes whatsapp, software pamsimas qris',
  '2026-12-12', 1
),
(
  'art-pembukuan-agen-brilink-gratis',
  'aplikasi-pembukuan-agen-brilink-konter-pulsa-gratis',
  'Aplikasi Pembukuan Agen BRILink & Konter PPOB Gratis Coba: Pantau Saldo Laci vs EDC Anti Selisih',
  'Solusi pembukuan harian untuk Agen BRILink, BNI46, Mandiri Agen & konter pulsa: pisahkan saldo Laci Tunai vs Rekening Bank/E-Wallet, hitung laba admin otomatis, tutup shift anti selisih, dan cetak struk 58mm.',
  'Pantau saldo Laci Tunai, EDC BRI, BCA, Mandiri, E-Wallet & server PPOB real-time, hitung laba biaya admin bersih otomatis, dan tutup shift harian tanpa takut selisih kas.',
  'jasa', 'brilink', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi pembukuan agen brilink gratis, aplikasi kasir brilink android gratis, cara pembukuan brilink anti selisih, aplikasi konter pulsa ppob gratis, cetak struk brilink bluetooth',
  '2026-12-12', 1
),
(
  'art-bank-sampah-digital-gratis',
  'aplikasi-bank-sampah-digital-gratis-tabungan-nasabah',
  'Aplikasi Bank Sampah Digital Gratis Coba: Catat Timbang Pilah, Buku Tabungan Nasabah & Jual Pengepul',
  'Panduan pengurus Bank Sampah Unit (BSU) & Bank Sampah Induk (BSI) RT/RW/Desa: catat timbang pilah sampah, update saldo tabungan nasabah otomatis, tarik tunai/tukar sembako, hingga pantau stok gudang siap jual.',
  'Ubah buku tabungan kertas menjadi aplikasi Bank Sampah digital: timbang pilah multi-jenis, saldo nasabah otomatis, tarik tunai atau tukar sembako, dan hitung margin jual ke pengepul/BSI.',
  'lembaga', 'banksampah', 'Tim Pengabdian mdigi.my.id', '5 mnt baca',
  'aplikasi bank sampah gratis, sistem bank sampah digital bsu bsi, aplikasi tabungan nasabah bank sampah, pembukuan bank sampah rw desa, download aplikasi bank sampah',
  '2026-12-12', 1
),
(
  'art-catering-nasi-box-bakery-po-gratis',
  'aplikasi-usaha-catering-nasi-box-bakery-po-gratis',
  'Aplikasi Usaha Catering Nasi Box, Bakery PO & Dapur MBG Gratis Coba: Hitung HPP & Belanja Pasar Otomatis',
  'Cara rapi mengelola pesanan Pre-Order (PO) catering, nasi box, snack box, tumpeng & dapur MBG: pantau jadwal kirim & DP, otomatis rekap daftar belanja pasar dari resep HPP, papan dapur & cetak surat jalan A4.',
  'Kelola jadwal PO, pantau DP & pelunasan QRIS 0%, hitung otomatis total belanja bahan pasar dari resep HPP, serta cetak Surat Jalan & Invoice A4 siap antar.',
  'umkm', 'catering', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi usaha catering gratis, aplikasi catering nasi box bakery po, cara hitung hpp catering nasi box, daftar belanja dapur mbg otomatis, aplikasi invoice catering qris',
  '2026-12-12', 1
),
(
  'art-kas-proyek-kontraktor-rab-gratis',
  'aplikasi-kas-proyek-kontraktor-rab-kasbon-tukang-gratis',
  'Aplikasi Kas Proyek Kontraktor, RAB & Kasbon Tukang Gratis Coba: Kontrol Laba Proyek Anti Boncos',
  'Panduan pemborong, mandor & kontraktor rumah: pantau serapan RAB vs realisasi belanja material, terbitkan invoice termin klien A4, rekap absen tukang & potong kasbon mingguan otomatis.',
  'Kontrol realisasi biaya vs pagu RAB per proyek, tagih termin klien lewat Invoice A4 & QRIS 0%, serta hitung upah mingguan tukang otomatis potong kasbon.',
  'jasa', 'kontraktor', 'Tim Redaksi mdigi.my.id', '6 mnt baca',
  'aplikasi kas proyek kontraktor gratis, aplikasi rab proyek android, cara pembukuan pemborong bangunan, aplikasi absen dan kasbon tukang mingguan, invoice termin proyek',
  '2026-12-12', 1
),
(
  'art-depot-galon-pangkalan-gas-gratis',
  'aplikasi-depot-air-galon-isi-ulang-pangkalan-gas-lpg-gratis',
  'Aplikasi Depot Air Galon Isi Ulang & Pangkalan Gas LPG Gratis Coba: Pantau Pinjaman Wadah & Kupon 10x Gratis 1x',
  'Solusi kasir untuk depot air minum RO/isi ulang & pangkalan gas LPG 3kg/12kg: bedakan stok isi vs wadah kosong, pantau pinjaman galon/tabung di pelanggan, kupon 10x gratis 1x, kurir antar & harga grosir warung.',
  'Pantau stok penuh vs kosong, lacak galon & tabung LPG yang dipinjam warung/pelanggan, otomatisasi kupon loyalitas 10x gratis 1x, dan kelola antar kurir dari HP.',
  'umkm', 'galongas', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi depot air galon gratis, aplikasi pangkalan gas lpg 3kg gratis, aplikasi kasir galon dan gas android, cara pantau pinjaman galon pelanggan, kupon isi ulang galon gratis',
  '2026-12-12', 1
),
(
  'art-web-profil-perusahaan-gratis',
  'aplikasi-web-profil-perusahaan-gratis-template-modern-responsive',
  'Aplikasi Web Profil Perusahaan Gratis Coba: 5 Template Modern Responsive Siap Pakai Tanpa Coding',
  'Cara membuat website company profile perusahaan profesional dalam hitungan menit: pilih 5 template modern responsive, atur layanan & portofolio foto WebP, kelola prospek RFQ via WhatsApp, dan ekspor 1 file HTML statis.',
  'Bangun website profil perusahaan B2B maupun UMKM secara cepat dengan 5 template modern responsive, editor konten lengkap, formulir permintaan penawaran (RFQ) terhubung WhatsApp, serta ekspor HTML statis.',
  'perkantoran', 'companyprofile', 'Tim Redaksi mdigi.my.id', '5 mnt baca',
  'aplikasi web profil perusahaan gratis, buat website company profile responsive, template company profile modern html, website perusahaan b2b indonesia, cara bikin web profil usaha',
  '2026-12-14', 1
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `excerpt` = VALUES(`excerpt`),
  `seo_keywords` = VALUES(`seo_keywords`);

SET FOREIGN_KEY_CHECKS = 1;
