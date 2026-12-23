<?php
/**
 * ============================================================================
 * mdigi.my.id — Production Backend API PHP untuk Hosting cPanel (MySQL 8 / MariaDB)
 * ============================================================================
 * Menghubungkan aplikasi frontend (28 modul aplikasi, SuperAdmin /admin,
 * pesanan pengunjung, dan request aplikasi custom) langsung ke database MySQL.
 *
 * Keamanan:
 * - Kredensial database dibaca hanya dari `config-db.php` (tidak ditanam di kode).
 * - Seluruh query memakai PDO Prepared Statements (`ATTR_EMULATE_PREPARES = false`).
 * - Autentikasi berbasis Bearer token acak 256-bit (disimpan sebagai hash SHA-256 di DB).
 * - Kata sandi di-hash di server (`password_hash` / PBKDF2-SHA256) dengan rate-limiting login.
 * - Tanpa wildcard CORS; validasi Origin/Host ketat pada seluruh mutasi data.
 * ============================================================================
 */
declare(strict_types=1);

// Nonaktifkan output error HTML mentah di hosting cPanel agar respons JSON selalu valid & tidak membocorkan path server
@ini_set('display_errors', '0');
@ini_set('log_errors', '1');
error_reporting(E_ALL);

// Header keamanan standar API JSON (tidak pernah di-embed di iframe)
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store, no-cache, must-revalidate');

set_exception_handler(static function (Throwable $e): void {
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    error_log('[mdigi api.php uncaught] ' . $e->getMessage());
    echo json_encode(['ok' => false, 'error' => 'Terjadi gangguan internal server. Silakan coba beberapa saat lagi.'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
});

register_shutdown_function(static function (): void {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        error_log('[mdigi api.php fatal] ' . ($err['message'] ?? 'unknown'));
        echo json_encode(['ok' => false, 'error' => 'Layanan server mengalami gangguan sementara. Silakan muat ulang.'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
});

const API_VERSION = 'v2.13.0';
const MAX_BODY_BYTES = 4194304; // 4 MB max JSON payload
const SESSION_TTL_HOURS = 24;
const ALLOWED_APPS = [
    'sekolah', 'percetakan', 'toko', 'laundry', 'apotek', 'klinik', 'bengkel',
    'bimbel', 'pesantren', 'paud', 'cucimobil', 'barbershop', 'servishp',
    'rental', 'tokoonline', 'undangan', 'hris', 'eoffice', 'caferesto', 'kost',
    'rtrwnet', 'olahraga', 'koperasi', 'gym', 'warga', 'petshop', 'umroh', 'gereja', 'ziswaf',
    'pamsimas', 'brilink', 'banksampah', 'catering', 'kontraktor', 'galongas', 'companyprofile',
];

function sendJson(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getClientIp(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    return substr((string) $ip, 0, 45);
}

function getRequestHost(): string
{
    $host = $_SERVER['HTTP_HOST'] ?? ($_SERVER['SERVER_NAME'] ?? '');
    return strtolower(preg_replace('/:\d+$/', '', trim((string) $host)));
}

function verifySameOriginForMutation(): void
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (!in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        return;
    }
    $expectedHost = getRequestHost();
    $origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin !== '') {
        $parsed = parse_url($origin);
        $originHost = strtolower((string) ($parsed['host'] ?? ''));
        if ($originHost === '' || ($expectedHost !== '' && $originHost !== $expectedHost)) {
            sendJson(403, ['ok' => false, 'error' => 'Asal permintaan tidak diizinkan.']);
        }
        return;
    }
    $referer = trim((string) ($_SERVER['HTTP_REFERER'] ?? ''));
    if ($referer !== '') {
        $parsedRef = parse_url($referer);
        $refHost = strtolower((string) ($parsedRef['host'] ?? ''));
        if ($refHost === '' || ($expectedHost !== '' && $refHost !== $expectedHost)) {
            sendJson(403, ['ok' => false, 'error' => 'Referrer permintaan tidak diizinkan.']);
        }
    }
}

function getBearerToken(): string
{
    $header = '';
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = (string) $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                $lk = strtolower((string) $k);
                if ($lk === 'authorization') {
                    $header = (string) $v;
                    break;
                }
            }
        }
    }
    if (preg_match('/^\s*Bearer\s+([A-Za-z0-9\-_\.]{32,256})\s*$/i', $header, $m)) {
        return $m[1];
    }
    // Fallback header khusus cPanel/FastCGI yang kadang menghapus header Authorization
    $custom = '';
    if (!empty($_SERVER['HTTP_X_MDIGI_TOKEN'])) {
        $custom = trim((string) $_SERVER['HTTP_X_MDIGI_TOKEN']);
    } elseif (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string) $k) === 'x-mdigi-token') {
                    $custom = trim((string) $v);
                    break;
                }
            }
        }
    }
    if ($custom !== '' && preg_match('/^[A-Za-z0-9\-_\.]{32,256}$/', $custom)) {
        return $custom;
    }
    return '';
}

function readJsonBody(): array
{
    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > MAX_BODY_BYTES) {
        sendJson(413, ['ok' => false, 'error' => 'Ukuran data terlalu besar (maksimal 4 MB).']);
    }
    $raw = file_get_contents('php://input', false, null, 0, MAX_BODY_BYTES + 1);
    if ($raw === false || strlen($raw) > MAX_BODY_BYTES) {
        sendJson(413, ['ok' => false, 'error' => 'Ukuran data melebihi batas maksimal.']);
    }
    if (trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendJson(400, ['ok' => false, 'error' => 'Format JSON tidak valid.']);
    }
    return $decoded;
}

function loadDbConfig(): ?array
{
    // Prioritaskan config-db.php di luar public_html, lalu fallback ke direktori yang sama
    $candidates = [
        dirname(__DIR__) . '/config-db.php',
        __DIR__ . '/config-db.php',
    ];
    foreach ($candidates as $path) {
        if (is_file($path) && is_readable($path)) {
            $cfg = require $path;
            if (is_array($cfg) && !empty($cfg['name']) && !empty($cfg['user'])) {
                return $cfg;
            }
        }
    }
    return null;
}

function mapSafeDbError(Throwable $e): array
{
    $msg = $e->getMessage();
    if (strpos($msg, '[1045]') !== false || strpos($msg, 'Access denied for user') !== false) {
        return [
            'code' => 'access_denied',
            'error' => 'Username atau password MySQL di config-db.php ditolak (Error 1045). Cek kembali user, password (gunakan tanda petik tunggal), dan pastikan user sudah ditambahkan ke database.',
        ];
    }
    if (strpos($msg, '[1044]') !== false) {
        return [
            'code' => 'db_access_denied',
            'error' => 'User MySQL belum memiliki izin ke database ini (Error 1044). Buka cPanel -> MySQL Databases -> Add User To Database -> centang ALL PRIVILEGES.',
        ];
    }
    if (strpos($msg, '[1049]') !== false || strpos($msg, 'Unknown database') !== false) {
        return [
            'code' => 'unknown_database',
            'error' => 'Nama database di config-db.php tidak ditemukan (Error 1049). Pastikan nama database persis seperti di cPanel (contoh: mdigimyi_mdigi).',
        ];
    }
    if (strpos($msg, '[2002]') !== false || strpos($msg, 'No such file or directory') !== false || strpos($msg, 'Connection refused') !== false) {
        return [
            'code' => 'connection_refused',
            'error' => 'Server MySQL tidak merespons pada host/port yang diatur (Error 2002). Coba gunakan host 127.0.0.1 atau localhost di config-db.php.',
        ];
    }
    if (strpos($msg, '[1142]') !== false) {
        return [
            'code' => 'permission_denied',
            'error' => 'User MySQL tidak memiliki izin CREATE TABLE (Error 1142). Centang ALL PRIVILEGES untuk user tersebut di cPanel -> MySQL Databases.',
        ];
    }
    return [
        'code' => 'db_connection_failed',
        'error' => 'Koneksi ke database MySQL gagal. Periksa nama DB, user, password, dan hak akses ALL PRIVILEGES di cPanel.',
    ];
}

function getPdo(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    if (!extension_loaded('pdo_mysql')) {
        sendJson(503, [
            'ok' => false,
            'configured' => true,
            'code' => 'pdo_mysql_missing',
            'error' => 'Ekstensi PHP pdo_mysql belum aktif. Buka cPanel -> Select PHP Version lalu centang pdo_mysql.',
        ]);
    }
    $cfg = loadDbConfig();
    if ($cfg === null) {
        sendJson(503, [
            'ok' => false,
            'configured' => false,
            'error' => 'Konfigurasi database (config-db.php) belum dipasang di hosting.',
        ]);
    }
    $host = trim((string) ($cfg['host'] ?? 'localhost'));
    $port = (int) ($cfg['port'] ?? 3306);
    $name = trim((string) $cfg['name']);
    $user = trim((string) $cfg['user']);
    $pass = (string) ($cfg['pass'] ?? '');
    $charset = trim((string) ($cfg['charset'] ?? 'utf8mb4'));

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    // Di cPanel, host=localhost memakai UNIX socket (tanpa port), fallback otomatis ke 127.0.0.1 TCP jika socket gagal
    $dsnCandidates = [];
    if ($host === '' || strtolower($host) === 'localhost') {
        $dsnCandidates[] = sprintf('mysql:host=localhost;dbname=%s;charset=%s', $name, $charset);
        $dsnCandidates[] = sprintf('mysql:host=127.0.0.1;port=%d;dbname=%s;charset=%s', $port > 0 ? $port : 3306, $name, $charset);
    } else {
        $dsnCandidates[] = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $host, $port > 0 ? $port : 3306, $name, $charset);
    }

    $lastError = null;
    foreach ($dsnCandidates as $dsn) {
        try {
            $pdo = new PDO($dsn, $user, $pass, $options);
            $lastError = null;
            break;
        } catch (Throwable $e) {
            $lastError = $e;
            // Jika gagal karena auth/DB bukan masalah socket/host, hentikan percobaan ulang
            $m = $e->getMessage();
            if (strpos($m, '[1045]') !== false || strpos($m, '[1044]') !== false || strpos($m, '[1049]') !== false) {
                break;
            }
        }
    }

    if (!$pdo instanceof PDO) {
        $mapped = $lastError instanceof Throwable ? mapSafeDbError($lastError) : ['code' => 'db_connection_failed', 'error' => 'Koneksi ke database MySQL gagal.'];
        sendJson(503, [
            'ok' => false,
            'configured' => true,
            'code' => $mapped['code'],
            'error' => $mapped['error'],
        ]);
    }

    try {
        ensureAuxiliaryTables($pdo);
        return $pdo;
    } catch (Throwable $e) {
        $mapped = mapSafeDbError($e);
        sendJson(503, [
            'ok' => false,
            'configured' => true,
            'code' => $mapped['code'],
            'error' => $mapped['error'],
        ]);
    }
}

