<?php
/**
 * api/brands.php — Product Brands REST API & Logo Upload Engine
 * DT Brand's & Jai Hanuman Tex
 */

declare(strict_types=1);

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
use DTBrand\Database;

$rawBrandsInput = file_get_contents('php://input');
$jsonBrandsBody = is_string($rawBrandsInput) && $rawBrandsInput !== '' ? json_decode($rawBrandsInput, true) : null;
$brandData = is_array($jsonBrandsBody) ? array_merge($_POST, $jsonBrandsBody) : $_POST;
$action = (string)($brandData['action'] ?? ($_GET['action'] ?? 'list'));

// Creating, renaming or deleting a brand mutates shared catalogue data, so it is admin-only.
require_once __DIR__ . '/_guard.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET' || in_array($action, ['create', 'update', 'delete', 'bulk_delete', 'upload_logo'], true)) {
    dt_api_require_admin('change product brands');
}

$db = Database::getConnection();

// Helper to validate an explicit logo URL
function dt_validate_brand_logo_url(string $url): ?string {
    $url = trim($url);
    if ($url === '') {
        return '';
    }
    if (preg_match('/^(javascript|data|vbscript|file|php):/i', $url)) {
        return null;
    }
    if (strpos($url, '..') !== false) {
        return null;
    }
    if (strpos($url, '/') === 0 && strpos($url, '//') !== 0) {
        return $url;
    }
    $parts = @parse_url($url);
    $scheme = strtolower((string)($parts['scheme'] ?? ''));
    if (in_array($scheme, ['http', 'https'], true) && !empty($parts['host'])) {
        return $url;
    }
    return null;
}

// Helper to handle uploaded brand logo file
function handle_brand_logo_upload(string $slugPrefix = 'brand'): array {
    $uploadedFile = $_FILES['logo'] ?? $_FILES['brand_logo'] ?? $_FILES['logo_file'] ?? null;
    if (!$uploadedFile || !isset($uploadedFile['error']) || $uploadedFile['error'] === UPLOAD_ERR_NO_FILE) {
        return ['url' => '', 'error' => null, 'status' => 200];
    }
    if ($uploadedFile['error'] !== UPLOAD_ERR_OK || empty($uploadedFile['tmp_name'])) {
        return ['url' => '', 'error' => 'Invalid or incomplete brand logo upload.', 'status' => 400];
    }
    $brandCapMb = (int)(getenv('DT_MAX_UPLOAD_MB') ?: 0);
    if ($brandCapMb > 0 && !empty($uploadedFile['size']) && (int)$uploadedFile['size'] > $brandCapMb * 1024 * 1024) {
        return ['url' => '', 'error' => 'Brand logo exceeds ' . $brandCapMb . ' MB maximum upload limit.', 'status' => 413];
    }

    $uploadDir = dirname(__DIR__) . '/assets/images/brands';
    if (!is_dir($uploadDir)) {
        @mkdir($uploadDir, 0775, true);
    }
    $htaccessPath = $uploadDir . '/.htaccess';
    if (!file_exists($htaccessPath)) {
        @file_put_contents(
            $htaccessPath,
            "Options -Indexes -ExecCGI\n<FilesMatch \"\\.(php|phtml|php\\d|phar|pl|py|jsp|asp|sh|cgi|svg)$\">\n  Require all denied\n</FilesMatch>\n"
        );
    }

    $filename = basename((string)($uploadedFile['name'] ?? 'logo'));
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    $safeExtMap = [
        'image/png' => 'png',
        'image/jpeg' => 'jpg',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'image/avif' => 'avif',
    ];
    $allowedExts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'];

    $mimeType = null;
    if (function_exists('finfo_open')) {
        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo !== false) {
            $mimeType = $finfo ? @finfo_file($finfo, $uploadedFile['tmp_name']) : null;
            unset($finfo);
        }
    }

    if (is_string($mimeType) && $mimeType !== '') {
        if (!isset($safeExtMap[$mimeType])) {
            return ['url' => '', 'error' => 'Unsupported logo MIME type. Only PNG, JPG, WEBP, GIF, and AVIF images are allowed.', 'status' => 415];
        }
        $ext = $safeExtMap[$mimeType];
    } else {
        if (!in_array($ext, $allowedExts, true)) {
            return ['url' => '', 'error' => 'Unsupported logo extension. Only PNG, JPG, WEBP, GIF, and AVIF images are allowed.', 'status' => 415];
        }
        $ext = $ext === 'jpeg' ? 'jpg' : $ext;
    }

    if ($ext !== 'avif' && function_exists('getimagesize')) {
        $imgInfo = @getimagesize($uploadedFile['tmp_name']);
        if ($imgInfo === false) {
            return ['url' => '', 'error' => 'Uploaded file is not a valid raster image.', 'status' => 415];
        }
    }

    $safeSlug = preg_replace('/[^a-z0-9]+/', '_', strtolower($slugPrefix));
    if (empty($safeSlug)) { $safeSlug = 'brand'; }
    $newFilename = $safeSlug . '_' . time() . '_' . substr(bin2hex(random_bytes(4)), 0, 6) . '.' . $ext;
    $targetPath = $uploadDir . '/' . $newFilename;

    $moved = @move_uploaded_file($uploadedFile['tmp_name'], $targetPath);
    if (!$moved && defined('DT_ALLOW_UNSAFE_TEST_MOVE') && DT_ALLOW_UNSAFE_TEST_MOVE === true && is_file($uploadedFile['tmp_name'])) {
        $moved = @rename($uploadedFile['tmp_name'], $targetPath);
    }
    if ($moved) {
        return ['url' => '/assets/images/brands/' . $newFilename, 'error' => null, 'status' => 200];
    }
    return ['url' => '', 'error' => 'Failed to store uploaded brand logo file.', 'status' => 500];
}

