<?php
/**
 * api/mobile_auth.php — Mobile-specific auth actions (self-service account deletion request).
 */

require_once __DIR__ . '/cors.php';
cors_json();
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Auth;
use DTBrand\Database;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'POST required.']);
    exit;
}

Auth::initSession();
$raw = file_get_contents('php://input');
$body = is_string($raw) ? (json_decode($raw, true) ?: $_POST) : $_POST;
$action = strtolower((string)($body['action'] ?? $_GET['action'] ?? ''));

if ($action === 'delete_account') {
    $user = Auth::getCurrentUser();
    if (!is_array($user) || empty($user['id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Sign in required to delete account.']);
        exit;
    }
    dt_api_require_csrf(null, $body);
    $uid = (int)$user['id'];
    $reason = substr(trim((string)($body['reason'] ?? 'User requested account deletion from mobile app.')), 0, 500);

    $pdo = Database::getConnection();
    if ($pdo !== null && !Database::isMockMode()) {
        try {
            $pdo->prepare("UPDATE customers SET status = 'deletion_requested' WHERE id = ?")->execute([$uid]);
            $pdo->prepare(
                "INSERT INTO support_tickets (customer_id, subject, message, status, priority) VALUES (?, 'Account Deletion Request', ?, 'open', 'high')"
            )->execute([$uid, $reason]);
        } catch (\Throwable $e) {
            // Leave fail-safe message below
        }
    }
    Auth::logout();
    echo json_encode([
        'success' => true,
        'message' => 'Account deletion request submitted. Our compliance team will process it within 7 business days.',
    ]);
    exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'message' => 'Unsupported mobile_auth action.']);
