<?php
/**
 * api/stock_alerts.php — Real Back-in-Stock Alert Subscriptions API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\ProductCatalog;

try {
    Auth::initSession();
    $authCtx = Auth::resolveVerifiedUserRole();
    $currentUser = $authCtx['user'];
    $userRole = $authCtx['role'];
    $isAdmin = $authCtx['is_admin'];
    $authUserId = (int)($currentUser['id'] ?? 0);

    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true);
    $data = is_array($jsonData) ? $jsonData : (!empty($_POST) ? $_POST : $_GET);
    $action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? ($method === 'GET' ? 'list' : 'subscribe')))));

    $db = Database::getConnection();
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'error' => 'database_unavailable',
            'message' => 'Stock alerts require live database connectivity.'
        ], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'list') {
        if (!$isAdmin && $authUserId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'message' => 'Sign in to view your stock alerts.'], JSON_PRETTY_PRINT);
            exit;
        }
        $pid = (int)($_GET['product_id'] ?? 0);
        if ($isAdmin) {
            if ($pid > 0) {
                $stmt = $db->prepare("SELECT * FROM `stock_alerts` WHERE product_id = ? ORDER BY id DESC LIMIT 100");
                $stmt->execute([$pid]);
            } else {
                $stmt = $db->query("SELECT * FROM `stock_alerts` ORDER BY id DESC LIMIT 100");
            }
        } else {
            $stmt = $db->prepare("SELECT * FROM `stock_alerts` WHERE customer_id = ? ORDER BY id DESC LIMIT 100");
            $stmt->execute([$authUserId]);
        }
        $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        echo json_encode(['success' => true, 'alerts' => $rows, 'count' => count($rows)], JSON_PRETTY_PRINT);
        exit;
    }

    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST method required.'], JSON_PRETTY_PRINT);
        exit;
    }

    if ($authUserId > 0 || $isAdmin || !empty($_SESSION['csrf_token'])) {
        dt_api_require_csrf(null, $data);
    }

    if ($action === 'cancel') {
        $alertId = (int)($data['id'] ?? ($data['alert_id'] ?? 0));
        if ($alertId <= 0 || (!$isAdmin && $authUserId <= 0)) {
            http_response_code($authUserId <= 0 && !$isAdmin ? 401 : 400);
            echo json_encode(['success' => false, 'message' => 'Valid alert ID and session required.'], JSON_PRETTY_PRINT);
            exit;
        }
        if ($isAdmin) {
            $upd = $db->prepare("UPDATE `stock_alerts` SET status = 'cancelled' WHERE id = ?");
            $upd->execute([$alertId]);
        } else {
            $upd = $db->prepare("UPDATE `stock_alerts` SET status = 'cancelled' WHERE id = ? AND customer_id = ?");
            $upd->execute([$alertId, $authUserId]);
        }
        if ($upd->rowCount() <= 0) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Alert not found or unauthorized.'], JSON_PRETTY_PRINT);
            exit;
        }
        echo json_encode(['success' => true, 'status' => 'cancelled'], JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'subscribe') {
        $productId = (int)($data['product_id'] ?? 0);
        $variantId = !empty($data['variant_id']) ? (int)$data['variant_id'] : null;
        if ($productId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Invalid product ID.'], JSON_PRETTY_PRINT);
            exit;
        }

        $product = ProductCatalog::getById($productId);
        if (!$product) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product not found.'], JSON_PRETTY_PRINT);
            exit;
        }

        if (in_array($userRole, ['guest', 'customer', 'reseller'], true) && ($product['selling_type'] ?? 'single_piece') === 'full_set') {
            http_response_code(403);
            echo json_encode(['success' => false, 'message' => 'Trade access required for Full Set items.'], JSON_PRETTY_PRINT);
            exit;
        }

        $email = trim((string)($data['email'] ?? ($currentUser['email'] ?? '')));
        $rawPhone = preg_replace('/\D+/', '', (string)($data['phone'] ?? ($currentUser['phone'] ?? '')));
        $phone = strlen($rawPhone) >= 10 ? substr($rawPhone, -10) : '';

        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(422);
            echo json_encode(['success' => false, 'message' => 'Please enter a valid email address.'], JSON_PRETTY_PRINT);
            exit;
        }
        if ($email === '' && $phone === '') {
            http_response_code(422);
            echo json_encode(['success' => false, 'message' => 'Enter an email address or 10-digit WhatsApp/mobile number.'], JSON_PRETTY_PRINT);
            exit;
        }

        $sku = trim((string)($product['sku'] ?? ''));
        if ($variantId !== null && !empty($product['variants'])) {
            foreach ((array)$product['variants'] as $vr) {
                if ((int)($vr['id'] ?? 0) === $variantId && !empty($vr['sku'])) {
                    $sku = (string)$vr['sku'];
                    break;
                }
            }
        }

        // Idempotent pending alert check
        $findSql = "SELECT id FROM `stock_alerts` WHERE product_id = ? AND status = 'pending' AND ((customer_id IS NOT NULL AND customer_id = ?) OR (contact_phone <> '' AND contact_phone = ?) OR (contact_email <> '' AND contact_email = ?)) LIMIT 1";
        $findStmt = $db->prepare($findSql);
        $findStmt->execute([$productId, $authUserId > 0 ? $authUserId : -1, $phone !== '' ? $phone : '__none__', $email !== '' ? $email : '__none__']);
        $existingId = (int)$findStmt->fetchColumn();
        if ($existingId > 0) {
            echo json_encode([
                'success' => true,
                'alert_id' => $existingId,
                'duplicate' => true,
                'message' => 'You are already subscribed for restock notification on this item.'
            ], JSON_PRETTY_PRINT);
            exit;
        }

        $ins = $db->prepare("INSERT INTO `stock_alerts` (customer_id, product_id, variant_id, sku, contact_email, contact_phone, user_role, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')");
        $ins->execute([
            $authUserId > 0 ? $authUserId : null,
            $productId,
            $variantId,
            $sku,
            $email,
            $phone,
            $userRole
        ]);

        echo json_encode([
            'success' => true,
            'alert_id' => (int)$db->lastInsertId(),
            'message' => 'Restock alert saved. We will notify you as soon as this SKU is back in stock.'
        ], JSON_PRETTY_PRINT);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Unsupported action.'], JSON_PRETTY_PRINT);
} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Unable to process stock alert request.'], JSON_PRETTY_PRINT);
}
