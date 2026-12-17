<?php
/**
 * tests/e2e/mariadb-e2e-router.php — Ephemeral PHP Built-In Server Router for MariaDB E2E Runs
 * Strictly restricted to `cli-server` SAPI with DT_MARIADB_E2E_ROUTER=1.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli-server' || getenv('DT_MARIADB_E2E_ROUTER') !== '1') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'Forbidden';
    exit;
}

$root = str_replace('\\', '/', dirname(__DIR__, 2));
$_SERVER['DOCUMENT_ROOT'] = $root;

$uriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
if ($uriPath === '/') {
    $uriPath = '/index.php';
}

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

$routeMap = [
    '/admin/login/' => '/admin/login.php',
    '/admin/login' => '/admin/login.php',
    '/admin/' => '/admin/index.php',
    '/admin' => '/admin/index.php',
    '/shop' => '/shop.php',
    '/track' => '/track.php',
    '/cart' => '/cart.php',
    '/wishlist' => '/wishlist.php',
    '/checkout' => '/checkout.php',
    '/account' => '/account.php',
    '/reseller' => '/reseller.php',
    '/retailer' => '/retailer.php',
    '/wholesale' => '/wholesale.php',
    '/s' => '/s.php',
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
    echo 'Not Found';
    return true;
}

$_SERVER['SCRIPT_FILENAME'] = $realCandidate;
$_SERVER['SCRIPT_NAME'] = str_replace('\\', '/', substr($realCandidate, strlen($root)));
$_SERVER['PHP_SELF'] = $_SERVER['SCRIPT_NAME'];
chdir(dirname($realCandidate));
require $realCandidate;
return true;
