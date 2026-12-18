<?php
declare(strict_types=1);

/**
 * tests/test_unit_p1_zero_fake_admin.php
 * Slice P1-3 Verification Suite (isolated pdo_sqlite + subprocess API checks + static invariants)
 * Covers: DT-038, DT-039, DT-040, DT-041, DT-042, DT-044, DT-046, DT-049, DT-053, DT-063, DT-064, DT-065, DT-070
 */

$passed = 0;
$failed = 0;

function p13_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}\n";
    }
}

$root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
$tmpDb = tempnam(sys_get_temp_dir(), 'dt_p13_db_') . '.sqlite';
if (file_exists($tmpDb)) {
    @unlink($tmpDb);
}

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec("
    CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        name TEXT NULL,
        slug TEXT NOT NULL UNIQUE,
        sku TEXT NOT NULL UNIQUE,
        category_id INTEGER DEFAULT 1,
        category TEXT DEFAULT 'Silk Sarees',
        mrp REAL DEFAULT 5000,
        retail_price REAL DEFAULT 4000,
        customer_price REAL DEFAULT 4000,
        wholesale_price REAL DEFAULT 2500,
        reseller_price REAL DEFAULT 3200,
        cost_price REAL DEFAULT 1800,
        stock_qty INTEGER DEFAULT 25,
        stock_quantity INTEGER DEFAULT 25,
        status TEXT DEFAULT 'in_stock'
    );
    CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT DEFAULT '',
        type TEXT DEFAULT 'retail',
        status TEXT DEFAULT 'active',
        city TEXT DEFAULT 'Surat',
        state TEXT DEFAULT 'Gujarat',
        credit_limit REAL DEFAULT 0,
        lifetime_spend REAL DEFAULT 0,
        total_orders INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        customer_id INTEGER DEFAULT 0,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_email TEXT DEFAULT '',
        shipping_address TEXT DEFAULT '',
        city TEXT DEFAULT '',
        state TEXT DEFAULT '',
        pincode TEXT DEFAULT '',
        channel TEXT DEFAULT 'retail',
        subtotal REAL NOT NULL DEFAULT 0,
        discount REAL DEFAULT 0,
        gst_amount REAL DEFAULT 0,
        shipping_fee REAL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        payment_method TEXT DEFAULT 'upi',
        payment_status TEXT DEFAULT 'pending',
        fulfillment_status TEXT DEFAULT 'processing',
        order_status TEXT DEFAULT 'processing',
        tracking_number TEXT DEFAULT '',
        tracking_awb TEXT DEFAULT '',
        courier_partner TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        product_title TEXT DEFAULT '',
        sku TEXT DEFAULT '',
        unit_price REAL DEFAULT 0,
        quantity INTEGER DEFAULT 1,
        total_price REAL DEFAULT 0
    );
    CREATE TABLE order_returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NULL,
        order_number TEXT DEFAULT '',
        refund_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'requested',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE order_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        notes TEXT DEFAULT '',
        updated_by TEXT DEFAULT 'system',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        customer_id INTEGER NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT DEFAULT '',
        customer_phone TEXT DEFAULT '',
        city TEXT DEFAULT '',
        rating INTEGER NOT NULL DEFAULT 5,
        review_title TEXT DEFAULT '',
        review_text TEXT DEFAULT '',
        images_json TEXT DEFAULT '[]',
        verified_buyer INTEGER DEFAULT 0,
        status TEXT DEFAULT 'pending',
        store_reply TEXT NULL,
        store_replied_at TEXT NULL,
        store_replied_by TEXT NULL,
        moderated_by TEXT NULL,
        moderated_at TEXT NULL,
        moderation_notes TEXT NULL,
        flag_reason TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE review_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        performed_by TEXT DEFAULT 'admin',
        ip_address TEXT DEFAULT '',
        user_agent TEXT DEFAULT '',
        details TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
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
    CREATE TABLE integration_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        integration_slug TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT DEFAULT 'success',
        http_status INTEGER DEFAULT 200,
        latency_ms INTEGER DEFAULT 0,
        endpoint TEXT NULL,
        payload_summary TEXT NULL,
        response_summary TEXT NULL,
        ip_address TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE integration_diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        integration_slug TEXT NOT NULL,
        check_name TEXT NOT NULL,
        status TEXT NOT NULL,
        details TEXT DEFAULT '',
        checked_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        template_key TEXT NOT NULL UNIQUE,
        channel TEXT DEFAULT 'whatsapp',
        title TEXT NOT NULL,
        subject TEXT NULL,
        category TEXT DEFAULT 'Transactional',
        content TEXT NOT NULL,
        variables_json TEXT DEFAULT '[]',
        is_active INTEGER DEFAULT 1,
        status TEXT DEFAULT 'active',
        meta_template_id TEXT NULL,
        dlt_template_id TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT DEFAULT 'whatsapp',
        recipient TEXT NOT NULL,
        recipient_name TEXT DEFAULT '',
        template_key TEXT NULL,
        subject TEXT NULL,
        message TEXT NOT NULL,
        order_id INTEGER NULL,
        status TEXT DEFAULT 'queued',
        provider TEXT DEFAULT '',
        provider_msg_id TEXT NULL,
        error_message TEXT NULL,
        retry_count INTEGER DEFAULT 0,
        last_retry_at TEXT NULL,
        metadata_json TEXT DEFAULT '{}',
        sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
        delivered_at TEXT NULL
    );
    CREATE TABLE notifications_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT DEFAULT 'whatsapp',
        recipient TEXT NOT NULL,
        template_key TEXT NULL,
        subject TEXT NULL,
        content TEXT NOT NULL,
        provider TEXT DEFAULT '',
        status TEXT DEFAULT 'queued',
        sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_key TEXT NOT NULL UNIQUE,
        channel TEXT NOT NULL,
        display_name TEXT NOT NULL,
        is_enabled INTEGER DEFAULT 1,
        config_json TEXT DEFAULT '{}',
        status TEXT DEFAULT 'unconfigured',
        last_health_check TEXT NULL,
        last_error TEXT NULL,
        latency_ms INTEGER DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NULL,
        customer_id INTEGER NULL,
        type TEXT DEFAULT 'info',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT DEFAULT '',
        is_read INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE shipping_zones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        zone_code TEXT DEFAULT 'zone_a',
        zone_name TEXT DEFAULT 'Zone A',
        name TEXT DEFAULT 'Zone A',
        state_names TEXT DEFAULT '',
        states TEXT DEFAULT '',
        city_names TEXT DEFAULT '',
        pincode_prefixes TEXT DEFAULT '',
        base_rate REAL DEFAULT 50,
        per_unit_rate REAL DEFAULT 25,
        free_threshold REAL DEFAULT 999,
        free_above REAL DEFAULT 999,
        sla TEXT DEFAULT '2-4 Days',
        is_active INTEGER DEFAULT 1
    );
    CREATE TABLE developer_api_keys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'read_only',
        scopes_json TEXT NULL,
        rate_limit_rpm INTEGER NOT NULL DEFAULT 120,
        last_used_at TEXT NULL,
        expires_at TEXT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE webhook_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE,
        event_type TEXT NOT NULL,
        direction TEXT NOT NULL DEFAULT 'inbound',
        source_gateway TEXT NOT NULL DEFAULT 'system',
        target_url TEXT NULL,
        payload_json TEXT NULL,
        headers_json TEXT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        http_status INTEGER NULL,
        response_body TEXT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        next_retry_at TEXT NULL,
        signature TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE queue_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT NOT NULL UNIQUE,
        queue_name TEXT NOT NULL DEFAULT 'default',
        job_type TEXT NOT NULL,
        payload_json TEXT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        reserved_at TEXT NULL,
        completed_at TEXT NULL,
        error_message TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE api_telemetry_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        endpoint TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'GET',
        status_code INTEGER NOT NULL DEFAULT 200,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        ip_address TEXT NULL,
        user_agent TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NULL,
        action TEXT NULL,
        entity_type TEXT NULL,
        entity_id TEXT NULL,
        old_value TEXT NULL,
        new_value TEXT NULL,
        status TEXT NULL,
        description TEXT NULL,
        admin_id INTEGER NULL,
        ip_address TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE whatsapp_campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        segment TEXT DEFAULT 'all',
        message TEXT NOT NULL,
        recipients_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'queued',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT DEFAULT '',
        password_hash TEXT DEFAULT '',
        role TEXT DEFAULT 'super_admin',
        status TEXT DEFAULT 'active'
    );
    INSERT INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'DT Super Admin', 'admin@dtbrand.in', '9999999999', 'h', 'super_admin', 'active'),
        (2, 'Staff Admin', 'staff@dtbrand.in', '9999999998', 'h', 'admin', 'active');
