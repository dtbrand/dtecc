<?php
/**
 * DT Brand's & Jai Hanuman Tex — Section 32: Integrations REST API
 * Secure management endpoint for third-party integrations, health checks,
 * safe diagnostics, and connection testing.
 *
 * Mandate: NEVER expose API secrets, passwords, tokens, or private keys.
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
$adminActor = dt_api_require_admin('manage integrations', false);

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/IntegrationManager.php';

use DTBrand\Database;
use DT\Services\IntegrationManager;

$pdo = Database::getConnection();
$manager = IntegrationManager::getInstance($pdo);

// Request Parsing
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    if (!empty($rawInput)) {
        $jsonData = json_decode($rawInput, true);
        if (is_array($jsonData)) {
            $_POST = array_merge($_POST, $jsonData);
        }
    }
}

$action = strtolower(trim((string)($_POST['action'] ?? ($_GET['action'] ?? 'stats'))));

if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Integration database is unavailable.']);
    exit;
}

$writeActions = ['toggle', 'save_config', 'test_connection', 'run_diagnostics'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'error' => 'method_not_allowed', 'message' => 'POST + CSRF required for integration mutations and diagnostics runs.']);
        exit;
    }
    dt_api_require_csrf(null, $_POST);
    dt_api_require_permission('integrations', 'manage_integrations', 'modify integration credentials or run diagnostics', false);
} else {
    dt_api_require_permission('integrations', 'view', 'view integrations and logs', false);
}

try {
    switch ($action) {
        case 'stats':
            $stats = $manager->getStats();
            echo json_encode(['success' => true, 'stats' => $stats]);
            break;

        case 'list':
            $category = $_GET['category'] ?? ($_POST['category'] ?? 'all');
            $items = $manager->getAll($category);
            echo json_encode(['success' => true, 'count' => count($items), 'integrations' => $items]);
            break;

        case 'detail':
            $slug = $_GET['slug'] ?? ($_POST['slug'] ?? '');
            if (empty($slug)) {
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            $item = $manager->getBySlug($slug);
            if (!$item) {
                echo json_encode(['success' => false, 'message' => 'Integration not found']);
                break;
            }
            echo json_encode(['success' => true, 'integration' => $item]);
            break;

        case 'test_connection':
            $slug = $_POST['slug'] ?? ($_GET['slug'] ?? '');
            if (empty($slug)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            $res = $manager->testConnection($slug);
            if (empty($res['success']) && !empty($res['http_status'])) {
                http_response_code((int)$res['http_status']);
            }
            echo json_encode($res);
            break;

        case 'diagnostics':
            $slug = trim((string)($_GET['slug'] ?? ($_POST['slug'] ?? '')));
            if (empty($slug)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            $diag = $manager->getDiagnosticsSnapshot($slug);
            if (empty($diag['success']) && ($diag['message'] ?? '') === 'Integration not found') {
                http_response_code(404);
            }
            echo json_encode($diag);
            break;

        case 'run_diagnostics':
            $slug = trim((string)($_POST['slug'] ?? ''));
            if (empty($slug)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            $diag = $manager->runDiagnostics($slug);
            if (empty($diag['success']) && ($diag['message'] ?? '') === 'Integration not found') {
                http_response_code(404);
            }
            echo json_encode($diag);
            break;

        case 'toggle':
            $slug = $_POST['slug'] ?? '';
            $enabled = isset($_POST['is_enabled']) ? (bool)$_POST['is_enabled'] : true;
            if (empty($slug)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            $ok = $manager->toggleStatus($slug, $enabled);
            if (!$ok) {
                http_response_code(404);
            }
            echo json_encode([
                'success' => $ok,
                'slug' => $slug,
                'is_enabled' => $enabled ? 1 : 0,
                'message' => $ok ? "Integration status successfully updated to " . ($enabled ? 'active' : 'inactive') : "Failed to update status"
            ]);
            break;

        case 'save_config':
            $slug = trim((string)($_POST['slug'] ?? ''));
            $config = $_POST['config'] ?? null;
            if (empty($slug)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Missing integration slug']);
                break;
            }
            if ($config === null) {
                $extraFlat = array_diff_key($_POST, array_flip(['action', 'slug', 'integration_key', 'csrf_token', '_csrf']));
                if (!empty($extraFlat)) {
                    $config = $extraFlat;
                } else {
                    $config = [];
                }
            } elseif (!is_array($config)) {
                $config = json_decode((string)$config, true);
            }
            if (!is_array($config)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Configuration payload must be an object.']);
                break;
            }
            $saved = $manager->saveConfig($slug, $config);
            if (!$saved) {
                $errMsg = $manager->getLastError() ?: 'Failed to save configuration.';
                http_response_code(str_contains(strtolower($errMsg), 'not found') ? 404 : 400);
            }
            echo json_encode([
                'success' => $saved,
                'slug' => $slug,
                'message' => $saved ? "Configuration for {$slug} saved securely." : ($manager->getLastError() ?: "Failed to save configuration.")
            ]);
            break;

        case 'logs':
            $slug = $_GET['slug'] ?? null;
            $status = $_GET['status'] ?? null;
            $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 50;
            $logs = $manager->getLogs($slug, $status, $limit);
            echo json_encode(['success' => true, 'count' => count($logs), 'logs' => $logs]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Unknown action: ' . htmlspecialchars($action)]);
            break;
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'integrations_api');
}