// ── 1. Create Brand ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'create') {
    dt_api_require_admin('change product brands');
    $name = trim((string)($_POST['name'] ?? ''));
    if ($name === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Brand name is required']);
        exit;
    }

    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'Brand changes require a live database connection.']);
        exit;
    }

    $slug = trim((string)($_POST['slug'] ?? '')) ?: strtolower(preg_replace('/[^a-zA-Z0-9]+/', '-', $name));
    $desc = trim((string)($_POST['description'] ?? ''));
    $tier = trim((string)($_POST['tier'] ?? 'Primary Flagship'));
    $status = trim((string)($_POST['status'] ?? 'active'));
    if (!in_array($status, ['active', 'inactive'], true)) { $status = 'active'; }

    // Handle logo file or logo_url
    $uploadResult = handle_brand_logo_upload($slug);
    if (!empty($uploadResult['error'])) {
        http_response_code((int)($uploadResult['status'] ?? 400));
        echo json_encode(['success' => false, 'message' => $uploadResult['error']]);
        exit;
    }
    $logoInput = trim((string)($_POST['logo_url'] ?? ''));
    $safeLogoUrl = dt_validate_brand_logo_url($logoInput);
    if ($safeLogoUrl === null) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid logo_url scheme. Only / relative paths or http/https URLs are permitted.']);
        exit;
    }
    $logo = $uploadResult['url'] !== '' ? $uploadResult['url'] : $safeLogoUrl;

    try {
        $driver = '';
        try {
            $driver = strtolower((string)$db->getAttribute(\PDO::ATTR_DRIVER_NAME));
        } catch (\Throwable $ignore) {}

        if ($driver === 'sqlite') {
            $db->exec("CREATE TABLE IF NOT EXISTS product_brands (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                slug TEXT NOT NULL UNIQUE,
                description TEXT NULL,
                logo_url TEXT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                tier TEXT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );");
            $stmt = $db->prepare("INSERT INTO product_brands (name, slug, description, logo_url, tier, status) VALUES (?, ?, ?, ?, ?, ?)
                                  ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description, logo_url = CASE WHEN excluded.logo_url != '' THEN excluded.logo_url ELSE product_brands.logo_url END, tier = excluded.tier, status = excluded.status, updated_at = CURRENT_TIMESTAMP");
        } else {
            $db->exec("CREATE TABLE IF NOT EXISTS product_brands (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(150) NOT NULL,
                slug VARCHAR(150) NOT NULL UNIQUE,
                description TEXT NULL,
                logo_url VARCHAR(255) NULL,
                status ENUM('active','inactive') NOT NULL DEFAULT 'active',
                tier VARCHAR(50) NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");

            $stmt = $db->prepare("INSERT INTO product_brands (name, slug, description, logo_url, tier, status) VALUES (?, ?, ?, ?, ?, ?)
                                  ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), logo_url = IF(VALUES(logo_url) != '', VALUES(logo_url), logo_url), tier = VALUES(tier), status = VALUES(status)");
        }
        $stmt->execute([$name, $slug, $desc, $logo, $tier, $status]);
        $newId = (int)$db->lastInsertId();

        echo json_encode([
            'success' => true,
            'message' => "Brand '{$name}' saved successfully in database",
            'id' => $newId,
            'logo_url' => $logo
        ]);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/brands.php:create');
    }
    exit;
}

// ── 2. Update Brand ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'update') {
    dt_api_require_admin('change product brands');
    $id = (int)($_POST['id'] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Brand id is required']);
        exit;
    }
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'Brand changes require a live database connection.']);
        exit;
    }

    $name = trim((string)($_POST['name'] ?? ''));
    $slug = trim((string)($_POST['slug'] ?? ''));
    $desc = trim((string)($_POST['description'] ?? ''));
    $tier = trim((string)($_POST['tier'] ?? ''));
    $status = trim((string)($_POST['status'] ?? ''));
    if ($status !== '' && !in_array($status, ['active', 'inactive'], true)) {
        $status = 'active';
    }

    // Handle logo file or logo_url
    $uploadResult = handle_brand_logo_upload($slug ?: ('brand_' . $id));
    if (!empty($uploadResult['error'])) {
        http_response_code((int)($uploadResult['status'] ?? 400));
        echo json_encode(['success' => false, 'message' => $uploadResult['error']]);
        exit;
    }
    $logoUrlInput = trim((string)($_POST['logo_url'] ?? ''));
    $safeLogoUrl = dt_validate_brand_logo_url($logoUrlInput);
    if ($safeLogoUrl === null) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid logo_url scheme. Only / relative paths or http/https URLs are permitted.']);
        exit;
    }
    $newLogo = $uploadResult['url'] !== '' ? $uploadResult['url'] : $safeLogoUrl;

    try {
        $brandFields = [];
        $brandParams = [];
        if ($name !== '')   { $brandFields[] = "`name` = ?"; $brandParams[] = $name; }
        if ($slug !== '')   { $brandFields[] = "`slug` = ?"; $brandParams[] = $slug; }
        if ($desc !== '')   { $brandFields[] = "`description` = ?"; $brandParams[] = $desc; }
        if ($tier !== '')   { $brandFields[] = "`tier` = ?"; $brandParams[] = $tier; }
        if ($status !== '') { $brandFields[] = "`status` = ?"; $brandParams[] = $status; }
        if ($newLogo !== '') { $brandFields[] = "`logo_url` = ?"; $brandParams[] = $newLogo; }

        if (!empty($brandFields)) {
            $brandParams[] = $id;
            $stmt = $db->prepare("UPDATE product_brands SET " . implode(', ', $brandFields) . " WHERE id = ?");
            $stmt->execute($brandParams);
        }

        echo json_encode([
            'success' => true,
            'message' => 'Brand updated successfully',
            'id' => $id,
            'logo_url' => $newLogo
        ]);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/brands.php:update');
    }
    exit;
}

