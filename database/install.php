<?php
/**
 * Web Installer 1 Klik — Master Template Standalone White-Label (MySQL 8.0+ / MariaDB 10.4+)
 *
 * Cara pakai manual:
 * 1. Letakkan file ini bersama `standalone_schema.sql` (atau `database-standalone-<modul>.sql`)
 *    di folder root domain pada hosting cPanel / Apache + PHP 7.4+.
 * 2. Buka https://domain-anda.com/install.php di browser.
 * 3. Masukkan kredensial database MySQL, pilih paket aplikasi & buat akun admin utama,
 *    lalu klik "Install 1 Klik Sekarang".
 *
 * Keamanan:
 * - Dilindungi CSRF Token (session), Install Lock (`.installed.lock` / `config-db.php`),
 *   PDO Prepared Statements, `var_export` config writer, PBKDF2-SHA256 (100.000 iterasi),
 *   dan pembersihan otomatis file installer & berkas sensitif setelah selesai.
 */
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store, no-cache, must-revalidate');

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Strict',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    session_start();
}

const ALLOWED_APP_TYPES = [
    'toko'       => ['label' => 'Toko & Kasir POS', 'role' => 'owner'],
    'sekolah'    => ['label' => 'Sekolah & Akademik', 'role' => 'admin'],
    'apotek'     => ['label' => 'Apotek & Farmasi', 'role' => 'owner'],
    'klinik'     => ['label' => 'Klinik & Bidan', 'role' => 'admin'],
    'bengkel'    => ['label' => 'Bengkel Motor & Mobil', 'role' => 'owner'],
    'percetakan' => ['label' => 'Percetakan & Digital Print', 'role' => 'owner'],
    'laundry'    => ['label' => 'Laundry Kiloan & Satuan', 'role' => 'owner'],
    'tokoonline' => ['label' => 'Toko Online & Katalog UMKM', 'role' => 'owner'],
    'undangan'   => ['label' => 'Undangan Digital & RSVP', 'role' => 'owner'],
    'bimbel'     => ['label' => 'Bimbel & Kursus', 'role' => 'admin'],
    'pesantren'  => ['label' => 'Pesantren & Tahfidz', 'role' => 'admin'],
    'paud'       => ['label' => 'PAUD & Daycare', 'role' => 'admin'],
    'cucimobil'  => ['label' => 'Cuci Mobil & Motor', 'role' => 'owner'],
    'barbershop' => ['label' => 'Barbershop & Salon', 'role' => 'owner'],
    'servishp'   => ['label' => 'Servis HP & Laptop', 'role' => 'owner'],
    'rental'     => ['label' => 'Rental Mobil, Kamera & Alat', 'role' => 'owner'],
    'hris'       => ['label' => 'HRIS, Absensi GPS & Payroll UMKM', 'role' => 'hrd'],
    'eoffice'    => ['label' => 'E-Office, Persuratan & Arsip Digital', 'role' => 'admin'],
    'caferesto'  => ['label' => 'Cafe, Resto & Kedai Kopi (F&B POS)', 'role' => 'owner'],
    'kost'       => ['label' => 'Kost, Kontrakan & Coliving', 'role' => 'owner'],
    'rtrwnet'    => ['label' => 'Billing WiFi & RT-RW Net (ISP Lokal)', 'role' => 'owner'],
    'olahraga'   => ['label' => 'Booking Lapangan (Padel, Badminton, Futsal & Mini Soccer)', 'role' => 'owner'],
    'koperasi'   => ['label' => 'Koperasi Simpan Pinjam (KSP) & Pembagian SHU', 'role' => 'pengurus'],
    'gym'        => ['label' => 'Gym, Fitness & Studio (Pilates / Yoga)', 'role' => 'owner'],
    'warga'      => ['label' => 'Kas RT/RW, Iuran Warga & DKM Masjid', 'role' => 'pengurus'],
    'petshop'    => ['label' => 'Pet Shop, Grooming & Pet Hotel', 'role' => 'owner'],
    'umroh'      => ['label' => 'Travel Umroh & Tour Organizer', 'role' => 'owner'],
    'gereja'     => ['label' => 'Manajemen Gereja & Jemaat (ChMS)', 'role' => 'majelis'],
    'ziswaf'     => ['label' => 'ZISWAF & LAZ (PSAK 109, BSZ, Koin Infaq & 8 Asnaf)', 'role' => 'amil'],
    'pamsimas'   => ['label' => 'PAMSIMAS, HIPPAM & Air Desa (KPSPAMS)', 'role' => 'pengurus'],
    'brilink'    => ['label' => 'Agen BRILink, Mini ATM & Konter PPOB', 'role' => 'owner'],
    'banksampah' => ['label' => 'Bank Sampah Digital (BSU / BSI & Tabungan)', 'role' => 'pengurus'],
    'catering'   => ['label' => 'Catering, Nasi Box, Bakery PO & Dapur MBG', 'role' => 'owner'],
    'kontraktor' => ['label' => 'Kontraktor, Proyek RAB & Kasbon Tukang', 'role' => 'owner'],
    'galongas'       => ['label' => 'Depot Air Galon Isi Ulang & Pangkalan Gas LPG', 'role' => 'owner'],
    'companyprofile' => ['label' => 'Aplikasi Web Profil Perusahaan (5 Template Modern Responsive)', 'role' => 'owner'],
];

