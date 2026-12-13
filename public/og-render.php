<?php
/**
 * ============================================================================
 * mdigi.my.id — Dynamic Server-Side OpenGraph & Social Preview Renderer
 * ============================================================================
 * Menyisipkan meta tag OpenGraph (og:image, og:title, og:description, og:url),
 * Twitter Card, <title>, dan <link rel="canonical"> secara spesifik per produk
 * aplikasi (?demo=<app>, /demo/<app>, ?app=<app>), artikel blog (?artikel=<slug>),
 * maupun subdomain tenant (?s=<slug>, /s/<slug>, <tenant>.mdigi.my.id) langsung
 * di HTML mentah sebelum dikirim ke crawler Facebook, WhatsApp, Telegram, X,
 * LinkedIn, Googlebot, dan browser pengunjung.
 * ============================================================================
 */
declare(strict_types=1);

@ini_set('display_errors', '0');
@ini_set('log_errors', '1');

header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');
header('Vary: Accept-Encoding');

$indexFile = __DIR__ . '/index.html';
if (!is_file($indexFile) || !is_readable($indexFile)) {
    http_response_code(404);
    echo '<!doctype html><html lang="id"><head><meta charset="UTF-8"><title>Not Found</title></head><body>Halaman tidak ditemukan.</body></html>';
    exit;
}

$html = file_get_contents($indexFile);
if ($html === false || $html === '') {
    http_response_code(500);
    echo '<!doctype html><html lang="id"><head><meta charset="UTF-8"><title>Error</title></head><body>Gagal memuat halaman.</body></html>';
    exit;
}

$metaFile = __DIR__ . '/og-meta.json';
$catalog = [];
if (is_file($metaFile) && is_readable($metaFile)) {
    $rawMeta = file_get_contents($metaFile);
    if ($rawMeta !== false) {
        $decoded = json_decode($rawMeta, true);
        if (is_array($decoded)) {
            $catalog = $decoded;
        }
    }
}

$apps = isset($catalog['apps']) && is_array($catalog['apps']) ? $catalog['apps'] : [];
$articles = isset($catalog['articles']) && is_array($catalog['articles']) ? $catalog['articles'] : [];
$demoSubdomains = isset($catalog['subdomains']) && is_array($catalog['subdomains']) ? $catalog['subdomains'] : [];
$siteName = isset($catalog['siteName']) && is_string($catalog['siteName']) && $catalog['siteName'] !== ''
    ? $catalog['siteName']
    : 'mdigi.my.id';
$rootDomain = isset($catalog['rootDomain']) && is_string($catalog['rootDomain']) && $catalog['rootDomain'] !== ''
    ? strtolower($catalog['rootDomain'])
    : 'mdigi.my.id';

function ogStrEndsWith(string $haystack, string $needle): bool
{
    if ($needle === '') {
        return true;
    }
    $len = strlen($needle);
    return $len <= strlen($haystack) && substr($haystack, -$len) === $needle;
}

/**
 * Normalisasi host & origin HTTPS yang valid untuk OpenGraph.
 */
function ogResolveOrigin(string $rootDomain): array
{
    $rawHost = $_SERVER['HTTP_HOST'] ?? ($_SERVER['SERVER_NAME'] ?? $rootDomain);
    $cleanHost = strtolower((string) preg_replace('/[^a-z0-9.\-:]/i', '', trim((string) $rawHost)));
    if ($cleanHost === '') {
        $cleanHost = $rootDomain;
    }
    $hostWithoutPort = strtolower((string) preg_replace('/:\d+$/', '', $cleanHost));

    $isHttps = false;
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        $isHttps = true;
    } elseif (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string) $_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') {
        $isHttps = true;
    } elseif (!empty($_SERVER['HTTP_CF_VISITOR']) && stripos((string) $_SERVER['HTTP_CF_VISITOR'], '"https"') !== false) {
        $isHttps = true;
    } elseif ($hostWithoutPort === $rootDomain || ogStrEndsWith($hostWithoutPort, '.' . $rootDomain)) {
        // Produksi mdigi.my.id selalu HTTPS untuk kompatibilitas Facebook & WhatsApp OG
        $isHttps = true;
    }

    $scheme = $isHttps ? 'https' : 'http';
    return [
        'scheme' => $scheme,
        'host' => $cleanHost,
        'hostNoPort' => $hostWithoutPort,
        'origin' => $scheme . '://' . $cleanHost,
    ];
}