// ── 3. Standalone Logo Upload ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'upload_logo') {
    dt_api_require_admin('change product brands');
    $brandId = (int)($_POST['id'] ?? 0);
    $slugPrefix = trim((string)($_POST['slug'] ?? 'brand'));
    $uploadResult = handle_brand_logo_upload($slugPrefix);
    if (!empty($uploadResult['error'])) {
        http_response_code((int)($uploadResult['status'] ?? 400));
        echo json_encode(['success' => false, 'message' => $uploadResult['error']]);
        exit;
    }
    $logoUrl = $uploadResult['url'];

    if ($logoUrl === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'No valid image file uploaded']);
        exit;
    }

    if ($brandId > 0 && $db !== null && !Database::isMockMode()) {
        try {
            $stmt = $db->prepare("UPDATE product_brands SET logo_url = ? WHERE id = ?");
            $stmt->execute([$logoUrl, $brandId]);
        } catch (\Throwable $e) {
            dt_api_error_response($e, 500, 'api/brands.php:upload_logo');
        }
    }

    echo json_encode([
        'success' => true,
        'message' => 'Brand logo uploaded successfully',
        'logo_url' => $logoUrl
    ]);
    exit;
}

// ── 4B. Bulk Delete Brands ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'bulk_delete') {
    dt_api_require_admin('change product brands');
    $rawIds = $brandData['ids'] ?? [];
    if (is_string($rawIds)) {
        $rawIds = explode(',', $rawIds);
    }
    $ids = array_values(array_unique(array_filter(array_map('intval', is_array($rawIds) ? $rawIds : []), static fn(int $v): bool => $v > 0)));
    if (empty($ids)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Select at least one valid brand ID.']);
        exit;
    }
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'Brand changes require a live database connection.']);
        exit;
    }
    try {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $db->prepare("DELETE FROM product_brands WHERE id IN ({$ph})");
        $stmt->execute($ids);
        $affected = $stmt->rowCount();
        echo json_encode([
            'success' => $affected > 0,
            'affected_count' => $affected,
            'message' => $affected > 0 ? "Deleted {$affected} brand(s)." : 'No matching brands found to delete.',
        ]);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/brands.php:bulk_delete');
    }
    exit;
}

// ── 4. Delete Brand ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'delete') {
    dt_api_require_admin('change product brands');
    $id = (int)($_POST['id'] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Brand id is required']);
        exit;
    }
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'Brand changes require a live database connection.']);
        exit;
    }

    try {
        $stmt = $db->prepare("DELETE FROM product_brands WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(['success' => true, 'message' => 'Brand deleted successfully', 'id' => $id]);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/brands.php:delete');
    }
    exit;
}

// ── 5. List Brands (Public Read Path) ──
header('Content-Type: application/json; charset=utf-8');
if ($db === null || Database::isMockMode()) {
    echo json_encode(['success' => true, 'count' => 0, 'data' => [], 'note' => 'database_unavailable']);
    exit;
}

try {
    $rows = Database::query("SELECT id, name, slug, description, logo_url, status, tier, created_at, updated_at FROM product_brands ORDER BY id ASC");
    echo json_encode(['success' => true, 'count' => count($rows), 'data' => $rows]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/brands.php:list');
}