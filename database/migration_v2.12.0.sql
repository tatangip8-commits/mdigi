-- ============================================================================
-- mdigi.my.id — Migration Script v2.12.0 (MySQL 8.0+ / MariaDB 10.4+)
-- Menambahkan 6 Aplikasi Baru (#30-#35):
--   1. pamsimas   (PAMSIMAS / HIPPAM Air Desa)
--   2. brilink    (Agen BRILink & Konter PPOB)
--   3. banksampah (Bank Sampah Digital BSU/BSI)
--   4. catering   (Catering, Nasi Box & Bakery PO)
--   5. kontraktor (Kas Proyek, Kontraktor & RAB)
--   6. galongas   (Depot Air Galon & Pangkalan Gas LPG)
-- Serta 6 Artikel SEO GRATIS Baru (Total 35 Aplikasi & 20 Artikel)
-- Aman dijalankan berulang kali (idempoten).
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Perluas ENUM app_type pada tenants & standalone_licenses
ALTER TABLE `tenants`
  MODIFY COLUMN `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas'
  ) NOT NULL;

ALTER TABLE `standalone_licenses`
  MODIFY COLUMN `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas'
  ) NOT NULL;

-- 2. Tabel Modul Baru (PAMSIMAS, BRILink, Bank Sampah, Catering, Kontraktor, Galon/Gas)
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

-- 3. Perbarui platform_settings ke v2.12.0 & aktifkan 6 aplikasi baru
UPDATE `platform_settings`
SET
  `app_version` = 'v2.12.0',
  `enabled_apps_json` = JSON_SET(
    COALESCE(`enabled_apps_json`, JSON_OBJECT()),
    '$.pamsimas', TRUE,
    '$.brilink', TRUE,
    '$.banksampah', TRUE,
    '$.catering', TRUE,
    '$.kontraktor', TRUE,
    '$.galongas', TRUE
  ),
  `app_buyout_prices_json` = JSON_SET(
    COALESCE(`app_buyout_prices_json`, JSON_OBJECT()),
    '$.pamsimas', 199000,
    '$.brilink', 199000,
    '$.banksampah', 199000,
    '$.catering', 199000,
    '$.kontraktor', 199000,
    '$.galongas', 199000
  )
WHERE `id` = 1;

-- 4. Catatan Rilis v2.12.0
INSERT INTO `platform_releases` (
  `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json`, `is_published`
) VALUES (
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
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `summary` = VALUES(`summary`),
  `new_features_json` = VALUES(`new_features_json`),
  `bug_fixes_json` = VALUES(`bug_fixes_json`);

-- 5. Tambahkan 6 Artikel Panduan SEO GRATIS Baru
INSERT INTO `platform_articles` (
  `id`, `slug`, `title`, `excerpt`, `content_md`, `category`, `related_app`, `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`
) VALUES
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
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `excerpt` = VALUES(`excerpt`),
  `seo_keywords` = VALUES(`seo_keywords`);

SET FOREIGN_KEY_CHECKS = 1;
