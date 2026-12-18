<?php
declare(strict_types=1);

/**
 * api/developer.php — Developer & API Administration Suite REST API
 * DT Brand's & Jai Hanuman Tex
 *
 * Section 37: Developer / API Admin Endpoint
 * Actions: telemetry, api_list, api_ping, curl_snippet, webhooks, webhook_retry,
 * hmac_test, queue, queue_run, queue_retry, routes, migrations, diagnostics,
 * api_keys, api_key_create, api_key_revoke.
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
$adminActor = dt_api_require_permission('system', 'view_logs', 'access developer console', false);

require_once __DIR__ . '/../src/DeveloperManager.php';
require_once __DIR__ . '/../src/AuditManager.php';

use DTBrand\DeveloperManager;
use DTBrand\AuditManager;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$rawInput = file_get_contents('php://input');
$jsonBody = is_string($rawInput) && $rawInput !== '' ? (json_decode($rawInput, true) ?: []) : [];
$postData = !empty($jsonBody) ? $jsonBody : $_POST;
$action = (string)($postData['action'] ?? ($_GET['action'] ?? 'telemetry'));

// Enforce POST + CSRF check for state-mutating actions
$mutatingActions = ['webhook_retry', 'queue_run', 'queue_retry', 'api_key_create', 'api_key_revoke'];
if (in_array($action, $mutatingActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['status' => 'error', 'success' => false, 'message' => 'Method Not Allowed: POST required.'], JSON_UNESCAPED_SLASHES);
        exit;
    }
    dt_api_require_csrf(null, $postData);
}

$pdo = \DTBrand\Database::getConnection();
$dbActions = ['webhooks', 'webhook_retry', 'queue', 'queue_run', 'queue_retry', 'api_keys', 'api_key_create', 'api_key_revoke'];
if (in_array($action, $dbActions, true) && ($pdo === null || \DTBrand\Database::isMockMode())) {
    http_response_code(503);
    echo json_encode([
        'status' => 'error',
        'success' => false,
        'source_state' => 'UNAVAILABLE',
        'message' => 'Developer database is unavailable.'
    ], JSON_UNESCAPED_SLASHES);
    exit;
}

$devManager = DeveloperManager::getInstance();

try {
    switch ($action) {
        case 'telemetry':
            $registry = $devManager->getApiRegistry();
            $health = $devManager->getApiHealth();
            $queueStats = $devManager->getQueueStats();
            $webhooks = $devManager->getWebhookEvents();
            $routes = $devManager->getRouteMap();

            echo json_encode([
                'status' => 'success',
                'action' => 'telemetry',
                'data' => [
                    'total_apis' => count($registry),
                    'health_score' => $health['health_score'],
                    'avg_latency_ms' => $health['avg_latency_ms'],
                    'uptime_percent' => $health['uptime_percent'],
                    'total_webhooks' => count($webhooks),
                    'queue_pending' => $queueStats['pending'] ?? 0,
                    'queue_completed' => $queueStats['completed'] ?? 0,
                    'queue_failed' => $queueStats['failed'] ?? 0,
                    'total_routes' => count($routes),
                    'php_version' => PHP_VERSION,
                    'timestamp' => date('Y-m-d H:i:s')
                ]
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'api_list':
            $registry = $devManager->getApiRegistry();
            echo json_encode([
                'status' => 'success',
                'action' => 'api_list',
                'count' => count($registry),
                'apis' => array_values($registry)
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'api_ping':
            $endpoint = (string)($postData['endpoint'] ?? $_GET['endpoint'] ?? '/api/health.php');
            $pingMethod = (string)($postData['method'] ?? $_GET['method'] ?? 'GET');
            $result = $devManager->pingEndpoint($endpoint, strtoupper($pingMethod));

            echo json_encode([
                'status' => 'success',
                'action' => 'api_ping',
                'ping' => $result
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'curl_snippet':
            $endpointKey = (string)($_GET['endpoint'] ?? '/api/health.php');
            $snippet = $devManager->generateCurlSnippet($endpointKey);

            echo json_encode([
                'status' => 'success',
                'endpoint' => $endpointKey,
                'curl' => $snippet
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'health':
            $health = $devManager->getApiHealth();
            echo json_encode([
                'status' => 'success',
                'action' => 'health',
                'data' => $health
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'webhooks':
            $filter = [
                'status' => $_GET['status'] ?? 'all',
                'gateway' => $_GET['gateway'] ?? 'all',
                'direction' => $_GET['direction'] ?? 'all'
            ];
            $events = $devManager->getWebhookEvents($filter);

            echo json_encode([
                'status' => 'success',
                'action' => 'webhooks',
                'count' => count($events),
                'events' => $events
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'webhook_retry':
            $eventId = (string)($postData['event_id'] ?? '');
            if ($eventId === '') {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => 'Missing event_id parameter.'], JSON_UNESCAPED_SLASHES);
                exit;
            }

            $res = $devManager->retryWebhook($eventId);
            if (empty($res['success'])) {
                http_response_code(($res['status'] ?? '') === 'not_found' ? 404 : 503);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => $res['error'] ?? 'Webhook retry failed.', 'data' => $res], JSON_UNESCAPED_SLASHES);
                exit;
            }
            AuditManager::logQuick('developer', 'webhook_retry', ['event_id' => $eventId, 'status' => 'pending']);

            echo json_encode([
                'status' => 'success',
                'success' => true,
                'message' => "Webhook {$eventId} queued for redelivery.",
                'data' => $res
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'hmac_test':
            $gateway = (string)($postData['gateway'] ?? 'razorpay');
            $payload = (string)($postData['payload'] ?? '{}');
            $secret = (string)($postData['secret'] ?? '');
            if ($secret === '') {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => 'HMAC test secret is required.'], JSON_UNESCAPED_SLASHES);
                exit;
            }

            $hmac = $devManager->testHmacSignature($gateway, $payload, $secret);
            echo json_encode([
                'status' => 'success',
                'data' => $hmac
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'queue':
            $queueStatus = (string)($_GET['status'] ?? 'all');
            $limit = (int)($_GET['limit'] ?? 50);
            $stats = $devManager->getQueueStats();
            $jobs = $devManager->getQueueJobs($queueStatus, $limit);

            echo json_encode([
                'status' => 'success',
                'action' => 'queue',
                'stats' => $stats,
                'jobs' => $jobs
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'queue_run':
            $jobId = (string)($postData['job_id'] ?? '');
            if ($jobId !== '') {
                $res = $devManager->runQueueJob($jobId);
                if (empty($res['success'])) {
                    http_response_code(($res['status'] ?? '') === 'not_found' ? 404 : 503);
                    echo json_encode(['status' => 'error', 'success' => false, 'message' => $res['error'] ?? 'Queue job execution failed.', 'result' => $res], JSON_UNESCAPED_SLASHES);
                    exit;
                }
                AuditManager::logQuick('developer', 'queue_job_run', ['job_id' => $jobId]);
                $msg = "Queue job {$jobId} processed successfully.";
            } else {
                $res = $devManager->runAllPendingJobs();
                if (empty($res['success'])) {
                    http_response_code(503);
                    echo json_encode(['status' => 'error', 'success' => false, 'message' => $res['error'] ?? 'Queue batch run failed.', 'result' => $res], JSON_UNESCAPED_SLASHES);
                    exit;
                }
                AuditManager::logQuick('developer', 'queue_run_all', ['processed' => $res['processed_count']]);
                $msg = "Processed {$res['processed_count']} pending queue job(s).";
            }

            echo json_encode([
                'status' => 'success',
                'success' => true,
                'message' => $msg,
                'result' => $res
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'queue_retry':
            $jobId = (string)($postData['job_id'] ?? '');
            if ($jobId === '') {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => 'Missing job_id parameter.'], JSON_UNESCAPED_SLASHES);
                exit;
            }

            $res = $devManager->retryQueueJob($jobId);
            if (empty($res['success'])) {
                http_response_code(($res['status'] ?? '') === 'not_found' ? 404 : 503);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => $res['error'] ?? 'Queue retry failed.', 'result' => $res], JSON_UNESCAPED_SLASHES);
                exit;
            }
            AuditManager::logQuick('developer', 'queue_job_retry', ['job_id' => $jobId]);

            echo json_encode([
                'status' => 'success',
                'success' => true,
                'message' => "Job {$jobId} marked for immediate retry.",
                'result' => $res
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'routes':
            $routes = $devManager->getRouteMap();
            echo json_encode([
                'status' => 'success',
                'action' => 'routes',
                'total_routes' => count($routes),
                'routes' => $routes
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'migrations':
            $status = $devManager->getMigrationStatus();
            $migrationsList = $devManager->getMigrations();
            echo json_encode([
                'status' => 'success',
                'action' => 'migrations',
                'data' => [
                    'summary' => $status,
                    'migrations' => $migrationsList
                ]
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'diagnostics':
            $diag = $devManager->getDiagnostics();
            echo json_encode([
                'status' => 'success',
                'action' => 'diagnostics',
                'diagnostics' => $diag
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'api_keys':
            $keys = $devManager->getApiKeys();
            echo json_encode([
                'status' => 'success',
                'action' => 'api_keys',
                'keys' => $keys
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'api_key_create':
            dt_api_require_permission('system', 'manage_settings', 'create developer API keys', false);
            $name = trim((string)($postData['name'] ?? 'Production API Key'));
            $role = (string)($postData['role'] ?? 'read_only');
            $scopes = isset($postData['scopes']) ? (array)$postData['scopes'] : ['catalog:read'];
            $rateLimit = (int)($postData['rate_limit'] ?? 120);

            $newKey = $devManager->createApiKey($name, $role, $scopes, $rateLimit, (int)$adminActor['id']);
            if (empty($newKey['success'])) {
                http_response_code(503);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => $newKey['error'] ?? 'API key creation failed.'], JSON_UNESCAPED_SLASHES);
                exit;
            }
            AuditManager::logQuick('developer', 'api_key_created', ['key_prefix' => $newKey['key_record']['key_prefix']]);

            echo json_encode([
                'status' => 'success',
                'success' => true,
                'message' => 'API Key created successfully.',
                'data' => $newKey
            ], JSON_UNESCAPED_SLASHES);
            break;

        case 'api_key_revoke':
            $keyId = (int)($postData['id'] ?? 0);
            if ($keyId <= 0) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => 'Missing or invalid key ID.'], JSON_UNESCAPED_SLASHES);
                exit;
            }

            $revoked = $devManager->revokeApiKey($keyId);
            if (!$revoked) {
                http_response_code(404);
                echo json_encode(['status' => 'error', 'success' => false, 'message' => 'API Key not found or could not be revoked.'], JSON_UNESCAPED_SLASHES);
                exit;
            }
            AuditManager::logQuick('developer', 'api_key_revoked', ['key_id' => $keyId]);

            echo json_encode([
                'status' => 'success',
                'success' => true,
                'message' => "API Key ID {$keyId} revoked successfully."
            ], JSON_UNESCAPED_SLASHES);
            break;

        default:
            http_response_code(400);
            echo json_encode([
                'status' => 'error',
                'message' => "Unknown action: '{$action}'."
            ], JSON_UNESCAPED_SLASHES);
            break;
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'developer_api');
}
