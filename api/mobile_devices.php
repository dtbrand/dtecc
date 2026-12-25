<?php
/**
 * api/mobile_devices.php — Register/unregister mobile push tokens with consent.
 */

require_once __DIR__ . '/cors.php';
cors_json();
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';

use DTBrand\Auth;
use DTBrand\Database;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'POST required.']);
    exit;
}

Auth::initSession();
$user = Auth::getCurrentUser();
$raw = file_get_contents('php://input');
$body = is_string($raw) ? (json_decode($raw, true) ?: $_POST) : $_POST;

$action = strtolower((string)($body['action'] ?? $_GET['action'] ?? 'register'));
$platform = strtolower((string)($body['platform'] ?? 'android'));
$token = trim((string)($body['token'] ?? $body['push_token'] ?? ''));

if (!in_array($platform, ['android', 'ios', 'web'], true)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid platform.']);
    exit;
}
if (strlen($token) < 8 || strlen($token) > 512) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Valid device token required.']);
    exit;
}

$deviceId = substr(trim((string)($body['device_id'] ?? hash('sha256', $token))), 0, 128);
$userId = is_array($user) ? ((int)($user['id'] ?? 0) ?: null) : null;
$consent = (isset($body['consent']) && (string)$body['consent'] === '0') ? 0 : 1;

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'db_unavailable', 'message' => 'Database unavailable.']);
    exit;
}

try {
    if ($action === 'unregister') {
        $st = $pdo->prepare('UPDATE mobile_devices SET is_active = 0 WHERE device_id = ? AND platform = ?');
        $st->execute([$deviceId, $platform]);
        echo json_encode(['success' => true, 'message' => 'Device unregistered.']);
        exit;
    }

    $st = $pdo->prepare(
        'INSERT INTO mobile_devices (user_id, device_id, platform, push_token, marketing_consent, is_active, last_seen_at)
         VALUES (?, ?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE
           user_id = VALUES(user_id),
           push_token = VALUES(push_token),
           marketing_consent = VALUES(marketing_consent),
           is_active = 1,
           last_seen_at = NOW()'
    );
    $st->execute([$userId, $deviceId, $platform, $token, $consent]);
    echo json_encode(['success' => true, 'message' => 'Device registered for notifications.']);
} catch (\Throwable $e) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'error' => 'migration_required',
        'message' => 'mobile_devices table not yet migrated.',
    ]);
}
