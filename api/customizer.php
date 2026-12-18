<?php
declare(strict_types=1);

/**
 * api/customizer.php — Theme Customizer, Version Rollback, User Dashboard & Asset Scanner API
 * DT Brand's & Jai Hanuman Tex (U7 / CUSTOM-01 & PERF-01)
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/ThemeCustomizer.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\ThemeCustomizer;

Auth::initSession();

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$raw = file_get_contents('php://input');
$jsonBody = json_decode((string)$raw, true);
$data = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'active_theme'))));

$customizer = ThemeCustomizer::getInstance();

if ($action === 'active_theme') {
    $isAdmin = dt_api_is_admin();
    $previewToken = isset($_GET['preview_token']) ? (string)$_GET['preview_token'] : (isset($data['preview_token']) ? (string)$data['preview_token'] : null);
    echo json_encode([
        'success' => true,
        'theme' => $customizer->getActiveTheme($previewToken, $isAdmin),
    ]);
    exit;
}

$adminActor = dt_api_require_admin('manage Storefront & Admin Customizer', false);
$adminId = (int)$adminActor['id'];
$adminRole = (string)$adminActor['role'];

$writeActions = ['save_draft', 'issue_preview', 'publish', 'rollback', 'import_bundle', 'save_dashboard_config'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for customizer writes.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
}

$custPerm = [
    'list'                  => ['customizer', 'view'],
    'export_bundle'         => ['customizer', 'view'],
    'dashboard_config'      => ['customizer', 'view'],
    'asset_scan'            => ['customizer', 'view'],
    'save_draft'            => ['customizer', 'edit'],
    'issue_preview'         => ['customizer', 'edit'],
    'import_bundle'         => ['customizer', 'edit'],
    'save_dashboard_config' => ['customizer', 'edit'],
    'publish'               => ['customizer', 'publish'],
    'rollback'              => ['customizer', 'publish'],
];
if (isset($custPerm[$action])) {
    dt_api_require_permission($custPerm[$action][0], $custPerm[$action][1], 'perform customizer action: ' . $action, false);
}

$pdo = Database::getConnection();
if (($pdo === null || Database::isMockMode()) && $action !== 'asset_scan') {
    http_response_code(503);
    echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Customizer database unavailable.']);
    exit;
}

switch ($action) {
    case 'list':
        if (!$customizer->hasThemeStorage()) {
            http_response_code(503);
            echo json_encode([
                'success' => false,
                'source_state' => 'UNAVAILABLE',
                'message' => 'theme_versions table unavailable in database.',
            ]);
            exit;
        }
        $activeTheme = $customizer->getActiveTheme(null, true);
        $versions = $customizer->listVersions();
        echo json_encode([
            'success' => true,
            'source_state' => !empty($versions) ? 'REAL_DATA' : 'EMPTY',
            'active_theme' => $activeTheme,
            'versions' => $versions,
            'dashboard_config' => $customizer->getDashboardConfig($adminId, $adminRole),
        ]);
        break;

    case 'save_draft':
        $res = $customizer->saveDraft($data, $adminId, isset($data['expected_updated_at']) ? (string)$data['expected_updated_at'] : null);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'issue_preview':
        $res = $customizer->issuePreviewToken((int)($data['id'] ?? 0));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'publish':
        $res = $customizer->publishVersion((int)($data['id'] ?? 0), $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'rollback':
        $res = $customizer->rollbackVersion((int)($data['id'] ?? 0), $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'export_bundle':
        $res = $customizer->exportBundle((int)($data['id'] ?? ($_GET['id'] ?? 0)));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'import_bundle':
        $bundle = is_array($data['bundle'] ?? null) ? $data['bundle'] : (is_string($data['bundle_json'] ?? null) ? (json_decode($data['bundle_json'], true) ?: []) : []);
        $dryRun = !array_key_exists('dry_run', $data) || !empty($data['dry_run']);
        $res = $customizer->importBundle($bundle, $adminId, $dryRun);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'dashboard_config':
        echo json_encode(['success' => true] + $customizer->getDashboardConfig($adminId, $adminRole));
        break;

    case 'save_dashboard_config':
        $res = $customizer->saveDashboardConfig(
            $adminId,
            $adminRole,
            is_array($data['layout'] ?? null) ? $data['layout'] : [],
            is_array($data['saved_views'] ?? null) ? $data['saved_views'] : []
        );
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'asset_scan':
        echo json_encode($customizer->scanAssetsHealth());
        break;

    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unknown customizer action.']);
}