function ogCleanSlug(string $val, int $maxLen = 120): string
{
    $v = strtolower(trim($val));
    $v = (string) preg_replace('/[^a-z0-9\-_]/', '', $v);
    return substr($v, 0, $maxLen);
}

function ogTrimText(string $text, int $maxLen = 160): string
{
    $clean = trim((string) preg_replace('/\s+/', ' ', strip_tags($text)));
    if ($clean === '') {
        return '';
    }
    if (function_exists('mb_strlen') && function_exists('mb_substr')) {
        if (mb_strlen($clean, 'UTF-8') <= $maxLen) {
            return $clean;
        }
        return rtrim(mb_substr($clean, 0, $maxLen - 1, 'UTF-8'), " ,.-;:") . '…';
    }
    if (strlen($clean) <= $maxLen) {
        return $clean;
    }
    return rtrim(substr($clean, 0, $maxLen - 1), " ,.-;:") . '...';
}

function ogEscapeAttr(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function ogResolveImageUrl(string $imgPath, string $origin): string
{
    $trimmed = trim($imgPath);
    if ($trimmed === '') {
        return $origin . '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg';
    }
    if (preg_match('/^https?:\/\//i', $trimmed)) {
        return $trimmed;
    }
    $cleanPath = '/' . ltrim($trimmed, '/');
    return $origin . $cleanPath;
}

function ogGuessImageMime(string $url): string
{
    $path = strtolower((string) parse_url($url, PHP_URL_PATH));
    if (ogStrEndsWith($path, '.png')) {
        return 'image/png';
    }
    if (ogStrEndsWith($path, '.webp')) {
        return 'image/webp';
    }
    return 'image/jpeg';
}

/**
 * Opsional: baca data tenant atau artikel terbaru dari MySQL jika config-db.php tersedia.
 * Aman (read-only, prepared statements, gagal diam-diam ke og-meta.json).
 */
function ogConnectDb(): ?PDO
{
    static $attempted = false;
    static $pdo = null;
    if ($attempted) {
        return $pdo;
    }
    $attempted = true;

    $candidates = [
        dirname(__DIR__) . '/config-db.php',
        __DIR__ . '/config-db.php',
    ];
    $cfg = null;
    foreach ($candidates as $path) {
        if (is_file($path) && is_readable($path)) {
            $loaded = @require $path;
            if (is_array($loaded) && !empty($loaded['name']) && !empty($loaded['user'])) {
                $cfg = $loaded;
                break;
            }
        }
    }
    if ($cfg === null) {
        return null;
    }

    try {
        $host = (string) ($cfg['host'] ?? '127.0.0.1');
        $port = (string) ($cfg['port'] ?? '3306');
        $name = (string) $cfg['name'];
        $charset = (string) ($cfg['charset'] ?? 'utf8mb4');
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=%s', $host, $port, $name, $charset);
        $pdo = new PDO($dsn, (string) $cfg['user'], (string) ($cfg['pass'] ?? ''), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 2,
        ]);
    } catch (Throwable $e) {
        $pdo = null;
    }
    return $pdo;
}

function ogLookupTenantFromDb(string $subdomain): ?array
{
    $pdo = ogConnectDb();
    if ($pdo === null) {
        return null;
    }
    try {
        $stmt = $pdo->prepare('SELECT subdomain, name, app_type, settings_json FROM tenants WHERE subdomain = ? LIMIT 1');
        $stmt->execute([$subdomain]);
        $row = $stmt->fetch();
        if (!is_array($row) || empty($row['subdomain'])) {
            return null;
        }
        $settings = [];
        if (!empty($row['settings_json']) && is_string($row['settings_json'])) {
            $parsed = json_decode($row['settings_json'], true);
            if (is_array($parsed)) {
                $settings = $parsed;
            }
        }
        return [
            'subdomain' => (string) $row['subdomain'],
            'name' => (string) ($row['name'] ?? ''),
            'app_type' => (string) ($row['app_type'] ?? ''),
            'bio' => (string) ($settings['public_bio'] ?? ''),
            'logo' => (string) ($settings['logo'] ?? ''),
        ];
    } catch (Throwable $e) {
        return null;
    }
}

