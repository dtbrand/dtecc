<?php
/**
 * api/webhooks/whatsapp.php — WhatsApp Cloud API Inbound Webhook & Verification Challenge
 * DT Brand's & Jai Hanuman Tex
 */

$waCfg = is_file(__DIR__ . '/../../config/whatsapp.php') ? require __DIR__ . '/../../config/whatsapp.php' : [];

$resolveWaDbSetting = static function (string $key): string {
    try {
        require_once __DIR__ . '/../../src/Database.php';
        $pdoTmp = \DTBrand\Database::getConnection();
        if ($pdoTmp === null || \DTBrand\Database::isMockMode()) return '';
        $st = $pdoTmp->prepare("SELECT config_json FROM integrations WHERE integration_key IN ('whatsapp_cloud', 'whatsapp') ORDER BY CASE WHEN integration_key = 'whatsapp_cloud' THEN 0 ELSE 1 END LIMIT 1");
        $st->execute();
        $row = $st->fetch(\PDO::FETCH_ASSOC);
        if (!$row || empty($row['config_json'])) return '';
        $cfg = json_decode((string)$row['config_json'], true);
        if (!is_array($cfg)) return '';
        $val = trim((string)($cfg[$key] ?? ''));
        if ($val === '' || strpos($val, '••••') !== false || stripos($val, 'replace') !== false) return '';
        return $val;
    } catch (\Throwable $e) {
        return '';
    }
};

// 1. WhatsApp Verification Challenge (GET)
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    $verifyToken = trim((string)($waCfg['verify_token'] ?? (getenv('WHATSAPP_VERIFY_TOKEN') ?: ($waCfg['webhook_verify_token'] ?? ''))));
    if ($verifyToken === '') {
        $verifyToken = $resolveWaDbSetting('webhook_verify_token');
    }
    if ($verifyToken === '') {
        http_response_code(503);
        echo 'WhatsApp verify token is not configured';
        exit;
    }
    $mode = $_GET['hub_mode'] ?? ($_GET['hub.mode'] ?? '');
    $token = $_GET['hub_verify_token'] ?? ($_GET['hub.verify_token'] ?? '');
    $challenge = $_GET['hub_challenge'] ?? ($_GET['hub.challenge'] ?? '');

    if ($mode === 'subscribe' && hash_equals($verifyToken, (string)$token)) {
        http_response_code(200);
        echo $challenge;
        exit;
    } else {
        http_response_code(403);
        echo 'Verification token mismatch';
        exit;
    }
}

// 2. Inbound Message / Status Webhook (POST)
if (!headers_sent()) {
    header('Content-Type: application/json; charset=utf-8');
}

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/WhatsAppInboxService.php';

use DTBrand\Database;
use DTBrand\WhatsAppInboxService;

$rawPayload = (string)file_get_contents('php://input');
$appSecret = trim((string)($waCfg['app_secret'] ?? (getenv('WHATSAPP_APP_SECRET') ?: (getenv('META_APP_SECRET') ?: ''))));
if ($appSecret === '') {
    $appSecret = $resolveWaDbSetting('app_secret');
}
if ($appSecret === '') {
    http_response_code(503);
    echo json_encode(['success' => false, 'status' => 'WEBHOOK_SECRET_NOT_CONFIGURED']);
    exit;
}

$sigHeader = trim((string)($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? ''));
$providedHex = preg_replace('/^sha256=/i', '', $sigHeader);
$expectedHex = hash_hmac('sha256', $rawPayload, $appSecret);
if ($providedHex === '' || !hash_equals($expectedHex, strtolower($providedHex))) {
    http_response_code(401);
    echo json_encode(['success' => false, 'status' => 'INVALID_WEBHOOK_SIGNATURE']);
    exit;
}

$eventData = json_decode($rawPayload, true) ?: [];
$pdo = Database::getConnection();
$processedMessages = 0;
$processedStatuses = 0;