");
$pdo = null;

function invoke_p13_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    global $root;
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);
    $mockMode = !empty($opts['mock_mode']) ? 'true' : 'false';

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
\$_SESSION = {$sessionVar};

require_once '{$root}/config/session.php';
dt_session_start();

require_once '{$root}/src/Database.php';
\$sqlite = new PDO('sqlite:' . {$sqliteVar});
\$sqlite->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\\DTBrand\\Database::setPdo(\$sqlite, {$mockMode});

register_shutdown_function(function() {
    \$body = ob_get_clean();
    \$status = http_response_code();
    echo '__P13_SPLIT__' . json_encode([
        'status' => (\$status !== false && \$status > 0) ? (int)\$status : 200,
        'body' => \$body,
    ]);
});
ob_start();
require '{$target}';
PHP;

    $tmpScript = tempnam(sys_get_temp_dir(), 'dt_p13_run_') . '.php';
    file_put_contents($tmpScript, $script);
    $out = shell_exec('php ' . escapeshellarg($tmpScript) . ' 2>&1');
    @unlink($tmpScript);

    $parts = explode('__P13_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return [
            'status' => (int)($meta['status'] ?? 200),
            'body' => $body,
            'json' => json_decode($body, true),
            'raw' => $out,
        ];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null, 'raw' => $out];
}