function ensureAuxiliaryTables(PDO $pdo): void
{
    // Tabel bantu untuk sinkronisasi 28 modul + pesanan pengunjung + rate limit
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `platform_orders` (
          `id` VARCHAR(64) NOT NULL,
          `order_code` VARCHAR(40) NOT NULL,
          `order_type` ENUM('subscription', 'buyout') NOT NULL DEFAULT 'subscription',
          `app_type` VARCHAR(40) NOT NULL,
          `plan_period` VARCHAR(40) NOT NULL DEFAULT 'monthly',
          `license_qty` INT UNSIGNED NOT NULL DEFAULT 1,
          `is_voluntary` TINYINT(1) NOT NULL DEFAULT 1,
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    // Auto-migrasi aman untuk database lama (platform_orders & platform_settings v2.9.0)
    try {
        $colStmt = $pdo->query("
            SELECT `COLUMN_NAME`
            FROM `INFORMATION_SCHEMA`.`COLUMNS`
            WHERE `TABLE_SCHEMA` = DATABASE()
              AND `TABLE_NAME` = 'platform_orders'
              AND `COLUMN_NAME` IN ('is_voluntary', 'base_amount', 'unique_code', 'referred_code')
        ");
        $existingCols = $colStmt ? $colStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('is_voluntary', $existingCols, true)) {
            $pdo->exec('ALTER TABLE `platform_orders` ADD COLUMN `is_voluntary` TINYINT(1) NOT NULL DEFAULT 1 AFTER `license_qty`');
        }
        if (!in_array('base_amount', $existingCols, true)) {
            $pdo->exec('ALTER TABLE `platform_orders` ADD COLUMN `base_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER `is_voluntary`');
            $pdo->exec('UPDATE `platform_orders` SET `base_amount` = `amount` WHERE `base_amount` = 0 AND `amount` > 0');
        }
        if (!in_array('unique_code', $existingCols, true)) {
            $pdo->exec('ALTER TABLE `platform_orders` ADD COLUMN `unique_code` SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER `base_amount`');
        }
        if (!in_array('referred_code', $existingCols, true)) {
            $pdo->exec('ALTER TABLE `platform_orders` ADD COLUMN `referred_code` VARCHAR(32) NULL DEFAULT NULL AFTER `payment_method`');
        }
    } catch (Throwable $ignore) {}

    try {
        $psStmt = $pdo->query("
            SELECT `COLUMN_NAME`
            FROM `INFORMATION_SCHEMA`.`COLUMNS`
            WHERE `TABLE_SCHEMA` = DATABASE()
              AND `TABLE_NAME` = 'platform_settings'
              AND `COLUMN_NAME` IN ('subscription_mode', 'subscription_duration_days')
        ");
        $psCols = $psStmt ? $psStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('subscription_mode', $psCols, true)) {
            $pdo->exec("ALTER TABLE `platform_settings` ADD COLUMN `subscription_mode` ENUM('voluntary', 'fixed') NOT NULL DEFAULT 'voluntary' AFTER `app_version`");
        }
        if (!in_array('subscription_duration_days', $psCols, true)) {
            $pdo->exec('ALTER TABLE `platform_settings` ADD COLUMN `subscription_duration_days` SMALLINT UNSIGNED NOT NULL DEFAULT 30 AFTER `subscription_mode`');
        }
    } catch (Throwable $ignore) {}

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `platform_state_blobs` (
          `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
          `payload_json` LONGTEXT NOT NULL,
          `version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
          `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (`id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `tenant_state_blobs` (
          `tenant_id` VARCHAR(64) NOT NULL,
          `payload_json` LONGTEXT NOT NULL,
          `version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
          `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (`tenant_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `api_rate_limits` (
          `rate_key` VARCHAR(128) NOT NULL,
          `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
          `window_start` DATETIME NOT NULL,
          PRIMARY KEY (`rate_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `affiliate_accounts` (
          `id` VARCHAR(64) NOT NULL,
          `name` VARCHAR(140) NOT NULL,
          `username` VARCHAR(80) NOT NULL,
          `email` VARCHAR(150) NULL DEFAULT NULL,
          `code` VARCHAR(32) NOT NULL,
          `wa` VARCHAR(24) NOT NULL,
          `bank` VARCHAR(255) NOT NULL,
          `password_hash` VARCHAR(255) NOT NULL,
          `password_salt` VARCHAR(64) NOT NULL,
          `status` ENUM('pending', 'active', 'inactive') NOT NULL DEFAULT 'pending',
          `whitelabel_commission_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
          `whitelabel_commission_flat` BIGINT UNSIGNED NOT NULL DEFAULT 30000,
          `whitelabel_commission_pct` TINYINT UNSIGNED NOT NULL DEFAULT 15,
          `clicks` INT UNSIGNED NOT NULL DEFAULT 0,
          `note` VARCHAR(255) NULL DEFAULT NULL,
          `joined_at` DATE NULL DEFAULT NULL,
          `last_login_at` DATETIME NULL DEFAULT NULL,
          `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (`id`),
          UNIQUE KEY `uniq_aff_username` (`username`),
          UNIQUE KEY `uniq_aff_code` (`code`),
          KEY `idx_aff_status` (`status`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `affiliate_sessions` (
          `id` VARCHAR(64) NOT NULL,
          `affiliate_id` VARCHAR(64) NOT NULL,
          `token_hash` CHAR(64) NOT NULL,
          `ip_address` VARCHAR(64) NULL DEFAULT NULL,
          `user_agent` VARCHAR(255) NULL DEFAULT NULL,
          `expires_at` DATETIME NOT NULL,
          `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (`id`),
          UNIQUE KEY `uniq_aff_sess_token` (`token_hash`),
          KEY `idx_aff_sess_aff` (`affiliate_id`, `expires_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}

function checkRateLimit(PDO $pdo, string $key, int $maxAttempts, int $windowSeconds): bool
{
    $stmt = $pdo->prepare('SELECT `attempts`, `window_start` FROM `api_rate_limits` WHERE `rate_key` = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    $now = time();

    if (!$row) {
        $ins = $pdo->prepare('INSERT INTO `api_rate_limits` (`rate_key`, `attempts`, `window_start`) VALUES (?, 1, FROM_UNIXTIME(?))');
        $ins->execute([$key, $now]);
        return true;
    }

    $windowStart = strtotime((string) $row['window_start']) ?: 0;
    if (($now - $windowStart) > $windowSeconds) {
        $upd = $pdo->prepare('UPDATE `api_rate_limits` SET `attempts` = 1, `window_start` = FROM_UNIXTIME(?) WHERE `rate_key` = ?');
        $upd->execute([$now, $key]);
        return true;
    }

    if ((int) $row['attempts'] >= $maxAttempts) {
        return false;
    }

    $inc = $pdo->prepare('UPDATE `api_rate_limits` SET `attempts` = `attempts` + 1 WHERE `rate_key` = ?');
    $inc->execute([$key]);
    return true;
}

function clearRateLimit(PDO $pdo, string $key): void
{
    $stmt = $pdo->prepare('DELETE FROM `api_rate_limits` WHERE `rate_key` = ?');
    $stmt->execute([$key]);
}

function normalizeUsername(string $raw): string
{
    return strtolower(trim($raw));
}

function startsWith(string $haystack, string $needle): bool
{
    return $needle === '' || strncmp($haystack, $needle, strlen($needle)) === 0;
}

function normalizePhone(string $raw): string
{
    $digits = preg_replace('/[^0-9]/', '', $raw);
    if ($digits === null || $digits === '') {
        return '';
    }
    if (startsWith($digits, '0')) {
        $digits = '62' . substr($digits, 1);
    } elseif (startsWith($digits, '8')) {
        $digits = '62' . $digits;
    }
    return substr($digits, 0, 20);
}

function verifyStoredPassword(string $plain, string $storedHash, string $storedSalt): bool
{
    if ($storedHash === '') {
        return false;
    }
    // Format bcrypt / argon2id standar PHP
    if (startsWith($storedHash, '$2y$') || startsWith($storedHash, '$2a$') || startsWith($storedHash, '$argon2')) {
        return password_verify($plain, $storedHash);
    }
    // Format PBKDF2-SHA256 (kompatibel dengan install.php & WebCrypto)
    if ($storedSalt !== '') {
        $calcHex = hash_pbkdf2('sha256', $plain, $storedSalt, 100000, 32, false);
        if (hash_equals(strtolower($storedHash), strtolower($calcHex))) {
            return true;
        }
        $calcRaw = hash_pbkdf2('sha256', $plain, $storedSalt, 100000, 32, true);
        if (hash_equals($storedHash, base64_encode($calcRaw))) {
            return true;
        }
    }
    return false;
}

function hashNewPassword(string $plain): array
{
    $salt = bin2hex(random_bytes(16));
    $hash = password_hash($plain, PASSWORD_DEFAULT);
    return ['salt' => $salt, 'hash' => $hash];
}

function requirePlatformSession(PDO $pdo): array
{
    $token = getBearerToken();
    if ($token === '') {
        sendJson(401, ['ok' => false, 'error' => 'Sesi admin diperlukan. Silakan login ulang.']);
    }
    $tokenHash = hash('sha256', $token);
    $stmt = $pdo->prepare("
        SELECT s.`id` AS session_id, u.`id`, u.`name`, u.`username`, u.`role`, u.`is_active`
        FROM `platform_sessions` s
        INNER JOIN `platform_users` u ON u.`id` = s.`user_id`
        WHERE s.`token_hash` = ? AND s.`expires_at` > NOW() AND u.`is_active` = 1
        LIMIT 1
    ");
    $stmt->execute([$tokenHash]);
    $user = $stmt->fetch();
    if (!$user) {
        sendJson(401, ['ok' => false, 'error' => 'Sesi admin tidak valid atau sudah berakhir.']);
    }
    return $user;
}

function getOptionalPlatformSession(PDO $pdo): ?array
{
    $token = getBearerToken();
    if ($token === '') {
        return null;
    }
    $tokenHash = hash('sha256', $token);
    $stmt = $pdo->prepare("
        SELECT s.`id` AS session_id, u.`id`, u.`name`, u.`username`, u.`role`, u.`is_active`
        FROM `platform_sessions` s
        INNER JOIN `platform_users` u ON u.`id` = s.`user_id`
        WHERE s.`token_hash` = ? AND s.`expires_at` > NOW() AND u.`is_active` = 1
        LIMIT 1
    ");
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function requireTenantOrPlatformSession(PDO $pdo, string $tenantId): array
{
    $platformUser = getOptionalPlatformSession($pdo);
    if ($platformUser !== null) {
        return ['scope' => 'platform', 'user' => $platformUser];
    }
    $token = getBearerToken();
    if ($token === '') {
        sendJson(401, ['ok' => false, 'error' => 'Sesi login diperlukan untuk mengakses data usaha ini.']);
    }
    $tokenHash = hash('sha256', $token);
    $stmt = $pdo->prepare("
        SELECT s.`id` AS session_id, s.`tenant_id`, u.`id`, u.`name`, u.`username`, u.`role`, u.`is_active`
        FROM `tenant_sessions` s
        INNER JOIN `tenant_users` u ON u.`id` = s.`user_id`
        WHERE s.`token_hash` = ? AND s.`tenant_id` = ? AND s.`expires_at` > NOW() AND u.`is_active` = 1
        LIMIT 1
    ");
    $stmt->execute([$tokenHash, $tenantId]);
    $user = $stmt->fetch();
    if (!$user) {
        sendJson(403, ['ok' => false, 'error' => 'Akses ditolak. Sesi tidak cocok dengan tenant ini.']);
    }
    return ['scope' => 'tenant', 'user' => $user];
}

function stripSensitiveAuthFromState(array $state): array
{
    if (isset($state['platform_config']['auth']) && is_array($state['platform_config']['auth'])) {
        $users = $state['platform_config']['auth']['users'] ?? [];
        $state['platform_config']['auth'] = [
            'initialized' => !empty($state['platform_config']['auth']['initialized']) && count($users) > 0,
            'users' => array_map(static function ($u) {
                return [
                    'id' => $u['id'] ?? '',
                    'username' => $u['username'] ?? '',
                    'name' => $u['name'] ?? '',
                    'role' => $u['role'] ?? 'admin_ops',
                    'created_at' => $u['created_at'] ?? '',
                ];
            }, is_array($users) ? $users : []),
        ];
    }
    if (isset($state['tenants']) && is_array($state['tenants'])) {
        $sanitizeUsers = static function ($list): array {
            return array_map(static function ($u) {
                return [
                    'id' => $u['id'] ?? '',
                    'username' => $u['username'] ?? '',
                    'name' => $u['name'] ?? '',
                    'role' => $u['role'] ?? 'admin',
                    'created_at' => $u['created_at'] ?? '',
                ];
            }, is_array($list) ? $list : []);
        };
        foreach ($state['tenants'] as $idx => $t) {
            if (isset($t['auth']['users']) && is_array($t['auth']['users'])) {
                $state['tenants'][$idx]['auth'] = [
                    'initialized' => !empty($t['auth']['initialized']) && count($t['auth']['users']) > 0,
                    'users' => $sanitizeUsers($t['auth']['users']),
                ];
            }
            if (isset($t['settings']['auth']['users']) && is_array($t['settings']['auth']['users'])) {
                $state['tenants'][$idx]['settings']['auth'] = [
                    'initialized' => !empty($t['settings']['auth']['initialized']) && count($t['settings']['auth']['users']) > 0,
                    'users' => $sanitizeUsers($t['settings']['auth']['users']),
                ];
            }
        }
    }
    if (isset($state['affiliates']) && is_array($state['affiliates'])) {
        foreach ($state['affiliates'] as $idx => $a) {
            if (!is_array($a)) {
                continue;
            }
            unset(
                $state['affiliates'][$idx]['password_hash'],
                $state['affiliates'][$idx]['password_salt'],
                $state['affiliates'][$idx]['hash'],
                $state['affiliates'][$idx]['salt']
            );
        }
    }
    return $state;
}

function getPublicAffiliateSettings(array $state): array
{
    $raw = [];
    if (isset($state['affiliate_settings']) && is_array($state['affiliate_settings'])) {
        $raw = $state['affiliate_settings'];
    } elseif (isset($state['platform_config']['affiliate_settings']) && is_array($state['platform_config']['affiliate_settings'])) {
        $raw = $state['platform_config']['affiliate_settings'];
    }
    $type = (($raw['whitelabel_commission_type'] ?? 'percent') === 'flat') ? 'flat' : 'percent';
    return [
        'registration_open' => !array_key_exists('registration_open', $raw) || !empty($raw['registration_open']),
        'closed_message' => mb_substr((string) ($raw['closed_message'] ?? 'Pendaftaran mitra affiliate sedang ditutup sementara.'), 0, 240),
        'whitelabel_commission_enabled' => !array_key_exists('whitelabel_commission_enabled', $raw) || !empty($raw['whitelabel_commission_enabled']),
        'whitelabel_commission_type' => $type,
        'whitelabel_commission_pct' => max(1, min(80, (int) ($raw['whitelabel_commission_pct'] ?? 15))),
        'whitelabel_commission_flat' => max(1000, min(5000000, (int) ($raw['whitelabel_commission_flat'] ?? 30000))),
        'subscription_commission_enabled' => false,
        'min_payout' => max(10000, min(10000000, (int) ($raw['min_payout'] ?? 50000))),
        'auto_approve' => !empty($raw['auto_approve']),
        'cookie_days' => max(1, min(180, (int) ($raw['cookie_days'] ?? 30))),
    ];
}

function loadPlatformStateBlobArray(PDO $pdo): array
{
    try {
        $row = $pdo->query('SELECT `payload_json` FROM `platform_state_blobs` WHERE `id` = 1 LIMIT 1')->fetch();
        if ($row && !empty($row['payload_json'])) {
            $decoded = json_decode((string) $row['payload_json'], true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
    } catch (Throwable $ignore) {}
    return [];
}

function sanitizeReferralCode(string $raw): string
{
    $clean = strtoupper((string) preg_replace('/[^A-Za-z0-9_-]+/', '', trim($raw)));
    return substr($clean, 0, 20);
}

function maskWaNumber(string $wa): string
{
    $d = (string) preg_replace('/[^0-9]/', '', $wa);
    if (strlen($d) <= 6) {
        return $d;
    }
    return substr($d, 0, 4) . str_repeat('*', max(3, strlen($d) - 7)) . substr($d, -3);
}

function formatSafeAffiliateRow(array $row): array
{
    return [
        'id' => (string) ($row['id'] ?? ''),
        'name' => (string) ($row['name'] ?? ''),
        'username' => (string) ($row['username'] ?? ''),
        'email' => (string) ($row['email'] ?? ''),
        'code' => strtoupper((string) ($row['code'] ?? '')),
        'wa' => (string) ($row['wa'] ?? ''),
        'bank' => (string) ($row['bank'] ?? ''),
        'status' => in_array((string) ($row['status'] ?? 'pending'), ['pending', 'active', 'inactive'], true)
            ? (string) $row['status']
            : 'pending',
        'whitelabel_commission_type' => (($row['whitelabel_commission_type'] ?? 'percent') === 'flat') ? 'flat' : 'percent',
        'whitelabel_commission_flat' => (int) ($row['whitelabel_commission_flat'] ?? 30000),
        'whitelabel_commission_pct' => (int) ($row['whitelabel_commission_pct'] ?? 15),
        'clicks' => (int) ($row['clicks'] ?? 0),
        'note' => (string) ($row['note'] ?? ''),
        'joined_at' => (string) ($row['joined_at'] ?? substr((string) ($row['created_at'] ?? date('Y-m-d')), 0, 10)),
        'last_login_at' => $row['last_login_at'] ?? null,
        'source' => 'mysql',
    ];
}

function requireAffiliateSession(PDO $pdo): array
{
    $token = getBearerToken();
    if ($token === '') {
        sendJson(401, ['ok' => false, 'error' => 'Sesi login affiliator diperlukan.']);
    }
    $tokenHash = hash('sha256', $token);
    $stmt = $pdo->prepare("
        SELECT s.`id` AS session_id, a.*
        FROM `affiliate_sessions` s
        INNER JOIN `affiliate_accounts` a ON a.`id` = s.`affiliate_id`
        WHERE s.`token_hash` = ? AND s.`expires_at` > NOW()
        LIMIT 1
    ");
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();
    if (!$row) {
        sendJson(401, ['ok' => false, 'error' => 'Sesi affiliator tidak valid atau sudah berakhir. Silakan login ulang.']);
    }
    return $row;
}

function getEmptyWebAnalytics(): array
{
    return [
        'total_visits' => 0,
        'total_unique' => 0,
        'daily' => [],
        'sources' => [
            'direct' => 0,
            'search' => 0,
            'social' => 0,
            'referral' => 0,
        ],
        'devices' => [
            'mobile' => 0,
            'desktop' => 0,
            'tablet' => 0,
        ],
        'pages' => [],
        'recent_visits' => [],
    ];
}

function stripLegacySeedRecords(array $state, PDO $pdo): array
{
    $legacyTenantIds = [
        'tenant-sdit-alhikmah', 'tenant-sd-alhikmah', 'tenant-bintang-printing',
        'tenant-toko-berkah', 'tenant-sembako-berkah', 'tenant-paud-ceria',
        'tenant-bersih-kilat', 'tenant-apotek-sehat', 'tenant-klinik-bunda',
        'tenant-bengkel-maju', 'tenant-bimbel-cerdas', 'tenant-pondok-tahfidz',
        'tenant-kilat-doorsmeer', 'tenant-barber-raja', 'tenant-dokter-gadget',
        'tenant-nusantara-rental', 'tenant-kopi-nusantara', 'tenant-undangan-raya',
        'tenant-nusantara-corp', 'tenant-sinergi-office', 'tenant-kopi-senja',
        'tenant-kost-harmoni', 'tenant-wifi-nusantara', 'tenant-arena-olahraga',
        'tenant-ksp-sejahtera', 'tenant-pulse-gym', 'tenant-rt05-harmoni',
        'tenant-pawshouse', 'tenant-alharamain', 'tenant-gki-kasihkarunia',
        'tenant-gereja-anugerah', 'tenant-gki-anugerah', 'tenant-laz-amanah',
    ];
    $legacyAffiliateIds = ['aff-rizky', 'aff-sari', 'aff-dedi', 'aff-1', 'aff-2', 'aff-3'];
    $legacyCommissionIds = ['comm-1', 'comm-2', 'comm-3', 'comm-4', 'comm-5', 'comm-6', 'comm-7', 'comm-8', 'comm-9', 'comm-10'];
    $legacyLicenseIds = ['wl-apotek-sumber-sehat', 'wl-klinik-harapan', 'wl-kopi-nusantara'];

    $legacyTenantMap = array_flip($legacyTenantIds);
    $legacyAffMap = array_flip($legacyAffiliateIds);
    $legacyCommMap = array_flip($legacyCommissionIds);
    $legacyLicMap = array_flip($legacyLicenseIds);

    $cleaned = false;
    $removedTenantIds = [];

    if (isset($state['tenants']) && is_array($state['tenants'])) {
        $keptTenants = [];
        foreach ($state['tenants'] as $t) {
            $tid = is_array($t) ? (string) ($t['id'] ?? '') : '';
            if ($tid !== '' && isset($legacyTenantMap[$tid])) {
                $removedTenantIds[] = $tid;
                $cleaned = true;
                continue;
            }
            $keptTenants[] = $t;
        }
        $state['tenants'] = $keptTenants;
    }

    if (isset($state['affiliates']) && is_array($state['affiliates'])) {
        $before = count($state['affiliates']);
        $state['affiliates'] = array_values(array_filter($state['affiliates'], static function ($a) use ($legacyAffMap) {
            $aid = is_array($a) ? (string) ($a['id'] ?? '') : '';
            return $aid === '' || !isset($legacyAffMap[$aid]);
        }));
        if (count($state['affiliates']) !== $before) {
            $cleaned = true;
        }
    }

    if (isset($state['affiliate_commissions']) && is_array($state['affiliate_commissions'])) {
        $before = count($state['affiliate_commissions']);
        $state['affiliate_commissions'] = array_values(array_filter($state['affiliate_commissions'], static function ($c) use ($legacyCommMap, $legacyTenantMap) {
            if (!is_array($c)) {
                return false;
            }
            $cid = (string) ($c['id'] ?? '');
            $ctid = (string) ($c['tenant_id'] ?? '');
            return ($cid === '' || !isset($legacyCommMap[$cid])) && ($ctid === '' || !isset($legacyTenantMap[$ctid]));
        }));
        if (count($state['affiliate_commissions']) !== $before) {
            $cleaned = true;
        }
    }

    if (isset($state['standalone_licenses']) && is_array($state['standalone_licenses'])) {
        $before = count($state['standalone_licenses']);
        $state['standalone_licenses'] = array_values(array_filter($state['standalone_licenses'], static function ($l) use ($legacyLicMap) {
            $lid = is_array($l) ? (string) ($l['id'] ?? '') : '';
            return $lid === '' || !isset($legacyLicMap[$lid]);
        }));
        if (count($state['standalone_licenses']) !== $before) {
            $cleaned = true;
        }
    }

    if (isset($state['web_analytics']) && is_array($state['web_analytics'])) {
        $hasSeedVisit = false;
        if (isset($state['web_analytics']['recent_visits']) && is_array($state['web_analytics']['recent_visits'])) {
            foreach ($state['web_analytics']['recent_visits'] as $v) {
                if (is_array($v) && startsWith((string) ($v['id'] ?? ''), 'vis-seed-')) {
                    $hasSeedVisit = true;
                    break;
                }
            }
        }
        if ($hasSeedVisit) {
            $state['web_analytics'] = getEmptyWebAnalytics();
            $cleaned = true;
        }
    }

    if ($cleaned) {
        try {
            if (!empty($removedTenantIds)) {
                $placeholders = implode(',', array_fill(0, count($removedTenantIds), '?'));
                $pdo->prepare("DELETE FROM `tenant_state_blobs` WHERE `tenant_id` IN ($placeholders)")->execute($removedTenantIds);
                $pdo->prepare("DELETE FROM `tenants` WHERE `id` IN ($placeholders)")->execute($removedTenantIds);
            }
            $cleanJson = json_encode(stripSensitiveAuthFromState($state), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($cleanJson !== false) {
                $pdo->prepare("
                    INSERT INTO `platform_state_blobs` (`id`, `payload_json`, `version`)
                    VALUES (1, ?, 1)
                    ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
                ")->execute([$cleanJson]);
            }
        } catch (Throwable $e) {
            // Abaikan error pembersihan sekunder agar respons utama tetap berhasil
        }
    }

    return $state;
}

function stripPublicBootstrapState(array $state, PDO $pdo): array
{
    $state = stripLegacySeedRecords($state, $pdo);
    $clean = stripSensitiveAuthFromState($state);
    // Cek status inisialisasi Owner dari tabel platform_users nyata
    $ownerCount = (int) $pdo->query('SELECT COUNT(*) FROM `platform_users` WHERE `is_active` = 1')->fetchColumn();
    if (!isset($clean['platform_config'])) {
        $clean['platform_config'] = [];
    }
    $clean['platform_config']['auth'] = [
        'initialized' => $ownerCount > 0,
        'users' => [],
    ];

    // Untuk publik (belum login), jangan kirim daftar email/username admin ataupun data sensitif lisensi & affiliate
    unset($clean['standalone_licenses'], $clean['affiliates'], $clean['affiliate_commissions']);
    $clean['platform_config']['affiliate_settings'] = getPublicAffiliateSettings($clean);
    if (isset($clean['tenants']) && is_array($clean['tenants'])) {
        $stmtTenantUsers = $pdo->query('SELECT `tenant_id`, COUNT(*) AS cnt FROM `tenant_users` WHERE `is_active` = 1 GROUP BY `tenant_id`');
        $initMap = [];
        foreach ($stmtTenantUsers->fetchAll() as $r) {
            $initMap[(string) $r['tenant_id']] = ((int) $r['cnt']) > 0;
        }
        foreach ($clean['tenants'] as $idx => $t) {
            $tid = (string) ($t['id'] ?? '');
            $isInit = $initMap[$tid] ?? (!empty($t['auth']['initialized']) || !empty($t['settings']['auth']['initialized']));
            $clean['tenants'][$idx]['auth'] = [
                'initialized' => $isInit,
                'users' => [],
            ];
            if (!isset($clean['tenants'][$idx]['settings']) || !is_array($clean['tenants'][$idx]['settings'])) {
                $clean['tenants'][$idx]['settings'] = [];
            }
            $clean['tenants'][$idx]['settings']['auth'] = [
                'initialized' => $isInit,
                'users' => [],
            ];
            if (
                isset($clean['tenants'][$idx]['data']['wifi_config']) &&
                is_array($clean['tenants'][$idx]['data']['wifi_config']) &&
                isset($clean['tenants'][$idx]['data']['wifi_config']['mikrotik_pass'])
            ) {
                $clean['tenants'][$idx]['data']['wifi_config']['mikrotik_pass'] = '';
            }
        }
    }
    return $clean;
}

// ============================================================================
// ROUTER UTAMA
// ============================================================================
verifySameOriginForMutation();

$action = trim((string) ($_GET['action'] ?? ''));
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($action === 'health') {
    $cfg = loadDbConfig();
    if ($cfg === null) {
        sendJson(200, [
            'ok' => true,
            'mode' => 'unconfigured',
            'configured' => false,
            'version' => API_VERSION,
        ]);
    }
    $pdo = getPdo();
    $pdo->query('SELECT 1');
    sendJson(200, [
        'ok' => true,
        'mode' => 'mysql',
        'configured' => true,
        'version' => API_VERSION,
    ]);
}

$pdo = getPdo();

switch ($action) {
    // ------------------------------------------------------------------------
    // 1. BOOTSTRAP PUBLIK (Konfigurasi platform, rilis & direktori publik)
    // ------------------------------------------------------------------------
    case 'bootstrap':
        if ($method !== 'GET') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $blobRow = $pdo->query('SELECT `payload_json`, `version`, `updated_at` FROM `platform_state_blobs` WHERE `id` = 1 LIMIT 1')->fetch();
        $state = null;
        if ($blobRow && !empty($blobRow['payload_json'])) {
            $decoded = json_decode((string) $blobRow['payload_json'], true);
            if (is_array($decoded)) {
                $state = stripPublicBootstrapState($decoded, $pdo);
            }
        }
        $ownerCount = (int) $pdo->query('SELECT COUNT(*) FROM `platform_users` WHERE `is_active` = 1')->fetchColumn();
        $releases = $pdo->query('SELECT `id`, `version`, `release_date`, `title`, `summary`, `new_features_json`, `bug_fixes_json` FROM `platform_releases` WHERE `is_published` = 1 ORDER BY `release_date` DESC LIMIT 12')->fetchAll();
        $articles = [];
        try {
            $articles = $pdo->query('SELECT `id`, `slug`, `title`, `excerpt`, `content`, `category`, `related_app`, `cover_image`, `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`, `updated_at` FROM `platform_articles` WHERE `is_published` = 1 ORDER BY `published_at` DESC, `created_at` DESC LIMIT 60')->fetchAll();
        } catch (Throwable $ignore) {
            $articles = [];
        }
        $settingsRow = $pdo->query('SELECT `brand_name`, `owner_name`, `owner_email`, `owner_wa`, `office_address`, `owner_bank`, `owner_qris_static`, `theme_color`, `app_version`, `subscription_mode`, `subscription_duration_days`, `price_monthly`, `price_buyout`, `warning_days`, `demo_public_enabled` FROM `platform_settings` WHERE `id` = 1 LIMIT 1')->fetch();

        sendJson(200, [
            'ok' => true,
            'mode' => 'mysql',
            'version' => API_VERSION,
            'owner_initialized' => $ownerCount > 0,
            'platform_settings' => $settingsRow ?: null,
            'affiliate_settings' => is_array($state) ? getPublicAffiliateSettings($state) : getPublicAffiliateSettings([]),
            'releases' => $releases,
            'articles' => $articles,
            'state' => $state,
            'state_version' => $blobRow ? (int) $blobRow['version'] : 0,
        ]);

    // ------------------------------------------------------------------------
    // 2. PESANAN PENGUNJUNG (LANGGANAN / BELI PUTUS WHITE-LABEL)
    // ------------------------------------------------------------------------
    case 'submit_order':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'order:' . getClientIp(), 20, 600)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak permintaan. Coba lagi beberapa menit lagi.']);
        }
        $body = readJsonBody();
        $orderType = ($body['order_type'] ?? 'subscription') === 'buyout' ? 'buyout' : 'subscription';
        $appType = strtolower(trim((string) ($body['app_type'] ?? '')));
        if (!in_array($appType, ALLOWED_APPS, true)) {
            sendJson(400, ['ok' => false, 'error' => 'Jenis aplikasi tidak valid.']);
        }
        $businessName = mb_substr(trim((string) ($body['business_name'] ?? '')), 0, 180);
        $customerWa = normalizePhone((string) ($body['customer_wa'] ?? ''));
        if ($businessName === '' || $customerWa === '') {
            sendJson(400, ['ok' => false, 'error' => 'Nama usaha dan nomor WhatsApp wajib diisi.']);
        }
        $customerName = mb_substr(trim((string) ($body['customer_name'] ?? $businessName)), 0, 160);
        $targetDomain = mb_substr(strtolower(trim((string) ($body['target_domain'] ?? ''))), 0, 180);
        // Langganan sukarela hanya memiliki 1 periode: 1 bulan (30 hari)
        $planPeriod = $orderType === 'buyout'
            ? mb_substr(trim((string) ($body['plan_period'] ?? 'lifetime')), 0, 40)
            : 'monthly';
        $isVoluntary = $orderType === 'subscription' ? 1 : 0;
        $qty = max(1, min(50, (int) ($body['license_qty'] ?? 1)));
        $baseAmount = max(0, min(100000000, (int) ($body['base_amount'] ?? ($body['amount'] ?? 0))));
        if ($orderType === 'subscription' && $baseAmount < 10000) {
            sendJson(400, ['ok' => false, 'error' => 'Nominal kontribusi sukarela minimal Rp 10.000.']);
        }
        $preferredCode = (int) ($body['unique_code'] ?? 0);
        $uniqueCode = 0;
        if ($baseAmount > 0) {
            $usedTotals = [];
            try {
                $recentStmt = $pdo->query("
                    SELECT `amount`
                    FROM `platform_orders`
                    WHERE `status` IN ('baru', 'menunggu_bayar')
                      AND `created_at` >= DATE_SUB(NOW(), INTERVAL 48 HOUR)
                ");
                if ($recentStmt) {
                    foreach ($recentStmt->fetchAll(PDO::FETCH_COLUMN) as $amtVal) {
                        $usedTotals[(int) $amtVal] = true;
                    }
                }
            } catch (Throwable $ignore) {}

            if ($preferredCode >= 101 && $preferredCode <= 999 && !isset($usedTotals[$baseAmount + $preferredCode])) {
                $uniqueCode = $preferredCode;
            } else {
                for ($attempt = 0; $attempt < 40; $attempt++) {
                    $cand = random_int(101, 999);
                    if (!isset($usedTotals[$baseAmount + $cand])) {
                        $uniqueCode = $cand;
                        break;
                    }
                }
                if ($uniqueCode === 0) {
                    $offset = random_int(0, 898);
                    for ($i = 0; $i < 899; $i++) {
                        $cand = 101 + (($offset + $i) % 899);
                        if (!isset($usedTotals[$baseAmount + $cand])) {
                            $uniqueCode = $cand;
                            break;
                        }
                    }
                }
                if ($uniqueCode === 0) {
                    $uniqueCode = random_int(101, 999);
                }
            }
        }
        $totalAmount = $baseAmount + $uniqueCode;

        $note = mb_substr(trim((string) ($body['note'] ?? '')), 0, 1000);
        $payMethod = in_array((string) ($body['payment_method'] ?? ''), ['qris', 'wa_manual', 'transfer'], true)
            ? (string) $body['payment_method']
            : 'wa_manual';

        $referredCode = '';
        if ($orderType === 'buyout' && !empty($body['referred_code'])) {
            $candRef = sanitizeReferralCode((string) $body['referred_code']);
            if (strlen($candRef) >= 3) {
                $refStmt = $pdo->prepare("SELECT `code` FROM `affiliate_accounts` WHERE `code` = ? AND `status` = 'active' LIMIT 1");
                $refStmt->execute([$candRef]);
                if ($refStmt->fetchColumn()) {
                    $referredCode = $candRef;
                } else {
                    $blobState = loadPlatformStateBlobArray($pdo);
                    if (isset($blobState['affiliates']) && is_array($blobState['affiliates'])) {
                        foreach ($blobState['affiliates'] as $ba) {
                            if (is_array($ba) && strtoupper((string) ($ba['code'] ?? '')) === $candRef && ($ba['status'] ?? '') === 'active') {
                                $referredCode = $candRef;
                                break;
                            }
                        }
                    }
                }
            }
        }

        $id = 'ord-' . bin2hex(random_bytes(8));
        $orderCode = 'ORD-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));

        $stmt = $pdo->prepare("
            INSERT INTO `platform_orders` (
              `id`, `order_code`, `order_type`, `app_type`, `plan_period`, `license_qty`,
              `is_voluntary`, `base_amount`, `unique_code`, `amount`, `business_name`, `target_domain`, `customer_name`, `customer_wa`,
              `note`, `payment_method`, `referred_code`, `status`
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'baru')
        ");
        $stmt->execute([
            $id, $orderCode, $orderType, $appType, $planPeriod, $qty,
            $isVoluntary, $baseAmount, $uniqueCode, $totalAmount, $businessName, $targetDomain ?: null, $customerName, $customerWa,
            $note ?: null, $payMethod, $referredCode !== '' ? $referredCode : null,
        ]);

        sendJson(201, [
            'ok' => true,
            'id' => $id,
            'order_code' => $orderCode,
            'is_voluntary' => (bool) $isVoluntary,
            'base_amount' => $baseAmount,
            'unique_code' => $uniqueCode,
            'total_amount' => $totalAmount,
            'referred_code' => $referredCode,
        ]);

    // ------------------------------------------------------------------------
    // 3. REQUEST APLIKASI CUSTOM DARI LANDING PAGE (#request-aplikasi)
    // ------------------------------------------------------------------------
    case 'submit_custom_request':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'custom_req:' . getClientIp(), 15, 600)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak permintaan. Coba lagi beberapa menit lagi.']);
        }
        $body = readJsonBody();
        $requesterName = mb_substr(trim((string) ($body['requester_name'] ?? '')), 0, 160);
        $appIdea = mb_substr(trim((string) ($body['app_idea'] ?? '')), 0, 200);
        $planPref = mb_substr(trim((string) ($body['plan_pref'] ?? 'Konsultasi Dulu')), 0, 80);
        $features = mb_substr(trim((string) ($body['features'] ?? '')), 0, 2000);
        $requesterWa = normalizePhone((string) ($body['requester_wa'] ?? ''));

        if ($requesterName === '' || $appIdea === '' || $features === '') {
            sendJson(400, ['ok' => false, 'error' => 'Nama, jenis aplikasi, dan fitur utama wajib diisi.']);
        }

        $id = 'creq-' . bin2hex(random_bytes(8));
        $stmt = $pdo->prepare("
            INSERT INTO `platform_custom_app_requests` (
              `id`, `requester_name`, `app_idea`, `plan_pref`, `features`, `requester_wa`, `status`
            ) VALUES (?, ?, ?, ?, ?, ?, 'baru')
        ");
        $stmt->execute([$id, $requesterName, $appIdea, $planPref, $features, $requesterWa ?: null]);

        sendJson(201, ['ok' => true, 'id' => $id]);

    // ------------------------------------------------------------------------
    // 3B. PROGRAM AFFILIATE KHUSUS LISENSI WHITE-LABEL
    // ------------------------------------------------------------------------
    case 'submit_affiliate':
    case 'affiliate_register':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'aff_reg:' . getClientIp(), 10, 900)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan pendaftaran. Coba lagi beberapa menit lagi.']);
        }
        $blobState = loadPlatformStateBlobArray($pdo);
        $affCfg = getPublicAffiliateSettings($blobState);
        if (empty($affCfg['registration_open'])) {
            sendJson(403, ['ok' => false, 'error' => $affCfg['closed_message']]);
        }

        $body = readJsonBody();
        $name = mb_substr(trim((string) ($body['name'] ?? '')), 0, 140);
        $username = (string) preg_replace('/[^a-z0-9._-]+/', '', normalizeUsername((string) ($body['username'] ?? '')));
        $username = substr($username, 0, 60);
        $email = mb_substr(strtolower(trim((string) ($body['email'] ?? ''))), 0, 150);
        $wa = normalizePhone((string) ($body['wa'] ?? ''));
        $bank = mb_substr(trim((string) ($body['bank'] ?? '')), 0, 255);
        $note = mb_substr(trim((string) ($body['note'] ?? '')), 0, 240);
        $password = (string) ($body['password'] ?? '');
        $codeRaw = (string) ($body['code'] ?? ($username !== '' ? $username : $name));
        $code = sanitizeReferralCode($codeRaw);

        if (mb_strlen($name) < 2) {
            sendJson(400, ['ok' => false, 'error' => 'Nama lengkap wajib diisi.']);
        }
        if (strlen($username) < 3) {
            sendJson(400, ['ok' => false, 'error' => 'Username minimal 3 karakter (huruf/angka).']);
        }
        if (strlen($code) < 3) {
            sendJson(400, ['ok' => false, 'error' => 'Kode referral minimal 3 karakter.']);
        }
        if (strlen($wa) < 9) {
            sendJson(400, ['ok' => false, 'error' => 'Nomor WhatsApp aktif wajib diisi.']);
        }
        if ($bank === '') {
            sendJson(400, ['ok' => false, 'error' => 'Info rekening bank atau e-wallet pencairan komisi wajib diisi.']);
        }
        if (strlen(trim($password)) < 6 || strlen($password) > 128) {
            sendJson(400, ['ok' => false, 'error' => 'Kata sandi harus 6–128 karakter.']);
        }
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendJson(400, ['ok' => false, 'error' => 'Format email tidak valid.']);
        }

        $dupStmt = $pdo->prepare('SELECT `username`, `code` FROM `affiliate_accounts` WHERE `username` = ? OR `code` = ? LIMIT 1');
        $dupStmt->execute([$username, $code]);
        $dup = $dupStmt->fetch();
        if ($dup) {
            if (strtolower((string) $dup['username']) === $username) {
                sendJson(409, ['ok' => false, 'error' => "Username \"$username\" sudah terdaftar. Silakan login atau pilih username lain."]);
            }
            sendJson(409, ['ok' => false, 'error' => "Kode referral \"$code\" sudah dipakai mitra lain. Silakan pilih kode lain."]);
        }
        if (isset($blobState['affiliates']) && is_array($blobState['affiliates'])) {
            foreach ($blobState['affiliates'] as $bAff) {
                if (!is_array($bAff)) {
                    continue;
                }
                $bUser = normalizeUsername((string) ($bAff['username'] ?? ''));
                $bCode = sanitizeReferralCode((string) ($bAff['code'] ?? ''));
                if ($bUser !== '' && $bUser === $username) {
                    sendJson(409, ['ok' => false, 'error' => "Username \"$username\" sudah terdaftar. Silakan login atau pilih username lain."]);
                }
                if ($bCode !== '' && $bCode === $code) {
                    sendJson(409, ['ok' => false, 'error' => "Kode referral \"$code\" sudah dipakai mitra lain. Silakan pilih kode lain."]);
                }
            }
        }

        $id = 'aff-' . bin2hex(random_bytes(8));
        $pw = hashNewPassword($password);
        $initialStatus = !empty($affCfg['auto_approve']) ? 'active' : 'pending';
        $joinedAt = date('Y-m-d');

        $ins = $pdo->prepare("
            INSERT INTO `affiliate_accounts` (
              `id`, `name`, `username`, `email`, `code`, `wa`, `bank`,
              `password_hash`, `password_salt`, `status`,
              `whitelabel_commission_type`, `whitelabel_commission_flat`, `whitelabel_commission_pct`,
              `clicks`, `note`, `joined_at`
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        ");
        $ins->execute([
            $id, $name, $username, $email !== '' ? $email : null, $code, $wa, $bank,
            $pw['hash'], $pw['salt'], $initialStatus,
            $affCfg['whitelabel_commission_type'], $affCfg['whitelabel_commission_flat'], $affCfg['whitelabel_commission_pct'],
            $note !== '' ? $note : null, $joinedAt,
        ]);

        sendJson(201, [
            'ok' => true,
            'status' => $initialStatus,
            'affiliate' => [
                'id' => $id,
                'name' => $name,
                'username' => $username,
                'email' => $email,
                'code' => $code,
                'wa' => $wa,
                'bank' => $bank,
                'status' => $initialStatus,
                'whitelabel_commission_type' => $affCfg['whitelabel_commission_type'],
                'whitelabel_commission_flat' => $affCfg['whitelabel_commission_flat'],
                'whitelabel_commission_pct' => $affCfg['whitelabel_commission_pct'],
                'clicks' => 0,
                'note' => $note,
                'joined_at' => $joinedAt,
                'source' => 'mysql',
            ],
        ]);

    case 'affiliate_track_click':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'aff_clk:' . getClientIp(), 60, 600)) {
            sendJson(200, ['ok' => true, 'throttled' => true]);
        }
        $body = readJsonBody();
        $code = sanitizeReferralCode((string) ($body['code'] ?? ''));
        if (strlen($code) < 3) {
            sendJson(200, ['ok' => false, 'error' => 'Kode referral tidak valid.']);
        }
        $upd = $pdo->prepare("UPDATE `affiliate_accounts` SET `clicks` = `clicks` + 1 WHERE `code` = ? AND `status` = 'active'");
        $upd->execute([$code]);
        $tracked = $upd->rowCount() > 0;
        if (!$tracked) {
            $blobState = loadPlatformStateBlobArray($pdo);
            if (isset($blobState['affiliates']) && is_array($blobState['affiliates'])) {
                foreach ($blobState['affiliates'] as &$bAff) {
                    if (!is_array($bAff)) {
                        continue;
                    }
                    $bCode = sanitizeReferralCode((string) ($bAff['code'] ?? ''));
                    $bStatus = (string) ($bAff['status'] ?? '');
                    if ($bCode === $code && $bStatus === 'active') {
                        $bAff['clicks'] = ((int) ($bAff['clicks'] ?? 0)) + 1;
                        $tracked = true;
                        break;
                    }
                }
                unset($bAff);
                if ($tracked) {
                    $cleanJson = json_encode(stripSensitiveAuthFromState($blobState), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    if ($cleanJson !== false) {
                        $pdo->prepare("
                            INSERT INTO `platform_state_blobs` (`id`, `payload_json`, `version`)
                            VALUES (1, ?, 1)
                            ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
                        ")->execute([$cleanJson]);
                    }
                }
            }
        }
        sendJson(200, ['ok' => true, 'tracked' => $tracked, 'code' => $code]);

    case 'affiliate_login':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $identifier = trim((string) ($body['username'] ?? ($body['identifier'] ?? '')));
        $idLower = strtolower($identifier);
        $idCode = sanitizeReferralCode($identifier);
        $password = (string) ($body['password'] ?? '');
        $rateKey = 'afflogin:' . getClientIp() . ':' . substr(hash('sha256', $idLower), 0, 16);

        if (!checkRateLimit($pdo, $rateKey, 10, 600)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan login gagal. Coba lagi 10 menit lagi.']);
        }
        if ($idLower === '' || $password === '' || strlen($password) > 128) {
            sendJson(401, ['ok' => false, 'error' => 'Username/kode referral atau kata sandi tidak sesuai.']);
        }

        $stmt = $pdo->prepare('SELECT * FROM `affiliate_accounts` WHERE LOWER(`username`) = ? OR LOWER(`email`) = ? OR `code` = ? LIMIT 1');
        $stmt->execute([$idLower, $idLower, $idCode]);
        $aff = $stmt->fetch();
        if (!$aff || !verifyStoredPassword($password, (string) $aff['password_hash'], (string) $aff['password_salt'])) {
            sendJson(401, ['ok' => false, 'error' => 'Username/kode referral atau kata sandi tidak sesuai.']);
        }

        clearRateLimit($pdo, $rateKey);
        $pdo->prepare('UPDATE `affiliate_accounts` SET `last_login_at` = NOW() WHERE `id` = ?')->execute([$aff['id']]);
        $pdo->exec('DELETE FROM `affiliate_sessions` WHERE `expires_at` < NOW()');

        $token = bin2hex(random_bytes(32));
        $sessId = 'afs-' . bin2hex(random_bytes(12));
        $pdo->prepare("
            INSERT INTO `affiliate_sessions` (`id`, `affiliate_id`, `token_hash`, `ip_address`, `user_agent`, `expires_at`)
            VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
        ")->execute([
            $sessId,
            $aff['id'],
            hash('sha256', $token),
            getClientIp(),
            substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250),
            SESSION_TTL_HOURS,
        ]);

        sendJson(200, [
            'ok' => true,
            'token' => $token,
            'affiliate' => formatSafeAffiliateRow($aff),
        ]);

    case 'affiliate_logout':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $token = getBearerToken();
        if ($token !== '') {
            $pdo->prepare('DELETE FROM `affiliate_sessions` WHERE `token_hash` = ?')->execute([hash('sha256', $token)]);
        }
        sendJson(200, ['ok' => true]);

    case 'affiliate_dashboard':
        if ($method !== 'GET') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $aff = requireAffiliateSession($pdo);
        $affCode = strtoupper((string) $aff['code']);
        $affId = (string) $aff['id'];
        $blobState = loadPlatformStateBlobArray($pdo);
        $affCfg = getPublicAffiliateSettings($blobState);

        $commissions = [];
        if (isset($blobState['affiliate_commissions']) && is_array($blobState['affiliate_commissions'])) {
            foreach ($blobState['affiliate_commissions'] as $c) {
                if (!is_array($c)) {
                    continue;
                }
                if (($c['affiliate_id'] ?? '') === $affId || strtoupper((string) ($c['affiliate_code'] ?? '')) === $affCode) {
                    $commissions[] = $c;
                }
            }
        }

        $ordStmt = $pdo->prepare("
            SELECT `id`, `order_code`, `app_type`, `business_name`, `target_domain`,
                   `customer_name`, `customer_wa`, `amount`, `base_amount`, `status`, `created_at`
            FROM `platform_orders`
            WHERE `order_type` = 'buyout' AND `referred_code` = ?
            ORDER BY `created_at` DESC
            LIMIT 100
        ");
        $ordStmt->execute([$affCode]);
        $orders = [];
        foreach ($ordStmt->fetchAll() as $ord) {
            $ord['customer_wa_masked'] = maskWaNumber((string) ($ord['customer_wa'] ?? ''));
            unset($ord['customer_wa']);
            $orders[] = $ord;
        }

        $pendingTotal = 0;
        $paidTotal = 0;
        foreach ($commissions as $cm) {
            $amt = (int) ($cm['commission_amount'] ?? 0);
            if (($cm['status'] ?? '') === 'paid') {
                $paidTotal += $amt;
            } else {
                $pendingTotal += $amt;
            }
        }

        sendJson(200, [
            'ok' => true,
            'affiliate' => formatSafeAffiliateRow($aff),
            'affiliate_settings' => $affCfg,
            'stats' => [
                'clicks' => (int) ($aff['clicks'] ?? 0),
                'orders_count' => count($orders),
                'sales_count' => count($commissions),
                'pending_amount' => $pendingTotal,
                'paid_amount' => $paidTotal,
            ],
            'commissions' => $commissions,
            'orders' => $orders,
        ]);

    case 'affiliate_update_profile':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $aff = requireAffiliateSession($pdo);
        $body = readJsonBody();
        $name = array_key_exists('name', $body) ? mb_substr(trim((string) $body['name']), 0, 140) : (string) $aff['name'];
        $wa = array_key_exists('wa', $body) ? normalizePhone((string) $body['wa']) : (string) $aff['wa'];
        $bank = array_key_exists('bank', $body) ? mb_substr(trim((string) $body['bank']), 0, 255) : (string) $aff['bank'];
        $note = array_key_exists('note', $body) ? mb_substr(trim((string) $body['note']), 0, 240) : (string) ($aff['note'] ?? '');

        if (mb_strlen($name) < 2) {
            sendJson(400, ['ok' => false, 'error' => 'Nama lengkap minimal 2 karakter.']);
        }
        if (strlen($wa) < 9) {
            sendJson(400, ['ok' => false, 'error' => 'Nomor WhatsApp aktif wajib valid.']);
        }
        if ($bank === '') {
            sendJson(400, ['ok' => false, 'error' => 'Info rekening / e-wallet wajib diisi.']);
        }

        $newPw = (string) ($body['new_password'] ?? '');
        if ($newPw !== '') {
            $curPw = (string) ($body['current_password'] ?? '');
            if (!verifyStoredPassword($curPw, (string) $aff['password_hash'], (string) $aff['password_salt'])) {
                sendJson(403, ['ok' => false, 'error' => 'Kata sandi saat ini tidak sesuai.']);
            }
            if (strlen(trim($newPw)) < 6 || strlen($newPw) > 128) {
                sendJson(400, ['ok' => false, 'error' => 'Kata sandi baru harus 6–128 karakter.']);
            }
            $hashed = hashNewPassword($newPw);
            $pdo->prepare('UPDATE `affiliate_accounts` SET `name` = ?, `wa` = ?, `bank` = ?, `note` = ?, `password_hash` = ?, `password_salt` = ? WHERE `id` = ?')
                ->execute([$name, $wa, $bank, $note !== '' ? $note : null, $hashed['hash'], $hashed['salt'], $aff['id']]);
        } else {
            $pdo->prepare('UPDATE `affiliate_accounts` SET `name` = ?, `wa` = ?, `bank` = ?, `note` = ? WHERE `id` = ?')
                ->execute([$name, $wa, $bank, $note !== '' ? $note : null, $aff['id']]);
        }

        $refetch = $pdo->prepare('SELECT * FROM `affiliate_accounts` WHERE `id` = ? LIMIT 1');
        $refetch->execute([$aff['id']]);
        $updated = $refetch->fetch();
        sendJson(200, ['ok' => true, 'affiliate' => $updated ? formatSafeAffiliateRow($updated) : formatSafeAffiliateRow($aff)]);

    case 'admin_affiliate_status':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        requirePlatformSession($pdo);
        $body = readJsonBody();
        $id = trim((string) ($body['id'] ?? ''));
        $status = trim((string) ($body['status'] ?? ''));
        if ($id === '') {
            sendJson(400, ['ok' => false, 'error' => 'ID affiliator tidak valid.']);
        }
        if ($status === 'delete') {
            $pdo->prepare('DELETE FROM `affiliate_sessions` WHERE `affiliate_id` = ?')->execute([$id]);
            $pdo->prepare('DELETE FROM `affiliate_accounts` WHERE `id` = ?')->execute([$id]);
            sendJson(200, ['ok' => true, 'deleted' => true]);
        }
        if (!in_array($status, ['pending', 'active', 'inactive'], true)) {
            sendJson(400, ['ok' => false, 'error' => 'Status affiliator tidak valid.']);
        }
        $pdo->prepare('UPDATE `affiliate_accounts` SET `status` = ? WHERE `id` = ?')->execute([$status, $id]);
        sendJson(200, ['ok' => true, 'id' => $id, 'status' => $status]);

    // ------------------------------------------------------------------------
    // 4. AKTIVASI OWNER PERTAMA KALI (/admin) — ATOMIK 1 KALI
    // ------------------------------------------------------------------------
    case 'platform_claim':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'pclaim:' . getClientIp(), 10, 900)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan. Coba lagi nanti.']);
        }
        $body = readJsonBody();
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $name = mb_substr(trim((string) ($body['name'] ?? 'Owner Platform')), 0, 120);
        $password = (string) ($body['password'] ?? '');

        if (strlen($username) < 3 || strlen($username) > 120) {
            sendJson(400, ['ok' => false, 'error' => 'Username atau email minimal 3 karakter.']);
        }
        if (strlen(trim($password)) < 6 || strlen($password) > 128) {
            sendJson(400, ['ok' => false, 'error' => 'Kata sandi harus 6–128 karakter.']);
        }

        $pdo->beginTransaction();
        try {
            $existing = (int) $pdo->query('SELECT COUNT(*) FROM `platform_users` FOR UPDATE')->fetchColumn();
            if ($existing > 0) {
                $pdo->rollBack();
                sendJson(409, ['ok' => false, 'error' => 'Akun Owner Platform sudah diaktifkan sebelumnya. Silakan login.']);
            }
            $userId = 'pu-' . bin2hex(random_bytes(8));
            $pw = hashNewPassword($password);
            $ins = $pdo->prepare("
                INSERT INTO `platform_users` (`id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`, `last_login_at`)
                VALUES (?, ?, ?, ?, ?, 'owner', 1, NOW())
            ");
            $ins->execute([$userId, $name, $username, $pw['hash'], $pw['salt']]);
            $pdo->exec('UPDATE `platform_settings` SET `owner_initialized` = 1 WHERE `id` = 1');

            $token = bin2hex(random_bytes(32));
            $sessId = 'ps-' . bin2hex(random_bytes(12));
            $insSess = $pdo->prepare("
                INSERT INTO `platform_sessions` (`id`, `user_id`, `token_hash`, `ip_address`, `user_agent`, `expires_at`)
                VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
            ");
            $insSess->execute([
                $sessId, $userId, hash('sha256', $token),
                getClientIp(), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250),
                SESSION_TTL_HOURS,
            ]);
            $pdo->commit();

            sendJson(201, [
                'ok' => true,
                'token' => $token,
                'user' => [
                    'id' => $userId,
                    'username' => $username,
                    'name' => $name,
                    'role' => 'owner',
                ],
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            sendJson(500, ['ok' => false, 'error' => 'Gagal mengaktifkan akun Owner.']);
        }

    // ------------------------------------------------------------------------
    // 5. LOGIN & LOGOUT SUPERADMIN (/admin)
    // ------------------------------------------------------------------------
    case 'platform_login':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $rateKey = 'plogin:' . getClientIp() . ':' . substr(hash('sha256', $username), 0, 16);

        if (!checkRateLimit($pdo, $rateKey, 8, 600)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan login gagal. Coba lagi 10 menit lagi.']);
        }
        if ($username === '' || $password === '' || strlen($password) > 128) {
            sendJson(401, ['ok' => false, 'error' => 'Username atau kata sandi tidak sesuai.']);
        }

        $stmt = $pdo->prepare('SELECT `id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active` FROM `platform_users` WHERE `username` = ? LIMIT 1');
        $stmt->execute([$username]);
        $user = $stmt->fetch();
        if (!$user || (int) $user['is_active'] !== 1 || !verifyStoredPassword($password, (string) $user['password_hash'], (string) $user['password_salt'])) {
            sendJson(401, ['ok' => false, 'error' => 'Username atau kata sandi tidak sesuai.']);
        }

        clearRateLimit($pdo, $rateKey);
        $pdo->prepare('UPDATE `platform_users` SET `last_login_at` = NOW() WHERE `id` = ?')->execute([$user['id']]);
        $pdo->exec('DELETE FROM `platform_sessions` WHERE `expires_at` < NOW()');

        $token = bin2hex(random_bytes(32));
        $sessId = 'ps-' . bin2hex(random_bytes(12));
        $insSess = $pdo->prepare("
            INSERT INTO `platform_sessions` (`id`, `user_id`, `token_hash`, `ip_address`, `user_agent`, `expires_at`)
            VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
        ");
        $insSess->execute([
            $sessId, $user['id'], hash('sha256', $token),
            getClientIp(), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250),
            SESSION_TTL_HOURS,
        ]);

        sendJson(200, [
            'ok' => true,
            'token' => $token,
            'user' => [
                'id' => $user['id'],
                'username' => $user['username'],
                'name' => $user['name'],
                'role' => $user['role'],
            ],
        ]);

    case 'platform_logout':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $token = getBearerToken();
        if ($token !== '') {
            $pdo->prepare('DELETE FROM `platform_sessions` WHERE `token_hash` = ?')->execute([hash('sha256', $token)]);
        }
        sendJson(200, ['ok' => true]);

    // ------------------------------------------------------------------------
    // 6. BACA & SIMPAN STATE SUPERADMIN + INBOX PESANAN & REQUEST CUSTOM
    // ------------------------------------------------------------------------
    case 'platform_state':
        if ($method !== 'GET') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $admin = requirePlatformSession($pdo);
        $blobRow = $pdo->query('SELECT `payload_json`, `version`, `updated_at` FROM `platform_state_blobs` WHERE `id` = 1 LIMIT 1')->fetch();
        $state = [
            'platform_config' => [],
            'tenants' => [],
            'affiliates' => [],
            'affiliate_commissions' => [],
            'standalone_licenses' => [],
            'web_analytics' => getEmptyWebAnalytics(),
        ];
        if ($blobRow && !empty($blobRow['payload_json'])) {
            $decoded = json_decode((string) $blobRow['payload_json'], true);
            if (is_array($decoded)) {
                $decoded = stripLegacySeedRecords($decoded, $pdo);
                // Gabungkan blob terbaru masing-masing tenant jika ada update dari perangkat kasir/staf
                if (isset($decoded['tenants']) && is_array($decoded['tenants'])) {
                    $tStmt = $pdo->query('SELECT `tenant_id`, `payload_json` FROM `tenant_state_blobs`');
                    $tMap = [];
                    foreach ($tStmt->fetchAll() as $tr) {
                        $tDecoded = json_decode((string) $tr['payload_json'], true);
                        if (is_array($tDecoded)) {
                            $tMap[(string) $tr['tenant_id']] = $tDecoded;
                        }
                    }
                    foreach ($decoded['tenants'] as $idx => $t) {
                        $tid = (string) ($t['id'] ?? '');
                        if ($tid !== '' && isset($tMap[$tid])) {
                            $decoded['tenants'][$idx]['data'] = $tMap[$tid];
                        }
                    }
                }
                $state = stripSensitiveAuthFromState($decoded);
            }
        }
        // Hydrate daftar user SuperAdmin nyata dari tabel platform_users (tanpa hash/salt password)
        $platformUsers = $pdo->query('SELECT `id`, `username`, `name`, `role`, `created_at` FROM `platform_users` WHERE `is_active` = 1 ORDER BY `created_at` ASC')->fetchAll();
        if (!isset($state['platform_config']) || !is_array($state['platform_config'])) {
            $state['platform_config'] = [];
        }
        $state['platform_config']['auth'] = [
            'initialized' => count($platformUsers) > 0,
            'users' => $platformUsers,
        ];

        // Hydrate daftar user nyata tiap tenant dari tabel tenant_users (tanpa hash/salt password)
        if (isset($state['tenants']) && is_array($state['tenants']) && count($state['tenants']) > 0) {
            $tuRows = $pdo->query('SELECT `tenant_id`, `id`, `username`, `name`, `role`, `created_at` FROM `tenant_users` WHERE `is_active` = 1 ORDER BY `created_at` ASC')->fetchAll();
            $tuByTenant = [];
            foreach ($tuRows as $tu) {
                $tidKey = (string) $tu['tenant_id'];
                if (!isset($tuByTenant[$tidKey])) {
                    $tuByTenant[$tidKey] = [];
                }
                $tuByTenant[$tidKey][] = [
                    'id' => $tu['id'],
                    'username' => $tu['username'],
                    'name' => $tu['name'],
                    'role' => $tu['role'],
                    'created_at' => $tu['created_at'],
                ];
            }
            foreach ($state['tenants'] as $idx => $t) {
                $tidKey = (string) ($t['id'] ?? '');
                $realUsers = $tuByTenant[$tidKey] ?? [];
                $authObj = [
                    'initialized' => count($realUsers) > 0,
                    'users' => $realUsers,
                ];
                $state['tenants'][$idx]['auth'] = $authObj;
                if (!isset($state['tenants'][$idx]['settings']) || !is_array($state['tenants'][$idx]['settings'])) {
                    $state['tenants'][$idx]['settings'] = [];
                }
                $state['tenants'][$idx]['settings']['auth'] = $authObj;
            }
        }

        // Gabungkan akun affiliate nyata dari tabel affiliate_accounts (tanpa hash/salt password)
        try {
            $affRows = $pdo->query('SELECT * FROM `affiliate_accounts` ORDER BY `created_at` DESC')->fetchAll();
            $mergedAff = [];
            $seenAffIds = [];
            $seenAffCodes = [];
            foreach ($affRows as $ar) {
                $safe = formatSafeAffiliateRow($ar);
                $mergedAff[] = $safe;
                $seenAffIds[$safe['id']] = true;
                $seenAffCodes[$safe['code']] = true;
            }
            if (isset($state['affiliates']) && is_array($state['affiliates'])) {
                foreach ($state['affiliates'] as $ba) {
                    if (!is_array($ba)) {
                        continue;
                    }
                    $bid = (string) ($ba['id'] ?? '');
                    $bcode = strtoupper((string) ($ba['code'] ?? ''));
                    if (($bid !== '' && isset($seenAffIds[$bid])) || ($bcode !== '' && isset($seenAffCodes[$bcode]))) {
                        continue;
                    }
                    unset($ba['password_hash'], $ba['password_salt'], $ba['hash'], $ba['salt']);
                    $mergedAff[] = $ba;
                }
            }
            $state['affiliates'] = $mergedAff;
        } catch (Throwable $ignore) {}

        $orders = $pdo->query('SELECT * FROM `platform_orders` ORDER BY `created_at` DESC LIMIT 200')->fetchAll();
        $customRequests = $pdo->query('SELECT * FROM `platform_custom_app_requests` ORDER BY `created_at` DESC LIMIT 200')->fetchAll();

        sendJson(200, [
            'ok' => true,
            'admin' => [
                'id' => $admin['id'],
                'name' => $admin['name'],
                'username' => $admin['username'],
                'role' => $admin['role'],
            ],
            'state' => $state,
            'state_version' => $blobRow ? (int) $blobRow['version'] : 0,
            'orders' => $orders,
            'custom_requests' => $customRequests,
        ]);

    case 'platform_sync':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        requirePlatformSession($pdo);
        $body = readJsonBody();
        $state = $body['state'] ?? null;
        if (!is_array($state)) {
            sendJson(400, ['ok' => false, 'error' => 'Payload state tidak valid.']);
        }

        // Jangan simpan hash password mentah di blob; kredensial user disimpan di platform_users / tenant_users
        $sanitized = stripSensitiveAuthFromState($state);
        $json = json_encode($sanitized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            sendJson(400, ['ok' => false, 'error' => 'Gagal menyandikan data state.']);
        }

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `platform_state_blobs` (`id`, `payload_json`, `version`)
                VALUES (1, ?, 1)
                ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
            ");
            $stmt->execute([$json]);

            // Sinkronisasi mirror ke tabel relasional platform_settings
            if (isset($sanitized['platform_config']) && is_array($sanitized['platform_config'])) {
                $pc = $sanitized['platform_config'];
                $upd = $pdo->prepare("
                    UPDATE `platform_settings`
                    SET `brand_name` = ?, `owner_name` = ?, `owner_email` = ?, `owner_wa` = ?,
                        `owner_bank` = ?, `owner_qris_static` = ?,
                        `subscription_mode` = 'voluntary', `subscription_duration_days` = 30,
                        `price_monthly` = ?, `price_buyout` = ?, `warning_days` = ?,
                        `demo_public_enabled` = ?
                    WHERE `id` = 1
                ");
                $upd->execute([
                    mb_substr((string) ($pc['brand_name'] ?? 'mdigi.my.id'), 0, 100),
                    mb_substr((string) ($pc['owner_name'] ?? 'Admin mdigi.my.id'), 0, 150),
                    mb_substr((string) ($pc['owner_email'] ?? 'halo@mdigi.my.id'), 0, 150),
                    normalizePhone((string) ($pc['owner_wa'] ?? '6285946000019')),
                    mb_substr((string) ($pc['owner_bank'] ?? ''), 0, 255),
                    (string) ($pc['owner_qris_static'] ?? ''),
                    0,
                    max(0, (int) ($pc['price_buyout'] ?? 199000)),
                    max(1, min(30, (int) ($pc['warning_days'] ?? 5))),
                    !empty($pc['demo_public_enabled']) ? 1 : 0,
                ]);

                // Sinkronisasi perubahan status/tarif mitra dari Owner ke tabel affiliate_accounts (tanpa menyentuh password)
                if (isset($sanitized['affiliates']) && is_array($sanitized['affiliates'])) {
                    try {
                        $updAff = $pdo->prepare("
                            UPDATE `affiliate_accounts`
                            SET `name` = ?, `wa` = ?, `bank` = ?, `status` = ?,
                                `whitelabel_commission_type` = ?, `whitelabel_commission_flat` = ?,
                                `whitelabel_commission_pct` = ?, `note` = ?
                            WHERE `id` = ?
                        ");
                        foreach ($sanitized['affiliates'] as $sa) {
                            if (!is_array($sa) || empty($sa['id'])) {
                                continue;
                            }
                            $stVal = in_array((string) ($sa['status'] ?? ''), ['pending', 'active', 'inactive'], true)
                                ? (string) $sa['status']
                                : 'active';
                            $cType = (($sa['whitelabel_commission_type'] ?? 'percent') === 'flat') ? 'flat' : 'percent';
                            $updAff->execute([
                                mb_substr((string) ($sa['name'] ?? ''), 0, 140),
                                normalizePhone((string) ($sa['wa'] ?? '')),
                                mb_substr((string) ($sa['bank'] ?? ''), 0, 255),
                                $stVal,
                                $cType,
                                max(1000, min(5000000, (int) ($sa['whitelabel_commission_flat'] ?? 30000))),
                                max(1, min(80, (int) ($sa['whitelabel_commission_pct'] ?? 15))),
                                mb_substr((string) ($sa['note'] ?? ''), 0, 240) ?: null,
                                (string) $sa['id'],
                            ]);
                        }
                    } catch (Throwable $ignore) {}
                }

                // Sinkronisasi mirror tabel platform_articles (Blog & Panduan SEO)
                if (isset($pc['articles']) && is_array($pc['articles'])) {
                    try {
                        $upsertArt = $pdo->prepare("
                            INSERT INTO `platform_articles` (
                              `id`, `slug`, `title`, `excerpt`, `content`, `category`, `related_app`,
                              `cover_image`, `author_name`, `read_time`, `seo_keywords`, `published_at`, `is_published`
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE
                              `slug` = VALUES(`slug`),
                              `title` = VALUES(`title`),
                              `excerpt` = VALUES(`excerpt`),
                              `content` = VALUES(`content`),
                              `category` = VALUES(`category`),
                              `related_app` = VALUES(`related_app`),
                              `cover_image` = VALUES(`cover_image`),
                              `author_name` = VALUES(`author_name`),
                              `read_time` = VALUES(`read_time`),
                              `seo_keywords` = VALUES(`seo_keywords`),
                              `published_at` = VALUES(`published_at`),
                              `is_published` = VALUES(`is_published`)
                        ");
                        $activeArtIds = [];
                        foreach ($pc['articles'] as $art) {
                            if (!is_array($art) || empty($art['id']) || empty($art['slug']) || empty($art['title'])) {
                                continue;
                            }
                            $artId = mb_substr((string) $art['id'], 0, 64);
                            $activeArtIds[] = $artId;
                            $pubDate = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($art['published_at'] ?? ''))
                                ? (string) $art['published_at']
                                : date('Y-m-d');
                            $upsertArt->execute([
                                $artId,
                                mb_substr(strtolower(trim((string) $art['slug'])), 0, 140),
                                mb_substr(trim((string) $art['title']), 0, 220),
                                mb_substr(trim((string) ($art['excerpt'] ?? '')), 0, 500),
                                (string) ($art['content'] ?? ''),
                                mb_substr(strtolower(trim((string) ($art['category'] ?? 'umkm'))), 0, 40),
                                mb_substr(strtolower(trim((string) ($art['related_app'] ?? 'toko'))), 0, 40),
                                mb_substr(trim((string) ($art['cover_image'] ?? '')), 0, 255) ?: null,
                                mb_substr(trim((string) ($art['author_name'] ?? 'Tim Redaksi mdigi.my.id')), 0, 120),
                                mb_substr(trim((string) ($art['read_time'] ?? '5 mnt baca')), 0, 30),
                                mb_substr(trim((string) ($art['seo_keywords'] ?? '')), 0, 500) ?: null,
                                $pubDate,
                                isset($art['is_published']) && !$art['is_published'] ? 0 : 1,
                            ]);
                        }
                        if (count($activeArtIds) > 0) {
                            $placeholders = implode(',', array_fill(0, count($activeArtIds), '?'));
                            $pdo->prepare("DELETE FROM `platform_articles` WHERE `id` NOT IN ($placeholders)")->execute($activeArtIds);
                        }
                    } catch (Throwable $ignore) {
                        // Lewati jika tabel platform_articles belum dimigrasi pada instalasi lama
                    }
                }
            }

            // Sinkronisasi mirror tabel tenants & tenant_state_blobs
            if (isset($sanitized['tenants']) && is_array($sanitized['tenants'])) {
                $upsertTenant = $pdo->prepare("
                    INSERT INTO `tenants` (`id`, `name`, `subdomain`, `app_type`, `plan`, `price_monthly`, `expired_date`, `suspended`, `admin_wa`)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                      `name` = VALUES(`name`),
                      `subdomain` = VALUES(`subdomain`),
                      `plan` = VALUES(`plan`),
                      `price_monthly` = VALUES(`price_monthly`),
                      `expired_date` = VALUES(`expired_date`),
                      `suspended` = VALUES(`suspended`),
                      `admin_wa` = VALUES(`admin_wa`)
                ");
                $upsertBlob = $pdo->prepare("
                    INSERT INTO `tenant_state_blobs` (`tenant_id`, `payload_json`, `version`)
                    VALUES (?, ?, 1)
                    ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
                ");
                foreach ($sanitized['tenants'] as $t) {
                    if (!is_array($t) || empty($t['id']) || empty($t['subdomain'])) {
                        continue;
                    }
                    $appType = in_array((string) ($t['app_type'] ?? ''), ALLOWED_APPS, true) ? (string) $t['app_type'] : 'toko';
                    $expDate = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($t['expired_date'] ?? '')) ? (string) $t['expired_date'] : date('Y-m-d', strtotime('+30 days'));
                    $upsertTenant->execute([
                        mb_substr((string) $t['id'], 0, 64),
                        mb_substr((string) ($t['name'] ?? 'Tenant'), 0, 180),
                        mb_substr(strtolower((string) $t['subdomain']), 0, 60),
                        $appType,
                        mb_substr((string) ($t['plan'] ?? 'Kontribusi Sukarela (1 Bulan)'), 0, 80),
                        max(0, (int) ($t['price_monthly'] ?? 0)),
                        $expDate,
                        !empty($t['suspended']) ? 1 : 0,
                        normalizePhone((string) ($t['admin_wa'] ?? '')),
                    ]);
                    if (isset($t['data']) && is_array($t['data'])) {
                        $tJson = json_encode($t['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                        if ($tJson !== false) {
                            $upsertBlob->execute([mb_substr((string) $t['id'], 0, 64), $tJson]);
                        }
                    }
                }
            }

            $pdo->commit();
            sendJson(200, ['ok' => true, 'updated_at' => date('c')]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            sendJson(500, ['ok' => false, 'error' => 'Gagal menyimpan sinkronisasi platform ke MySQL.']);
        }

    case 'platform_reset_clean':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        requirePlatformSession($pdo);
        // Ambil platform_config yang sudah ada agar pengaturan Owner tidak ikut terhapus
        $existingConfig = [];
        try {
            $oldBlob = $pdo->query('SELECT `payload_json` FROM `platform_state_blobs` WHERE `id` = 1 LIMIT 1')->fetch();
            if ($oldBlob && !empty($oldBlob['payload_json'])) {
                $oldDecoded = json_decode((string) $oldBlob['payload_json'], true);
                if (is_array($oldDecoded) && isset($oldDecoded['platform_config']) && is_array($oldDecoded['platform_config'])) {
                    $existingConfig = $oldDecoded['platform_config'];
                }
            }
        } catch (Throwable $ignore) {}

        $tablesToClear = [
            'platform_state_blobs',
            'tenant_state_blobs',
            'tenant_sessions',
            'tenant_users',
            'standalone_licenses',
            'platform_orders',
            'platform_custom_app_requests',
            'platform_web_visitor_events',
            'platform_web_visitor_regions',
            'platform_web_visitor_pages',
            'platform_web_visitor_daily',
            'tenants',
        ];

        $clearedTables = [];
        try {
            $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
            foreach ($tablesToClear as $tbl) {
                try {
                    $pdo->exec("DELETE FROM `$tbl`");
                    $clearedTables[] = $tbl;
                } catch (Throwable $ignore) {
                    // Lewati jika tabel opsional belum ada pada instalasi lama
                }
            }

            // Tulis blob state bersih (0 tenant, 0 transaksi, 0 visitor) dengan akun Owner nyata
            $platformUsers = $pdo->query('SELECT `id`, `username`, `name`, `role`, `created_at` FROM `platform_users` WHERE `is_active` = 1 ORDER BY `created_at` ASC')->fetchAll();
            $existingConfig['auth'] = [
                'initialized' => count($platformUsers) > 0,
                'users' => $platformUsers,
            ];
            $cleanState = [
                'platform_config' => $existingConfig,
                'tenants' => [],
                'affiliates' => [],
                'affiliate_commissions' => [],
                'standalone_licenses' => [],
                'web_analytics' => getEmptyWebAnalytics(),
            ];
            $cleanJson = json_encode(stripSensitiveAuthFromState($cleanState), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($cleanJson !== false) {
                $pdo->prepare("
                    INSERT INTO `platform_state_blobs` (`id`, `payload_json`, `version`)
                    VALUES (1, ?, 1)
                    ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
                ")->execute([$cleanJson]);
            }

            sendJson(200, [
                'ok' => true,
                'cleared_tables' => count($clearedTables),
            ]);
        } catch (Throwable $e) {
            sendJson(500, ['ok' => false, 'error' => 'Gagal mengosongkan data transaksi di MySQL.']);
        } finally {
            try {
                $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
            } catch (Throwable $ignore) {}
        }

    // ------------------------------------------------------------------------
    // 7. KELOLA STATUS PESANAN & REQUEST CUSTOM (/admin)
    // ------------------------------------------------------------------------
    case 'admin_order_status':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        requirePlatformSession($pdo);
        $body = readJsonBody();
        $kind = ($body['kind'] ?? 'order') === 'custom_request' ? 'custom_request' : 'order';
        $id = trim((string) ($body['id'] ?? ''));
        $status = trim((string) ($body['status'] ?? ''));
        if ($id === '') {
            sendJson(400, ['ok' => false, 'error' => 'ID tidak valid.']);
        }

        if ($kind === 'custom_request') {
            if (!in_array($status, ['baru', 'dihubungi', 'diproses', 'selesai'], true)) {
                sendJson(400, ['ok' => false, 'error' => 'Status request tidak valid.']);
            }
            $pdo->prepare('UPDATE `platform_custom_app_requests` SET `status` = ? WHERE `id` = ?')->execute([$status, $id]);
        } else {
            if (!in_array($status, ['baru', 'menunggu_bayar', 'lunas', 'aktif', 'batal'], true)) {
                sendJson(400, ['ok' => false, 'error' => 'Status pesanan tidak valid.']);
            }
            $pdo->prepare('UPDATE `platform_orders` SET `status` = ? WHERE `id` = ?')->execute([$status, $id]);
        }
        sendJson(200, ['ok' => true]);

    // ------------------------------------------------------------------------
    // 7B. KELOLA AKUN STAF SUPERADMIN / PLATFORM (KHUSUS ROLE OWNER)
    // ------------------------------------------------------------------------
    case 'platform_user_create':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $admin = requirePlatformSession($pdo);
        if (($admin['role'] ?? '') !== 'owner') {
            sendJson(403, ['ok' => false, 'error' => 'Hanya Owner / Super Admin yang berhak menambah akun staf platform.']);
        }
        $body = readJsonBody();
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $name = mb_substr(trim((string) ($body['name'] ?? '')), 0, 120);
        $role = trim((string) ($body['role'] ?? 'admin_ops'));
        $password = (string) ($body['password'] ?? '');

        if (strlen($username) < 3 || strlen($username) > 120) {
            sendJson(400, ['ok' => false, 'error' => 'Username/email minimal 3 karakter.']);
        }
        if ($name === '') {
            sendJson(400, ['ok' => false, 'error' => 'Nama pengguna wajib diisi.']);
        }
        if (!in_array($role, ['owner', 'admin_ops', 'finance'], true)) {
            sendJson(400, ['ok' => false, 'error' => 'Role platform tidak valid.']);
        }
        if (strlen(trim($password)) < 6 || strlen($password) > 128) {
            sendJson(400, ['ok' => false, 'error' => 'Kata sandi harus 6–128 karakter.']);
        }

        $chk = $pdo->prepare('SELECT COUNT(*) FROM `platform_users` WHERE `username` = ?');
        $chk->execute([$username]);
        if ((int) $chk->fetchColumn() > 0) {
            sendJson(409, ['ok' => false, 'error' => 'Username "' . $username . '" sudah terdaftar.']);
        }

        $userId = 'pu-' . bin2hex(random_bytes(8));
        $pw = hashNewPassword($password);
        $pdo->prepare("
            INSERT INTO `platform_users` (`id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`)
            VALUES (?, ?, ?, ?, ?, ?, 1)
        ")->execute([$userId, $name, $username, $pw['hash'], $pw['salt'], $role]);

        sendJson(201, [
            'ok' => true,
            'user' => [
                'id' => $userId,
                'username' => $username,
                'name' => $name,
                'role' => $role,
                'created_at' => date('Y-m-d'),
            ],
        ]);

    case 'platform_user_delete':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $admin = requirePlatformSession($pdo);
        if (($admin['role'] ?? '') !== 'owner') {
            sendJson(403, ['ok' => false, 'error' => 'Hanya Owner / Super Admin yang berhak menghapus akun staf platform.']);
        }
        $body = readJsonBody();
        $userId = mb_substr(trim((string) ($body['user_id'] ?? '')), 0, 64);
        if ($userId === '') {
            sendJson(400, ['ok' => false, 'error' => 'ID pengguna tidak valid.']);
        }
        if ($userId === (string) $admin['id']) {
            sendJson(400, ['ok' => false, 'error' => 'Anda tidak dapat menghapus akun yang sedang aktif digunakan.']);
        }
        $stmtTarget = $pdo->prepare('SELECT `id`, `role` FROM `platform_users` WHERE `id` = ? LIMIT 1');
        $stmtTarget->execute([$userId]);
        $target = $stmtTarget->fetch();
        if (!$target) {
            sendJson(404, ['ok' => false, 'error' => 'Akun tidak ditemukan.']);
        }
        if ($target['role'] === 'owner') {
            $ownerCount = (int) $pdo->query("SELECT COUNT(*) FROM `platform_users` WHERE `role` = 'owner' AND `is_active` = 1")->fetchColumn();
            if ($ownerCount <= 1) {
                sendJson(400, ['ok' => false, 'error' => 'Minimal harus tersisa 1 akun Owner / Super Admin.']);
            }
        }
        $pdo->prepare('DELETE FROM `platform_sessions` WHERE `user_id` = ?')->execute([$userId]);
        $pdo->prepare('DELETE FROM `platform_users` WHERE `id` = ?')->execute([$userId]);
        sendJson(200, ['ok' => true]);

    // ------------------------------------------------------------------------
    // 8. AKTIVASI & LOGIN TENANT (LINTAS PERANGKAT KASIR / STAF / OWNER)
    // ------------------------------------------------------------------------
    case 'tenant_claim':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'tclaim:' . getClientIp(), 10, 900)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan. Coba lagi nanti.']);
        }
        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $name = mb_substr(trim((string) ($body['name'] ?? 'Admin Usaha')), 0, 120);
        $role = mb_substr(trim((string) ($body['role'] ?? 'admin')), 0, 40);
        $password = (string) ($body['password'] ?? '');
        $subdomain = mb_substr(strtolower(trim((string) ($body['subdomain'] ?? $tenantId))), 0, 60);
        $tenantName = mb_substr(trim((string) ($body['tenant_name'] ?? $name)), 0, 180);
        $appType = in_array((string) ($body['app_type'] ?? ''), ALLOWED_APPS, true) ? (string) $body['app_type'] : 'toko';

        if ($tenantId === '' || strlen($username) < 3 || strlen(trim($password)) < 6 || strlen($password) > 128) {
            sendJson(400, ['ok' => false, 'error' => 'Data aktivasi akun usaha tidak valid.']);
        }

        $pdo->beginTransaction();
        try {
            // Pastikan tenant_id benar-benar terdaftar di tabel tenants (mencegah pembuatan tenant liar)
            $stmtTenant = $pdo->prepare('SELECT `id` FROM `tenants` WHERE `id` = ? LIMIT 1 FOR UPDATE');
            $stmtTenant->execute([$tenantId]);
            if (!$stmtTenant->fetch()) {
                $pdo->rollBack();
                sendJson(404, ['ok' => false, 'error' => 'Akun usaha tidak ditemukan. Hubungi Admin platform untuk aktivasi.']);
            }

            $stmtCnt = $pdo->prepare('SELECT COUNT(*) FROM `tenant_users` WHERE `tenant_id` = ? FOR UPDATE');
            $stmtCnt->execute([$tenantId]);
            if ((int) $stmtCnt->fetchColumn() > 0) {
                $pdo->rollBack();
                sendJson(409, ['ok' => false, 'error' => 'Akun admin usaha ini sudah aktif. Silakan login.']);
            }

            $userId = 'tu-' . bin2hex(random_bytes(8));
            $pw = hashNewPassword($password);
            $pdo->prepare("
                INSERT INTO `tenant_users` (`id`, `tenant_id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`, `last_login_at`)
                VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW())
            ")->execute([$userId, $tenantId, $name, $username, $pw['hash'], $pw['salt'], $role]);

            $pdo->prepare('UPDATE `tenants` SET `auth_initialized` = 1 WHERE `id` = ?')->execute([$tenantId]);

            $token = bin2hex(random_bytes(32));
            $sessId = 'ts-' . bin2hex(random_bytes(12));
            $pdo->prepare("
                INSERT INTO `tenant_sessions` (`id`, `tenant_id`, `user_id`, `token_hash`, `ip_address`, `user_agent`, `expires_at`)
                VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
            ")->execute([
                $sessId, $tenantId, $userId, hash('sha256', $token),
                getClientIp(), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250),
                SESSION_TTL_HOURS,
            ]);
            $pdo->commit();

            sendJson(201, [
                'ok' => true,
                'token' => $token,
                'user' => [
                    'id' => $userId,
                    'username' => $username,
                    'name' => $name,
                    'role' => $role,
                ],
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            sendJson(500, ['ok' => false, 'error' => 'Gagal mengaktifkan akun usaha.']);
        }

    case 'tenant_login':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $rateKey = 'tlogin:' . getClientIp() . ':' . substr(hash('sha256', $tenantId . ':' . $username), 0, 16);

        if (!checkRateLimit($pdo, $rateKey, 8, 600)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak percobaan login gagal. Coba lagi 10 menit lagi.']);
        }
        if ($tenantId === '' || $username === '' || $password === '' || strlen($password) > 128) {
            sendJson(401, ['ok' => false, 'error' => 'Username atau kata sandi tidak sesuai.']);
        }

        $stmt = $pdo->prepare('SELECT `id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active` FROM `tenant_users` WHERE `tenant_id` = ? AND `username` = ? LIMIT 1');
        $stmt->execute([$tenantId, $username]);
        $user = $stmt->fetch();
        if (!$user || (int) $user['is_active'] !== 1 || !verifyStoredPassword($password, (string) $user['password_hash'], (string) $user['password_salt'])) {
            sendJson(401, ['ok' => false, 'error' => 'Username atau kata sandi tidak sesuai.']);
        }

        clearRateLimit($pdo, $rateKey);
        $pdo->prepare('UPDATE `tenant_users` SET `last_login_at` = NOW() WHERE `id` = ?')->execute([$user['id']]);
        $pdo->exec('DELETE FROM `tenant_sessions` WHERE `expires_at` < NOW()');

        $token = bin2hex(random_bytes(32));
        $sessId = 'ts-' . bin2hex(random_bytes(12));
        $pdo->prepare("
            INSERT INTO `tenant_sessions` (`id`, `tenant_id`, `user_id`, `token_hash`, `ip_address`, `user_agent`, `expires_at`)
            VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
        ")->execute([
            $sessId, $tenantId, $user['id'], hash('sha256', $token),
            getClientIp(), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250),
            SESSION_TTL_HOURS,
        ]);

        $blobStmt = $pdo->prepare('SELECT `payload_json`, `version` FROM `tenant_state_blobs` WHERE `tenant_id` = ? LIMIT 1');
        $blobStmt->execute([$tenantId]);
        $blobRow = $blobStmt->fetch();
        $tenantData = null;
        if ($blobRow && !empty($blobRow['payload_json'])) {
            $decoded = json_decode((string) $blobRow['payload_json'], true);
            if (is_array($decoded)) {
                $tenantData = $decoded;
            }
        }

        $tuStmt = $pdo->prepare('SELECT `id`, `username`, `name`, `role`, `created_at` FROM `tenant_users` WHERE `tenant_id` = ? AND `is_active` = 1 ORDER BY `created_at` ASC');
        $tuStmt->execute([$tenantId]);
        $tenantUsersList = $tuStmt->fetchAll();

        sendJson(200, [
            'ok' => true,
            'token' => $token,
            'user' => [
                'id' => $user['id'],
                'username' => $user['username'],
                'name' => $user['name'],
                'role' => $user['role'],
            ],
            'tenant_users' => $tenantUsersList,
            'tenant_data' => $tenantData,
            'version' => $blobRow ? (int) $blobRow['version'] : 0,
        ]);

    case 'tenant_logout':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $token = getBearerToken();
        if ($token !== '') {
            $pdo->prepare('DELETE FROM `tenant_sessions` WHERE `token_hash` = ?')->execute([hash('sha256', $token)]);
        }
        sendJson(200, ['ok' => true]);

    // ------------------------------------------------------------------------
    // 9. SINKRONISASI TRANSAKSI & DATA OPERASIONAL TENANT (28 APLIKASI)
    // ------------------------------------------------------------------------
    case 'tenant_data':
        if ($method !== 'GET') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $tenantId = mb_substr(trim((string) ($_GET['tenant_id'] ?? '')), 0, 64);
        if ($tenantId === '') {
            sendJson(400, ['ok' => false, 'error' => 'tenant_id wajib diisi.']);
        }
        requireTenantOrPlatformSession($pdo, $tenantId);
        $stmt = $pdo->prepare('SELECT `payload_json`, `version`, `updated_at` FROM `tenant_state_blobs` WHERE `tenant_id` = ? LIMIT 1');
        $stmt->execute([$tenantId]);
        $row = $stmt->fetch();
        $data = ($row && !empty($row['payload_json'])) ? json_decode((string) $row['payload_json'], true) : null;
        sendJson(200, [
            'ok' => true,
            'tenant_data' => is_array($data) ? $data : null,
            'version' => $row ? (int) $row['version'] : 0,
        ]);

    case 'tenant_sync':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        $tenantData = $body['tenant_data'] ?? null;
        if ($tenantId === '' || !is_array($tenantData)) {
            sendJson(400, ['ok' => false, 'error' => 'Data tenant tidak valid.']);
        }
        requireTenantOrPlatformSession($pdo, $tenantId);
        $json = json_encode($tenantData, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            sendJson(400, ['ok' => false, 'error' => 'Gagal menyandikan data tenant.']);
        }
        $stmt = $pdo->prepare("
            INSERT INTO `tenant_state_blobs` (`tenant_id`, `payload_json`, `version`)
            VALUES (?, ?, 1)
            ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`), `version` = `version` + 1
        ");
        $stmt->execute([$tenantId, $json]);
        sendJson(200, ['ok' => true, 'updated_at' => date('c')]);

    // ------------------------------------------------------------------------
    // 9B. KELOLA AKUN STAF / KASIR TENANT (SYNC KE TABEL tenant_users)
    // ------------------------------------------------------------------------
    case 'tenant_user_create':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        $username = normalizeUsername((string) ($body['username'] ?? ''));
        $name = mb_substr(trim((string) ($body['name'] ?? '')), 0, 120);
        $role = preg_replace('/[^a-zA-Z0-9_-]/', '', trim((string) ($body['role'] ?? 'admin')));
        $role = mb_substr($role ?: 'admin', 0, 40);
        $password = (string) ($body['password'] ?? '');

        if ($tenantId === '') {
            sendJson(400, ['ok' => false, 'error' => 'tenant_id wajib diisi.']);
        }
        requireTenantOrPlatformSession($pdo, $tenantId);

        if (strlen($username) < 3 || strlen($username) > 120) {
            sendJson(400, ['ok' => false, 'error' => 'Username/email minimal 3 karakter.']);
        }
        if ($name === '') {
            sendJson(400, ['ok' => false, 'error' => 'Nama pengguna wajib diisi.']);
        }
        if (strlen(trim($password)) < 6 || strlen($password) > 128) {
            sendJson(400, ['ok' => false, 'error' => 'Kata sandi harus 6–128 karakter.']);
        }

        $chkTenant = $pdo->prepare('SELECT `id` FROM `tenants` WHERE `id` = ? LIMIT 1');
        $chkTenant->execute([$tenantId]);
        if (!$chkTenant->fetch()) {
            sendJson(404, ['ok' => false, 'error' => 'Tenant tidak ditemukan di database.']);
        }

        $chkDup = $pdo->prepare('SELECT COUNT(*) FROM `tenant_users` WHERE `tenant_id` = ? AND `username` = ?');
        $chkDup->execute([$tenantId, $username]);
        if ((int) $chkDup->fetchColumn() > 0) {
            sendJson(409, ['ok' => false, 'error' => 'Username "' . $username . '" sudah terdaftar di subdomain ini.']);
        }

        $userId = 'tu-' . bin2hex(random_bytes(8));
        $pw = hashNewPassword($password);
        $pdo->prepare("
            INSERT INTO `tenant_users` (`id`, `tenant_id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        ")->execute([$userId, $tenantId, $name, $username, $pw['hash'], $pw['salt'], $role]);
        $pdo->prepare('UPDATE `tenants` SET `auth_initialized` = 1 WHERE `id` = ?')->execute([$tenantId]);

        sendJson(201, [
            'ok' => true,
            'user' => [
                'id' => $userId,
                'username' => $username,
                'name' => $name,
                'role' => $role,
                'created_at' => date('Y-m-d'),
            ],
        ]);

    case 'tenant_user_delete':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        $userId = mb_substr(trim((string) ($body['user_id'] ?? '')), 0, 64);
        if ($tenantId === '' || $userId === '') {
            sendJson(400, ['ok' => false, 'error' => 'tenant_id dan user_id wajib diisi.']);
        }
        $sessionCtx = requireTenantOrPlatformSession($pdo, $tenantId);
        if ($sessionCtx['scope'] === 'tenant' && (string) ($sessionCtx['user']['id'] ?? '') === $userId) {
            sendJson(400, ['ok' => false, 'error' => 'Anda tidak dapat menghapus akun yang sedang aktif login.']);
        }

        $stmtTarget = $pdo->prepare('SELECT `id`, `role` FROM `tenant_users` WHERE `id` = ? AND `tenant_id` = ? LIMIT 1');
        $stmtTarget->execute([$userId, $tenantId]);
        $target = $stmtTarget->fetch();
        if (!$target) {
            sendJson(404, ['ok' => false, 'error' => 'Akun pengguna tenant tidak ditemukan.']);
        }

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM `tenant_users` WHERE `tenant_id` = ? AND `is_active` = 1');
        $cntStmt->execute([$tenantId]);
        if ((int) $cntStmt->fetchColumn() <= 1) {
            sendJson(400, ['ok' => false, 'error' => 'Minimal harus tersisa 1 akun aktif pada subdomain ini.']);
        }

        $pdo->prepare('DELETE FROM `tenant_sessions` WHERE `user_id` = ? AND `tenant_id` = ?')->execute([$userId, $tenantId]);
        $pdo->prepare('DELETE FROM `tenant_users` WHERE `id` = ? AND `tenant_id` = ?')->execute([$userId, $tenantId]);
        sendJson(200, ['ok' => true]);

    // ------------------------------------------------------------------------
    // MIKROTIK ROUTEROS v7+ REST API PROXY (AUTHENTICATED + SSRF GUARD)
    // ------------------------------------------------------------------------
    case 'mikrotik_proxy':
        if ($method !== 'POST') {
            sendJson(405, ['ok' => false, 'error' => 'Method not allowed']);
        }
        if (!checkRateLimit($pdo, 'mikrotik:' . getClientIp(), 60, 60)) {
            sendJson(429, ['ok' => false, 'error' => 'Terlalu banyak permintaan ke router. Coba lagi sebentar lagi.']);
        }
        if (!function_exists('curl_init')) {
            sendJson(500, ['ok' => false, 'error' => 'Ekstensi PHP cURL belum aktif di server hosting.']);
        }

        $body = readJsonBody();
        $tenantId = mb_substr(trim((string) ($body['tenant_id'] ?? '')), 0, 64);
        if ($tenantId === '') {
            sendJson(400, ['ok' => false, 'error' => 'tenant_id wajib diisi.']);
        }
        requireTenantOrPlatformSession($pdo, $tenantId);

        $routerUrl = rtrim(trim((string) ($body['router_url'] ?? '')), '/');
        $mtUser = trim((string) ($body['username'] ?? ''));
        $mtPass = (string) ($body['password'] ?? '');
        $verifyTls = !empty($body['verify_tls']);
        $op = trim((string) ($body['op'] ?? 'test'));

        if ($routerUrl === '' || $mtUser === '') {
            sendJson(400, ['ok' => false, 'error' => 'URL REST API MikroTik dan username wajib diisi.']);
        }

        $parsed = parse_url($routerUrl);
        $scheme = strtolower((string) ($parsed['scheme'] ?? ''));
        $host = strtolower(trim((string) ($parsed['host'] ?? '')));
        $port = isset($parsed['port']) ? (int) $parsed['port'] : ($scheme === 'https' ? 443 : 80);

        if (!in_array($scheme, ['http', 'https'], true) || $host === '' || $port < 1 || $port > 65535) {
            sendJson(400, ['ok' => false, 'error' => 'Format URL MikroTik tidak valid. Contoh: https://router.domain.com atau https://103.x.x.x:443']);
        }
        if ($host === 'localhost' || substr($host, -6) === '.local' || substr($host, -10) === '.localhost') {
            sendJson(400, ['ok' => false, 'error' => 'Host lokal tidak diizinkan. Gunakan IP Publik, DDNS (IP Cloud MikroTik), atau VPN Tunnel.']);
        }

        $resolvedIps = [];
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            $resolvedIps[] = $host;
        } else {
            $dnsIps = @gethostbynamel($host);
            if (is_array($dnsIps)) {
                $resolvedIps = $dnsIps;
            }
        }
        if (empty($resolvedIps)) {
            sendJson(400, ['ok' => false, 'error' => 'Domain/IP router MikroTik tidak dapat di-resolve oleh DNS server.']);
        }
        foreach ($resolvedIps as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                sendJson(400, [
                    'ok' => false,
                    'error' => 'IP lokal/private (' . $ip . ') tidak dapat dijangkau dari server hosting. Gunakan IP Publik, IP Cloud DDNS MikroTik, atau port forwarding, atau gunakan Script Winbox.',
                ]);
            }
        }

        $baseUrl = $scheme . '://' . $host . ':' . $port;
        $mtCall = static function (string $httpMethod, string $restPath, ?array $payload = null) use ($baseUrl, $mtUser, $mtPass, $verifyTls): array {
            $ch = curl_init($baseUrl . $restPath);
            $headers = ['Accept: application/json'];
            if ($payload !== null) {
                $headers[] = 'Content-Type: application/json';
            }
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CUSTOMREQUEST => $httpMethod,
                CURLOPT_USERPWD => $mtUser . ':' . $mtPass,
                CURLOPT_HTTPAUTH => CURLAUTH_BASIC,
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_TIMEOUT => 8,
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_MAXREDIRS => 0,
                CURLOPT_SSL_VERIFYPEER => $verifyTls,
                CURLOPT_SSL_VERIFYHOST => $verifyTls ? 2 : 0,
            ]);
            if ($payload !== null) {
                curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload, JSON_UNESCAPED_UNICODE));
            }
            $raw = curl_exec($ch);
            $errno = curl_errno($ch);
            $errMsg = curl_error($ch);
            $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($errno !== 0) {
                return ['ok' => false, 'http' => 0, 'error' => 'Gagal terhubung ke MikroTik: ' . $errMsg];
            }
            $decoded = json_decode((string) $raw, true);
            if ($httpCode < 200 || $httpCode >= 300) {
                $detail = is_array($decoded) ? (string) ($decoded['detail'] ?? ($decoded['message'] ?? ('HTTP ' . $httpCode))) : ('HTTP ' . $httpCode);
                return ['ok' => false, 'http' => $httpCode, 'error' => 'RouterOS menolak permintaan (' . $detail . ')'];
            }
            return ['ok' => true, 'http' => $httpCode, 'data' => $decoded];
        };

        if ($op === 'test') {
            $res = $mtCall('GET', '/rest/system/resource');
            if (!$res['ok']) {
                sendJson(502, ['ok' => false, 'error' => $res['error']]);
            }
            $ident = $mtCall('GET', '/rest/system/identity');
            $active = $mtCall('GET', '/rest/ppp/active');
            $sys = is_array($res['data']) ? $res['data'] : [];
            $idData = ($ident['ok'] && is_array($ident['data'])) ? $ident['data'] : [];
            $actList = ($active['ok'] && is_array($active['data'])) ? $active['data'] : [];
            sendJson(200, [
                'ok' => true,
                'identity' => (string) ($idData['name'] ?? 'MikroTik'),
                'version' => (string) ($sys['version'] ?? '-'),
                'board_name' => (string) ($sys['board-name'] ?? '-'),
                'uptime' => (string) ($sys['uptime'] ?? '-'),
                'cpu_load' => (string) ($sys['cpu-load'] ?? '0'),
                'active_pppoe_count' => count($actList),
            ]);
        }

        if ($op === 'ppp_active') {
            $active = $mtCall('GET', '/rest/ppp/active');
            if (!$active['ok']) {
                sendJson(502, ['ok' => false, 'error' => $active['error']]);
            }
            $items = [];
            if (is_array($active['data'])) {
                foreach ($active['data'] as $row) {
                    if (!is_array($row)) {
                        continue;
                    }
                    $items[] = [
                        'name' => (string) ($row['name'] ?? ''),
                        'address' => (string) ($row['address'] ?? ''),
                        'uptime' => (string) ($row['uptime'] ?? ''),
                        'caller_id' => (string) ($row['caller-id'] ?? ''),
                    ];
                }
            }
            sendJson(200, ['ok' => true, 'active' => $items]);
        }

        if ($op === 'ppp_set_profile') {
            $pppoeUser = trim((string) ($body['pppoe_user'] ?? ''));
            $profile = trim((string) ($body['profile'] ?? ''));
            $comment = mb_substr(trim((string) ($body['comment'] ?? '')), 0, 120);
            if ($pppoeUser === '' || $profile === '') {
                sendJson(400, ['ok' => false, 'error' => 'pppoe_user dan profile wajib diisi.']);
            }
            $find = $mtCall('GET', '/rest/ppp/secret?name=' . rawurlencode($pppoeUser));
            if (!$find['ok']) {
                sendJson(502, ['ok' => false, 'error' => $find['error']]);
            }
            $list = is_array($find['data']) ? $find['data'] : [];
            if (empty($list) || empty($list[0]['.id'])) {
                sendJson(404, ['ok' => false, 'error' => 'User PPPoE "' . $pppoeUser . '" tidak ditemukan di /ppp/secret MikroTik.']);
            }
            $secretId = rawurlencode((string) $list[0]['.id']);
            $patchPayload = ['profile' => $profile];
            if ($comment !== '') {
                $patchPayload['comment'] = $comment;
            }
            $upd = $mtCall('PATCH', '/rest/ppp/secret/' . $secretId, $patchPayload);
            if (!$upd['ok']) {
                sendJson(502, ['ok' => false, 'error' => $upd['error']]);
            }

            // Putuskan sesi aktif agar profil baru (isolir / normal) langsung berlaku
            $kicked = 0;
            $act = $mtCall('GET', '/rest/ppp/active?name=' . rawurlencode($pppoeUser));
            if ($act['ok'] && is_array($act['data'])) {
                foreach ($act['data'] as $sess) {
                    if (!empty($sess['.id'])) {
                        $del = $mtCall('DELETE', '/rest/ppp/active/' . rawurlencode((string) $sess['.id']));
                        if ($del['ok']) {
                            $kicked++;
                        }
                    }
                }
            }
            sendJson(200, ['ok' => true, 'pppoe_user' => $pppoeUser, 'profile' => $profile, 'disconnected_sessions' => $kicked]);
        }

        if ($op === 'hotspot_add_batch') {
            $vouchers = isset($body['vouchers']) && is_array($body['vouchers']) ? array_slice($body['vouchers'], 0, 50) : [];
            if (empty($vouchers)) {
                sendJson(400, ['ok' => false, 'error' => 'Daftar voucher kosong.']);
            }
            $created = 0;
            $failed = 0;
            foreach ($vouchers as $v) {
                if (!is_array($v)) {
                    continue;
                }
                $code = trim((string) ($v['code'] ?? ''));
                $prof = trim((string) ($v['profile'] ?? 'default'));
                $comment = mb_substr(trim((string) ($v['comment'] ?? 'mdigi')), 0, 100);
                if ($code === '') {
                    continue;
                }
                $put = $mtCall('PUT', '/rest/ip/hotspot/user', [
                    'name' => $code,
                    'password' => $code,
                    'profile' => $prof,
                    'comment' => $comment,
                ]);
                if ($put['ok']) {
                    $created++;
                } else {
                    $failed++;
                }
            }
            sendJson(200, ['ok' => true, 'created' => $created, 'failed' => $failed]);
        }

        sendJson(400, ['ok' => false, 'error' => 'Operasi MikroTik tidak dikenal.']);

    default:
        sendJson(404, ['ok' => false, 'error' => 'Endpoint tidak ditemukan.']);
}