if ($pdo !== null && !Database::isMockMode() && $rawPayload !== '') {
    $eventId = 'wa_evt_' . md5($rawPayload);
    try {
        $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
        $cols = [];
        if ($driver === 'sqlite') {
            foreach ($pdo->query('PRAGMA table_info(webhook_events)')->fetchAll(\PDO::FETCH_ASSOC) ?: [] as $cr) {
                $cols[] = (string)($cr['name'] ?? '');
            }
        } else {
            foreach ($pdo->query('SHOW COLUMNS FROM webhook_events')->fetchAll(\PDO::FETCH_ASSOC) ?: [] as $cr) {
                $cols[] = (string)($cr['Field'] ?? '');
            }
        }
        if (in_array('payload', $cols, true) && in_array('provider', $cols, true)) {
            if ($driver === 'sqlite') {
                $stmt = $pdo->prepare("
                    INSERT OR IGNORE INTO webhook_events (provider, event_id, payload, signature_valid, status, received_at)
                    VALUES ('whatsapp', ?, ?, 1, 'processed', datetime('now'))
                ");
                $stmt->execute([$eventId, $rawPayload]);
            } else {
                $stmt = $pdo->prepare("
                    INSERT INTO webhook_events (provider, event_id, payload, signature_valid, status, received_at)
                    VALUES ('whatsapp', ?, ?, 1, 'processed', CURRENT_TIMESTAMP)
                    ON DUPLICATE KEY UPDATE attempts = attempts + 1
                ");
                $stmt->execute([$eventId, $rawPayload]);
            }
        } elseif (in_array('source_gateway', $cols, true) && in_array('event_type', $cols, true)) {
            $stmt = $pdo->prepare("
                INSERT OR IGNORE INTO webhook_events (event_id, event_type, direction, source_gateway, payload_json, status)
                VALUES (?, 'whatsapp.webhook', 'inbound', 'whatsapp', ?, 'processed')
            ");
            $stmt->execute([$eventId, $rawPayload]);
        }
    } catch (\Throwable $e) {
        error_log('WhatsApp webhook_events log error: ' . $e->getMessage());
    }
    try {
        // Persist inbound messages & delivery receipts cleanly into Team Inbox (WA-11)
        foreach (($eventData['entry'] ?? []) as $entry) {
            foreach (($entry['changes'] ?? []) as $chg) {
                $val = $chg['value'] ?? [];
                $contactsByWaId = [];
                foreach (($val['contacts'] ?? []) as $c) {
                    $waId = (string)($c['wa_id'] ?? '');
                    if ($waId !== '') {
                        $contactsByWaId[$waId] = (string)($c['profile']['name'] ?? '');
                    }
                }
                foreach (($val['messages'] ?? []) as $msg) {
                    $from = (string)($msg['from'] ?? '');
                    $msgId = (string)($msg['id'] ?? '');
                    $txt = (string)($msg['text']['body'] ?? ($msg['button']['text'] ?? ($msg['interactive']['button_reply']['title'] ?? '')));
                    if ($from !== '' && $txt !== '') {
                        $r = WhatsAppInboxService::recordInboundEvent($pdo, [
                            'from' => $from,
                            'provider_msg_id' => $msgId,
                            'body' => $txt,
                            'contact_name' => $contactsByWaId[$from] ?? '',
                            'wa_config' => $waCfg,
                        ]);
                        if (!empty($r['success']) && empty($r['deduplicated'])) {
                            $processedMessages++;
                        }
                    }
                }
                foreach (($val['statuses'] ?? []) as $stObj) {
                    $pid = (string)($stObj['id'] ?? '');
                    $stVal = (string)($stObj['status'] ?? '');
                    $errTitle = (string)($stObj['errors'][0]['title'] ?? '');
                    if ($pid !== '' && $stVal !== '' && WhatsAppInboxService::applyStatusCallback($pdo, $pid, $stVal, $errTitle)) {
                        $processedStatuses++;
                    }
                }
            }
        }
    } catch (\Throwable $e) {
        error_log('WhatsApp webhook persistence error: ' . $e->getMessage());
    }
}

echo json_encode([
    'success' => true,
    'status' => 'EVENT_RECEIVED',
    'messages_processed' => $processedMessages,
    'statuses_processed' => $processedStatuses,
]);
