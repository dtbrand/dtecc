<?php
/**
 * api/notifications.php — Multi-Channel Notification Engine REST API
 * Section 31 (Notification Admin)
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    if (!headers_sent()) {
        http_response_code(200);
    }
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/NotificationManager.php';
require_once __DIR__ . '/_guard.php';

$adminActor = dt_api_require_admin('manage notifications');
$currentAdminId = (int)($adminActor['id'] ?? 0);

use DTBrand\Database;
use DTBrand\NotificationManager;

try {
    $pdo = Database::getConnection();

    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true) ?: [];
    $data = !empty($jsonData) ? $jsonData : $_POST;
    $action = $data['action'] ?? ($_GET['action'] ?? '');

    $writeActions = ['save_template', 'delete_template', 'send_test', 'dispatch', 'retry', 'batch_retry', 'test_provider', 'mark_read', 'create', 'delete'];
    if (in_array($action, $writeActions, true)) {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'method_not_allowed', 'message' => 'POST required for notification mutations.']);
            exit;
        }
        dt_api_require_csrf(null, $data);
    }

    if ($pdo === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'source_state' => 'UNAVAILABLE',
            'error' => 'service_unavailable',
            'message' => 'Notifications database is unavailable.'
        ]);
        exit;
    }

    $hasNotificationsTable = false;
    try {
        $drv = (string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME);
        if ($drv === 'sqlite') {
            $hasNotificationsTable = (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='notifications'")->fetchColumn() > 0;
        } else {
            $hasNotificationsTable = (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'notifications'")->fetchColumn() > 0;
        }
    } catch (\Throwable $e) {
        $hasNotificationsTable = false;
    }

    // ─────────────────────────────────────────────────────────────
    // 1. SECTION 31 NOTIFICATION MANAGER ADMIN ACTIONS
    // ─────────────────────────────────────────────────────────────

    // AGGREGATE STATS
    if ($action === 'stats') {
        $stats = NotificationManager::getNotificationStats();
        echo json_encode(['success' => true, 'stats' => $stats]);
        exit;
    }

    // LIST TEMPLATES
    if ($action === 'templates') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'category' => $data['category'] ?? ($_GET['category'] ?? 'all'),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
        ];
        $templates = NotificationManager::getTemplates($filters);
        echo json_encode(['success' => true, 'templates' => $templates]);
        exit;
    }

    // SAVE / UPDATE TEMPLATE
    if ($action === 'save_template') {
        $saved = NotificationManager::saveTemplate($data);
        if ($saved) {
            echo json_encode(['success' => true, 'message' => 'Template saved successfully']);
        } else {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Template key, title, and content are required (or database unavailable)']);
        }
        exit;
    }

    // DELETE TEMPLATE
    if ($action === 'delete_template') {
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        $deleted = NotificationManager::deleteTemplate($id);
        if (!$deleted) {
            http_response_code(404);
        }
        echo json_encode(['success' => $deleted, 'message' => $deleted ? 'Template deleted' : 'Template not found or could not be deleted']);
        exit;
    }

    // SEND NOTIFICATION / TEST DISPATCH
    if ($action === 'send_test' || $action === 'dispatch') {
        $channel = trim((string)($data['channel'] ?? 'whatsapp'));
        $recipient = trim((string)($data['recipient'] ?? ''));
        $templateKey = trim((string)($data['template_key'] ?? ($data['content'] ?? '')));
        $variables = is_array($data['variables'] ?? null) ? $data['variables'] : (json_decode($data['variables'] ?? '[]', true) ?: []);
        $options = [
            'subject' => $data['subject'] ?? null,
            'recipient_name' => $data['recipient_name'] ?? null,
            'order_id' => !empty($data['order_id']) ? (int)$data['order_id'] : null,
            'provider' => $data['provider'] ?? null,
            'simulate_fail' => !empty($data['simulate_fail']),
            'is_test' => ($action === 'send_test'),
        ];

        if ($recipient === '' || $templateKey === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Recipient and template/content are required']);
            exit;
        }

        $result = NotificationManager::sendNotification($channel, $recipient, $templateKey, $variables, $options);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'unavailable' ? 503 : 422);
        }
        echo json_encode($result);
        exit;
    }

    // SINGLE MESSAGE RETRY
    if ($action === 'retry') {
        $logId = (int)($data['log_id'] ?? ($_GET['log_id'] ?? 0));
        if ($logId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'status' => 'invalid', 'message' => 'Valid log_id required.']);
            exit;
        }
        $result = NotificationManager::retryMessage($logId);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            $code = match ($st) {
                'not_found' => 404,
                'unavailable' => 503,
                'invalid' => 400,
                'ineligible', 'max_retries_exceeded', 'opted_out' => 409,
                default => 422,
            };
            http_response_code($code);
        }
        echo json_encode($result);
        exit;
    }

    // BATCH MESSAGE RETRY
    if ($action === 'batch_retry') {
        $logIds = is_array($data['log_ids'] ?? null) ? $data['log_ids'] : (json_decode($data['log_ids'] ?? '[]', true) ?: []);
        $result = NotificationManager::batchRetry($logIds);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            $code = match ($st) {
                'unavailable' => 503,
                'invalid' => 400,
                'ineligible', 'max_retries_exceeded', 'opted_out' => 409,
                default => 422,
            };
            http_response_code($code);
        }
        echo json_encode($result);
        exit;
    }

    // DELIVERY LOGS
    if ($action === 'logs') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'status' => $data['status'] ?? ($_GET['status'] ?? 'all'),
            'recipient' => $data['recipient'] ?? ($_GET['recipient'] ?? ''),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
            'limit' => (int)($data['limit'] ?? ($_GET['limit'] ?? 50)),
            'offset' => (int)($data['offset'] ?? ($_GET['offset'] ?? 0)),
        ];
        $logs = NotificationManager::getLogs($filters);
        echo json_encode(['success' => true, 'logs' => $logs]);
        exit;
    }

    // FAILED MESSAGES (DEAD-LETTER QUEUE)
    if ($action === 'failed') {
        $filters = [
            'channel' => $data['channel'] ?? ($_GET['channel'] ?? 'all'),
            'search' => $data['search'] ?? ($_GET['search'] ?? ''),
            'limit' => (int)($data['limit'] ?? ($_GET['limit'] ?? 50)),
        ];
        $failed = NotificationManager::getFailedMessages($filters);
        echo json_encode(['success' => true, 'failed_messages' => $failed]);
        exit;
    }

    // PROVIDERS (MANDATORY SECRET MASKING)
    if ($action === 'providers') {
        $providers = NotificationManager::getProviders();
        echo json_encode(['success' => true, 'providers' => $providers]);
        exit;
    }

    // TEST PROVIDER CONNECTIVITY
    if ($action === 'test_provider') {
        $providerKey = trim((string)($data['provider_key'] ?? ($_GET['provider_key'] ?? '')));
        if ($providerKey === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Provider key required']);
            exit;
        }
        $result = NotificationManager::testProvider($providerKey);
        if (empty($result['success'])) {
            $st = (string)($result['status'] ?? '');
            http_response_code($st === 'unavailable' ? 503 : 422);
        }
        echo json_encode($result);
        exit;
    }

    // ─────────────────────────────────────────────────────────────
    // 2. EXISTING USER NOTIFICATION ACTIONS (BELL & IN-APP)
    // ─────────────────────────────────────────────────────────────

    // MARK IN-APP NOTIFICATION AS READ (SCOPED TO CALLER, NO GLOBAL WIPE)
    if ($action === 'mark_read') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        $mode = strtolower(trim((string)($data['mode'] ?? ($data['scope'] ?? ''))));
        if ($id > 0) {
            $chk = $pdo->prepare('SELECT id, user_id, customer_id, is_read FROM notifications WHERE id = ? LIMIT 1');
            $chk->execute([$id]);
            $row = $chk->fetch(\PDO::FETCH_ASSOC);
            if (!is_array($row)) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'not_found', 'message' => 'Notification not found.']);
                exit;
            }
            $rowUserId = (int)($row['user_id'] ?? 0);
            $rowCustId = (int)($row['customer_id'] ?? 0);
            $isOwnOrAdminBroadcast = ($rowCustId === 0) && ($rowUserId === $currentAdminId || $rowUserId === 0);
            if (!$isOwnOrAdminBroadcast) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'forbidden_notification_scope', 'message' => 'You cannot modify notifications belonging to another account.']);
                exit;
            }
            $stmt = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND is_read = 0');
            $stmt->execute([$id]);
            $affected = $stmt->rowCount();
            echo json_encode(['success' => true, 'affected_count' => $affected, 'message' => $affected > 0 ? 'Notification marked as read' : 'Notification already read']);
            exit;
        }
        if ($mode !== 'all_own') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'id_or_mode_required', 'message' => 'Provide notification id or mode=all_own.']);
            exit;
        }
        $stmt = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND (user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0)))');
        $stmt->execute([$currentAdminId]);
        $affected = $stmt->rowCount();
        echo json_encode(['success' => true, 'affected_count' => $affected, 'message' => "Marked {$affected} notification(s) as read"]);
        exit;
    }

    // CREATE IN-APP NOTIFICATION
    if ($action === 'create') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $title = trim((string)($data['title'] ?? ''));
        $message = trim((string)($data['message'] ?? ''));
        $type = trim((string)($data['type'] ?? 'info'));
        $link = trim((string)($data['link'] ?? ''));
        $userId = !empty($data['user_id']) ? (int)$data['user_id'] : null;
        $customerId = !empty($data['customer_id']) ? (int)$data['customer_id'] : null;

        if ($title === '' || $message === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Title and message are required']);
            exit;
        }

        $now = date('Y-m-d H:i:s');
        $stmt = $pdo->prepare('
            INSERT INTO notifications (user_id, customer_id, type, title, message, link, is_read, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        ');
        $stmt->execute([$userId, $customerId, $type, $title, $message, $link, $now]);
        $notifId = (int)$pdo->lastInsertId();

        echo json_encode([
            'success' => true,
            'notification_id' => $notifId,
            'message' => 'Notification created successfully'
        ]);
        exit;
    }

    // DELETE IN-APP NOTIFICATION (SCOPED)
    if ($action === 'delete') {
        if (!$hasNotificationsTable) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'notifications_table_missing', 'message' => 'Notifications table is unavailable.']);
            exit;
        }
        $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid notification ID required']);
            exit;
        }
        $chk = $pdo->prepare('SELECT id, user_id, customer_id FROM notifications WHERE id = ? LIMIT 1');
        $chk->execute([$id]);
        $row = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!is_array($row)) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Notification not found']);
            exit;
        }
        $rowUserId = (int)($row['user_id'] ?? 0);
        $rowCustId = (int)($row['customer_id'] ?? 0);
        $isOwnOrAdminBroadcast = ($rowCustId === 0) && ($rowUserId === $currentAdminId || $rowUserId === 0);
        if (!$isOwnOrAdminBroadcast) {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'forbidden_notification_scope', 'message' => 'You cannot delete notifications belonging to another account.']);
            exit;
        }
        $stmt = $pdo->prepare('DELETE FROM notifications WHERE id = ?');
        $stmt->execute([$id]);
        echo json_encode(['success' => true, 'affected_count' => $stmt->rowCount(), 'message' => 'Notification deleted']);
        exit;
    }

    // ─────────────────────────────────────────────────────────────
    // 3. DEFAULT GET FEED (BELL / HEADER POLLING — SCOPED TO CALLER)
    // ─────────────────────────────────────────────────────────────
    $limit = isset($_GET['limit']) ? max(1, min(200, (int)$_GET['limit'])) : 20;
    $unreadOnly = !empty($_GET['unread_only']);

    $notifications = [];
    $unreadCount = 0;

    if ($hasNotificationsTable) {
        $scopeSql = '(user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0)))';
        $whereSql = $unreadOnly ? "WHERE {$scopeSql} AND is_read = 0" : "WHERE {$scopeSql}";
        $stmt = $pdo->prepare("SELECT * FROM notifications {$whereSql} ORDER BY id DESC LIMIT {$limit}");
        $stmt->execute([$currentAdminId]);
        $notifications = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

        $cntStmt = $pdo->prepare("SELECT COUNT(*) AS unread FROM notifications WHERE {$scopeSql} AND is_read = 0");
        $cntStmt->execute([$currentAdminId]);
        $cntRow = $cntStmt->fetch(\PDO::FETCH_ASSOC);
        $unreadCount = (int)($cntRow['unread'] ?? 0);
    }

    echo json_encode([
        'success' => true,
        'source_state' => count($notifications) > 0 ? 'REAL_DATA' : 'EMPTY',
        'unread_count' => $unreadCount,
        'notifications' => $notifications
    ], JSON_PRETTY_PRINT);
    exit;

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'notifications_api');
}
