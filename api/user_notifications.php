<?php
/**
 * api/user_notifications.php — Owner-scoped customer notification inbox & preferences.
 */

require_once __DIR__ . '/cors.php';
cors_json();
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';

use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();
$user = Auth::getCurrentUser();
if (!is_array($user) || empty($user['id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Sign in required.']);
    exit;
}

$uid = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$raw = file_get_contents('php://input');
$body = ($method === 'POST' && is_string($raw)) ? (json_decode($raw, true) ?: $_POST) : [];
$action = strtolower((string)($_GET['action'] ?? $body['action'] ?? 'inbox'));

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'db_unavailable', 'notifications' => []]);
    exit;
}

try {
    if ($method === 'GET' || $action === 'inbox') {
        $st = $pdo->prepare(
            'SELECT id, title, body, category, deep_link, is_read, created_at FROM user_notification_inbox WHERE user_id = ? ORDER BY id DESC LIMIT 50'
        );
        $st->execute([$uid]);
        echo json_encode(['success' => true, 'notifications' => $st->fetchAll(\PDO::FETCH_ASSOC) ?: []]);
        exit;
    }

    if ($action === 'mark_read') {
        $id = (int)($body['id'] ?? 0);
        if ($id <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Notification ID required.']);
            exit;
        }
        $pdo->prepare('UPDATE user_notification_inbox SET is_read = 1, read_at = NOW() WHERE id = ? AND user_id = ?')
            ->execute([$id, $uid]);
        echo json_encode(['success' => true, 'message' => 'Marked as read.']);
        exit;
    }

    if ($action === 'save_preferences') {
        $orders = (isset($body['orders_enabled']) && (string)$body['orders_enabled'] === '0') ? 0 : 1;
        $offers = (isset($body['offers_enabled']) && (string)$body['offers_enabled'] === '0') ? 0 : 1;
        $wa = (isset($body['whatsapp_enabled']) && (string)$body['whatsapp_enabled'] === '0') ? 0 : 1;
        $pdo->prepare(
            'INSERT INTO notification_preferences (user_id, orders_enabled, offers_enabled, whatsapp_enabled)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               orders_enabled = VALUES(orders_enabled),
               offers_enabled = VALUES(offers_enabled),
               whatsapp_enabled = VALUES(whatsapp_enabled)'
        )->execute([$uid, $orders, $offers, $wa]);
        echo json_encode(['success' => true, 'message' => 'Notification preferences saved.']);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Unsupported action.']);
} catch (\Throwable $e) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'error' => 'migration_required',
        'message' => 'User notification tables are not yet migrated.',
        'notifications' => [],
    ]);
}
