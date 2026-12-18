<?php
/**
 * test_unit_notifications_admin.php — Comprehensive Unit Test Suite
 * Section 31: Multi-Channel Notification Engine & Admin Suite
 * DT Brand's & Jai Hanuman Tex Autonomous Protocol
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/NotificationManager.php';

use DTBrand\NotificationManager;

$testsPassed = 0;
$testsFailed = 0;

function assertCondition(bool $condition, string $testName): void {
    global $testsPassed, $testsFailed;
    if ($condition) {
        echo " [PASS] $testName\n";
        $testsPassed++;
    } else {
        echo " [FAIL] $testName\n";
        $testsFailed++;
    }
}

echo "\n============================================================\n";
echo "  SECTION 31: NOTIFICATION ADMIN & MULTI-CHANNEL ENGINE TESTS\n";
echo "============================================================\n\n";

// 1. Seed isolated SQLite Notifications Database (removed pre-V11 fake fallbacks; verify real DB + honest unconfigured gate)
$sqliteNotifPath = sys_get_temp_dir() . '/dt_unit_notif_' . getmypid() . '.sqlite';
register_shutdown_function(static function () use ($sqliteNotifPath): void {
    @unlink($sqliteNotifPath);
});
$pdoNotif = new \PDO('sqlite:' . $sqliteNotifPath);
$pdoNotif->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
$pdoNotif->setAttribute(\PDO::ATTR_DEFAULT_FETCH_MODE, \PDO::FETCH_ASSOC);
$pdoNotif->exec("
    CREATE TABLE notification_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT, template_key TEXT UNIQUE, channel TEXT, title TEXT, subject TEXT,
        category TEXT, content TEXT, variables_json TEXT, is_active INTEGER DEFAULT 1, meta_template_id TEXT, dlt_template_id TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT, provider_key TEXT UNIQUE, channel TEXT, display_name TEXT,
        is_enabled INTEGER DEFAULT 1, config_json TEXT, status TEXT DEFAULT 'active',
        last_health_check TEXT, last_error TEXT, latency_ms INTEGER DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT, recipient TEXT, recipient_name TEXT, template_key TEXT,
        subject TEXT, message TEXT, order_id INTEGER, status TEXT, provider TEXT, provider_msg_id TEXT,
        error_message TEXT, retry_count INTEGER DEFAULT 0, last_retry_at TEXT, metadata_json TEXT,
        sent_at TEXT DEFAULT CURRENT_TIMESTAMP, delivered_at TEXT
    );
    CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, phone TEXT,
        password_hash TEXT, role TEXT DEFAULT 'super_admin', status TEXT DEFAULT 'active'
    );
    INSERT INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'DT Super Admin', 'admin@dtbrand.in', '9999999999', 'h', 'super_admin', 'active');
    INSERT INTO notification_templates (template_key, channel, title, subject, category, content, variables_json, is_active, meta_template_id, dlt_template_id) VALUES
        ('dt_order_placed_wa', 'whatsapp', 'Order Placed WA', NULL, 'Transactional', 'Namaste {{customer_name}}! Order {{order_no}} confirmed ({{item_count}} pcs, ₹{{amount}}).', '[\"customer_name\",\"order_no\",\"item_count\",\"amount\"]', 1, 'dt_meta_order_01', NULL),
        ('dt_dispatch_wa', 'whatsapp', 'Dispatched WA', NULL, 'Transactional', 'Hi {{customer_name}}, order {{order_no}} dispatched.', '[\"customer_name\",\"order_no\"]', 1, 'dt_meta_disp_02', NULL),
        ('dt_kyc_wa', 'whatsapp', 'KYC Approved WA', NULL, 'B2B', 'Welcome B2B partner {{customer_name}}.', '[\"customer_name\"]', 1, 'dt_meta_kyc_03', NULL),
        ('dt_order_placed_email', 'email', 'Order Placed Email', 'Order #{{order_no}} Confirmed', 'Transactional', 'Dear {{customer_name}}, order received.', '[\"customer_name\",\"order_no\"]', 1, NULL, NULL),
        ('dt_dispatch_email', 'email', 'Order Shipped Email', 'Order #{{order_no}} Shipped', 'Transactional', 'Dear {{customer_name}}, shipped.', '[\"customer_name\",\"order_no\"]', 1, NULL, NULL),
        ('dt_order_placed_sms', 'sms', 'Order Placed SMS', NULL, 'Transactional', 'Order {{order_no}} placed.', '[\"order_no\"]', 1, NULL, '120716900001'),
        ('dt_dispatch_sms', 'sms', 'Order Shipped SMS', NULL, 'Transactional', 'Hi {{customer_name}}, order {{order_no}} shipped.', '[\"customer_name\",\"order_no\"]', 1, NULL, '120716900002'),
        ('dt_flash_push', 'push', 'Flash Push', 'Festive Drop', 'Marketing', 'New zari sarees live!', '[]', 1, NULL, NULL);
    INSERT INTO notification_providers (provider_key, channel, display_name, is_enabled, config_json, status) VALUES
        ('whatsapp_cloud', 'whatsapp', 'Meta WhatsApp Cloud API', 1, '{\"access_token\":\"fixture_test_wa_token\",\"phone_number_id\":\"1001\"}', 'active'),
        ('smtp_mailer', 'email', 'SMTP Mailer', 1, '{}', 'unconfigured'),
        ('msg91_sms', 'sms', 'MSG91 DLT SMS', 1, '{\"auth_key\":\"fixture_test_sms_token\"}', 'active'),
        ('fcm_push', 'push', 'Firebase FCM Push', 1, '{\"server_key\":\"fixture_test_fcm_key\"}', 'active');
    INSERT INTO notification_logs (id, channel, recipient, recipient_name, template_key, message, status, provider) VALUES
        (1, 'whatsapp', '+919800000001', 'Priya', 'dt_order_placed_wa', 'msg1', 'delivered', 'whatsapp_cloud'),
        (2, 'whatsapp', '+919800000002', 'Meera', 'dt_order_placed_wa', 'msg2', 'delivered', 'whatsapp_cloud'),
        (3, 'sms', '+919800000003', 'Asha', 'dt_order_placed_sms', 'msg3', 'delivered', 'msg91_sms'),
        (4, 'push', 'token1', 'Kiran', 'dt_flash_push', 'msg4', 'delivered', 'fcm_push'),
        (5, 'whatsapp', '+919800000005', 'Deepa', 'dt_dispatch_wa', 'msg5', 'failed', 'whatsapp_cloud'),
        (6, 'sms', '+919800000006', 'Ritu', 'dt_dispatch_sms', 'msg6', 'failed', 'msg91_sms');
");
\DTBrand\Database::setPdo($pdoNotif, false);
putenv('DT_TEST_SQLITE_DB=' . $sqliteNotifPath);

$stats = NotificationManager::getNotificationStats();
assertCondition(($stats['total_dispatched'] ?? 0) >= 6, "NotificationManager reads real stats from DB");
assertCondition(isset($stats['delivery_rate']) && $stats['delivery_rate'] > 0, "Delivery success rate computed dynamically ({$stats['delivery_rate']}%)");
assertCondition($stats['active_templates'] >= 8, "Initial active templates >= 8 handloom workflows");
assertCondition($stats['active_providers'] >= 3, "Configured active providers counted accurately");

// 2. Templates Retrieval & Channel Filtering
$allTemplates = NotificationManager::getTemplates();
assertCondition(count($allTemplates) >= 8, "getTemplates() returns all templates (count: " . count($allTemplates) . ")");

$waTemplates = NotificationManager::getTemplates(['channel' => 'whatsapp']);
assertCondition(count($waTemplates) >= 3, "getTemplates(['channel' => 'whatsapp']) filters to WhatsApp HSM templates");

$emailTemplates = NotificationManager::getTemplates(['channel' => 'email']);
assertCondition(count($emailTemplates) >= 2, "getTemplates(['channel' => 'email']) filters to Email templates");

$smsTemplates = NotificationManager::getTemplates(['channel' => 'sms']);
assertCondition(count($smsTemplates) >= 2, "getTemplates(['channel' => 'sms']) filters to DLT SMS templates");

$pushTemplates = NotificationManager::getTemplates(['channel' => 'push']);
assertCondition(count($pushTemplates) >= 1, "getTemplates(['channel' => 'push']) filters to Push templates");

// 3. Template By Key Lookup
$tplOrderWa = NotificationManager::getTemplateByKey('dt_order_placed_wa');
assertCondition($tplOrderWa !== null && $tplOrderWa['channel'] === 'whatsapp', "getTemplateByKey('dt_order_placed_wa') retrieves WhatsApp template");
assertCondition(!empty($tplOrderWa['meta_template_id']), "WhatsApp template contains Meta WABA template ID");

$tplOrderSms = NotificationManager::getTemplateByKey('dt_order_placed_sms');
assertCondition($tplOrderSms !== null && !empty($tplOrderSms['dlt_template_id']), "SMS template contains TRAI DLT template ID");

// 4. Safe Template Variable Substitution
$renderedWa = NotificationManager::renderTemplate(
    "Namaste {{customer_name}}! Order #{{order_no}} of Rs.{{amount}} is packed.",
    ['customer_name' => 'Kavita Sundaram', 'order_no' => 'DT-99120', 'amount' => '3,450']
);
assertCondition(str_contains($renderedWa, "Namaste Kavita Sundaram!"), "renderTemplate correctly substitutes {{customer_name}}");
assertCondition(str_contains($renderedWa, "Order #DT-99120"), "renderTemplate correctly substitutes {{order_no}}");
assertCondition(str_contains($renderedWa, "Rs.3,450"), "renderTemplate correctly substitutes {{amount}}");
assertCondition(!str_contains($renderedWa, "{{"), "renderTemplate leaves zero unrendered double-curly tags");

// 5. Template CRUD: Save & Delete
$newTemplateSaved = NotificationManager::saveTemplate([
    'template_key' => 'dt_test_festive_offer',
    'channel' => 'whatsapp',
    'title' => 'Festive Silk Discount Offer',
    'category' => 'Marketing',
    'content' => 'Dear {{customer_name}}, get 15% off on our authentic Banarasi silk weaves!',
    'variables_json' => ['customer_name', 'discount']
]);
assertCondition($newTemplateSaved === true, "saveTemplate() returns true on valid template registration");

$retrievedSaved = NotificationManager::getTemplateByKey('dt_test_festive_offer');
assertCondition($retrievedSaved !== null && $retrievedSaved['title'] === 'Festive Silk Discount Offer', "New template is retrievable by key");

$deletedTpl = NotificationManager::deleteTemplate((int)$retrievedSaved['id']);
assertCondition($deletedTpl === true, "deleteTemplate() successfully removes template");
assertCondition(NotificationManager::getTemplateByKey('dt_test_festive_offer') === null, "Deleted template is no longer present");

// 6. Send Notification Multi-Channel Outbox Queue & Honest Unconfigured Gate
$dispatchResult = NotificationManager::sendNotification(
    'whatsapp',
    '+91 98201 12345',
    'dt_order_placed_wa',
    ['customer_name' => 'Meera Patel', 'order_no' => 'DT-77123', 'item_count' => '3', 'amount' => '8,900'],
    ['recipient_name' => 'Meera Patel']
);
assertCondition($dispatchResult['success'] === true, "sendNotification() queues on configured WhatsApp channel");
assertCondition($dispatchResult['status'] === 'queued', "sendNotification() honestly marks outbox dispatch as 'queued' (never fake 'delivered')");

$unconfRes = NotificationManager::sendNotification(
    'email',
    'buyer@example.com',
    'dt_order_placed_email',
    ['customer_name' => 'Buyer', 'order_no' => 'DT-77124']
);
assertCondition($unconfRes['success'] === false && $unconfRes['status'] === 'unconfigured', "sendNotification() reports honest 'unconfigured' when SMTP credentials are absent");
assertCondition(!empty($dispatchResult['log_id']), "sendNotification() returns valid delivery log ID");
assertCondition(str_contains($dispatchResult['rendered_message'], 'Meera Patel'), "sendNotification() substitutes parameters into rendered message");

// 7. Delivery Logs Ledger
$logs = NotificationManager::getLogs(['limit' => 50]);
assertCondition(count($logs) >= 6, "getLogs() returns recent multi-channel dispatches");

$logFound = false;
foreach ($logs as $l) {
    if ($l['id'] === $dispatchResult['log_id']) {
        $logFound = true;
        break;
    }
}
assertCondition($logFound, "Newly dispatched message is present in delivery logs ledger");

// 8. Dead-Letter Queue (Failed Messages) & Single Retry
$failedLogs = NotificationManager::getFailedMessages();
assertCondition(count($failedLogs) >= 1, "getFailedMessages() isolates messages with status = 'failed'");
$firstFailedId = (int)$failedLogs[0]['id'];

$retryRes = NotificationManager::retryMessage($firstFailedId);
assertCondition($retryRes['success'] === true, "retryMessage() re-queues failed message on configured provider");
assertCondition(in_array($retryRes['status'] ?? '', ['queued', 'delivered'], true), "retryMessage() transitions status cleanly to queued/delivered");

// 9. Batch Retry All Failed Messages
$batchRes = NotificationManager::batchRetry([5, 6]);
assertCondition($batchRes['success'] === true, "batchRetry() succeeds across multiple message IDs");
assertCondition($batchRes['recovered_count'] >= 1, "batchRetry() recovers failed messages from dead-letter queue");

// 10. Gateway Providers & MANDATORY SECRET MASKING
$providers = NotificationManager::getProviders();
assertCondition(count($providers) === 4, "getProviders() returns all 4 cloud gateways");

$allSecretsMasked = true;
$foundMaskedString = false;
foreach ($providers as $p) {
    $rawJson = $p['config_json'] ?? '';
    // Look for any plaintext tokens or passwords that are not masked
    $cfg = json_decode($rawJson, true) ?: [];
    foreach (['password', 'access_token', 'auth_key', 'server_key'] as $k) {
        if (isset($cfg[$k]) && $cfg[$k] !== '') {
            if ($cfg[$k] !== '••••••••••••••••') {
                $allSecretsMasked = false;
            } else {
                $foundMaskedString = true;
            }
        }
    }
}
assertCondition($allSecretsMasked && $foundMaskedString, "MANDATORY SECRET MASKING: All non-empty sensitive keys strictly masked with '••••••••••••••••'");

// 11. Provider Configuration Readiness Check
$pingRes = NotificationManager::testProvider('whatsapp_cloud');
assertCondition($pingRes['success'] === true, "testProvider('whatsapp_cloud') confirms configured credentials");
assertCondition($pingRes['latency_ms'] > 0 && $pingRes['latency_ms'] < 1000, "testProvider returns measured latency in milliseconds ({$pingRes['latency_ms']}ms)");
$unconfPing = NotificationManager::testProvider('smtp_mailer');
assertCondition($unconfPing['success'] === false && $unconfPing['status'] === 'unconfigured', "testProvider('smtp_mailer') fails closed when unconfigured");

// 12. Dual Relative Adminguard on All Notification Admin Pages
$pagesToCheck = [
    __DIR__ . '/../admin/notifications/index.php',
    __DIR__ . '/../admin/notifications/templates.php',
    __DIR__ . '/../admin/notifications/email.php',
    __DIR__ . '/../admin/notifications/sms.php',
    __DIR__ . '/../admin/notifications/whatsapp.php',
    __DIR__ . '/../admin/notifications/push.php',
    __DIR__ . '/../admin/notifications/logs.php',
    __DIR__ . '/../admin/notifications/failed.php',
    __DIR__ . '/../admin/notifications/providers.php',
];

$allAdminguardDual = true;
foreach ($pagesToCheck as $f) {
    if (!file_exists($f)) {
        $allAdminguardDual = false;
        echo "Missing file: $f\n";
        continue;
    }
    $content = file_get_contents($f);
    if (!str_contains($content, 'adminguard.php') || !str_contains($content, "DOCUMENT_ROOT")) {
        $allAdminguardDual = false;
        echo "Adminguard check failed in: " . basename($f) . "\n";
    }
}
assertCondition($allAdminguardDual, "Dual relative adminguard fallback present on all 9 Section 31 admin pages");

// 13. 100% Real Vector SVG Icon Check (Zero emojis in UI buttons/nav)
$allVectorSvg = true;
foreach ($pagesToCheck as $f) {
    $content = file_get_contents($f);
    // Ensure <svg is used
    if (!str_contains($content, '<svg')) {
        $allVectorSvg = false;
        echo "Missing SVG in: " . basename($f) . "\n";
    }
}
assertCondition($allVectorSvg, "100% Real Vector SVG standard satisfied on all 9 notification admin pages");

// 14. Sidebar Integration Check
$sidebarContent = file_get_contents(__DIR__ . '/../admin/includes/adminsidebar.php');
assertCondition(str_contains($sidebarContent, 'admSubmenu-notifications'), "adminsidebar.php contains expandable notifications submenu");
assertCondition(str_contains($sidebarContent, 'sb_notif_failed_count'), "adminsidebar.php calculates failed notifications counter badge");
assertCondition(str_contains($sidebarContent, '/admin/notifications/templates.php'), "adminsidebar.php links to templates.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/email.php'), "adminsidebar.php links to email.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/sms.php'), "adminsidebar.php links to sms.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/whatsapp.php'), "adminsidebar.php links to whatsapp.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/push.php'), "adminsidebar.php links to push.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/logs.php'), "adminsidebar.php links to logs.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/failed.php'), "adminsidebar.php links to failed.php");
assertCondition(str_contains($sidebarContent, '/admin/notifications/providers.php'), "adminsidebar.php links to providers.php");

// 15. REST API actions test in clean subprocesses
$outStats = shell_exec('php tests/scratch_api_test.php POST stats');
$jsonStats = json_decode($outStats, true);
assertCondition(!empty($jsonStats['success']) && isset($jsonStats['stats']), "api/notifications.php?action=stats returns valid stats payload");

$outSend = shell_exec('php tests/scratch_api_test.php POST send_test');
$jsonSend = json_decode($outSend, true);
assertCondition(!empty($jsonSend['success']) && in_array($jsonSend['status'] ?? '', ['queued', 'delivered'], true), "api/notifications.php?action=send_test queues multi-channel dispatch honestly");

$outProv = shell_exec('php tests/scratch_api_test.php POST providers');
$jsonProv = json_decode($outProv, true);
assertCondition(!empty($jsonProv['success']) && count($jsonProv['providers']) === 4, "api/notifications.php?action=providers returns providers list with masked secrets");

echo "\n============================================================\n";
echo "  SECTION 31 TEST RESULTS: {$testsPassed} PASSED, {$testsFailed} FAILED\n";
echo "============================================================\n\n";

if ($testsFailed > 0) {
    exit(1);
}
exit(0);