$adminSession = [
    'admin_logged_in' => true,
    'admin_id' => 1,
    'admin_user' => ['id' => 1, 'name' => 'Super Admin', 'email' => 'admin@dtbrands.in', 'role' => 'super_admin'],
    'csrf_token' => 'p13_csrf_secret_9876',
];
$csrfHeader = ['HTTP_X_CSRF_TOKEN' => 'p13_csrf_secret_9876'];

echo "1. Testing ReportManager (DT-038), IntegrationManager (DT-039) & SystemManager...\n";
require_once $root . '/src/Database.php';
require_once $root . '/src/ReportManager.php';
require_once $root . '/src/IntegrationManager.php';
require_once $root . '/src/ReviewManager.php';
require_once $root . '/src/NotificationManager.php';
require_once $root . '/src/DeveloperManager.php';
require_once $root . '/src/SystemManager.php';

$testPdo = new PDO('sqlite:' . $tmpDb);
$testPdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

// Offline / MockMode assertions
\DTBrand\Database::setPdo($testPdo, true);

$repOffline = \DTBrand\ReportManager::getSummaryKpis('all');
$repSalesOffline = \DTBrand\ReportManager::getSalesReport('all');
p13_assert(
    (float)($repOffline['gross_revenue'] ?? -1) === 0.0
    && (int)($repOffline['total_orders'] ?? -1) === 0
    && (float)($repOffline['gst_collected'] ?? -1) === 0.0
    && count($repSalesOffline['trend'] ?? ['x']) === 0,
    'ReportManager offline returns zero revenue, orders, GST, and empty trend (no 1485200/342 mock)'
);

$intOffline = \DT\Services\IntegrationManager::getInstance($testPdo);
$intStatsOffline = $intOffline->getStats();
p13_assert(
    count($intOffline->getAll()) === 0
    && ($intStatsOffline['source_state'] ?? '') === 'UNAVAILABLE'
    && (int)($intStatsOffline['total_integrations'] ?? -1) === 0,
    'IntegrationManager offline returns [] and UNAVAILABLE stats'
);

