<?php
/**
 * api/mobile_config.php — Public published mobile config + admin draft/publish endpoint.
 * Matches Cloudflare Worker cloudflare/lib/mobile-handlers.js contract.
 */

require_once __DIR__ . '/cors.php';
cors_json();
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$rawInput = file_get_contents('php://input');
$body = is_string($rawInput) ? (json_decode($rawInput, true) ?: $_POST) : $_POST;
$pdo = Database::getConnection();

if ($method === 'GET') {
    $includeDraft = (string)($_GET['include_draft'] ?? '') === '1';
    if ($includeDraft) {
        dt_api_require_admin();
    }
    $status = $includeDraft ? 'draft' : 'published';

    if ($pdo !== null && !Database::isMockMode()) {
        try {
            $st = $pdo->prepare(
                'SELECT * FROM mobile_config WHERE platform = ? AND config_status = ? LIMIT 1'
            );
            $st->execute(['all', $status]);
            $row = $st->fetch(\PDO::FETCH_ASSOC);
            if (!$row && $status === 'draft') {
                $st->execute(['all', 'published']);
                $row = $st->fetch(\PDO::FETCH_ASSOC);
            }
            if ($row) {
                $flags = json_decode((string)($row['feature_flags_json'] ?? '{}'), true);
                echo json_encode([
                    'success' => true,
                    'config' => [
                        'min_version' => (string)($row['min_version'] ?? '1.0.0'),
                        'recommended_version' => (string)($row['recommended_version'] ?? '1.0.0'),
                        'maintenance_mode' => ((int)($row['maintenance_mode'] ?? 0)) === 1,
                        'maintenance_message' => (string)($row['maintenance_message'] ?? ''),
                        'primary_color' => (string)($row['primary_color'] ?? '#8A681F'),
                        'accent_color' => (string)($row['accent_color'] ?? '#D4AF37'),
                        'feature_flags' => is_array($flags) ? $flags : [],
                        'config_status' => (string)($row['config_status'] ?? 'published'),
                        'published_at' => $row['published_at'] ?? null,
                    ],
                ]);
                exit;
            }
        } catch (\Throwable $e) {
            // Fall through to safe defaults if table is not yet migrated
        }
    }

    echo json_encode([
        'success' => true,
        'config' => [
            'min_version' => '1.0.0',
            'recommended_version' => '1.0.0',
            'maintenance_mode' => false,
            'maintenance_message' => '',
            'primary_color' => '#8A681F',
            'accent_color' => '#D4AF37',
            'feature_flags' => [
                'image_search' => false,
                'ai_help' => true,
                'cod_enabled' => true,
                'b2b_portals' => true,
            ],
            'config_status' => 'default',
        ],
    ]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method not allowed.']);
    exit;
}

$admin = dt_api_require_admin();
dt_api_require_csrf(null, $body);

if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'db_unavailable', 'message' => 'Database unavailable.']);
    exit;
}

$action = strtolower((string)($body['action'] ?? $_GET['action'] ?? 'publish'));
$targetStatus = $action === 'save_draft' ? 'draft' : 'published';
$minVer = substr(trim((string)($body['min_version'] ?? '1.0.0')), 0, 32);
$recVer = substr(trim((string)($body['recommended_version'] ?? '1.0.0')), 0, 32);
$maintMode = (!empty($body['maintenance_mode']) && $body['maintenance_mode'] !== '0') ? 1 : 0;
$maintMsg = substr(trim((string)($body['maintenance_message'] ?? '')), 0, 1000);
$primary = preg_match('/^#[0-9A-Fa-f]{6}$/', (string)($body['primary_color'] ?? ''))
    ? strtoupper((string)$body['primary_color'])
    : '#8A681F';
$accent = preg_match('/^#[0-9A-Fa-f]{6}$/', (string)($body['accent_color'] ?? ''))
    ? strtoupper((string)$body['accent_color'])
    : '#D4AF37';
$flagsJson = json_encode(is_array($body['feature_flags'] ?? null) ? $body['feature_flags'] : []);

try {
    $st = $pdo->prepare(
        "INSERT INTO mobile_config (platform, config_status, min_version, recommended_version, maintenance_mode, maintenance_message, primary_color, accent_color, feature_flags_json, updated_by, published_at)
         VALUES ('all', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           min_version = VALUES(min_version),
           recommended_version = VALUES(recommended_version),
           maintenance_mode = VALUES(maintenance_mode),
           maintenance_message = VALUES(maintenance_message),
           primary_color = VALUES(primary_color),
           accent_color = VALUES(accent_color),
           feature_flags_json = VALUES(feature_flags_json),
           updated_by = VALUES(updated_by),
           published_at = VALUES(published_at)"
    );
    $st->execute([
        $targetStatus,
        $minVer,
        $recVer,
        $maintMode,
        $maintMsg,
        $primary,
        $accent,
        $flagsJson,
        (int)($admin['id'] ?? 0) ?: null,
        $targetStatus === 'published' ? date('Y-m-d H:i:s') : null,
    ]);
    echo json_encode([
        'success' => true,
        'config_status' => $targetStatus,
        'message' => $targetStatus === 'published' ? 'Mobile configuration published.' : 'Draft saved.',
    ]);
} catch (\Throwable $e) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'error' => 'migration_required',
        'message' => 'mobile_config table is not yet migrated. Apply 2026_12_25_000001_mobile_commerce_schema.sql.',
    ]);
}
