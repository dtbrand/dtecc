<?php
/**
 * tests/e2e/ci-router.php — Ephemeral PHP Built-In Server Router for CI Playwright Runs
 *
 * Strictly restricted to `cli-server` SAPI with DT_CI_E2E_ROUTER=1 so production
 * web servers never execute or expose this harness. Boots an isolated SQLite
 * database from cloudflare/schema.sql with test-only fixture data.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli-server' || getenv('DT_CI_E2E_ROUTER') !== '1') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'Forbidden: CI E2E router only runs under cli-server with DT_CI_E2E_ROUTER=1.';
    exit;
}

$root = str_replace('\\', '/', dirname(__DIR__, 2));
$_SERVER['DOCUMENT_ROOT'] = $root;

$uriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
if ($uriPath === '/') {
    $uriPath = '/index.php';
}

// Fail closed on path traversal or internal/dotfile access (mirroring .htaccess)
$decodedPath = rawurldecode($uriPath);
if (
    str_contains($decodedPath, '..')
    || str_contains($decodedPath, "\0")
    || preg_match('#^/(?:\.(?!well-known)|(?:config|database|src|app|storage|tests|scripts|scratch|vendor|bootstrap|docs|backups|Shared|cloudflare|node_modules)/)#i', $decodedPath)
    || preg_match('#^/admin/(?:.*/)?components/#i', $decodedPath)
    || preg_match('#/(?:install\.php|dt_install_direct\.php|db_reset_migrations\.php|test_master_spec\.php)$#i', $decodedPath)
) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'Forbidden';
    exit;
}

// Isolate E2E PHP sessions outside tracked/workspace directories unless explicitly overridden
if (!getenv('DT_SESSION_SAVE_PATH')) {
    $e2eSessionDir = rtrim(sys_get_temp_dir(), '/\\') . '/dt_ci_e2e_sessions';
    if (!is_dir($e2eSessionDir)) {
        @mkdir($e2eSessionDir, 0750, true);
    }
    putenv('DT_SESSION_SAVE_PATH=' . $e2eSessionDir);
}

$staticExts = ['css', 'js', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'woff', 'woff2', 'ttf', 'json', 'ico', 'mp4', 'webm', 'map'];
$ext = strtolower((string)pathinfo($uriPath, PATHINFO_EXTENSION));
$staticFull = realpath($root . $uriPath);
if (
    $ext !== ''
    && in_array($ext, $staticExts, true)
    && $staticFull !== false
    && str_starts_with(str_replace('\\', '/', $staticFull), $root . '/')
    && is_file($staticFull)
) {
    return false;
}

$dbPath = getenv('DT_CI_E2E_DB') ?: (rtrim(sys_get_temp_dir(), '/\\') . '/dt_ci_e2e_' . substr(sha1(__FILE__), 0, 10) . '.sqlite');
$adminEmail = trim((string)(getenv('DT_ADMIN_EMAIL') ?: ''));
$adminPassword = (string)(getenv('DT_ADMIN_PASSWORD') ?: '');