\DTBrand\ReviewManager::initMockDataIfNeeded();
\DTBrand\ReviewManager::resetMockData();
p13_assert(
    count(\DTBrand\ReviewManager::getReviews()) === 0
    && (int)(\DTBrand\ReviewManager::getReviewStats()['total'] ?? -1) === 0
    && \DTBrand\ReviewManager::getReviewById(1) === null
    && \DTBrand\ReviewManager::moderateReview(1, 'approved') === false,
    'ReviewManager offline/mock returns zero reviews, null by ID, zero stats, and false on moderate'
);

\DTBrand\NotificationManager::initMockDataIfNeeded();
\DTBrand\NotificationManager::resetMockData();
$notifStatsOff = \DTBrand\NotificationManager::getNotificationStats();
p13_assert(
    count(\DTBrand\NotificationManager::getTemplates()) === 0
    && count(\DTBrand\NotificationManager::getLogs()) === 0
    && count(\DTBrand\NotificationManager::getProviders()) === 0
    && ($notifStatsOff['source_state'] ?? '') === 'UNAVAILABLE'
    && (int)($notifStatsOff['dispatched_today'] ?? -1) === 0
    && (float)($notifStatsOff['delivery_rate'] ?? -1) === 0.0,
    'NotificationManager offline returns empty arrays and zero stats (no Priya Sharma / 38 / 99.8 mock)'
);

\DTBrand\DeveloperManager::resetInstance();
$devOffline = \DTBrand\DeveloperManager::getInstance($testPdo);
$diagOff = $devOffline->getDiagnostics();
$pingOff = $devOffline->pingEndpoint('/api/health.php');
$qStatsOff = $devOffline->getQueueStats();
p13_assert(
    count($devOffline->getWebhookEvents()) === 0
    && count($devOffline->getQueueJobs()) === 0
    && count($devOffline->getApiKeys()) === 0
    && ($diagOff['database_status'] ?? '') === 'disconnected'
    && (int)($diagOff['database_latency_ms'] ?? -1) === 0
    && ($pingOff['status_code'] ?? 0) === 503
    && (int)($qStatsOff['active_workers'] ?? -1) === 0
    && (int)($qStatsOff['queue_latency_ms'] ?? -1) === 0
    && empty($devOffline->createApiKey('Test', 'read_only', ['catalog:read'])['success']),
    'DeveloperManager offline returns empty lists, disconnected status, 503 health ping, zero workers, and refuses fake API key creation'
);

\DTBrand\SystemManager::resetInstance();
$sysOff = \DTBrand\SystemManager::getInstance($testPdo);
$sysDbOff = $sysOff->getDatabaseStatus();
p13_assert(
    ($sysDbOff['source_state'] ?? '') === 'UNAVAILABLE' && count($sysDbOff['tables'] ?? []) === 0,
    'SystemManager::getDatabaseStatus returns UNAVAILABLE and [] when DB offline (no 342-row mock)'
);

echo "\n2. Testing Live Isolated SQLite Database Flows...\n";
\DTBrand\Database::setPdo($testPdo, false);

// Empty DB assertions first
$repEmpty = \DTBrand\ReportManager::getSummaryKpis('all');
p13_assert((int)($repEmpty['total_orders'] ?? -1) === 0 && (int)($repEmpty['total_products'] ?? -1) === 0, 'ReportManager live empty DB returns zero counts');