$LOCK_FILE   = __DIR__ . '/.installed.lock';
$CONFIG_FILE = __DIR__ . '/config-db.php';

// Hanya izinkan nama file SQL yang sudah ditetapkan di direktori saat ini (anti path traversal)
$detectedSql = '';
$fixedCandidates = ['standalone_schema.sql'];
foreach (array_keys(ALLOWED_APP_TYPES) as $slug) {
    $fixedCandidates[] = 'database-standalone-' . $slug . '.sql';
}
foreach ($fixedCandidates as $candidate) {
    $full = __DIR__ . '/' . $candidate;
    if (is_file($full) && is_readable($full)) {
        $detectedSql = $full;
        break;
    }
}

if (empty($_SESSION['wl_master_csrf'])) {
    $_SESSION['wl_master_csrf'] = bin2hex(random_bytes(32));
}
$csrfToken = (string) $_SESSION['wl_master_csrf'];

function h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function splitSqlStatements(string $sql): array
{
    $statements = [];
    $buffer = '';
    $inSingle = false;
    $inDouble = false;
    $inBacktick = false;
    $inLineComment = false;
    $inBlockComment = false;
    $len = strlen($sql);

    for ($i = 0; $i < $len; $i++) {
        $ch = $sql[$i];
        $next = ($i + 1 < $len) ? $sql[$i + 1] : '';

        if ($inLineComment) {
            if ($ch === "\n") {
                $inLineComment = false;
            }
            continue;
        }
        if ($inBlockComment) {
            if ($ch === '*' && $next === '/') {
                $inBlockComment = false;
                $i++;
            }
            continue;
        }
        if (!$inSingle && !$inDouble && !$inBacktick) {
            if ($ch === '-' && $next === '-' && ($i + 2 >= $len || ctype_space($sql[$i + 2]))) {
                $inLineComment = true;
                $i++;
                continue;
            }
            if ($ch === '#') {
                $inLineComment = true;
                continue;
            }
            if ($ch === '/' && $next === '*') {
                $inBlockComment = true;
                $i++;
                continue;
            }
        }
        if ($ch === "'" && !$inDouble && !$inBacktick) {
            $escaped = false;
            for ($k = $i - 1; $k >= 0 && $sql[$k] === '\\'; $k--) {
                $escaped = !$escaped;
            }
            if (!$escaped) {
                if ($inSingle && $next === "'") {
                    $buffer .= "''";
                    $i++;
                    continue;
                }
                $inSingle = !$inSingle;
            }
        } elseif ($ch === '"' && !$inSingle && !$inBacktick) {
            $escaped = false;
            for ($k = $i - 1; $k >= 0 && $sql[$k] === '\\'; $k--) {
                $escaped = !$escaped;
            }
            if (!$escaped) {
                $inDouble = !$inDouble;
            }
        } elseif ($ch === '`' && !$inSingle && !$inDouble) {
            $inBacktick = !$inBacktick;
        }

        if ($ch === ';' && !$inSingle && !$inDouble && !$inBacktick) {
            $stmt = trim($buffer);
            if ($stmt !== '') {
                $statements[] = $stmt;
            }
            $buffer = '';
            continue;
        }
        $buffer .= $ch;
    }

    $tail = trim($buffer);
    if ($tail !== '') {
        $statements[] = $tail;
    }
    return $statements;
}