function ogLookupArticleFromDb(string $slug): ?array
{
    $pdo = ogConnectDb();
    if ($pdo === null) {
        return null;
    }
    try {
        $stmt = $pdo->query("SELECT value_json FROM platform_config WHERE config_key = 'main' LIMIT 1");
        $row = $stmt ? $stmt->fetch() : false;
        if (!is_array($row) || empty($row['value_json'])) {
            return null;
        }
        $cfg = json_decode((string) $row['value_json'], true);
        if (!is_array($cfg) || empty($cfg['articles']) || !is_array($cfg['articles'])) {
            return null;
        }
        foreach ($cfg['articles'] as $art) {
            if (!is_array($art) || empty($art['slug'])) {
                continue;
            }
            if (isset($art['is_published']) && $art['is_published'] === false) {
                continue;
            }
            if (strtolower((string) $art['slug']) === $slug) {
                return $art;
            }
        }
    } catch (Throwable $e) {
        return null;
    }
    return null;
}

$env = ogResolveOrigin($rootDomain);
$origin = $env['origin'];
$hostNoPort = $env['hostNoPort'];

$requestUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
$requestPath = (string) (parse_url($requestUri, PHP_URL_PATH) ?: '/');

// Deteksi parameter target dari query string, path, atau wildcard subdomain
$demoKey = isset($_GET['demo']) ? ogCleanSlug((string) $_GET['demo'], 48) : '';
$appKey = isset($_GET['app']) ? ogCleanSlug((string) $_GET['app'], 48) : '';
$articleSlug = isset($_GET['artikel']) ? ogCleanSlug((string) $_GET['artikel'], 140) : '';
$subSlug = '';
foreach (['subdomain', 'sub', 's'] as $param) {
    if (!empty($_GET[$param])) {
        $subSlug = ogCleanSlug((string) $_GET[$param], 64);
        break;
    }
}

$pathMode = '';
if ($demoKey === '' && preg_match('#^/demo/([a-z0-9\-_]+)/?$#i', $requestPath, $m)) {
    $demoKey = ogCleanSlug($m[1], 48);
    $pathMode = 'demo_path';
}
if ($subSlug === '' && preg_match('#^/s/([a-z0-9\-_]+)(?:/login)?/?$#i', $requestPath, $m)) {
    $subSlug = ogCleanSlug($m[1], 64);
    $pathMode = 'sub_path';
}
if ($subSlug === '' && $demoKey === '' && $appKey === '' && $articleSlug === '') {
    $suffix = '.' . $rootDomain;
    if (ogStrEndsWith($hostNoPort, $suffix)) {
        $candidate = substr($hostNoPort, 0, -strlen($suffix));
        if ($candidate !== '' && $candidate !== 'www' && strpos($candidate, '.') === false) {
            $subSlug = ogCleanSlug($candidate, 64);
            $pathMode = 'host_sub';
        }
    }
}

$meta = null;

