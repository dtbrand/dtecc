<?php
/**
 * api/settings.php — Store Settings Key-Value API
 * DT Brand's & Jai Hanuman Tex
 *
 * Backs admin/settings/. The four settings pages rendered hardcoded inputs
 * (two of them readonly, the rest with no inputs at all) and Save buttons
 * that only raised toasts. The `settings` key-value table ships with the
 * 2026_08_30 migration — this endpoint makes it usable.
 *
 * Reads are admin-gated (settings can contain operational secrets like
 * dispatch phone numbers). Writes are super_admin-gated, mirroring
 * api/users.php.
 *
 * Actions (POST): save (key_value JSON)   Action (GET): list
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;

dt_api_require_admin('read or change store settings');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$sessionRole = strtolower((string)($_SESSION['admin_user']['role'] ?? ''));

function dt_settings_allowed_keys(): array
{
    return [
        'site_name', 'store_title', 'store_tagline', 'store_name',
        'support_phone', 'support_email', 'whatsapp_number', 'whatsapp_display', 'contact_whatsapp_hotline',
        'company_legal_name', 'company_gstin', 'gstin', 'gstin_number', 'company_pan',
        'company_address', 'company_state', 'company_pincode',
        'warehouse_address', 'warehouse_city', 'warehouse_state', 'warehouse_pincode', 'surat_hub_address',
        'order_prefix', 'currency', 'currency_symbol', 'timezone',
        'free_shipping_threshold', 'flat_shipping_retail', 'flat_shipping_trade', 'default_courier',
        'tax_rate', 'gst_enabled', 'gst_rate_apparel', 'gst_threshold_amount', 'gst_rate_above_threshold',
        'maintenance_mode', 'upi_vpa',
        'ai_provider', 'ai_model', 'ai_enabled', 'help_widget_enabled', 'auto_audit_enabled'
    ];
}

function dt_settings_is_secret_key(string $key): bool
{
    return (bool)preg_match('/(secret|password|passphrase|private_key|api_secret|webhook_secret|access_token|smtp_pass|salt|encryption_key)/i', $key);
}

function dt_settings_mask_value(string $key, $value)
{
    if (!dt_settings_is_secret_key($key)) {
        return $value;
    }
    $str = (string)$value;
    if ($str === '') {
        return '';
    }
    return strlen($str) > 4 ? '••••' . substr($str, -4) : '••••';
}

function dt_settings_is_masked_sentinel($value): bool
{
    return is_string($value) && strpos(trim($value), '••••') === 0;
}

if ($method === 'POST' && $sessionRole !== 'super_admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Only a Super Admin may change store settings.']);
    exit;
}

$pdo = Database::getConnection();

// In-memory fallback only if database is explicitly in mock mode
$mockDefaults = [
    'site_name' => "DT Brand's (Jai Hanuman Tex)",
    'store_title' => "DT Brand's (Jai Hanuman Tex)",
    'store_tagline' => 'Premium Ethnic Wear, Reseller & Wholesale Hub',
    'support_phone' => '917046363528',
    'support_email' => '',
    'whatsapp_number' => '+91 70463 63528',
    'company_legal_name' => "Jai Hanuman Tex (DT Brand's)",
    'company_gstin' => '24AAACV1234F1Z5',
    'company_address' => 'Ring Road Textile Market, Surat, Gujarat - 395002',
    'company_state' => 'Gujarat',
    'company_pincode' => '395002',
    'order_prefix' => 'DT-ORD-',
    'free_shipping_threshold' => '0',
    'flat_shipping_retail' => '150',
    'flat_shipping_trade' => '250',
    'default_courier' => 'Delhivery Express'
];

function dt_settings_normalize_kv(array $payload): array
{
    $aliases = [
        'brand_name' => 'site_name',
        'wa_phone' => 'whatsapp_number',
        'address' => 'warehouse_address',
        'gstin' => 'company_gstin',
    ];
    $allowed = array_flip(dt_settings_allowed_keys());
    $kv = $payload['settings'] ?? null;
    if (!is_array($kv) || empty($kv)) {
        if (isset($payload['key_name'])) {
            $kv = [(string)$payload['key_name'] => $payload['value'] ?? ''];
        } elseif (is_array($payload)) {
            $candidate = [];
            foreach ($payload as $k => $v) {
                if (!in_array($k, ['action', 'csrf_token', 'save_settings', 'settings'], true) && is_string($k) && strlen($k) <= 100) {
                    $candidate[$k] = $v;
                }
            }
            if (!empty($candidate)) {
                $kv = $candidate;
            }
        }
    }
    if (!is_array($kv) || empty($kv)) {
        return ['error' => 'No settings supplied. Send settings: { key: value, … }.', 'status' => 400, 'data' => []];
    }
    $clean = [];
    $rejected = [];
    foreach ($kv as $rawK => $v) {
        $key = trim((string)$rawK);
        if (isset($aliases[$key])) {
            $key = $aliases[$key];
        }
        if ($key === '' || strlen($key) > 100 || !isset($allowed[$key])) {
            $rejected[] = (string)$rawK;
            continue;
        }
        $clean[$key] = $v;
    }
    if (!empty($rejected)) {
        return ['error' => 'Rejected unknown or unallowlisted setting key(s): ' . implode(', ', $rejected), 'status' => 400, 'data' => []];
    }
    if (empty($clean)) {
        return ['error' => 'No valid settings supplied.', 'status' => 400, 'data' => []];
    }
    return ['error' => null, 'status' => 200, 'data' => $clean];
}

if ($pdo === null) {
    if (!Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'Store settings require an active database connection.']);
        exit;
    }
    if ($method === 'POST') {
        $payload = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
        $norm = dt_settings_normalize_kv(is_array($payload) ? $payload : []);
        if ($norm['error'] !== null) {
            http_response_code((int)$norm['status']);
            echo json_encode(['success' => false, 'message' => $norm['error']]);
            exit;
        }
        $saved = count($norm['data']);
        echo json_encode(['success' => true, 'saved' => $saved, 'mock' => true, 'message' => $saved . ' setting(s) saved successfully.']);
        exit;
    }

    $singleKey = trim((string)($_GET['key'] ?? ''));
    if ($singleKey !== '') {
        echo json_encode(['success' => true, 'key' => $singleKey, 'value' => dt_settings_mask_value($singleKey, $mockDefaults[$singleKey] ?? null), 'mock' => true]);
        exit;
    }

    echo json_encode(['success' => true, 'count' => count($mockDefaults), 'settings' => $mockDefaults, 'mock' => true]);
    exit;
}

if (Database::isMockMode()) {
    if ($method === 'POST') {
        $payload = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
        $norm = dt_settings_normalize_kv(is_array($payload) ? $payload : []);
        if ($norm['error'] !== null) {
            http_response_code((int)$norm['status']);
            echo json_encode(['success' => false, 'message' => $norm['error']]);
            exit;
        }
        $saved = count($norm['data']);
        echo json_encode(['success' => true, 'saved' => $saved, 'mock' => true, 'message' => $saved . ' setting(s) saved successfully.']);
        exit;
    }

    $singleKey = trim((string)($_GET['key'] ?? ''));
    if ($singleKey !== '') {
        echo json_encode(['success' => true, 'key' => $singleKey, 'value' => dt_settings_mask_value($singleKey, $mockDefaults[$singleKey] ?? null), 'mock' => true]);
        exit;
    }

    echo json_encode(['success' => true, 'count' => count($mockDefaults), 'settings' => $mockDefaults, 'mock' => true]);
    exit;
}

// Self-heal for installs predating the 2026_08_30 migration (driver-aware).
$driver = '';
try {
    $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
} catch (\Throwable $ignore) {}

try {
    if ($driver === 'sqlite') {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `settings` (
            `id` INTEGER PRIMARY KEY AUTOINCREMENT,
            `key_name` TEXT NOT NULL UNIQUE,
            `value` TEXT NULL,
            `updated_at` TEXT DEFAULT CURRENT_TIMESTAMP
        )");
    } else {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `settings` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `key_name` VARCHAR(100) NOT NULL UNIQUE,
            `value` TEXT NULL,
            `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    }
} catch (\Throwable $e) {
}

if ($method === 'POST') {
    $payload = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
    $norm = dt_settings_normalize_kv(is_array($payload) ? $payload : []);
    if ($norm['error'] !== null) {
        http_response_code((int)$norm['status']);
        echo json_encode(['success' => false, 'message' => $norm['error']]);
        exit;
    }
    $kv = $norm['data'];

    try {
        $now = date('Y-m-d H:i:s');
        if ($driver === 'sqlite') {
            $stmt = $pdo->prepare(
                'INSERT INTO settings (key_name, `value`, updated_at) VALUES (?, ?, ?)
                 ON CONFLICT(key_name) DO UPDATE SET `value` = excluded.`value`, updated_at = excluded.updated_at'
            );
        } else {
            $stmt = $pdo->prepare(
                'INSERT INTO settings (key_name, `value`, updated_at) VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)'
            );
        }
        $saved = 0;
        $updatedKeys = [];
        foreach ($kv as $key => $v) {
            if (dt_settings_is_secret_key($key) && dt_settings_is_masked_sentinel($v)) {
                continue;
            }
            $stmt->execute([$key, is_scalar($v) ? (string)$v : json_encode($v, JSON_UNESCAPED_UNICODE), $now]);
            $saved++;
            $updatedKeys[] = $key;
        }

        // Trace audit log
        if (file_exists(__DIR__ . '/../src/AuditManager.php')) {
            require_once __DIR__ . '/../src/AuditManager.php';
            try {
                \DTBrand\AuditManager::getInstance()->log('settings', 'update', 'settings', 'store', null, [
                    'keys' => $updatedKeys,
                    'admin' => $_SESSION['admin_user']['email'] ?? 'admin'
                ], 'success', "Saved {$saved} store setting(s)");
            } catch (\Throwable $ae) {}
        }

        echo json_encode(['success' => true, 'saved' => $saved, 'message' => $saved . ' setting(s) saved successfully.']);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/settings.php:save');
    }
    exit;
}

if ($method !== 'GET') {
    http_response_code(405);
    header('Allow: GET, POST, OPTIONS');
    echo json_encode(['success' => false, 'message' => 'Method not allowed.']);
    exit;
}

// GET list or single key (secrets masked)
$singleKey = trim((string)($_GET['key'] ?? ''));
if ($singleKey !== '') {
    try {
        $stmt = $pdo->prepare('SELECT `value` FROM settings WHERE key_name = ? LIMIT 1');
        $stmt->execute([$singleKey]);
        $val = $stmt->fetchColumn();
        $outVal = $val !== false ? dt_settings_mask_value($singleKey, $val) : null;
        echo json_encode(['success' => true, 'key' => $singleKey, 'value' => $outVal]);
    } catch (\Throwable $e) {
        dt_api_error_response($e, 500, 'api/settings.php:read');
    }
    exit;
}

try {
    $rows = Database::query('SELECT key_name, `value`, updated_at FROM settings ORDER BY key_name ASC');
    $map = [];
    $maskedRows = [];
    foreach ($rows as $r) {
        $masked = dt_settings_mask_value((string)$r['key_name'], $r['value']);
        $map[$r['key_name']] = $masked;
        $r['value'] = $masked;
        $maskedRows[] = $r;
    }
    echo json_encode(['success' => true, 'count' => count($maskedRows), 'settings' => $map, 'rows' => $maskedRows]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/settings.php:list');
}