<?php
/**
 * api/whatsapp.php — WhatsApp Business Cloud Concierge & Automated CRM Messaging Engine
 * DT Brand's & Jai Hanuman Tex
 * Master Number: +91 70463 63528 (917046363528)
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/CustomerManager.php';
require_once __DIR__ . '/../src/NotificationManager.php';
require_once __DIR__ . '/../src/AuditManager.php';
require_once __DIR__ . '/../src/WhatsAppInboxService.php';
require_once __DIR__ . '/_guard.php';
$waConfig = is_file(__DIR__ . '/../config/whatsapp.php') ? require __DIR__ . '/../config/whatsapp.php' : [];

use DTBrand\Database;
use DTBrand\NotificationManager;
use DTBrand\AuditManager;
use DTBrand\WhatsAppInboxService;

$masterWhatsAppNumber = '917046363528';
$resolveWaDbConfig = static function (?\PDO $conn, array $base): array {
    $dbCfg = [];
    if ($conn !== null && !Database::isMockMode()) {
        try {
            $st = $conn->prepare("SELECT config_json FROM integrations WHERE integration_key IN ('whatsapp_cloud', 'whatsapp') ORDER BY CASE WHEN integration_key = 'whatsapp_cloud' THEN 0 ELSE 1 END LIMIT 1");
            $st->execute();
            $row = $st->fetch(\PDO::FETCH_ASSOC);
            if ($row && !empty($row['config_json'])) {
                $decoded = json_decode((string)$row['config_json'], true);
                if (is_array($decoded)) $dbCfg = $decoded;
            }
        } catch (\Throwable $e) {
            $dbCfg = [];
        }
    }
    $clean = static function ($v): string {
        $s = trim((string)$v);
        if ($s === '' || strpos($s, '••••') !== false || stripos($s, 'replace') !== false) return '';
        return $s;
    };
    $token = $clean($dbCfg['access_token'] ?? ($base['access_token'] ?? (getenv('WA_ACCESS_TOKEN') ?: (getenv('WHATSAPP_ACCESS_TOKEN') ?: ''))));
    $phoneId = $clean($dbCfg['phone_number_id'] ?? ($base['phone_number_id'] ?? (getenv('WA_PHONE_NUMBER_ID') ?: (getenv('WHATSAPP_PHONE_NUMBER_ID') ?: ''))));
    $wabaId = $clean($dbCfg['waba_id'] ?? ($base['waba_id'] ?? (getenv('WA_WABA_ID') ?: (getenv('WHATSAPP_WABA_ID') ?: ''))));
    $rawVer = $clean($dbCfg['api_version'] ?? ($base['api_version'] ?? (getenv('WA_API_VERSION') ?: 'v21.0')));
    $apiVer = (preg_match('/^v(\d{2})\.(\d+)$/', $rawVer, $vm) && (int)$vm[1] >= 17 && (int)$vm[1] <= 24) ? $rawVer : 'v21.0';
    return [
        'access_token' => $token,
        'phone_number_id' => $phoneId,
        'waba_id' => $wabaId,
        'api_version' => $apiVer,
        'configured' => ($token !== '' && $phoneId !== ''),
    ];
};
$waResolved = $resolveWaDbConfig(Database::getConnection(), $waConfig);
$metaAccessToken = $waResolved['access_token'];
$metaPhoneNumberId = $waResolved['phone_number_id'];
$metaWabaId = $waResolved['waba_id'];
$metaApiVersion = $waResolved['api_version'];
$metaConfigured = $waResolved['configured'];
$waConfig['access_token'] = $metaAccessToken;
$waConfig['phone_number_id'] = $metaPhoneNumberId;
$waConfig['waba_id'] = $metaWabaId;
$waConfig['api_version'] = $metaApiVersion;

try {
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true) ?: [];
    $data = !empty($jsonData) ? $jsonData : $_REQUEST;

    $action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'get_info'))));

    // ── 1. GET WHATSAPP CONCIERGE INFO (Public Storefront Link Metadata) ──
    if ($action === 'get_info' || ($method === 'GET' && empty($_GET['action']))) {
        echo json_encode([
            'success' => true,
            'brand' => "DT Brand's & Jai Hanuman Tex",
            'whatsapp_number' => $masterWhatsAppNumber,
            'whatsapp_display' => '+91 70463 63528',
            'api_base_url' => "https://api.whatsapp.com/send?phone={$masterWhatsAppNumber}",
            'wa_me_url' => "https://wa.me/{$masterWhatsAppNumber}",
            'support_hours' => '24x7 Automated Concierge + Surat Mill Staff (9 AM - 9 PM)',
            'cloud_api' => [
                'provider' => 'Meta WhatsApp Business Cloud API',
                'version' => $metaApiVersion,
                'meta_configured' => $metaConfigured,
                'status' => $metaConfigured ? 'configured' : 'unconfigured'
            ]
        ], JSON_PRETTY_PRINT);
        exit;
    }

    // ── 2. GENERATE DIRECT ORDER / ENQUIRY LINK ──
    if ($action === 'generate_link') {
        $type = $data['type'] ?? 'general';
        $pName = trim((string)($data['product_name'] ?? ''));
        $pSku = trim((string)($data['product_sku'] ?? ''));
        $price = (float)($data['price'] ?? 0);
        $orderNumber = trim((string)($data['order_number'] ?? ''));
        $customerName = trim((string)($data['customer_name'] ?? ''));
        $customText = trim((string)($data['text'] ?? ''));

        $msg = '';
        if (!empty($customText)) {
            $msg = $customText;
        } elseif ($type === 'order') {
            $msg = "Namaste DT Brand's,\nI want to confirm Order #{$orderNumber}.\nCustomer: {$customerName}\nAmount: ₹" . number_format($price) . "\nPlease confirm dispatch!";
        } elseif ($type === 'product_enquiry') {
            $msg = "Namaste DT Brand's,\nI am interested in buying:\n*Product:* {$pName}\n*SKU:* {$pSku}\n*Price:* ₹" . number_format($price) . "\nPlease share available colors & ready stock.";
        } elseif ($type === 'wholesale_lot') {
            $msg = "Namaste DT Brand's Surat Mill,\nI want to purchase a Wholesale Master Bale / Lot for *{$pName}* (SKU: {$pSku}).\nPlease share factory rate card & MOQ.";
        } else {
            $msg = "Namaste DT Brand's Team,\nI would like to inquire about your latest saree catalog.";
        }

        $link = "https://api.whatsapp.com/send?phone={$masterWhatsAppNumber}&text=" . urlencode($msg);

        echo json_encode([
            'success' => true,
            'whatsapp_link' => $link,
            'whatsapp_number' => $masterWhatsAppNumber,
            'message' => $msg
        ]);
        exit;
    }

    // All CRM, broadcast, template, lead, and Cloud API operations require admin auth
    dt_api_require_admin('manage WhatsApp CRM studio');

    $writeActions = ['send_notification', 'send_message', 'broadcast', 'save_template', 'delete_template', 'delete_campaign', 'retry_message', 'sync_templates', 'update_lead_status', 'inbox_reply', 'inbox_update', 'inbox_ai_suggest', 'inbox_start'];
    if (in_array($action, $writeActions, true)) {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'method_not_allowed', 'message' => 'POST required for WhatsApp CRM mutations.']);
            exit;
        }
        dt_api_require_csrf(null, $data);
    }

    $tableExists = static function (?\PDO $conn, string $table): bool {
        if ($conn === null) return false;
        try {
            $driver = strtolower((string)$conn->getAttribute(\PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                $st = $conn->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?");
                $st->execute([$table]);
                return (int)$st->fetchColumn() > 0;
            }
            $st = $conn->prepare("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?");
            $st->execute([$table]);
            return (int)$st->fetchColumn() > 0;
        } catch (\Throwable $e) {
            return false;
        }
    };

    $logWaOutbox = static function (\PDO $conn, string $phone, string $customerName, string $msgId, string $bodyText, string $provider) use ($tableExists): bool {
        $now = date('Y-m-d H:i:s');
        try {
            if ($tableExists($conn, 'notification_logs')) {
                $st = $conn->prepare(
                    "INSERT INTO notification_logs (channel, recipient, recipient_name, template_key, subject, message, status, provider, provider_msg_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                return $st->execute(['whatsapp', $phone, $customerName, $msgId, $customerName, $bodyText, 'queued', $provider, $msgId, $now]);
            }
            if ($tableExists($conn, 'notifications_log')) {
                $st = $conn->prepare(
                    "INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                );
                return $st->execute(['whatsapp', $phone, $msgId, $customerName, $bodyText, $provider, 'queued', $now]);
            }
        } catch (\Throwable $e) {
            error_log('WhatsApp outbox insert failed: ' . $e->getMessage());
        }
        return false;
    };

    // ── 2B. FULL STUDIO SNAPSHOT (Concierge Hub, Leads, Campaigns, Templates, Logs) ──
    if ($action === 'studio') {
        $t0 = microtime(true);
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode([
                'success' => false,
                'source_state' => 'UNAVAILABLE',
                'error' => 'service_unavailable',
                'message' => 'CRM database is unavailable.'
            ]);
            exit;
        }

        $leads = [];
        $campaigns = [];
        $templates = [];
        $logs = [];

        if ($pdo !== null && !Database::isMockMode()) {
            if ($tableExists($pdo, 'customers')) {
                $rawLeads = $pdo->query(
                    "SELECT * FROM customers WHERE TRIM(COALESCE(phone, '')) != '' ORDER BY CASE WHEN LOWER(COALESCE(status, '')) = 'pending' THEN 0 ELSE 1 END ASC, id DESC LIMIT 200"
                )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
                foreach ($rawLeads as $c) {
                    $leads[] = [
                        'id' => (int)($c['id'] ?? 0),
                        'name' => (string)($c['name'] ?? 'Buyer'),
                        'phone' => (string)($c['phone'] ?? ''),
                        'type' => (string)($c['type'] ?? ($c['customer_type'] ?? 'retail')),
                        'status' => (string)($c['status'] ?? 'active'),
                        'city' => (string)($c['city'] ?? ''),
                        'state' => (string)($c['state'] ?? ''),
                        'credit_limit' => (float)($c['credit_limit'] ?? 0),
                        'lifetime_spend' => (float)($c['lifetime_spend'] ?? ($c['total_spent'] ?? 0)),
                        'created_at' => (string)($c['created_at'] ?? ''),
                    ];
                }
            }

            if ($tableExists($pdo, 'whatsapp_campaigns')) {
                $campaigns = $pdo->query('SELECT * FROM whatsapp_campaigns ORDER BY id DESC LIMIT 30')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            }

            if ($tableExists($pdo, 'notification_templates')) {
                $rawTpls = $pdo->query(
                    "SELECT * FROM notification_templates WHERE LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' ORDER BY id ASC LIMIT 50"
                )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
                foreach ($rawTpls as $t) {
                    $content = (string)($t['content'] ?? ($t['body'] ?? ''));
                    preg_match_all('/\{\{([^}]+)\}\}/', $content, $varMatches);
                    $templates[] = [
                        'id' => (int)($t['id'] ?? 0),
                        'template_key' => (string)($t['template_key'] ?? ''),
                        'category' => (string)($t['category'] ?? 'utility'),
                        'title' => (string)($t['title'] ?? ($t['template_key'] ?? 'Template')),
                        'meta_template_id' => (string)($t['subject'] ?? ($t['meta_template_id'] ?? ($t['template_key'] ?? ''))),
                        'content' => $content,
                        'status' => (string)($t['status'] ?? 'active'),
                        'sample_vars' => array_values(array_unique($varMatches[1] ?? [])),
                    ];
                }
            }

            $logTable = $tableExists($pdo, 'notification_logs') ? 'notification_logs' : ($tableExists($pdo, 'notifications_log') ? 'notifications_log' : null);
            if ($logTable !== null) {
                $rawLogs = $pdo->query(
                    "SELECT * FROM {$logTable} WHERE LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' ORDER BY id DESC LIMIT 30"
                )->fetchAll(\PDO::FETCH_ASSOC) ?: [];
                foreach ($rawLogs as $l) {
                    $logs[] = [
                        'id' => (int)($l['id'] ?? 0),
                        'channel' => (string)($l['channel'] ?? 'whatsapp'),
                        'recipient' => (string)($l['recipient'] ?? ''),
                        'template_key' => (string)($l['template_key'] ?? 'custom'),
                        'status' => (string)($l['status'] ?? 'queued'),
                        'message' => (string)($l['message'] ?? ($l['content'] ?? ($l['subject'] ?? ''))),
                        'provider_msg_id' => (string)($l['provider_msg_id'] ?? ($l['template_key'] ?? '')),
                        'sent_at' => (string)($l['sent_at'] ?? ($l['created_at'] ?? '')),
                    ];
                }
            }
        }

        $wholesaleCnt = 0;
        $resellerCnt = 0;
        $retailerCnt = 0;
        $retailCnt = 0;
        $pendingCnt = 0;
        $activeCnt = 0;
        foreach ($leads as $c) {
            $tLower = strtolower((string)($c['type'] ?? ''));
            $sLower = strtolower((string)($c['status'] ?? ''));
            if (in_array($tLower, ['wholesale', 'wholesaler'], true)) {
                $wholesaleCnt++;
            } elseif ($tLower === 'reseller') {
                $resellerCnt++;
            } elseif ($tLower === 'retailer') {
                $retailerCnt++;
            } else {
                $retailCnt++;
            }
            if ($sLower === 'pending') {
                $pendingCnt++;
            } elseif ($sLower === 'active') {
                $activeCnt++;
            }
        }

        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        $sourceState = (count($leads) + count($campaigns) + count($templates) + count($logs)) > 0 ? 'REAL_DATA' : 'EMPTY';

        echo json_encode([
            'success' => true,
            'source_state' => $sourceState,
            'counts' => [
                'total_contacts' => count($leads),
                'active_contacts' => $activeCnt,
                'pending_contacts' => $pendingCnt,
                'wholesale' => $wholesaleCnt,
                'reseller' => $resellerCnt,
                'retailer' => $retailerCnt,
                'retail' => $retailCnt + $retailerCnt,
                'campaigns_count' => count($campaigns),
                'templates_count' => count($templates),
                'logs_count' => count($logs),
            ],
            'leads' => $leads,
            'campaigns' => $campaigns,
            'templates' => $templates,
            'logs' => $logs,
            'gateway' => [
                'operational' => $metaConfigured,
                'meta_configured' => $metaConfigured,
                'mode' => $metaConfigured ? "Meta Cloud API {$metaApiVersion}" : 'Database Queue + Manual wa.me (Cloud API Unconfigured)',
                'api_version' => $metaApiVersion,
                'official_number' => '+91 70463 63528',
                'latency_ms' => $latencyMs,
            ],
        ]);
        exit;
    }

    // ── 3. SEND CRM NOTIFICATION / MESSAGE ──
    if ($action === 'send_notification' || $action === 'send_message') {
        $toPhone = trim((string)($data['phone'] ?? ($data['to'] ?? '')));
        $template = trim((string)($data['template'] ?? 'order_confirmed'));
        $messageBody = trim((string)($data['message'] ?? ''));
        $customerName = trim((string)($data['customer_name'] ?? ($data['name'] ?? 'Buyer')));

        if (empty($toPhone)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Recipient phone number is required']);
            exit;
        }

        // Clean phone number to digits
        $cleanPhone = preg_replace('/\D/', '', $toPhone);
        if (strlen($cleanPhone) === 10) $cleanPhone = '91' . $cleanPhone;
        if (strlen($cleanPhone) < 10) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid 10-digit WhatsApp number is required.']);
            exit;
        }

        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }

        $optedOutPhones = array_flip(WhatsAppInboxService::getOptedOutPhones($pdo));
        if (isset($optedOutPhones[$cleanPhone])) {
            http_response_code(409);
            echo json_encode([
                'success' => false,
                'error' => 'recipient_opted_out',
                'message' => 'Recipient has opted out of WhatsApp messages. Respecting opt-out compliance.'
            ]);
            exit;
        }

        $messageId = 'wam_' . bin2hex(random_bytes(8));
        $deliveryStatus = $metaConfigured ? 'queued_for_meta_cloud' : 'queued_manual_wa_me';
        $providerName = $metaConfigured ? 'whatsapp_cloud' : 'manual_wa_me';

        $logWaOutbox($pdo, '+' . $cleanPhone, $customerName, $messageId, $messageBody ?: $template, $providerName);

        // Audit logging
        try {
            AuditManager::getInstance()->log([
                'category' => 'whatsapp',
                'action' => 'send_message',
                'entity_type' => 'whatsapp_message',
                'entity_id' => $messageId,
                'details' => "Queued WhatsApp message to {$cleanPhone} (Template: {$template})",
                'status' => 'success',
                'metadata' => [
                    'recipient' => $cleanPhone,
                    'customer_name' => $customerName,
                    'template' => $template,
                    'meta_configured' => $metaConfigured
                ]
            ]);
        } catch (\Throwable $t) {
            // Ignore audit fail if table not present
        }

        echo json_encode([
            'success' => true,
            'message_id' => $messageId,
            'recipient' => $cleanPhone,
            'recipient_name' => $customerName,
            'template' => $template,
            'meta_configured' => $metaConfigured,
            'status' => $deliveryStatus,
            'wa_me_link' => "https://api.whatsapp.com/send?phone={$cleanPhone}&text=" . urlencode($messageBody ?: "Namaste {$customerName}, message from DT Brand's."),
            'queued_at' => date('Y-m-d H:i:s')
        ]);
        exit;
    }

    // ── 4. BROADCAST TO AUDIENCE ──
    if ($action === 'broadcast') {
        $audience = strtolower(trim((string)($data['audience'] ?? 'all')));
        $message = trim((string)($data['message'] ?? ""));
        $templateKey = trim((string)($data['template_key'] ?? 'dt_festive_alert'));

        if (empty($message)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Broadcast message cannot be empty.', 'message' => 'Broadcast message cannot be empty.']);
            exit;
        }

        $allowedAudiences = ['wholesale', 'reseller', 'retailer', 'retail', 'all'];
        if (!in_array($audience, $allowedAudiences, true)) {
            $audience = 'all';
        }

        $recipientCount = 0;
        $customers = [];

        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable for broadcast queue.']);
            exit;
        }

        if ($audience === 'all') {
            $customers = Database::query("SELECT id, name, phone, type FROM customers WHERE status = 'active' AND phone != '' LIMIT 1000");
        } else {
            $customers = Database::query("SELECT id, name, phone, type FROM customers WHERE type = ? AND status = 'active' AND phone != '' LIMIT 1000", [$audience]);
        }
        $recipientCount = count($customers);

        $campaignId = 'cmp_' . bin2hex(random_bytes(6));
        $optedOutPhones = array_flip(WhatsAppInboxService::getOptedOutPhones($pdo));
        $excludedOptedOut = 0;
        $outboxLogged = 0;
        $providerName = $metaConfigured ? 'whatsapp_cloud' : 'manual_wa_me';
        foreach ($customers as $cust) {
            $custPhone = preg_replace('/\D/', '', (string)($cust['phone'] ?? ''));
            if (strlen($custPhone) === 10) {
                $custPhone = '91' . $custPhone;
            }
            if ($custPhone === '') {
                continue;
            }
            if (isset($optedOutPhones[$custPhone])) {
                $excludedOptedOut++;
                continue;
            }
            $custName = (string)($cust['name'] ?? 'Buyer');
            if ($logWaOutbox($pdo, '+' . $custPhone, $custName, $campaignId, $message, $providerName)) {
                $outboxLogged++;
            }
        }

        // Record in audit trail
        try {
            AuditManager::getInstance()->log([
                'category' => 'whatsapp',
                'action' => 'broadcast_queue',
                'entity_type' => 'broadcast_campaign',
                'entity_id' => $campaignId,
                'details' => "Queued broadcast campaign {$campaignId} to " . strtoupper($audience) . " audience ({$recipientCount} matched, {$excludedOptedOut} opted-out skipped, {$outboxLogged} outbox entries)",
                'status' => 'success',
                'metadata' => [
                    'audience' => $audience,
                    'recipients_count' => $recipientCount,
                    'excluded_opted_out' => $excludedOptedOut,
                    'outbox_logged' => $outboxLogged,
                    'template' => $templateKey,
                    'meta_configured' => $metaConfigured
                ]
            ]);
        } catch (\Throwable $t) {
            // Ignore audit failure
        }

        echo json_encode([
            'success' => true,
            'campaign_id' => $campaignId,
            'audience' => $audience,
            'recipients_count' => $recipientCount,
            'excluded_opted_out' => $excludedOptedOut,
            'outbox_logged' => $outboxLogged,
            'meta_configured' => $metaConfigured,
            'status' => 'queued',
            'note' => $metaConfigured
                ? 'Queued for Meta WhatsApp Cloud API delivery.'
                : 'Meta Cloud API credentials are unconfigured; campaign entries were logged in outbox for manual WhatsApp concierge dispatch.',
            'message' => $recipientCount > 0
                ? ($metaConfigured
                    ? "Campaign queued for {$outboxLogged} active opted-in contacts ({$excludedOptedOut} opted-out excluded)."
                    : "Campaign queued locally in outbox ({$outboxLogged} contacts, {$excludedOptedOut} opted-out skipped); configure Meta Cloud API credentials for automated delivery.")
                : "Campaign logged with 0 matching active contacts in audience '{$audience}'.",
            'timestamp' => date('Y-m-d H:i:s')
        ]);
        exit;
    }

    // ── 5. GET AUDIENCE CONTACT LIST ──
    if ($action === 'get_audience' || $action === 'audience') {
        $type = strtolower(trim((string)($data['type'] ?? ($data['audience'] ?? 'all'))));
        $contacts = [];

        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }
        if ($type === 'all') {
            $contacts = Database::query("SELECT id, name, phone, type, status, COALESCE(lifetime_spend, 0) as spend FROM customers WHERE status = 'active' AND phone != '' ORDER BY lifetime_spend DESC LIMIT 500");
        } else {
            $contacts = Database::query("SELECT id, name, phone, type, status, COALESCE(lifetime_spend, 0) as spend FROM customers WHERE type = ? AND status = 'active' AND phone != '' ORDER BY lifetime_spend DESC LIMIT 500", [$type]);
        }

        echo json_encode([
            'success' => true,
            'type' => $type,
            'count' => count($contacts),
            'customers' => $contacts
        ]);
        exit;
    }

    // ── 6. GET TEMPLATES & HSM STUDIO ──
    if ($action === 'get_templates' || $action === 'templates') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $templates = NotificationManager::getTemplates(['channel' => 'whatsapp']);

        echo json_encode([
            'success' => true,
            'source_state' => count($templates) > 0 ? 'REAL_DATA' : 'EMPTY',
            'count' => count($templates),
            'templates' => $templates
        ]);
        exit;
    }

    // ── 7. SAVE / UPDATE TEMPLATE ──
    if ($action === 'save_template') {
        $title = trim((string)($data['title'] ?? ''));
        $templateKey = trim((string)($data['template_key'] ?? ''));
        $content = trim((string)($data['content'] ?? ''));
        $metaId = trim((string)($data['meta_template_id'] ?? ''));

        if (empty($title) || empty($content)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Title and template content are required.']);
            exit;
        }

        if (empty($templateKey)) {
            $templateKey = 'dt_' . strtolower(preg_replace('/[^a-zA-Z0-9_]/', '_', $title));
        }

        $category = strtolower(trim((string)($data['category'] ?? 'utility')));
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $saved = NotificationManager::saveTemplate([
            'template_key' => $templateKey,
            'channel' => 'whatsapp',
            'category' => $category,
            'title' => $title,
            'subject' => $metaId ?: $templateKey,
            'meta_template_id' => $metaId ?: $templateKey,
            'content' => $content,
            'is_active' => 1,
        ]);
        if (!$saved) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'template_persistence_failed', 'message' => 'Could not persist WhatsApp template in database.']);
            exit;
        }

        // Audit template update
        try {
            AuditManager::getInstance()->log([
                'category' => 'whatsapp',
                'action' => 'save_template',
                'entity_type' => 'whatsapp_template',
                'entity_id' => $templateKey,
                'details' => "Updated WhatsApp HSM template {$templateKey} ({$title})",
                'status' => 'success',
                'metadata' => ['title' => $title, 'meta_id' => $metaId]
            ]);
        } catch (\Throwable $t) {
            // Ignore audit fail
        }

        echo json_encode([
            'success' => true,
            'meta_configured' => $metaConfigured,
            'message' => $metaConfigured
                ? "WhatsApp HSM template '{$title}' saved and queued for Meta Cloud API sync."
                : "WhatsApp template '{$title}' saved in database (Meta Cloud API unconfigured).",
            'template' => [
                'template_key' => $templateKey,
                'title' => $title,
                'category' => $category,
                'content' => $content,
                'meta_template_id' => $metaId ?: $templateKey,
                'updated_at' => date('Y-m-d H:i:s')
            ]
        ]);
        exit;
    }

    // ── 7B. DELETE TEMPLATE ──
    if ($action === 'delete_template') {
        $templateKey = trim((string)($data['template_key'] ?? ''));
        if ($templateKey === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'template_key is required.']);
            exit;
        }
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $pdo->prepare("DELETE FROM notification_templates WHERE template_key = ? AND LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp'")->execute([$templateKey]);
        echo json_encode(['success' => true, 'message' => "Template '{$templateKey}' deleted."]);
        exit;
    }

    // ── 8. PING META CLOUD GATEWAY ──
    if ($action === 'test_ping' || $action === 'ping') {
        $t0 = microtime(true);
        $pdo = Database::getConnection();
        $dbOk = ($pdo !== null && !Database::isMockMode());
        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        echo json_encode([
            'success' => $metaConfigured && $dbOk,
            'provider' => 'whatsapp_cloud',
            'meta_configured' => $metaConfigured,
            'db_connected' => $dbOk,
            'status' => !$dbOk ? 'unavailable' : ($metaConfigured ? 'configured' : 'unconfigured'),
            'gateway' => 'Meta Graph API v19.0',
            'phone_number' => '+91 70463 63528',
            'latency_ms' => $latencyMs,
            'checked_at' => date('Y-m-d H:i:s')
        ]);
        exit;
    }

    // ── 9. LEADS & INQUIRIES LIST ──
    if ($action === 'leads_list' || $action === 'get_leads') {
        $leads = [];
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $leads = Database::query(
            "SELECT id, name, phone, type, status,
                    COALESCE(credit_limit, 0) AS credit_limit,
                    COALESCE(lifetime_spend, 0) AS lifetime_spend,
                    created_at,
                    CASE WHEN status = 'pending' THEN 0 ELSE 1 END AS prio
             FROM customers
             WHERE phone != ''
             ORDER BY prio ASC, created_at DESC
             LIMIT 100"
        );

        echo json_encode([
            'success' => true,
            'count' => count($leads),
            'leads' => $leads
        ]);
        exit;
    }

    // ── 10. UPDATE LEAD STATUS ──
    if ($action === 'update_lead_status') {
        $leadId = (int)($data['lead_id'] ?? 0);
        $newStatus = strtolower(trim((string)($data['status'] ?? 'active')));
        if (!in_array($newStatus, ['active', 'pending', 'suspended', 'rejected'], true)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Invalid lead status.']);
            exit;
        }

        if ($leadId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid lead ID is required.']);
            exit;
        }

        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'service_unavailable', 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $exists = $pdo->prepare('SELECT id FROM customers WHERE id = ? LIMIT 1');
        $exists->execute([$leadId]);
        if (!$exists->fetchColumn()) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'not_found', 'message' => 'Lead not found.']);
            exit;
        }
        Database::execute('UPDATE customers SET status = ? WHERE id = ?', [$newStatus, $leadId]);

        // Audit log
        try {
            AuditManager::getInstance()->log([
                'category' => 'customer',
                'action' => 'update_lead_status',
                'entity_type' => 'customer',
                'entity_id' => $leadId,
                'details' => "Updated CRM lead #{$leadId} status to '{$newStatus}'",
                'status' => 'success'
            ]);
        } catch (\Throwable $t) {
            // Ignore audit fail
        }

        echo json_encode([
            'success' => true,
            'lead_id' => $leadId,
            'status' => $newStatus,
            'message' => "Lead #{$leadId} status updated to " . ucfirst($newStatus) . "."
        ]);
        exit;
    }

    // ── 11. TEAM INBOX LIST, THREAD, REPLY, LOCKS & AI DRAFT (WA-02..WA-09) ──
    if ($action === 'inbox_list') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $res = WhatsAppInboxService::listConversations($pdo, [
            'status' => (string)($data['status'] ?? 'all'),
            'q' => (string)($data['q'] ?? ''),
        ]);
        echo json_encode(['success' => true, 'meta_configured' => $metaConfigured] + $res);
        exit;
    }

    if ($action === 'inbox_thread') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $convId = (int)($data['conversation_id'] ?? 0);
        if ($convId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'conversation_id is required.']);
            exit;
        }
        $thread = WhatsAppInboxService::getThread($pdo, $convId);
        if ($thread === null) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Conversation not found.']);
            exit;
        }
        echo json_encode(['success' => true, 'meta_configured' => $metaConfigured] + $thread);
        exit;
    }

    if ($action === 'inbox_start') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        try {
            $conv = WhatsAppInboxService::upsertConversation($pdo, (string)($data['phone'] ?? ''), [
                'contact_name' => (string)($data['contact_name'] ?? ''),
                'opt_in_status' => (string)($data['opt_in_status'] ?? 'opted_in'),
                'opt_in_source' => 'admin_manual_start',
            ]);
            echo json_encode(['success' => true, 'conversation' => $conv]);
        } catch (\InvalidArgumentException $e) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => $e->getMessage()]);
        }
        exit;
    }

    if ($action === 'inbox_reply') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $convId = (int)($data['conversation_id'] ?? 0);
        $adminActor = dt_api_require_admin('send WhatsApp inbox reply', false);
        $adminId = (int)$adminActor['id'];
        $res = WhatsAppInboxService::sendReply($pdo, $convId, (string)($data['message'] ?? ''), [
            'sender_type' => 'agent',
            'sender_id' => $adminId,
            'is_ai_generated' => !empty($data['is_ai_generated']),
            'service_override' => !empty($data['service_override']),
            'wa_config' => $waConfig,
        ]);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        exit;
    }

    if ($action === 'inbox_update') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $convId = (int)($data['conversation_id'] ?? 0);
        $adminActor = dt_api_require_admin('update WhatsApp conversation', false);
        $adminId = (int)$adminActor['id'];
        $adminName = trim((string)($adminActor['name'] ?: $adminActor['email']));
        $res = WhatsAppInboxService::updateConversation($pdo, $convId, $data, $adminId, $adminName);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        exit;
    }

    if ($action === 'inbox_ai_suggest') {
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'CRM database is unavailable.']);
            exit;
        }
        $convId = (int)($data['conversation_id'] ?? 0);
        $thread = WhatsAppInboxService::getThread($pdo, $convId);
        if ($thread === null) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Conversation not found.']);
            exit;
        }
        $conv = $thread['conversation'];
        $lastInbound = '';
        for ($i = count($thread['messages']) - 1; $i >= 0; $i--) {
            if (($thread['messages'][$i]['direction'] ?? '') === 'inbound') {
                $lastInbound = (string)($thread['messages'][$i]['body'] ?? '');
                break;
            }
        }
        $prompt = trim((string)($data['prompt'] ?? $lastInbound)) ?: 'Provide catalogue and dispatch assistance';
        $aiRes = \DTBrand\AiManager::getInstance($pdo)->handleStorefrontHelp($prompt, [
            'role' => (string)($conv['channel_role'] ?? 'retail'),
            'customer_id' => (int)($conv['customer_id'] ?? 0),
            'channel' => 'whatsapp',
        ]);
        echo json_encode([
            'success' => !empty($aiRes['success']),
            'draft_reply' => (string)($aiRes['reply'] ?? ''),
            'tool_called' => (string)($aiRes['tool_called'] ?? ''),
            'llm_used' => !empty($aiRes['llm_used']),
            'provider' => (string)($aiRes['provider'] ?? 'deterministic'),
        ]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Invalid whatsapp action. Valid actions: get_info, studio, generate_link, send_notification, send_message, broadcast, get_audience, get_templates, save_template, test_ping, leads_list, update_lead_status, inbox_list, inbox_thread, inbox_start, inbox_reply, inbox_update, inbox_ai_suggest']);
    exit;

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/whatsapp.php');
}

