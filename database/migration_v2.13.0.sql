-- ============================================================================
-- mdigi.my.id — Migration Script v2.13.0 (MySQL 8.0+ / MariaDB 10.4+)
-- Menambahkan Aplikasi #36:
--   1. companyprofile (Aplikasi Web Profil Perusahaan — 5 Template Modern Responsive)
-- Serta 1 Artikel SEO Baru (Total 36 Aplikasi & 21 Artikel)
-- Aman dijalankan berulang kali (idempoten) pada database produksi yang sudah berjalan.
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
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'
  ) NOT NULL;

ALTER TABLE `standalone_licenses`
  MODIFY COLUMN `app_type` ENUM(
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile'
  ) NOT NULL;

-- 2. Tabel Modul Web Profil Perusahaan (app_type = 'companyprofile')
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

-- 3. Perbarui platform_settings ke v2.13.0 & aktifkan Aplikasi Web Profil Perusahaan
UPDATE `platform_settings`
SET
  `app_version` = 'v2.13.0',
  `enabled_apps_json` = JSON_SET(
    COALESCE(`enabled_apps_json`, JSON_OBJECT()),
    '$.companyprofile', TRUE
  ),
  `app_buyout_prices_json` = JSON_SET(
    COALESCE(`app_buyout_prices_json`, JSON_OBJECT()),
    '$.companyprofile', 199000
  )
WHERE `id` = 1;

-- 4. Catatan Rilis v2.13.0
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
) ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `summary` = VALUES(`summary`),
  `new_features_json` = VALUES(`new_features_json`),
  `bug_fixes_json` = VALUES(`bug_fixes_json`);

-- 5. Tambahkan Artikel Panduan SEO Web Profil Perusahaan
INSERT INTO `platform_articles` (
  `id`, `slug`, `title`, `excerpt`, `content_md`, `category`, `related_app`, `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`
) VALUES (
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