if (!is_file($dbPath)) {
    if ($adminEmail === '' || $adminPassword === '') {
        http_response_code(500);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'DT_ADMIN_EMAIL and DT_ADMIN_PASSWORD must be set before initializing CI E2E SQLite database.';
        exit;
    }

    $initPdo = new PDO('sqlite:' . $dbPath);
    $initPdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $initPdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $initPdo->exec((string)file_get_contents($root . '/cloudflare/schema.sql'));
    $initPdo->exec("
        CREATE TABLE IF NOT EXISTS product_brands (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, slug TEXT, tagline TEXT, description TEXT DEFAULT '', tier TEXT DEFAULT 'Primary Flagship', logo_url TEXT DEFAULT '', status TEXT DEFAULT 'active');
        CREATE TABLE IF NOT EXISTS product_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, slug TEXT, status TEXT DEFAULT 'active');
        CREATE TABLE IF NOT EXISTS product_attributes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, slug TEXT, type TEXT DEFAULT 'Text Badge / Pill', values_json TEXT DEFAULT '[]', status TEXT DEFAULT 'active');
        CREATE TABLE IF NOT EXISTS system_settings (key_name TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS rate_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, key_name TEXT NOT NULL, hits INTEGER DEFAULT 1, window_start INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS admin_roles (slug TEXT PRIMARY KEY);
        INSERT OR IGNORE INTO admin_roles (slug) VALUES ('super_admin'), ('admin'), ('manager'), ('catalog_staff'), ('support_staff');
        CREATE TABLE IF NOT EXISTS admin_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, user_id INTEGER, user_name TEXT DEFAULT '', role TEXT DEFAULT '', ip_address TEXT, user_agent TEXT, device_type TEXT DEFAULT 'desktop', status TEXT DEFAULT 'active', last_activity TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
        INSERT OR IGNORE INTO product_categories (id, name, slug, status) VALUES (1, 'Kanjivaram Silk', 'kanjivaram-silk', 'active');
        INSERT OR IGNORE INTO categories (id, name, slug, description, image, display_order, status, products_count) VALUES (99, 'Sarees', 'sarees', 'Signature Ethnic Silk Sarees', '/assets/images/product1.png', 9, 'active', 1);
        INSERT OR IGNORE INTO subcategories (id, category_id, name, slug, description, display_order, status) VALUES
            (99, 99, 'CI Heritage Silk', 'ci-heritage-silk', 'Isolated E2E navigation fixture', 1, 'active');
        INSERT OR IGNORE INTO products (id, sku, title, slug, category_id, category_name, subcategory_id, subcategory, fabric, weave, mrp, retail_price, wholesale_price, reseller_price, stock_qty, primary_image, selling_type, status) VALUES
            (99, 'DT-SAR-102', 'Heritage Zari Silk Sarees Edition', 'heritage-zari-silk-sarees-edition', 99, 'Sarees', 99, 'CI Heritage Silk', 'Pure Silk', 'Handloom', 5999, 3999, 2100, 2800, 14, '/assets/images/no-image.svg', 'single_piece', 'in_stock');
        INSERT OR IGNORE INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES
            (101, 'Meera Silks Surat', '9876543210', 'meera@dtbrands.local', 'hash', 'wholesale', 'Surat', 'Gujarat', 'active');
        INSERT OR IGNORE INTO addresses (id, customer_id, recipient_name, phone, address_line1, city, state, pincode, is_default) VALUES
            (101, 101, 'Meera Silks Surat', '9876543210', 'Ring Road Textile Market', 'Surat', 'Gujarat', '395002', 1);
        INSERT OR IGNORE INTO orders (id, order_number, customer_id, customer_name, customer_phone, channel, subtotal, total_amount, payment_status, fulfillment_status, courier_name, tracking_number) VALUES
            (201, 'DT-TRK-901', 101, 'Meera Silks Surat', '919800112244', 'retail', 4999, 4999, 'paid', 'dispatched', 'Delhivery Express', 'AWB901XYZ'),
            (202, 'DT-TRK-902', 101, 'Meera Silks Surat', '919800112244', 'retail', 2999, 2999, 'refunded', 'cancelled', '', '');
        INSERT OR IGNORE INTO support_tickets (id, ticket_code, customer_id, channel, order_number, category, message, status) VALUES
            (1, 'TCK-1001', 101, 'wholesale', 'DT-TRK-901', 'AI Handoff', 'Need GST billing copy for carton', 'In Progress');
    ");
    $hash = password_hash($adminPassword, PASSWORD_BCRYPT);
    $stU = $initPdo->prepare("INSERT OR REPLACE INTO users (id, name, email, phone, password_hash, role, status) VALUES (1, 'DT CI Admin', ?, '917046363528', ?, 'super_admin', 'active')");
    $stU->execute([$adminEmail, $hash]);
}

$pdo = new PDO('sqlite:' . $dbPath);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
require_once $root . '/src/Database.php';
DTBrand\Database::setPdo($pdo, false);

$routeMap = [
    '/admin/login/' => '/admin/login.php',
    '/admin/login' => '/admin/login.php',
    '/admin/' => '/admin/index.php',
    '/admin' => '/admin/index.php',
    '/admin/customers/' => '/admin/customers/index.php',
    '/admin/customers' => '/admin/customers/index.php',
    '/admin/customers/support' => '/admin/customers/support.php',
    '/admin/customers/support/' => '/admin/customers/support.php',
    '/shop' => '/shop.php',
    '/track' => '/track.php',
    '/reseller' => '/reseller.php',
];

$mapped = $routeMap[strtolower($uriPath)] ?? $uriPath;
$candidate = $root . $mapped;
if (is_dir($candidate) && is_file(rtrim($candidate, '/') . '/index.php')) {
    $candidate = rtrim($candidate, '/') . '/index.php';
} elseif (!str_ends_with(strtolower($candidate), '.php') && is_file($candidate . '.php')) {
    $candidate .= '.php';
}

$realCandidate = realpath($candidate);
if (
    $realCandidate === false
    || !str_starts_with(str_replace('\\', '/', $realCandidate), $root . '/')
    || !is_file($realCandidate)
    || strtolower(pathinfo($realCandidate, PATHINFO_EXTENSION)) !== 'php'
) {
    http_response_code(404);
    echo 'Not Found: ' . htmlspecialchars($uriPath, ENT_QUOTES, 'UTF-8');
    return true;
}

$_SERVER['SCRIPT_FILENAME'] = $realCandidate;
$_SERVER['SCRIPT_NAME'] = str_replace('\\', '/', substr($realCandidate, strlen($root)));
$_SERVER['PHP_SELF'] = $_SERVER['SCRIPT_NAME'];
chdir(dirname($realCandidate));
require $realCandidate;
return true;