// 1. Prioritas: ?demo=<key> atau /demo/<key> (tautan bagikan langsung ke produk aplikasi)
if ($demoKey !== '' && isset($apps[$demoKey]) && is_array($apps[$demoKey])) {
    $a = $apps[$demoKey];
    $canonical = $pathMode === 'demo_path'
        ? $origin . '/demo/' . rawurlencode($demoKey)
        : $origin . '/?demo=' . rawurlencode($demoKey);
    $meta = [
        'title' => (string) ($a['demoTitle'] ?? $a['title'] ?? ($a['label'] . ' — ' . $siteName)),
        'description' => (string) ($a['demoDescription'] ?? $a['description'] ?? ''),
        'url' => $canonical,
        'type' => 'website',
        'image' => ogResolveImageUrl((string) ($a['image'] ?? ''), $origin),
        'imageWidth' => (int) ($a['imageWidth'] ?? 1376),
        'imageHeight' => (int) ($a['imageHeight'] ?? 768),
        'imageAlt' => (string) ($a['imageAlt'] ?? $a['label'] ?? $siteName),
    ];
}
// 2. ?app=<key> (tautan bagikan detail fitur & harga produk di landing page)
elseif ($appKey !== '' && isset($apps[$appKey]) && is_array($apps[$appKey])) {
    $a = $apps[$appKey];
    $canonical = $origin . '/?app=' . rawurlencode($appKey);
    $meta = [
        'title' => (string) ($a['title'] ?? ($a['label'] . ' — ' . $siteName)),
        'description' => (string) ($a['description'] ?? ''),
        'url' => $canonical,
        'type' => 'website',
        'image' => ogResolveImageUrl((string) ($a['image'] ?? ''), $origin),
        'imageWidth' => (int) ($a['imageWidth'] ?? 1376),
        'imageHeight' => (int) ($a['imageHeight'] ?? 768),
        'imageAlt' => (string) ($a['imageAlt'] ?? $a['label'] ?? $siteName),
    ];
}
// 3. ?artikel=<slug> (tautan bagikan artikel blog SEO)
elseif ($articleSlug !== '') {
    $art = isset($articles[$articleSlug]) && is_array($articles[$articleSlug])
        ? $articles[$articleSlug]
        : ogLookupArticleFromDb($articleSlug);
    if (is_array($art) && !empty($art['title'])) {
        $relKey = isset($art['related_app']) ? ogCleanSlug((string) $art['related_app'], 48) : '';
        $imgPath = '';
        $imgW = (int) ($art['imageWidth'] ?? 1376);
        $imgH = (int) ($art['imageHeight'] ?? 768);
        if (!empty($art['image']) && is_string($art['image'])) {
            $imgPath = $art['image'];
        } elseif (!empty($art['cover_image']) && is_string($art['cover_image']) && preg_match('/^https?:\/\//i', $art['cover_image'])) {
            $imgPath = $art['cover_image'];
        } elseif ($relKey !== '' && isset($apps[$relKey]['image'])) {
            $imgPath = (string) $apps[$relKey]['image'];
            $imgW = (int) ($apps[$relKey]['imageWidth'] ?? 1376);
            $imgH = (int) ($apps[$relKey]['imageHeight'] ?? 768);
        }
        $artTitle = (string) $art['title'];
        $artDesc = ogTrimText((string) ($art['description'] ?? $art['excerpt'] ?? $artTitle), 160);
        $meta = [
            'title' => $artTitle . ' — ' . $siteName,
            'description' => $artDesc,
            'url' => $origin . '/?artikel=' . rawurlencode($articleSlug),
            'type' => 'article',
            'image' => ogResolveImageUrl($imgPath, $origin),
            'imageWidth' => $imgW,
            'imageHeight' => $imgH,
            'imageAlt' => $artTitle,
        ];
    }
}
// 4. Tenant subdomain (?s=<slug>, ?subdomain=<slug>, /s/<slug>, atau <slug>.mdigi.my.id)
elseif ($subSlug !== '') {
    $tenant = ogLookupTenantFromDb($subSlug);
    if ($tenant === null && isset($demoSubdomains[$subSlug]) && is_array($demoSubdomains[$subSlug])) {
        $tenant = $demoSubdomains[$subSlug];
    }
    if (is_array($tenant)) {
        $tAppKey = ogCleanSlug((string) ($tenant['app_type'] ?? ''), 48);
        $a = ($tAppKey !== '' && isset($apps[$tAppKey])) ? $apps[$tAppKey] : null;
        $tName = trim((string) ($tenant['name'] ?? ''));
        $appLabel = is_array($a) ? (string) ($a['label'] ?? $siteName) : $siteName;
        $title = $tName !== '' ? ($tName . ' — ' . $appLabel) : $appLabel;
        $desc = trim((string) ($tenant['bio'] ?? ''));
        if ($desc === '' && is_array($a)) {
            $desc = (string) ($a['demoDescription'] ?? $a['description'] ?? '');
        }
        $imgPath = '';
        $imgW = is_array($a) ? (int) ($a['imageWidth'] ?? 1376) : 1376;
        $imgH = is_array($a) ? (int) ($a['imageHeight'] ?? 768) : 768;
        if (!empty($tenant['logo']) && is_string($tenant['logo']) && preg_match('/^https?:\/\//i', $tenant['logo'])) {
            $imgPath = $tenant['logo'];
        } elseif (is_array($a) && !empty($a['image'])) {
            $imgPath = (string) $a['image'];
        }

        if ($pathMode === 'host_sub') {
            $canonical = $origin . ($requestPath === '/login' ? '/login' : '/');
        } elseif ($pathMode === 'sub_path') {
            $canonical = $origin . '/s/' . rawurlencode($subSlug);
        } elseif (!empty($_GET['subdomain'])) {
            $canonical = $origin . '/?subdomain=' . rawurlencode($subSlug);
        } elseif (!empty($_GET['sub'])) {
            $canonical = $origin . '/?sub=' . rawurlencode($subSlug);
        } else {
            $canonical = $origin . '/?s=' . rawurlencode($subSlug);
        }

        $meta = [
            'title' => ogTrimText($title, 90),
            'description' => ogTrimText($desc, 160),
            'url' => $canonical,
            'type' => 'website',
            'image' => ogResolveImageUrl($imgPath, $origin),
            'imageWidth' => $imgW,
            'imageHeight' => $imgH,
            'imageAlt' => $title,
        ];
    }
}

