<?php
/**
 * ============================================================================
 * mdigi.my.id — Konfigurasi Koneksi Database MySQL cPanel (TEMPLATE)
 * ============================================================================
 * CARA PAKAI DI CPANEL:
 * 1. Salin atau rename file ini menjadi `config-db.php`.
 *    (Disarankan letakkan di luar `public_html`, yaitu di `/home/username/config-db.php`,
 *     atau di dalam `public_html/config-db.php` — akses browser sudah diblokir `.htaccess`).
 * 2. Isi DB_NAME, DB_USER, dan DB_PASS sesuai yang Anda buat di cPanel -> MySQL Databases.
 * 3. Ubah izin file (chmod) `config-db.php` menjadi `0600` atau `0640`.
 * ============================================================================
 */
declare(strict_types=1);

return [
    'host'    => 'localhost',
    'port'    => 3306,
    'name'    => '', // Contoh: mdigimyi_mdigi
    'user'    => '', // Contoh: mdigimyi_admin
    'pass'    => '', // Isi password user MySQL Anda di cPanel
    'charset' => 'utf8mb4',
];
