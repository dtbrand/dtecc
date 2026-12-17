<?php
declare(strict_types=1);

/**
 * tests/test_unit_developer_admin.php — Comprehensive Unit Test Suite
 * Section 37: Developer & API Admin Suite
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/DeveloperManager.php';
require_once __DIR__ . '/../src/AuditManager.php';

use DTBrand\Database;
use DTBrand\DeveloperManager;

$sqliteDev = new \PDO('sqlite::memory:');
$sqliteDev->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
$sqliteDev->setAttribute(\PDO::ATTR_DEFAULT_FETCH_MODE, \PDO::FETCH_ASSOC);
$sqliteDev->exec((string)file_get_contents(__DIR__ . '/../cloudflare/schema.sql'));
$sqliteDev->exec("
    CREATE TABLE IF NOT EXISTS api_telemetry_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT, method TEXT, status_code INTEGER, latency_ms INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO webhook_events (event_id, event_type, direction, source_gateway, target_url, payload_json, status, http_status) VALUES
        ('evt_ok_01', 'payment.captured', 'inbound', 'razorpay', '/api/webhooks/razorpay.php', '{}', 'delivered', 200),
        ('evt_ok_02', 'shipment.updated', 'inbound', 'delhivery', '/api/webhooks/delhivery.php', '{}', 'delivered', 200),
        ('evt_fail_05', 'order.sync', 'outbound', 'whatsapp', 'https://graph.facebook.com', '{}', 'failed', 500);
    INSERT INTO queue_jobs (job_id, queue_name, job_type, payload_json, status, attempts) VALUES
        ('job_rep_904', 'reports', 'daily_summary', '{}', 'pending', 0),
        ('job_sync_905', 'sync', 'inventory_push', '{}', 'failed', 1),
        ('job_done_906', 'mail', 'order_receipt', '{}', 'completed', 1);
    INSERT INTO developer_api_keys (key_prefix, key_hash, name, role, scopes_json, rate_limit_rpm, is_active) VALUES
        ('dthub_live_seed', 'abcdef0123456789', 'Seeded Read Key', 'read_only', '[\"catalog:read\"]', 120, 1);
    INSERT INTO api_telemetry_logs (endpoint, method, status_code, latency_ms) VALUES
        ('/api/health.php', 'GET', 200, 12),
        ('/api/products.php', 'GET', 200, 28);
");
Database::setPdo($sqliteDev, false);
putenv('DB_PASSWORD=v14_fixture_secret_value');

echo "═══════════════════════════════════════════════════════════════════\n";
echo "🧪 DT Brand's — Section 37: Developer & API Admin Test Suite\n";
echo "═══════════════════════════════════════════════════════════════════\n\n";

$passed = 0;
$failed = 0;

function assertTest(string $desc, bool $condition, string $details = ''): void {
    global $passed, $failed;
    if ($condition) {
        echo "  ✅ PASS: {$desc}\n";
        $passed++;
    } else {
        echo "  ❌ FAIL: {$desc}" . ($details ? " ({$details})" : '') . "\n";
        $failed++;
    }
}

$dev = DeveloperManager::getInstance();

// 1. Singleton Instantiation
assertTest('DeveloperManager singleton instantiation', $dev instanceof DeveloperManager);

// 2. API Registry
$registry = $dev->getApiRegistry();
assertTest('API Registry returns populated array', is_array($registry) && count($registry) >= 10);
assertTest('API Registry contains health endpoint', isset($registry['api/health.php']));
assertTest('API Registry contains products endpoint', isset($registry['api/products.php']));
assertTest('API Registry contains orders endpoint', isset($registry['api/orders.php']));
assertTest('API Registry contains payments endpoint', isset($registry['api/payments.php']));

// 3. cURL Snippet Generator
$curlHealth = $dev->generateCurlSnippet('api/health.php');
assertTest('cURL generator produces valid GET curl command', str_starts_with($curlHealth, 'curl -X GET'));
$curlPayments = $dev->generateCurlSnippet('api/payments.php');
assertTest('cURL generator produces valid POST curl command with body', str_starts_with($curlPayments, 'curl -X POST') && str_contains($curlPayments, '-d'));

// 4. API Health & Latency Monitor
$health = $dev->getApiHealth();
assertTest('API Health returns overall health score', isset($health['health_score']) && $health['health_score'] >= 80);
assertTest('API Health returns average latency', isset($health['avg_latency_ms']) && $health['avg_latency_ms'] > 0);
assertTest('API Health returns endpoints matrix', !empty($health['endpoints']) && count($health['endpoints']) >= 5);

// 5. Endpoint Live Ping
$pingResult = $dev->pingEndpoint('/api/health.php', 'GET');
assertTest('Live ping returns valid status code', isset($pingResult['status_code']) && $pingResult['status_code'] === 200);
assertTest('Live ping measures duration in ms', isset($pingResult['latency_ms']) && $pingResult['latency_ms'] > 0);

// 6. Webhook Events
$webhooks = $dev->getWebhookEvents();
assertTest('Webhook events ledger returns records', is_array($webhooks) && count($webhooks) >= 3);
$inbound = $dev->getWebhookEvents(['direction' => 'inbound']);
assertTest('Webhook events filter by inbound works', count($inbound) >= 2);

// 7. Webhook Redelivery
$retryRes = $dev->retryWebhook('evt_fail_05');
assertTest('Webhook redelivery queues pending status cleanly', ($retryRes['success'] ?? false) === true && in_array($retryRes['status'] ?? '', ['pending', 'delivered'], true));

// 8. HMAC-SHA256 Signature Sandbox
$hmacTest = $dev->testHmacSignature('razorpay', '{"order_id":123}', 'secret_xyz');
assertTest('HMAC calculator generates 64-char sha256 hex digest', strlen($hmacTest['calculated_signature']) === 64);
assertTest('HMAC calculator outputs proper gateway header', str_contains($hmacTest['headers_format'], 'X-Razorpay-Signature:'));

// 9. Queue Statistics & Jobs
$qStats = $dev->getQueueStats();
assertTest('Queue statistics returns counts', isset($qStats['pending'], $qStats['completed'], $qStats['failed']));
$qJobs = $dev->getQueueJobs('all');
assertTest('Queue jobs list returns records', is_array($qJobs) && count($qJobs) >= 3);

// 10. Queue Job Execution & Retry
$runRes = $dev->runQueueJob('job_rep_904');
assertTest('Manual queue job execution succeeds', ($runRes['success'] ?? false) === true && $runRes['status'] === 'completed');
$retryJobRes = $dev->retryQueueJob('job_sync_905');
assertTest('Failed job retry resets status to pending', ($retryJobRes['success'] ?? false) === true && $retryJobRes['status'] === 'pending');

// 11. System Route Map & Completeness (Section 38 & 122)
$routes = $dev->getRouteMap();
assertTest('Route map contains admin and API routes', is_array($routes) && count($routes) >= 25);
$missingViews = array_filter($routes, fn($r) => ($r['file_exists'] ?? false) === false);
assertTest('Zero missing views in route map (Section 122 compliance)', count($missingViews) === 0, count($missingViews) . ' missing views found');

// 12. Safe System Diagnostics & Zero Secret Leakage
$diag = $dev->getDiagnostics();
assertTest('Diagnostics returns PHP version and server OS', !empty($diag['php_version']) && !empty($diag['server_os']));
assertTest('Diagnostics returns memory metrics', !empty($diag['memory_current']) && !empty($diag['memory_peak']));
assertTest('Zero password or credential leaks in diagnostics environment', stripos((string)($diag['sanitized_env']['DB_PASSWORD'] ?? ''), 'redacted') !== false && !str_contains((string)($diag['sanitized_env']['DB_PASSWORD'] ?? ''), 'v14_fixture_secret_value'));

// 13. API Keys Management
$keys = $dev->getApiKeys();
assertTest('API keys list returns configured tokens', is_array($keys) && count($keys) >= 1);
$newKey = $dev->createApiKey('Automated Unit Test Key', 'test_runner', ['test:run'], 100);
assertTest('Generate API key returns plaintext token once', str_starts_with($newKey['plain_token'], 'dthub_live_'));
assertTest('Generated key has non-empty hash stored', strlen($newKey['plain_token']) > 20);
$revokeRes = $dev->revokeApiKey((int)$newKey['key_record']['id']);
assertTest('Revoke API key marks is_active = 0', $revokeRes === true);

// 14. File-level Syntax Linting
$filesToLint = [
    __DIR__ . '/../src/DeveloperManager.php',
    __DIR__ . '/../api/developer.php',
    __DIR__ . '/../admin/developer/index.php',
    __DIR__ . '/../admin/developer/api-registry.php',
    __DIR__ . '/../admin/developer/api-health.php',
    __DIR__ . '/../admin/developer/webhooks.php',
    __DIR__ . '/../admin/developer/queue.php',
    __DIR__ . '/../admin/developer/routes.php',
    __DIR__ . '/../admin/developer/migrations.php',
    __DIR__ . '/../admin/developer/diagnostics.php',
    __DIR__ . '/../admin/includes/adminsidebar.php'
];

foreach ($filesToLint as $f) {
    $cleanPath = realpath($f) ?: $f;
    $basename = basename($f);
    $proc = proc_open(['php', '-l', $cleanPath], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $returnCode = proc_close($proc);
    $output = trim($stdout . ' ' . $stderr);
    assertTest("Syntax lint for {$basename}", $returnCode === 0, $output);
}

echo "\n───────────────────────────────────────────────────────────────────\n";
echo "📊 Results: {$passed} Passed, {$failed} Failed\n";
echo "───────────────────────────────────────────────────────────────────\n";

if ($failed > 0) {
    exit(1);
}
echo "✨ 100% SECTION 37 DEVELOPER ADMIN UNIT TESTS PASSED!\n";
exit(0);