if ($meta !== null) {
    $safeTitle = ogEscapeAttr($meta['title']);
    $safeDesc = ogEscapeAttr($meta['description']);
    $safeUrl = ogEscapeAttr($meta['url']);
    $safeType = ogEscapeAttr($meta['type']);
    $safeImg = ogEscapeAttr($meta['image']);
    $safeImgType = ogEscapeAttr(ogGuessImageMime($meta['image']));
    $safeImgW = ogEscapeAttr((string) max(200, (int) $meta['imageWidth']));
    $safeImgH = ogEscapeAttr((string) max(200, (int) $meta['imageHeight']));
    $safeImgAlt = ogEscapeAttr($meta['imageAlt']);

    $replaceTag = static function (string $doc, string $pattern, string $replacement): string {
        $result = preg_replace_callback($pattern, static function () use ($replacement): string {
            return $replacement;
        }, $doc, 1);
        return is_string($result) ? $result : $doc;
    };

    $html = $replaceTag($html, '/<title>.*?<\/title>/is', '<title>' . $safeTitle . '</title>');
    $html = $replaceTag($html, '/<meta\s+name=["\']description["\'][^>]*>/i', '<meta name="description" content="' . $safeDesc . '" />');
    $html = $replaceTag($html, '/<link\s+rel=["\']canonical["\'][^>]*>/i', '<link rel="canonical" href="' . $safeUrl . '" />');
    $html = $replaceTag($html, '/<link\s+rel=["\']alternate["\']\s+hreflang=["\']id-ID["\'][^>]*>/i', '<link rel="alternate" hreflang="id-ID" href="' . $safeUrl . '" />');
    $html = $replaceTag($html, '/<link\s+rel=["\']alternate["\']\s+hreflang=["\']x-default["\'][^>]*>/i', '<link rel="alternate" hreflang="x-default" href="' . $safeUrl . '" />');

    // OpenGraph tags
    $html = $replaceTag($html, '/<meta\s+property=["\']og:type["\'][^>]*>/i', '<meta property="og:type" content="' . $safeType . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:url["\'][^>]*>/i', '<meta property="og:url" content="' . $safeUrl . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:title["\'][^>]*>/i', '<meta property="og:title" content="' . $safeTitle . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:description["\'][^>]*>/i', '<meta property="og:description" content="' . $safeDesc . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image["\'][^>]*>/i', '<meta property="og:image" content="' . $safeImg . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image:secure_url["\'][^>]*>/i', '<meta property="og:image:secure_url" content="' . $safeImg . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image:type["\'][^>]*>/i', '<meta property="og:image:type" content="' . $safeImgType . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image:width["\'][^>]*>/i', '<meta property="og:image:width" content="' . $safeImgW . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image:height["\'][^>]*>/i', '<meta property="og:image:height" content="' . $safeImgH . '" />');
    $html = $replaceTag($html, '/<meta\s+property=["\']og:image:alt["\'][^>]*>/i', '<meta property="og:image:alt" content="' . $safeImgAlt . '" />');

    // Twitter / X Card tags
    $html = $replaceTag($html, '/<meta\s+name=["\']twitter:url["\'][^>]*>/i', '<meta name="twitter:url" content="' . $safeUrl . '" />');
    $html = $replaceTag($html, '/<meta\s+name=["\']twitter:title["\'][^>]*>/i', '<meta name="twitter:title" content="' . $safeTitle . '" />');
    $html = $replaceTag($html, '/<meta\s+name=["\']twitter:description["\'][^>]*>/i', '<meta name="twitter:description" content="' . $safeDesc . '" />');
    $html = $replaceTag($html, '/<meta\s+name=["\']twitter:image["\'][^>]*>/i', '<meta name="twitter:image" content="' . $safeImg . '" />');
    $html = $replaceTag($html, '/<meta\s+name=["\']twitter:image:alt["\'][^>]*>/i', '<meta name="twitter:image:alt" content="' . $safeImgAlt . '" />');
}

echo $html;