// Seed live rows
$testPdo->exec("
    INSERT INTO categories (id, name, slug, status) VALUES (1, 'Banarasi Silk', 'banarasi-silk', 'active');
    INSERT INTO products (id, title, name, slug, sku, category_id, category, retail_price, customer_price, wholesale_price, cost_price, stock_qty)
        VALUES (10, 'Royal Banarasi Zari', 'Royal Banarasi Zari', 'royal-banarasi', 'BNR-10', 1, 'Banarasi Silk', 5000, 5000, 3200, 2000, 20);
    INSERT INTO orders (id, order_number, customer_id, customer_name, customer_phone, subtotal, gst_amount, total_amount, payment_status, order_status, tracking_number, tracking_awb, courier_partner)
        VALUES (100, 'DT-LIVE-100', 1, 'Asha Textiles', '9898012345', 5000, 250, 5250, 'paid', 'shipped', 'AWB-7788', 'AWB-7788', 'Delhivery');
    INSERT INTO order_items (order_id, product_id, product_title, sku, unit_price, quantity, total_price)
        VALUES (100, 10, 'Royal Banarasi Zari', 'BNR-10', 5000, 1, 5000);
    INSERT INTO shipping_zones (id, zone_code, zone_name, name, state_names, states, city_names, pincode_prefixes, base_rate, per_unit_rate, free_threshold, free_above, sla, is_active)
        VALUES (1, 'surat_local', 'Surat Depot Zone', 'Surat Depot Zone', 'Gujarat', 'Gujarat', 'Surat', '39', 45, 15, 2500, 2500, '24 Hours', 1);
    INSERT INTO integrations (slug, name, category, description, status, is_enabled, config_json, webhook_url, webhook_status)
        VALUES ('razorpay', 'Razorpay Payments', 'payment', 'Gateway', 'unconfigured', 0, '{}', '', 'unconfigured');
    INSERT INTO notification_providers (provider_key, channel, display_name, is_enabled, config_json, status)
        VALUES ('whatsapp_cloud', 'whatsapp', 'Meta WhatsApp Cloud API', 1, '{}', 'unconfigured');
    INSERT INTO queue_jobs (job_id, queue_name, job_type, payload_json, status)
        VALUES ('job_live_1', 'default', 'sync_stock', '{}', 'pending');
    INSERT INTO webhook_events (event_id, event_type, direction, source_gateway, status)
        VALUES ('evt_live_1', 'payment.captured', 'inbound', 'razorpay', 'failed');
");

$repLive = \DTBrand\ReportManager::getSummaryKpis('all');
$repSalesLive = \DTBrand\ReportManager::getSalesReport('all');
p13_assert(
    (float)($repLive['gross_revenue'] ?? 0) === 5250.0
    && (int)($repLive['total_orders'] ?? 0) === 1
    && (int)($repSalesLive['channels']['retail']['count'] ?? 0) === 1,
    'ReportManager live DB computes real gross_revenue (5250), total_orders (1), and channel stats'
);

// ReviewManager live flow (DT-046)
$revModMiss = \DTBrand\ReviewManager::moderateReview(99999, 'approved');
$revCreated = \DTBrand\ReviewManager::createReview([
    'product_id' => 10,
    'customer_name' => 'Meera Boutique',
    'rating' => 5,
    'review_title' => 'Pure zari',
    'review_text' => 'Authentic drape and prompt Surat delivery.',
    'status' => 'approved',
    'verified_buyer' => 1,
], false);
$revModOk = \DTBrand\ReviewManager::moderateReview((int)$revCreated['id'], 'approved', 'admin', 'Verified invoice');
$revReplyOk = \DTBrand\ReviewManager::saveStoreReply((int)$revCreated['id'], 'Thank you Meera Boutique!', 'admin');
$revStats = \DTBrand\ReviewManager::getReviewStats();
$revLogs = \DTBrand\ReviewManager::getAuditLogs(10, (int)$revCreated['id']);
$revDelMiss = \DTBrand\ReviewManager::deleteReview(99999);
$revDelOk = \DTBrand\ReviewManager::deleteReview((int)$revCreated['id']);
p13_assert(
    $revModMiss === false
    && ($revCreated['status'] ?? '') === 'pending'
    && (int)($revCreated['verified_buyer'] ?? -1) === 0
    && $revModOk === true
    && $revReplyOk === true
    && (int)($revStats['approved'] ?? 0) === 1
    && count($revLogs) >= 2
    && $revDelMiss === false
    && $revDelOk === true,
    'ReviewManager enforces pending non-admin create, rejects missing moderate/delete, logs audit, and updates stats'
);

// DeveloperManager live flow (DT-049)
\DTBrand\DeveloperManager::resetInstance();
$devLive = \DTBrand\DeveloperManager::getInstance($testPdo);
$diagLive = $devLive->getDiagnostics();
$pingMiss = $devLive->pingEndpoint('/api/does_not_exist_123.php');
$pingOk = $devLive->pingEndpoint('/api/health.php');
$keyRes = $devLive->createApiKey('Live POS', 'integrator', ['orders:read'], 300, 1);
$keysList = $devLive->getApiKeys();
$revokeMiss = $devLive->revokeApiKey(99999);
$revokeOk = $devLive->revokeApiKey((int)($keyRes['key_record']['id'] ?? 0));
p13_assert(
    ($diagLive['database_status'] ?? '') === 'connected'
    && (int)($diagLive['database_latency_ms'] ?? 0) >= 1
    && ($pingMiss['status_code'] ?? 0) === 404
    && ($pingOk['status_code'] ?? 0) === 200
    && !empty($keyRes['success'])
    && count($keysList) === 1
    && !array_key_exists('key_hash', $keysList[0])
    && $revokeMiss === false
    && $revokeOk === true,
    'DeveloperManager measures real pings, omits key_hash from list, and persists/revokes keys cleanly'
);

// SystemManager live SQLite database status
\DTBrand\SystemManager::resetInstance();
$sysLive = \DTBrand\SystemManager::getInstance($testPdo)->getDatabaseStatus();
p13_assert(
    ($sysLive['source_state'] ?? '') === 'REAL_DATA' && (int)($sysLive['table_count'] ?? 0) >= 10,
    'SystemManager::getDatabaseStatus queries real SQLite tables without fallback stub'
);

echo "\n3. Testing HTTP APIs (integrations, notifications, whatsapp, shipping, developer)...\n";

// Integrations API (DT-039)
$rIntFailMock = invoke_p13_api('api/integrations.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'test_connection', 'slug' => 'razorpay'], 'mock_mode' => true]);
$rIntTestUnconf = invoke_p13_api('api/integrations.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'test_connection', 'slug' => 'razorpay']]);
$rIntSave = invoke_p13_api('api/integrations.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'save_config', 'slug' => 'razorpay', 'is_enabled' => 1, 'config' => ['api_key' => 'rzp_test_1234567890', 'api_secret' => 'sec_99887766']]]);
$rIntTestOk = invoke_p13_api('api/integrations.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'test_connection', 'slug' => 'razorpay']]);
$rIntList = invoke_p13_api('api/integrations.php', $tmpDb, ['get' => ['action' => 'list'], 'session' => $adminSession]);
p13_assert(
    $rIntFailMock['status'] === 503
    && $rIntTestUnconf['status'] === 422
    && ($rIntTestUnconf['json']['status'] ?? '') === 'unconfigured'
    && $rIntSave['status'] === 200
    && $rIntTestOk['status'] === 200
    && ($rIntTestOk['json']['status'] ?? '') === 'configured'
    && str_contains((string)($rIntList['json']['integrations'][0]['config']['api_secret'] ?? ''), '••••'),
    'api/integrations.php enforces 503 offline, 422 unconfigured, 200 configured, and masks saved secrets'
);

// Notifications API (DT-040)
$rNotifUnauth = invoke_p13_api('api/notifications.php', $tmpDb, ['get' => ['action' => 'stats']]);
$rNotifNoCsrf = invoke_p13_api('api/notifications.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'post' => ['action' => 'save_template', 'template_key' => 'k1', 'title' => 'T1', 'content' => 'Hi']]);
$rNotifGetMut = invoke_p13_api('api/notifications.php', $tmpDb, ['method' => 'GET', 'session' => $adminSession, 'get' => ['action' => 'save_template']]);
$rNotifMockFeed = invoke_p13_api('api/notifications.php', $tmpDb, ['session' => $adminSession, 'mock_mode' => true]);
$rNotifFeedEmpty = invoke_p13_api('api/notifications.php', $tmpDb, ['session' => $adminSession]);
$rNotifSaveTpl = invoke_p13_api('api/notifications.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'save_template', 'template_key' => 'wa_order_1', 'channel' => 'whatsapp', 'title' => 'Order Notice', 'content' => 'Order {{order_no}} confirmed']]);
$rNotifDispUnconf = invoke_p13_api('api/notifications.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'dispatch', 'channel' => 'whatsapp', 'recipient' => '9898012345', 'template_key' => 'wa_order_1', 'variables' => ['order_no' => 'DT-100']]]);
$rNotifProvUnconf = invoke_p13_api('api/notifications.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'test_provider', 'provider_key' => 'whatsapp_cloud']]);
p13_assert(
    $rNotifUnauth['status'] === 401
    && $rNotifNoCsrf['status'] === 403
    && $rNotifGetMut['status'] === 405
    && $rNotifMockFeed['status'] === 503
    && !str_contains($rNotifMockFeed['body'], 'DT-88921')
    && $rNotifFeedEmpty['status'] === 200
    && count($rNotifFeedEmpty['json']['notifications'] ?? ['x']) === 0
    && $rNotifSaveTpl['status'] === 200
    && $rNotifDispUnconf['status'] === 422
    && ($rNotifDispUnconf['json']['status'] ?? '') === 'unconfigured'
    && $rNotifProvUnconf['status'] === 422
    && ($rNotifProvUnconf['json']['status'] ?? '') === 'unconfigured',
    'api/notifications.php enforces auth/CSRF/POST/503, strips DT-88921 mock, saves SQLite template, and fails honestly when unconfigured'
);

// WhatsApp API (DT-040)
$rWaMock = invoke_p13_api('api/whatsapp.php', $tmpDb, ['get' => ['action' => 'studio'], 'session' => $adminSession, 'mock_mode' => true]);
$rWaTplsEmpty = invoke_p13_api('api/whatsapp.php', $tmpDb, ['get' => ['action' => 'get_templates'], 'session' => $adminSession]);
p13_assert(
    $rWaMock['status'] === 503
    && $rWaTplsEmpty['status'] === 200
    && ($rWaTplsEmpty['json']['count'] ?? 0) === 1
    && !str_contains($rWaTplsEmpty['body'], 'yourdomain.com/shop'),
    'api/whatsapp.php fails closed 503 in mock_mode and returns real DB templates without hardcoded fallback'
);

// Shipping API (DT-042, DT-044, DT-053)
$rShipPin = invoke_p13_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'check_pincode', 'pincode' => '395002']]);
$rShipRateZeroW = invoke_p13_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'calculate_rates', 'zone_code' => 'surat_local', 'weight_kg' => '0']]);
$rShipTrackUnauth = invoke_p13_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'track', 'order_number' => 'DT-LIVE-100']]);
$rShipTrackWrongPhone = invoke_p13_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'track', 'order_number' => 'DT-LIVE-100', 'phone' => '9999999999']]);
$rShipTrackOk = invoke_p13_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'track', 'order_number' => 'DT-LIVE-100', 'phone' => '9898012345']]);
$rShipSaveZone = invoke_p13_api('api/shipping.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSession,
    'headers' => $csrfHeader,
    'post' => ['action' => 'save_zone', 'zone_code' => 'metro_express', 'zone_name' => 'Metro Express', 'pincode_prefixes' => '40,11', 'base_rate' => 60, 'per_unit_rate' => 25, 'free_threshold' => 3000],
]);
p13_assert(
    $rShipPin['status'] === 200
    && str_contains((string)($rShipPin['json']['zone'] ?? ''), 'Surat')
    && $rShipRateZeroW['status'] === 200
    && (float)($rShipRateZeroW['json']['weight_kg'] ?? 0) === 0.1
    && (float)($rShipRateZeroW['json']['rates'][0]['charge'] ?? 0) === 45.0
    && $rShipTrackUnauth['status'] === 401
    && $rShipTrackWrongPhone['status'] === 404
    && $rShipTrackOk['status'] === 200
    && count($rShipTrackOk['json']['events'] ?? []) === 1
    && ($rShipTrackOk['json']['carrier'] ?? '') === 'Delhivery'
    && $rShipSaveZone['status'] === 200,
    'api/shipping.php queries real zones, clamps weight, enforces auth/phone on track without fake timeline, and saves zones on SQLite'
);

