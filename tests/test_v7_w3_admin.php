<?php
declare(strict_types=1);

/**
 * tests/test_v7_w3_admin.php
 * Wave 3 V7 Master Audit Regression Suite:
 * - DT-083: Inventory inward/reconciliation variant, depot, reason & idempotency provenance
 * - DT-105: Notification retry eligibility, deduplication, attempt cap & opt-out checks
 * - DT-106: Notification provider config readiness honesty (unconfigured 422 vs DB-ready)
 * - DT-107: Scoped notification mark_read / bell feed isolation (zero global cross-admin/customer wipe)
 * - DT-109: Integrations GET read-only snapshot vs POST run_diagnostics run_id & elapsed_ms
 * - DT-111: Honest DB optimization metrics (PRAGMA optimize != per-table defragmented)
 * - DT-113: Notification send_test vs dispatch separation + queued_at vs sent_at=NULL lifecycle
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/NotificationManager.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/IntegrationManager.php';
require_once __DIR__ . '/../src/SystemManager.php';
require_once __DIR__ . '/../src/ReportManager.php';

use DTBrand\Database;
use DTBrand\NotificationManager;
use DTBrand\ProductCatalog;
use DTBrand\SystemManager;

$passed = 0;
$failed = 0;

function w3_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        echo "  [PASS] {$label}\n";
        $passed++;
    } else {
        echo "  [FAIL] {$label}\n";
        $failed++;
    }
}

$tmpDb = sys_get_temp_dir() . '/dt_v7_w3_' . getmypid() . '_' . mt_rand(1000, 9999) . '.sqlite';
@unlink($tmpDb);
register_shutdown_function(static function () use ($tmpDb): void {
    @unlink($tmpDb);
});

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec((string)file_get_contents(__DIR__ . '/../cloudflare/schema.sql'));
$pdo->exec("
    CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER DEFAULT NULL,
        customer_id INTEGER DEFAULT NULL,
        type TEXT NOT NULL DEFAULT 'info',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT DEFAULT '',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS notification_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL,
        recipient TEXT NOT NULL,
        recipient_name TEXT NULL,
        template_key TEXT NULL,
        subject TEXT NULL,
        message TEXT NOT NULL,
        order_id INTEGER NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        provider TEXT DEFAULT 'direct',
        provider_msg_id TEXT NULL,
        error_message TEXT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_retry_at TEXT NULL,
        metadata_json TEXT NULL,
        queued_at TEXT NULL,
        sent_at TEXT NULL,
        delivered_at TEXT NULL
    );
    CREATE TABLE IF NOT EXISTS notification_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_key TEXT UNIQUE NOT NULL,
        channel TEXT NOT NULL,
        display_name TEXT NOT NULL,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        config_json TEXT NOT NULL DEFAULT '{}',
        status TEXT DEFAULT 'unconfigured',
        last_health_check TEXT NULL,
        last_error TEXT NULL,
        latency_ms INTEGER DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    DROP TABLE IF EXISTS integrations;
    CREATE TABLE integrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT DEFAULT '',
        status TEXT DEFAULT 'inactive',
        is_enabled INTEGER DEFAULT 0,
        config_json TEXT DEFAULT '{}',
        webhook_url TEXT DEFAULT '',
        webhook_status TEXT DEFAULT 'unconfigured',
        last_request_at TEXT NULL,
        last_request_status TEXT NULL,
        last_error_at TEXT NULL,
        last_error_message TEXT NULL,
        last_ping_latency_ms INTEGER DEFAULT 0,
        health_score INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS integration_diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        integration_slug TEXT NOT NULL,
        check_name TEXT NOT NULL,
        status TEXT NOT NULL,
        details TEXT DEFAULT '',
        checked_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS integration_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        integration_slug TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT NOT NULL,
        http_status INTEGER DEFAULT 200,
        latency_ms INTEGER DEFAULT 0,
        endpoint TEXT NULL,
        payload_summary TEXT NULL,
        response_summary TEXT NULL,
        ip_address TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'W3 Super Admin', 'super@dtbrand.in', '9999999701', 'h', 'super_admin', 'active'),
        (2, 'W3 Ops Admin', 'ops@dtbrand.in', '9999999702', 'h', 'admin', 'active');

    INSERT OR IGNORE INTO products (id, sku, title, slug, category_id, category_name, mrp, retail_price, wholesale_price, reseller_price, primary_image, stock_qty, selling_type, status, version) VALUES
        (301, 'W3-SP-301', 'Kanjivaram Inward Silk', 'w3-sp-301', 1, 'Kanjivaram Silk', 5500, 3800, 2200, 2900, '/uploads/w3-301.webp', 10, 'single_piece', 'in_stock', 1);

    INSERT OR IGNORE INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, mcq_ratio, status, version) VALUES
        (401, 301, 'Gold', 'Free Size', 'W3-SP-301-GLD', 10, 1, 'active', 1);

    INSERT OR IGNORE INTO wa_conversations (phone, contact_name, opt_in_status) VALUES
        ('+919800001111', 'OptOut Buyer', 'opted_out'),
        ('+919800002222', 'Active Buyer', 'opted_in');

    INSERT INTO notification_providers (provider_key, channel, display_name, is_enabled, config_json, status) VALUES
        ('whatsapp_cloud', 'whatsapp', 'Meta WhatsApp Cloud API', 1, '{\"access_token\":\"w3_live_test_token\",\"phone_number_id\":\"1099\"}', 'configured'),
        ('smtp_mailer', 'email', 'SMTP Mailer', 1, '{}', 'unconfigured');

    INSERT INTO notification_logs (id, channel, recipient, recipient_name, template_key, message, status, provider, retry_count) VALUES
        (501, 'whatsapp', '+919800002222', 'Active Buyer', 'dt_order', 'Order ok', 'failed', 'whatsapp_cloud', 0),
        (502, 'whatsapp', '+919800002222', 'Active Buyer', 'dt_order', 'Already delivered', 'delivered', 'whatsapp_cloud', 0),
        (503, 'whatsapp', '+919800001111', 'OptOut Buyer', 'dt_order', 'Promo msg', 'failed', 'whatsapp_cloud', 0),
        (504, 'whatsapp', '+919800002222', 'Active Buyer', 'dt_order', 'Exhausted retries', 'failed', 'whatsapp_cloud', 5),
        (505, 'email', 'buyer@dtbrand.in', 'Buyer', 'dt_email', 'SMTP missing', 'failed', 'smtp_mailer', 0);

    INSERT INTO notifications (id, user_id, customer_id, type, title, message, is_read) VALUES
        (601, 1, NULL, 'info', 'Admin 1 Alert', 'Only for admin 1', 0),
        (602, 2, NULL, 'info', 'Admin 2 Alert', 'Only for admin 2', 0),
        (603, NULL, 99, 'order', 'Customer 99 Alert', 'Only for customer 99', 0),
        (604, NULL, NULL, 'system', 'Staff Broadcast', 'All active admins', 0);

    INSERT OR IGNORE INTO integrations (slug, name, category, is_enabled, webhook_url, config_json, health_score) VALUES
        ('razorpay', 'Razorpay', 'payments', 1, 'https://dtbrand.in/api/webhook.php', '{}', 50);
");
$pdo = null;

function invoke_w3_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);

    $script = <<<PHP
<?php
\$_SERVER['REQUEST_METHOD'] = {$methodVar};
\$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
\$_SERVER['HTTP_HOST'] = 'localhost';
\$_SERVER['DOCUMENT_ROOT'] = '{$root}';
foreach ({$headersVar} as \$hk => \$hv) {
    \$_SERVER[\$hk] = \$hv;
}
\$_GET = {$getVar};
\$_POST = {$postVar};
\$_REQUEST = array_merge(\$_GET, \$_POST);
require_once '{$root}/config/session.php';
if (session_status() === PHP_SESSION_NONE) @session_start();
\$_SESSION = {$sessionVar};
require_once '{$root}/src/Database.php';
\$db = new PDO('sqlite:' . {$sqliteVar});
\$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\$db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
\\DTBrand\\Database::setPdo(\$db, false);
register_shutdown_function(function () {
    \$body = ob_get_clean();
    \$st = http_response_code();
    echo '__W3_SPLIT__' . json_encode(['status' => (\$st && \$st > 0) ? (int)\$st : 200, 'body' => \$body]);
});
ob_start();
require '{$target}';
PHP;

    $proc = proc_open('php', [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($proc)) {
        return ['status' => 0, 'body' => '', 'json' => null];
    }
    fwrite($pipes[0], $script);
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);
    $parts = explode('__W3_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

echo "Running V7 Wave 3 Admin Controls, Notifications, Reports & DB Optimization Suite...\n";

$superSess = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'name' => 'W3 Super Admin', 'email' => 'super@dtbrand.in', 'role' => 'super_admin'],
    'csrf_token' => 'w3_sup_csrf',
];
$superHdr = ['HTTP_X_CSRF_TOKEN' => 'w3_sup_csrf'];
$admin2Sess = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 2, 'name' => 'W3 Ops Admin', 'email' => 'ops@dtbrand.in', 'role' => 'admin'],
    'csrf_token' => 'w3_adm2_csrf',
];
$admin2Hdr = ['HTTP_X_CSRF_TOKEN' => 'w3_adm2_csrf'];

// 1. DT-113: send_test vs dispatch separation + queued_at populated, sent_at=NULL, opt-out check
$pdoChk = new PDO('sqlite:' . $tmpDb);
$pdoChk->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdoChk->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);

$sendTestRes = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => [
        'action' => 'send_test',
        'channel' => 'whatsapp',
        'recipient' => '+919800002222',
        'template_key' => 'Hello {{customer_name}}',
        'variables' => ['customer_name' => 'Asha'],
    ],
]);
$testLogId = (int)($sendTestRes['json']['log_id'] ?? 0);
$testLogRow = $pdoChk->query("SELECT status, queued_at, sent_at, metadata_json FROM notification_logs WHERE id = {$testLogId}")->fetch();
$testMeta = json_decode((string)($testLogRow['metadata_json'] ?? '{}'), true) ?: [];
$sendOptOut = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => [
        'action' => 'dispatch',
        'channel' => 'whatsapp',
        'recipient' => '+919800001111',
        'template_key' => 'Promo broadcast',
    ],
]);
w3_assert(
    $sendTestRes['status'] === 200
    && ($sendTestRes['json']['mode'] ?? '') === 'test'
    && ($testLogRow['status'] ?? '') === 'queued'
    && !empty($testLogRow['queued_at'])
    && $testLogRow['sent_at'] === null
    && ($testMeta['mode'] ?? '') === 'test'
    && $sendOptOut['status'] === 422,
    'DT-113: Notifications separate test vs dispatch, set queued_at with sent_at=NULL until delivery & block STOP opted-out recipient (422)'
);

// 2. DT-105 & DT-106: Retry eligibility, dedup, attempt cap, opt-out & honest provider check
$retryDelivered = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'retry', 'log_id' => 502],
]);
$retryOptOut = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'retry', 'log_id' => 503],
]);
$retryCapped = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'retry', 'log_id' => 504],
]);
$batchRetry = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'batch_retry', 'log_ids' => [501, 501, 502, 503, 504, 505, 9999]],
]);
w3_assert(
    $retryDelivered['status'] === 409
    && $retryOptOut['status'] === 409
    && $retryCapped['status'] === 409
    && $batchRetry['status'] === 200
    && (int)($batchRetry['json']['recovered_count'] ?? -1) === 1
    && (int)($batchRetry['json']['skipped_count'] ?? -1) === 5,
    'DT-105: retry/batch_retry dedupe IDs, block delivered/opted_out/max_retries (409) & report exact recovered=1, skipped=5'
);

$pingUnconf = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'test_provider', 'provider_key' => 'smtp_mailer'],
]);
$pingOk = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'test_provider', 'provider_key' => 'whatsapp_cloud'],
]);
w3_assert(
    $pingUnconf['status'] === 422
    && $pingUnconf['json']['credentials_configured'] === false
    && $pingOk['status'] === 200
    && ($pingOk['json']['status'] ?? '') === 'configured'
    && ($pingOk['json']['external_probe'] ?? true) === false,
    'DT-106: test_provider separates DB readiness from credential check (422 unconfigured; 200 configured, external_probe=false)'
);

// 3. DT-107: Scoped notification mark_read & feed isolation (no global wipe)
$markNoMode = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'mark_read'],
]);
$markOtherAdmin = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'mark_read', 'id' => 602],
]);
$markCustomer = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'mark_read', 'id' => 603],
]);
$markOwnAll = invoke_w3_api('api/notifications.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'mark_read', 'mode' => 'all_own'],
]);
$n601Read = (int)$pdoChk->query('SELECT is_read FROM notifications WHERE id = 601')->fetchColumn();
$n602Read = (int)$pdoChk->query('SELECT is_read FROM notifications WHERE id = 602')->fetchColumn();
$n603Read = (int)$pdoChk->query('SELECT is_read FROM notifications WHERE id = 603')->fetchColumn();
$n604Read = (int)$pdoChk->query('SELECT is_read FROM notifications WHERE id = 604')->fetchColumn();
$feedAdmin2 = invoke_w3_api('api/notifications.php', $tmpDb, ['session' => $admin2Sess]);
w3_assert(
    $markNoMode['status'] === 400
    && $markOtherAdmin['status'] === 403
    && $markCustomer['status'] === 403
    && $markOwnAll['status'] === 200
    && (int)($markOwnAll['json']['affected_count'] ?? -1) === 2
    && $n601Read === 1 && $n604Read === 1 && $n602Read === 0 && $n603Read === 0
    && (int)($feedAdmin2['json']['unread_count'] ?? -1) === 1,
    'DT-107: mark_read enforces account ownership (403 cross-account), requires mode=all_own (400), and leaves Admin 2 & Customer 99 alerts untouched'
);

// 4. DT-109: Integrations read-only snapshot vs POST run_diagnostics
$diagGet = invoke_w3_api('api/integrations.php', $tmpDb, [
    'session' => $superSess,
    'get' => ['action' => 'diagnostics', 'slug' => 'razorpay'],
]);
$diagRowCountBefore = (int)$pdoChk->query('SELECT COUNT(*) FROM integration_diagnostics')->fetchColumn();
$diagPost = invoke_w3_api('api/integrations.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'run_diagnostics', 'slug' => 'razorpay'],
]);
$diagRowCountAfter = (int)$pdoChk->query('SELECT COUNT(*) FROM integration_diagnostics')->fetchColumn();
w3_assert(
    $diagGet['status'] === 200
    && !empty($diagGet['json']['read_only'])
    && $diagRowCountBefore === 0
    && !empty($diagPost['json']['run_id'])
    && isset($diagPost['json']['elapsed_ms'])
    && $diagRowCountAfter === 4,
    'DT-109: Integrations diagnostics GET is strictly read-only while POST run_diagnostics logs run_id & persists 4 check rows'
);

// 5. DT-111: Honest DB Optimization Metrics
$dbOptEndpoint = invoke_w3_api('api/db_optimize.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
]);
$sysOptLimited = invoke_w3_api('api/system.php', $tmpDb, [
    'method' => 'POST',
    'session' => $admin2Sess,
    'headers' => $admin2Hdr,
    'post' => ['action' => 'db_optimize'],
]);
$sysOptSuper = invoke_w3_api('api/system.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => ['action' => 'db_optimize'],
]);
w3_assert(
    $dbOptEndpoint['status'] === 200
    && ($dbOptEndpoint['json']['operation'] ?? '') === 'sqlite_pragma_optimize'
    && (int)($dbOptEndpoint['json']['optimized_count'] ?? -1) === 0
    && (int)($dbOptEndpoint['json']['skipped_count'] ?? 0) > 0
    && $sysOptLimited['status'] === 403
    && $sysOptSuper['status'] === 200
    && ($sysOptSuper['json']['operation'] ?? '') === 'sqlite_pragma_optimize',
    'DT-111: api/db_optimize.php & api/system.php?action=db_optimize enforce permissions and report honest PRAGMA metrics without inflating optimized count'
);

// 6. DT-083: Inward Stock Consignment Provenance & Idempotency
$inwBadReason = invoke_w3_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => [
        'action' => 'adjust_stock',
        'id' => 301,
        'variant_id' => 401,
        'adjustment' => 5,
        'movement_type' => 'inward',
        'depot' => 'SURAT-RING-ROAD',
        'reason' => '',
    ],
]);
$inwFirst = invoke_w3_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => [
        'action' => 'adjust_stock',
        'id' => 301,
        'variant_id' => 401,
        'adjustment' => 8,
        'movement_type' => 'inward',
        'depot' => 'SURAT-RING-ROAD',
        'reason' => 'Challan #884 from Loom 4',
        'idempotency_key' => 'W3-INW-884-KEY',
    ],
]);
$inwReplay = invoke_w3_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $superHdr,
    'post' => [
        'action' => 'adjust_stock',
        'id' => 301,
        'variant_id' => 401,
        'adjustment' => 8,
        'movement_type' => 'inward',
        'depot' => 'SURAT-RING-ROAD',
        'reason' => 'Challan #884 from Loom 4',
        'idempotency_key' => 'W3-INW-884-KEY',
    ],
]);
$finalStock301 = (int)$pdoChk->query('SELECT stock_qty FROM products WHERE id = 301')->fetchColumn();
$lastInwReason = (string)$pdoChk->query("SELECT reason FROM inventory_ledger WHERE product_id = 301 AND reference_id = 'idem:W3-INW-884-KEY' LIMIT 1")->fetchColumn();
w3_assert(
    $inwBadReason['status'] === 400
    && $inwFirst['status'] === 200
    && $inwReplay['status'] === 200
    && !empty($inwReplay['json']['idempotent_replay'])
    && $finalStock301 === 18
    && str_contains($lastInwReason, 'SURAT-RING-ROAD'),
    'DT-083: Stock inward enforces reason/depot provenance (400), appends depot tag, and idempotently replays duplicate submission (stock 10->18)'
);

echo "\nV7 Wave 3 Admin Controls Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);