function runCleanupFiles(string $sqlPath): array
{
    $removed = [];
    $failed = [];
    $targets = [
        __DIR__ . '/LICENSE-KEY.txt',
        __DIR__ . '/PANDUAN-INSTALASI.txt',
        __DIR__ . '/PANDUAN-INSTALASI-STANDALONE.txt',
        __FILE__,
    ];
    if ($sqlPath !== '' && is_file($sqlPath)) {
        array_unshift($targets, $sqlPath);
    }
    foreach ($targets as $path) {
        if (is_file($path)) {
            if (@unlink($path)) {
                $removed[] = basename($path);
            } else {
                $failed[] = basename($path);
            }
        }
    }
    return ['removed' => $removed, 'failed' => $failed];
}

$isInstalled = is_file($LOCK_FILE) || is_file($CONFIG_FILE);
$hostClean = strtolower(preg_replace('/[^a-zA-Z0-9.-]/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'app.domainanda.com')));
if ($hostClean === '') {
    $hostClean = 'app.domainanda.com';
}

$checks = [
    'php'      => version_compare(PHP_VERSION, '7.4.0', '>='),
    'pdo'      => extension_loaded('pdo_mysql'),
    'sql'      => ($detectedSql !== ''),
    'writable' => is_writable(__DIR__),
    'https'    => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'),
];
$canInstall = $checks['php'] && $checks['pdo'] && $checks['sql'] && $checks['writable'];

$errorMsg = '';
$infoMsg  = '';
$installSuccess = false;
$summary = [];

$form = [
    'app_type'       => trim((string) ($_POST['app_type'] ?? 'toko')),
    'brand_name'     => trim((string) ($_POST['brand_name'] ?? 'Aplikasi Bisnis Mandiri')),
    'domain'         => trim((string) ($_POST['domain'] ?? $hostClean)),
    'db_host'        => trim((string) ($_POST['db_host'] ?? 'localhost')),
    'db_port'        => trim((string) ($_POST['db_port'] ?? '3306')),
    'db_name'        => trim((string) ($_POST['db_name'] ?? '')),
    'db_user'        => trim((string) ($_POST['db_user'] ?? '')),
    'admin_username' => trim((string) ($_POST['admin_username'] ?? ('admin@' . $hostClean))),
    'auto_cleanup'   => !isset($_POST['action']) || !empty($_POST['auto_cleanup']),
];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $postedCsrf = (string) ($_POST['csrf_token'] ?? '');
    if (!hash_equals($csrfToken, $postedCsrf)) {
        http_response_code(403);
        $errorMsg = 'Sesi keamanan tidak valid. Muat ulang halaman lalu coba kembali.';
    } else {
        $action = (string) ($_POST['action'] ?? 'install');
        if ($action === 'cleanup' && $isInstalled) {
            $res = runCleanupFiles($detectedSql);
            $installSuccess = true;
            $summary = ['cleanup_only' => true, 'removed' => $res['removed'], 'failed' => $res['failed']];
        } elseif ($isInstalled) {
            http_response_code(403);
            $errorMsg = 'Aplikasi sudah terpasang. Demi keamanan, hapus file install.php ini segera.';
        } elseif (!$canInstall) {
            $errorMsg = 'Prasyarat server belum terpenuhi. Periksa tanda merah pada bagian kesiapan server.';
        } else {
            $dbPass = (string) ($_POST['db_pass'] ?? '');
            $adminPass = (string) ($_POST['admin_password'] ?? '');
            $adminPassConfirm = (string) ($_POST['admin_password_confirm'] ?? '');

            if (!isset(ALLOWED_APP_TYPES[$form['app_type']])) {
                $errorMsg = 'Paket aplikasi yang dipilih tidak valid.';
            } elseif (!preg_match('/^[a-zA-Z0-9._:-]{1,253}$/', $form['db_host'])) {
                $errorMsg = 'Format Host MySQL tidak valid.';
            } elseif (!ctype_digit($form['db_port']) || (int) $form['db_port'] < 1 || (int) $form['db_port'] > 65535) {
                $errorMsg = 'Port MySQL harus antara 1 sampai 65535.';
            } elseif ($form['db_name'] === '' || $form['db_user'] === '') {
                $errorMsg = 'Nama Database dan Username MySQL wajib diisi.';
            } elseif ($action === 'install' && ($form['admin_username'] === '' || strlen($adminPass) < 6)) {
                $errorMsg = 'Username admin dan kata sandi admin (minimal 6 karakter) wajib diisi.';
            } elseif ($action === 'install' && $adminPass !== $adminPassConfirm) {
                $errorMsg = 'Konfirmasi kata sandi admin tidak cocok.';
            } else {
                try {
                    $dsn = 'mysql:host=' . $form['db_host'] . ';port=' . (int) $form['db_port'] . ';dbname=' . $form['db_name'] . ';charset=utf8mb4';
                    $pdo = new PDO($dsn, $form['db_user'], $dbPass, [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                        PDO::ATTR_EMULATE_PREPARES => false,
                    ]);

                    if ($action === 'test') {
                        $ver = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
                        $infoMsg = 'Koneksi MySQL berhasil! Versi server: ' . $ver . '.';
                    } else {
                        $rawSql = (string) file_get_contents($detectedSql);
                        $stmts = splitSqlStatements($rawSql);
                        $executed = 0;
                        foreach ($stmts as $stmt) {
                            $pdo->exec($stmt);
                            $executed++;
                        }

                        $roleId = ALLOWED_APP_TYPES[$form['app_type']]['role'];
                        $updSet = $pdo->prepare(
                            'INSERT INTO `app_settings` (`id`, `app_type`, `brand_name`, `domain`, `theme_color`, `app_version`, `white_label`, `auth_initialized`) ' .
                            'VALUES (1, ?, ?, ?, \'#ea580c\', \'v2.8.0\', 1, 1) ' .
                            'ON DUPLICATE KEY UPDATE `app_type` = VALUES(`app_type`), `brand_name` = VALUES(`brand_name`), `domain` = VALUES(`domain`), `theme_color` = VALUES(`theme_color`), `app_version` = VALUES(`app_version`), `auth_initialized` = 1'
                        );
                        $updSet->execute([$form['app_type'], $form['brand_name'], $form['domain']]);

                        $salt = bin2hex(random_bytes(16));
                        $hash = hash_pbkdf2('sha256', $adminPass, $salt, 100000, 64, false);
                        $adminId = 'wl-admin-' . bin2hex(random_bytes(4));
                        $insUser = $pdo->prepare(
                            'INSERT INTO `app_users` (`id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`, `must_change_password`) ' .
                            'VALUES (?, ?, ?, ?, ?, ?, 1, 0) ' .
                            'ON DUPLICATE KEY UPDATE `password_hash` = VALUES(`password_hash`), `password_salt` = VALUES(`password_salt`), `must_change_password` = 0'
                        );
                        $insUser->execute([$adminId, 'Admin ' . $form['brand_name'], $form['admin_username'], $hash, $salt, $roleId]);

                        $configLines = [
                            '<?php',
                            'declare(strict_types=1);',
                            "if (basename(__FILE__) === basename(\$_SERVER['SCRIPT_FILENAME'] ?? '')) { http_response_code(403); exit('Forbidden'); }",
                            'return [',
                            "    'db_host'      => " . var_export($form['db_host'], true) . ',',
                            "    'db_port'      => " . var_export((int) $form['db_port'], true) . ',',
                            "    'db_name'      => " . var_export($form['db_name'], true) . ',',
                            "    'db_user'      => " . var_export($form['db_user'], true) . ',',
                            "    'db_pass'      => " . var_export($dbPass, true) . ',',
                            "    'db_charset'   => 'utf8mb4',",
                            "    'app_type'     => " . var_export($form['app_type'], true) . ',',
                            "    'brand_name'   => " . var_export($form['brand_name'], true) . ',',
                            "    'domain'       => " . var_export($form['domain'], true) . ',',
                            "    'installed_at' => " . var_export(gmdate('c'), true) . ',',
                            '];',
                            '',
                        ];
                        if (@file_put_contents($CONFIG_FILE, implode("\n", $configLines), LOCK_EX) === false) {
                            throw new RuntimeException('Gagal menulis file config-db.php. Periksa izin tulis folder hosting.');
                        }
                        @chmod($CONFIG_FILE, 0600);
                        @file_put_contents($LOCK_FILE, 'installed_at=' . gmdate('c') . "\n", LOCK_EX);
                        @chmod($LOCK_FILE, 0600);

                        $cleanupRes = ['removed' => [], 'failed' => []];
                        if ($form['auto_cleanup']) {
                            $cleanupRes = runCleanupFiles($detectedSql);
                        }

                        $installSuccess = true;
                        $isInstalled = true;
                        $summary = [
                            'executed' => $executed,
                            'admin_username' => $form['admin_username'],
                            'removed' => $cleanupRes['removed'],
                            'failed' => $cleanupRes['failed'],
                        ];
                    }
                } catch (Throwable $e) {
                    $errorMsg = 'Gagal memproses database: ' . $e->getMessage();
                }
            }
        }
    }
}
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Web Installer 1 Klik — Aplikasi Standalone White-Label</title>
  <style>
    :root { --accent: #ea580c; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.5; padding: 28px 16px; }
    .wrap { max-width: 680px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; box-shadow: 0 12px 30px rgba(15,23,42,.06); overflow: hidden; }
    .head { background: #0f172a; color: #fff; padding: 24px 28px; }
    .head h1 { margin: 0; font-size: 19px; font-weight: 800; }
    .head p { margin: 4px 0 0; font-size: 12.5px; color: #cbd5e1; }
    .body { padding: 26px 28px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 580px) { .grid2 { grid-template-columns: 1fr; } .head, .body { padding: 20px; } }
    .checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 20px; }
    .chk { border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 11px; font-size: 12px; display: flex; align-items: center; justify-content: space-between; background: #f8fafc; }
    .ok { color: #047857; font-weight: 700; }
    .warn { color: #b45309; font-weight: 700; }
    .err { color: #be123c; font-weight: 700; }
    .alert { padding: 12px 14px; border-radius: 11px; font-size: 13px; margin-bottom: 18px; border: 1px solid; }
    .alert-err { background: #fff1f2; border-color: #fecdd3; color: #9f1239; }
    .alert-ok { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
    .alert-info { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
    .sec-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #475569; margin: 20px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #f1f5f9; }
    label { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px; }
    input[type=text], input[type=password], select { width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; font-family: inherit; outline: none; background: #fff; }
    input:focus, select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(234,88,12,.16); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .field { margin-bottom: 12px; }
    .checkrow { display: flex; align-items: flex-start; gap: 9px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 11px; padding: 12px; margin: 16px 0; font-size: 12.5px; }
    .checkrow input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 18px; border-radius: 11px; font-size: 13.5px; font-weight: 700; border: 0; cursor: pointer; text-decoration: none; }
    .btn-primary { background: var(--accent); color: #fff; flex: 1; min-width: 200px; }
    .btn-sec { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; }
    .btn-danger { background: #be123c; color: #fff; }
    .foot { text-align: center; font-size: 11.5px; color: #64748b; margin-top: 16px; }
  </style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="head">
      <h1>Web Installer 1 Klik — Aplikasi Standalone White-Label</h1>
      <p>Impor skema database MySQL otomatis, konfigurasi koneksi, &amp; pembersihan file sensitif.</p>
    </div>
    <div class="body">
      <?php if ($errorMsg !== ''): ?>
        <div class="alert alert-err"><?= h($errorMsg) ?></div>
      <?php endif; ?>
      <?php if ($infoMsg !== ''): ?>
        <div class="alert alert-info"><?= h($infoMsg) ?></div>
      <?php endif; ?>

      <?php if ($installSuccess): ?>
        <div class="alert alert-ok">
          <strong>Instalasi Selesai!</strong>
          <?php if (!empty($summary['cleanup_only'])): ?>
            File installer dan berkas sensitif telah dihapus.
          <?php else: ?>
            <?= (int) ($summary['executed'] ?? 0) ?> perintah SQL berhasil dijalankan dan akun admin <strong class="mono"><?= h((string) ($summary['admin_username'] ?? '')) ?></strong> telah siap digunakan.
          <?php endif; ?>
        </div>
        <?php if (!empty($summary['removed'])): ?>
          <div class="alert alert-info">File otomatis dihapus: <strong class="mono"><?= h(implode(', ', $summary['removed'])) ?></strong></div>
        <?php endif; ?>
        <?php if (!empty($summary['failed'])): ?>
          <div class="alert alert-err">Harap hapus manual lewat File Manager cPanel: <strong class="mono"><?= h(implode(', ', $summary['failed'])) ?></strong></div>
        <?php endif; ?>
        <div class="actions">
          <a class="btn btn-primary" href="./">Buka Aplikasi</a>
          <a class="btn btn-sec" href="./login">Ke Halaman Login</a>
        </div>
      <?php elseif ($isInstalled): ?>
        <div class="alert alert-info"><strong>Aplikasi Sudah Terpasang.</strong> Installer telah dikunci demi keamanan.</div>
        <form method="post">
          <input type="hidden" name="csrf_token" value="<?= h($csrfToken) ?>" />
          <input type="hidden" name="action" value="cleanup" />
          <div class="actions">
            <button type="submit" class="btn btn-danger">Hapus File Installer Sekarang</button>
            <a class="btn btn-sec" href="./">Buka Aplikasi</a>
          </div>
        </form>
      <?php else: ?>
        <div class="checks">
          <div class="chk"><span>PHP <?= h(PHP_VERSION) ?></span><span class="<?= $checks['php'] ? 'ok' : 'err' ?>"><?= $checks['php'] ? 'OK' : 'Min 7.4' ?></span></div>
          <div class="chk"><span>PDO MySQL</span><span class="<?= $checks['pdo'] ? 'ok' : 'err' ?>"><?= $checks['pdo'] ? 'Siap' : 'Tidak Aktif' ?></span></div>
          <div class="chk"><span>File SQL</span><span class="<?= $checks['sql'] ? 'ok' : 'err' ?>"><?= $checks['sql'] ? h(basename($detectedSql)) : 'Tidak Ada' ?></span></div>
          <div class="chk"><span>Izin Tulis</span><span class="<?= $checks['writable'] ? 'ok' : 'err' ?>"><?= $checks['writable'] ? 'Writable' : 'Read-only' ?></span></div>
          <div class="chk"><span>SSL / HTTPS</span><span class="<?= $checks['https'] ? 'ok' : 'warn' ?>"><?= $checks['https'] ? 'Aktif' : 'Disarankan' ?></span></div>
        </div>

        <form method="post" autocomplete="off">
          <input type="hidden" name="csrf_token" value="<?= h($csrfToken) ?>" />

          <div class="sec-title">1. Identitas Aplikasi White-Label</div>
          <div class="grid2">
            <div class="field">
              <label for="app_type">Paket Aplikasi *</label>
              <select id="app_type" name="app_type" required>
                <?php foreach (ALLOWED_APP_TYPES as $key => $info): ?>
                  <option value="<?= h($key) ?>" <?= $form['app_type'] === $key ? 'selected' : '' ?>><?= h($info['label']) ?></option>
                <?php endforeach; ?>
              </select>
            </div>
            <div class="field">
              <label for="brand_name">Nama Brand / Usaha *</label>
              <input type="text" id="brand_name" name="brand_name" required value="<?= h($form['brand_name']) ?>" />
            </div>
          </div>
          <div class="field">
            <label for="domain">Domain Aplikasi *</label>
            <input type="text" id="domain" name="domain" class="mono" required value="<?= h($form['domain']) ?>" />
          </div>

          <div class="sec-title">2. Koneksi Database MySQL</div>
          <div class="grid2">
            <div class="field">
              <label for="db_host">Host MySQL *</label>
              <input type="text" id="db_host" name="db_host" class="mono" required value="<?= h($form['db_host']) ?>" />
            </div>
            <div class="field">
              <label for="db_port">Port MySQL *</label>
              <input type="text" id="db_port" name="db_port" class="mono" required value="<?= h($form['db_port']) ?>" />
            </div>
          </div>
          <div class="field">
            <label for="db_name">Nama Database *</label>
            <input type="text" id="db_name" name="db_name" class="mono" required value="<?= h($form['db_name']) ?>" placeholder="contoh: usercpanel_appdb" />
          </div>
          <div class="grid2">
            <div class="field">
              <label for="db_user">Username Database *</label>
              <input type="text" id="db_user" name="db_user" class="mono" required value="<?= h($form['db_user']) ?>" />
            </div>
            <div class="field">
              <label for="db_pass">Password Database</label>
              <input type="password" id="db_pass" name="db_pass" autocomplete="new-password" />
            </div>
          </div>

          <div class="sec-title">3. Akun Admin Utama</div>
          <div class="field">
            <label for="admin_username">Username / Email Admin *</label>
            <input type="text" id="admin_username" name="admin_username" class="mono" required value="<?= h($form['admin_username']) ?>" />
          </div>
          <div class="grid2">
            <div class="field">
              <label for="admin_password">Kata Sandi Admin (min 6 karakter) *</label>
              <input type="password" id="admin_password" name="admin_password" minlength="6" required autocomplete="new-password" />
            </div>
            <div class="field">
              <label for="admin_password_confirm">Konfirmasi Kata Sandi *</label>
              <input type="password" id="admin_password_confirm" name="admin_password_confirm" minlength="6" required autocomplete="new-password" />
            </div>
          </div>

          <label class="checkrow">
            <input type="checkbox" name="auto_cleanup" value="1" <?= $form['auto_cleanup'] ? 'checked' : '' ?> />
            <span><strong>Hapus otomatis file installer &amp; file sensitif setelah selesai</strong> (Direkomendasikan).</span>
          </label>

          <div class="actions">
            <button type="submit" name="action" value="test" class="btn btn-sec">Tes Koneksi MySQL</button>
            <button type="submit" name="action" value="install" class="btn btn-primary" <?= $canInstall ? '' : 'disabled' ?>>Install 1 Klik Sekarang</button>
          </div>
        </form>
      <?php endif; ?>
    </div>
  </div>
  <div class="foot">Web Installer 1 Klik &middot; Paket Standalone White-Label</div>
</div>
</body>
</html>