// Developer API (DT-049)
$rDevNoCsrf = invoke_p13_api('api/developer.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'post' => ['action' => 'queue_run']]);
$rDevRunAll = invoke_p13_api('api/developer.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'queue_run']]);
$rDevRunAllZero = invoke_p13_api('api/developer.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'queue_run']]);
$rDevRetryMiss = invoke_p13_api('api/developer.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'webhook_retry', 'event_id' => 'evt_missing']]);
$rDevRetryOk = invoke_p13_api('api/developer.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'webhook_retry', 'event_id' => 'evt_live_1']]);
p13_assert(
    $rDevNoCsrf['status'] === 403
    && $rDevRunAll['status'] === 200
    && (int)($rDevRunAll['json']['result']['processed_count'] ?? 0) === 1
    && (int)($rDevRunAllZero['json']['result']['processed_count'] ?? -1) === 0
    && $rDevRetryMiss['status'] === 404
    && $rDevRetryOk['status'] === 200
    && ($rDevRetryOk['json']['data']['status'] ?? '') === 'pending',
    'api/developer.php enforces CSRF, processes exact pending count (1 then 0), 404s missing webhook, and queues retry honestly'
);

echo "\n4. Testing Static Hygiene (DT-041, DT-063, DT-064, DT-065, DT-070)...\n";
$razorpayPhp = (string)file_get_contents($root . '/admin/payments/razorpay.php');
$intWebhooksPhp = (string)file_get_contents($root . '/admin/integrations/webhooks.php');
$intIndexPhp = (string)file_get_contents($root . '/admin/integrations/index.php');
$intJs = (string)file_get_contents($root . '/admin/integrations/integrations.js');
$admHeaderPhp = (string)file_get_contents($root . '/admin/includes/adminheader.php');
$admIdxPhp = (string)file_get_contents($root . '/admin/index.php');
$dbHealthPhp = (string)file_get_contents($root . '/api/db_health.php');
$catJs = (string)file_get_contents($root . '/admin/catalogue/assets/js/categories.js');
$navJs = (string)file_get_contents($root . '/admin/catalogue/assets/js/navigation.js');
$catalogueJs = (string)file_get_contents($root . '/admin/catalogue/assets/js/catalogue.js');
$collectionsJs = (string)file_get_contents($root . '/admin/catalogue/assets/js/collections.js');

p13_assert(
    !str_contains($razorpayPhp, 'Math.random') && !str_contains($razorpayPhp, 'yourdomain.com') && str_contains($razorpayPhp, '/api/integrations.php'),
    'DT-041: admin/payments/razorpay.php removes fake ping & hardcoded domain'
);
p13_assert(
    !str_contains($intWebhooksPhp, '100% OK')
    && !str_contains($intWebhooksPhp, '4/4 Verified Endpoints')
    && !str_contains($intWebhooksPhp, 'yourdomain.com')
    && !str_contains($intIndexPhp, 'config/database.php')
    && !str_contains($dbHealthPhp, 'u602484543_demodt121')
    && str_contains($intJs, 'X-CSRF-Token'),
    'DT-070 & DT-049: admin/integrations pages and integrations.js use Database bootstrap, CSRF, and zero fake webhook status'
);
p13_assert(
    str_contains($catJs, 'X-CSRF-Token')
    && str_contains($catJs, '/api/content.php')
    && str_contains($navJs, 'X-CSRF-Token')
    && str_contains($catalogueJs, 'X-CSRF-Token')
    && str_contains($collectionsJs, 'X-CSRF-Token'),
    'DT-063: admin/catalogue JS modules enforce CSRF headers and server-backed banner toggling'
);
p13_assert(
    str_contains($admHeaderPhp, 'dtAutoClearCache = async function')
    && !str_contains($admIdxPhp, 'All Systems Nominal')
    && !str_contains($admIdxPhp, '99.98% Deliverability'),
    'DT-064 & DT-065: adminheader.php awaits async cache eviction and admin/index.php removes static nominal/deliverability claims'
);

$testPdo = null;
@unlink($tmpDb);

echo "\n═══════════════════════════════════════════════════════════\n";
echo "P1-3 Summary: {$passed} PASSED, {$failed} FAILED\n";
echo "═══════════════════════════════════════════════════════════\n";
exit($failed > 0 ? 1 : 0);
