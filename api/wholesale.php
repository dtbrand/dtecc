<?php
/**
 * api/wholesale.php — Wholesale Bulk Lot Volume, Dashboard & Database API
 * DT Brand's & Jai Hanuman Tex — Live Production Standard
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/CustomerManager.php';
require_once __DIR__ . '/../src/OrderManager.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/PricingCalculator.php';
require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/_b2b_helpers.php';

use DTBrand\Database;
use DTBrand\Auth;
use DTBrand\CustomerManager;
use DTBrand\OrderManager;
use DTBrand\ProductCatalog;
use DTBrand\PricingCalculator;

try {
    Auth::initSession();
    $pdo = Database::getConnection();
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true) ?: [];
    $data = !empty($jsonData) ? $jsonData : $_REQUEST;

    $action = $data['action'] ?? ($_GET['action'] ?? 'get_dashboard');
    $currentUser = Auth::getCurrentUser();
    $allowedPortalRoles = ['wholesale'];

    // ── 1. GET WHOLESALER DASHBOARD & REAL DATABASE ORDERS (GET/POST) ──
    if ($action === 'get_dashboard') {
        $isAdmin = dt_api_is_admin();
        $authUserId = (int)($currentUser['id'] ?? 0);
        if (!$isAdmin && $authUserId > 0) {
            $roleUser = dt_api_require_role($allowedPortalRoles, 'access the Wholesale B2B dashboard');
            $authUserId = (int)($roleUser['id'] ?? $authUserId);
        }
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($_GET['user_id'] ?? $authUserId)) : $authUserId;
        $cust = null;
        $orders = [];
        $wallet = dt_b2b_get_wallet(null, 0);
        $kpis = [
            'total_orders' => 0,
            'lifetime_spend' => 0.0,
            'pending_orders' => 0,
            'tier' => 'Wholesale Gold Partner',
            'credit_limit' => 0.0,
            'outstanding_balance' => 0.0
        ];

        if ($isAdmin && $userId <= 0 && $pdo !== null && !Database::isMockMode()) {
            $phoneInput = trim((string)($data['phone'] ?? ($_GET['phone'] ?? '')));
            if (!empty($phoneInput)) {
                $digits = preg_replace('/\D+/', '', $phoneInput);
                if (strlen($digits) >= 10) {
                    $pStmt = $pdo->prepare("SELECT id FROM customers WHERE phone LIKE ? AND type = 'wholesale' LIMIT 1");
                    $pStmt->execute(['%' . substr($digits, -10)]);
                    $pRow = $pStmt->fetch(\PDO::FETCH_ASSOC);
                    if ($pRow && !empty($pRow['id'])) {
                        $userId = (int)$pRow['id'];
                    }
                }
            }
        }

        if ($userId > 0 && $pdo !== null && !Database::isMockMode()) {
            try {
                $stmt = $pdo->prepare("SELECT id, name, business_name, phone, email, type, city, state, tier, gstin, gst_verified, pan, credit_limit, outstanding_balance, kyc_status, created_at FROM customers WHERE id = ? LIMIT 1");
                $stmt->execute([$userId]);
                $cust = $stmt->fetch(\PDO::FETCH_ASSOC);

                if ($cust) {
                    $orders = dt_b2b_enrich_orders(OrderManager::getByCustomerOrPhone($userId, $cust['phone'] ?? ''));
                    $wallet = dt_b2b_get_wallet($pdo, $userId);

                    $spend = 0.0;
                    $pending = 0;
                    foreach ($orders as $ro) {
                        $amt = (float)($ro['total_amount'] ?? 0);
                        $spend += $amt;
                        $st = strtolower((string)($ro['status'] ?? ''));
                        if (in_array($st, ['pending', 'processing', 'unfulfilled', 'in_transit', 'dispatched', 'shipped'], true)) {
                            $pending++;
                        }
                    }

                    $kpis['total_orders'] = count($orders);
                    $kpis['lifetime_spend'] = round($spend, 2);
                    $kpis['pending_orders'] = $pending;
                    $kpis['tier'] = !empty($cust['tier']) ? $cust['tier'] : 'Wholesale Gold Partner';
                    $kpis['credit_limit'] = (float)($cust['credit_limit'] ?? 0);
                    $kpis['outstanding_balance'] = (float)($cust['outstanding_balance'] ?? 0);
                }
            } catch (\Throwable $e) {
                error_log('Wholesale get_dashboard error: ' . $e->getMessage());
            }
        }

        $personalLink = ($cust && $pdo !== null && !Database::isMockMode())
            ? dt_ensure_personal_link($pdo, $cust)
            : null;

        echo json_encode([
            'success' => true,
            'is_logged_in' => ($cust !== null),
            'user' => $cust,
            'kpis' => $kpis,
            'orders' => $orders,
            'wallet' => $wallet,
            'personal_link' => $personalLink
        ]);
        exit;
    }

    // ── 1B. GET WHOLESALER ORDERS (GET/POST) ──
    if ($action === 'get_orders') {
        $isAdmin = dt_api_is_admin();
        $authUserId = (int)($currentUser['id'] ?? 0);
        if (!$isAdmin && $authUserId <= 0) {
            echo json_encode([
                'success' => true,
                'count' => 0,
                'orders' => []
            ]);
            exit;
        }
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view Wholesale orders');
        $authUserId = $isAdmin ? $authUserId : (int)($roleUser['id'] ?? $authUserId);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($_GET['user_id'] ?? $authUserId)) : $authUserId;
        $userPhone = $isAdmin ? (string)($data['phone'] ?? ($_GET['phone'] ?? ($currentUser['phone'] ?? ''))) : (string)($roleUser['phone'] ?? '');

        $orders = dt_b2b_enrich_orders(OrderManager::getByCustomerOrPhone($userId, $userPhone));
        echo json_encode([
            'success' => true,
            'count' => count($orders),
            'orders' => $orders
        ]);
        exit;
    }

    // ── 1C. GET SINGLE ORDER DETAILS WITH LINE ITEMS & TIMELINE (GET/POST) ──
    if ($action === 'get_order_details' || $action === 'track_order') {
        $orderId = trim($data['order_id'] ?? ($data['id'] ?? ($_GET['id'] ?? ($_GET['order_id'] ?? ($_GET['order_number'] ?? '')))));
        if (empty($orderId)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Order ID or order number is required']);
            exit;
        }

        $order = OrderManager::getOrderDetails($orderId);
        if (!$order) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Order not found']);
            exit;
        }

        $isAdmin = dt_api_is_admin();
        $inputPhone = trim((string)($data['phone'] ?? ($_GET['phone'] ?? '')));
        if (!dt_b2b_authorize_order_view($action, $orderId, $order, $currentUser, $isAdmin, $inputPhone)) {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'Access denied. Order details are restricted to the verified order owner.']);
            exit;
        }

        echo json_encode([
            'success' => true,
            'order' => $order
        ]);
        exit;
    }

    // ── 2. CALCULATE BULK LOT VOLUME (GET/POST) ──
    if ($action === 'calculate_lot') {
        $productId = (int)($data['product_id'] ?? ($_GET['product_id'] ?? 0));
        $lotType = (string)($data['lot_type'] ?? ($_GET['lot_type'] ?? 'half_set'));

        $lotCalc = dt_wholesale_compute_lot($productId, $lotType);
        if (empty($lotCalc['success'])) {
            http_response_code((int)($lotCalc['http_status'] ?? 200));
            unset($lotCalc['http_status']);
            echo json_encode($lotCalc);
            exit;
        }
        unset($lotCalc['http_status']);
        echo json_encode($lotCalc);
        exit;
    }

    // ── 3. UPDATE PROFILE & PASSWORD (POST) ──
    if ($action === 'update_profile') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'update Wholesale profile');
        dt_api_require_csrf(null, $data);
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? $authUserId) : $authUserId;
        if ($userId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Please sign in to update profile']);
            exit;
        }

        $name = trim((string)($data['name'] ?? ($data['company_name'] ?? '')));
        $phone = trim((string)($data['phone'] ?? ''));
        $email = trim((string)($data['email'] ?? ''));
        $city = trim((string)($data['city'] ?? ''));
        $state = trim((string)($data['state'] ?? ''));
        $gstin = strtoupper(trim((string)($data['gstin'] ?? '')));
        $pan = strtoupper(trim((string)($data['pan'] ?? '')));

        // If this request is only changing GST details
        if (empty($name) && (!empty($gstin) || isset($data['company_name']))) {
            $name = trim((string)($data['company_name'] ?? ($currentUser['name'] ?? '')));
        }

        if (empty($name)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Full Name / Enterprise Name is required']);
            exit;
        }

        $res = Auth::updateProfile($userId, [
            'name' => $name,
            'phone' => $phone,
            'email' => $email,
            'city' => $city,
            'state' => $state,
            'gstin' => $gstin,
            'pan' => $pan
        ]);

        if (!$res['success']) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => $res['message']]);
            exit;
        }

        // Handle Password Change if requested
        $newPass = trim((string)($data['new_password'] ?? ''));
        $curPass = trim((string)($data['current_password'] ?? ''));
        if (!empty($newPass)) {
            $pRes = Auth::changePassword($userId, $curPass, $newPass);
            if (!$pRes['success']) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => $pRes['message']]);
                exit;
            }
        }

        $freshUser = CustomerManager::getById($userId);

        echo json_encode([
            'success' => true,
            'message' => 'Wholesaler profile updated successfully in live database',
            'user' => $freshUser
        ]);
        exit;
    }

    // ── 3B. UPDATE GST & TAX CONFIGURATION (POST) ──
    if ($action === 'update_gst' || $action === 'save_tax_profile') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'update Wholesale tax profile');
        dt_api_require_csrf(null, $data);
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($data['customer_id'] ?? $authUserId)) : $authUserId;
        if ($userId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Please sign in to update tax profile']);
            exit;
        }

        $compName = trim((string)($data['company_name'] ?? ($data['name'] ?? '')));
        $gstin = strtoupper(preg_replace('/\s+/', '', (string)($data['gstin'] ?? ($data['gst_number'] ?? ''))));
        $pan = strtoupper(preg_replace('/\s+/', '', (string)($data['pan'] ?? '')));

        if (!empty($gstin) && !preg_match('/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/', $gstin)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Invalid 15-character GSTIN format (e.g. 24AAAAA0000A1Z5)']);
            exit;
        }

        $updateData = ['gstin' => $gstin, 'pan' => $pan];
        if (!empty($compName)) {
            $updateData['name'] = $compName;
        }

        $res = Auth::updateProfile($userId, $updateData);
        if (!$res['success']) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => $res['message']]);
            exit;
        }

        $freshUser = CustomerManager::getById($userId);

        echo json_encode([
            'success' => true,
            'message' => 'GST & Business Tax Configuration updated in live database!',
            'gstin' => $gstin,
            'pan' => $pan,
            'company_name' => $compName,
            'user' => $freshUser
        ]);
        exit;
    }

    // ── 3C. SAVE ADDRESS BOOK (BILLING & DISPATCH) (POST) ──
    if ($action === 'save_address') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'save Wholesale address');
        dt_api_require_csrf(null, $data);
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($data['customer_id'] ?? $authUserId)) : $authUserId;

        if ($userId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Please sign in to save address']);
            exit;
        }

        $res = Auth::saveAddress($userId, $data);
        if (!$res['success']) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => $res['message']]);
            exit;
        }

        $freshUser = CustomerManager::getById($userId);
        $addresses = Auth::getCustomerAddresses($userId);

        echo json_encode([
            'success' => true,
            'message' => 'Address book updated successfully in live database!',
            'address' => $res['address'] ?? null,
            'addresses' => $addresses,
            'user' => $freshUser
        ]);
        exit;
    }

    // ── 3C-1. SET DEFAULT SHIPPING DESTINATION (POST) ──
    if ($action === 'set_default_shipping' || $action === 'set_default_address') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'update Wholesale default shipping');
        dt_api_require_csrf(null, $data);
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($data['customer_id'] ?? $authUserId)) : $authUserId;
        $addressId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
        if ($userId <= 0 || $addressId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid user and address ID required']);
            exit;
        }
        if ($pdo !== null) {
            $pdo->prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'")->execute([$userId]);
            $pdo->prepare("UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?")->execute([$addressId, $userId]);
        }
        $addresses = Auth::getCustomerAddresses($userId);
        echo json_encode(['success' => true, 'message' => 'Default shipping address updated successfully!', 'addresses' => $addresses]);
        exit;
    }

    // ── 3C-2. DELETE ADDRESS (POST) ──
    if ($action === 'delete_address' || $action === 'delete') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'delete Wholesale address');
        dt_api_require_csrf(null, $data);
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($data['customer_id'] ?? $authUserId)) : $authUserId;
        $addressId = (int)($data['id'] ?? ($data['address_id'] ?? 0));
        if ($userId <= 0 || $addressId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid user and address ID required']);
            exit;
        }
        if ($pdo !== null) {
            $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM addresses WHERE customer_id = ?");
            $cntStmt->execute([$userId]);
            $total = (int)$cntStmt->fetchColumn();
            if ($total <= 1) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Cannot delete the only saved address. At least one registered address is required.']);
                exit;
            }

            $pdo->prepare("DELETE FROM addresses WHERE id = ? AND customer_id = ? AND address_type != 'billing'")->execute([$addressId, $userId]);

            $defCheck = $pdo->prepare("SELECT id FROM addresses WHERE customer_id = ? AND is_default = 1 AND address_type != 'billing' LIMIT 1");
            $defCheck->execute([$userId]);
            if (!$defCheck->fetchColumn()) {
                $promoteStmt = $pdo->prepare("UPDATE addresses SET is_default = 1 WHERE customer_id = ? AND address_type != 'billing' ORDER BY id DESC LIMIT 1");
                $promoteStmt->execute([$userId]);
            }
        }
        $addresses = Auth::getCustomerAddresses($userId);
        echo json_encode(['success' => true, 'message' => 'Address deleted successfully!', 'addresses' => $addresses]);
        exit;
    }

    // ── 3C-3. GET ADDRESSES (GET/POST) ──
    if ($action === 'get_addresses') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view Wholesale addresses');
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($_GET['user_id'] ?? $authUserId)) : $authUserId;
        if ($isAdmin && $userId <= 0 && $pdo !== null && !Database::isMockMode()) {
            $phoneInput = trim((string)($data['phone'] ?? ($_GET['phone'] ?? '')));
            if (!empty($phoneInput)) {
                $digits = preg_replace('/\D+/', '', $phoneInput);
                if (strlen($digits) >= 10) {
                    $pStmt = $pdo->prepare("SELECT id FROM customers WHERE phone LIKE ? AND type = 'wholesale' LIMIT 1");
                    $pStmt->execute(['%' . substr($digits, -10)]);
                    $pRow = $pStmt->fetch(\PDO::FETCH_ASSOC);
                    if ($pRow && !empty($pRow['id'])) $userId = (int)$pRow['id'];
                }
            }
        }
        if ($userId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Please sign in to view addresses']);
            exit;
        }
        $addresses = Auth::getCustomerAddresses($userId);
        echo json_encode(['success' => true, 'addresses' => $addresses]);
        exit;
    }

    // ── 3D. GET FRESH PROFILE DATA (GET/POST) ──
    if ($action === 'get_profile') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view Wholesale profile');
        $isAdmin = !empty($roleUser['is_admin']);
        $authUserId = (int)($roleUser['id'] ?? 0);
        $userId = $isAdmin ? (int)($data['user_id'] ?? ($_GET['user_id'] ?? $authUserId)) : $authUserId;
        if ($isAdmin && $userId <= 0 && $pdo !== null && !Database::isMockMode()) {
            $phoneInput = trim((string)($data['phone'] ?? ($_GET['phone'] ?? '')));
            if (!empty($phoneInput)) {
                $digits = preg_replace('/\D+/', '', $phoneInput);
                if (strlen($digits) >= 10) {
                    $pStmt = $pdo->prepare("SELECT id FROM customers WHERE phone LIKE ? AND type = 'wholesale' LIMIT 1");
                    $pStmt->execute(['%' . substr($digits, -10)]);
                    $pRow = $pStmt->fetch(\PDO::FETCH_ASSOC);
                    if ($pRow && !empty($pRow['id'])) $userId = (int)$pRow['id'];
                }
            }
        }
        if ($userId <= 0) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Please sign in to view profile']);
            exit;
        }

        $freshUser = CustomerManager::getById($userId);
        $addresses = Auth::getCustomerAddresses($userId);

        echo json_encode([
            'success' => true,
            'user' => $freshUser,
            'addresses' => $addresses
        ]);
        exit;
    }

    // ── 3E. WHOLESALE WALLET LEDGER ──
    if ($action === 'get_wallet') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view Wholesale wallet');
        $userId = (int)($roleUser['id'] ?? 0);
        echo json_encode(['success' => true, 'wallet' => dt_b2b_get_wallet($pdo, $userId)]);
        exit;
    }

    if ($action === 'wallet_topup_request' || $action === 'wallet_withdraw_request') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'manage Wholesale wallet');
        dt_api_require_csrf(null, $data);
        $userId = (int)($roleUser['id'] ?? 0);
        if ($userId <= 0 || $pdo === null || Database::isMockMode()) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Wallet unavailable']);
            exit;
        }
        $amount = (float)($data['amount'] ?? 0);
        $kind = ($action === 'wallet_withdraw_request') ? 'withdraw' : 'topup';
        $note = trim((string)($data['note'] ?? ($kind === 'topup' ? 'Wholesale RTGS/UPI wallet recharge request' : 'Wholesale wallet payout request')));
        $wRes = dt_b2b_submit_wallet_request($pdo, $userId, $kind, $amount, $note);
        if (empty($wRes['success'])) {
            http_response_code(400);
            echo json_encode($wRes);
            exit;
        }
        echo json_encode(['success' => true, 'message' => 'Wholesale wallet request logged.', 'wallet' => $wRes['wallet']]);
        exit;
    }

    // ── 4. EXPORT WHOLESALE B2B RATE SHEET (JSON / CSV, ROLE-GATED) ──
    if ($action === 'export_catalog') {
        dt_api_require_role($allowedPortalRoles, 'export Wholesale B2B rate sheet');
        $format = strtolower(trim((string)($data['format'] ?? ($_GET['format'] ?? 'json'))));
        $allProducts = ProductCatalog::getAll();
        $catalog = [];

        foreach ($allProducts as $p) {
            $wsPrice = (float)($p['effective_wholesale_price'] ?? ($p['wholesale_price'] ?? 0));
            $catalog[] = [
                'id' => (int)($p['id'] ?? 0),
                'sku' => (string)($p['sku'] ?? ''),
                'name' => (string)($p['name'] ?? ''),
                'category' => (string)($p['category'] ?? ''),
                'fabric' => (string)($p['fabric'] ?? ''),
                'wholesale_price' => $wsPrice,
                'single_moq' => (int)($p['moq_lots']['single'] ?? 1),
                'half_set_moq' => (int)($p['moq_lots']['half_set'] ?? 4),
                'full_set_moq' => (int)($p['moq_lots']['full_set'] ?? 8),
                'master_bale_moq' => (int)($p['moq_lots']['master_bale'] ?? 24),
                'stock_qty' => (int)($p['stock_qty'] ?? 0),
                'image' => (string)($p['image'] ?? '')
            ];
        }

        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="DT_Brands_Wholesale_Rate_Sheet_' . date('Ymd') . '.csv"');
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['ID', 'SKU', 'Product Name', 'Category', 'Fabric', 'Wholesale Rate (INR/pc)', 'Half Set MOQ', 'Full Set MOQ', 'Master Bale MOQ', 'Stock Qty']);
            foreach ($catalog as $row) {
                $sanitized = [];
                foreach ([
                    $row['id'],
                    $row['sku'],
                    $row['name'],
                    $row['category'],
                    $row['fabric'],
                    $row['wholesale_price'],
                    $row['half_set_moq'],
                    $row['full_set_moq'],
                    $row['master_bale_moq'],
                    $row['stock_qty']
                ] as $val) {
                    $sVal = (string)$val;
                    if (isset($sVal[0]) && in_array($sVal[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
                        $sVal = "'" . $sVal;
                    }
                    $sanitized[] = $sVal;
                }
                fputcsv($out, $sanitized);
            }
            fclose($out);
            exit;
        }

        echo json_encode([
            'success' => true,
            'generated_at' => date('Y-m-d H:i:s'),
            'total_products' => count($catalog),
            'catalog' => $catalog
        ]);
        exit;
    }

    if ($action === 'get_tickets') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view Wholesale support tickets');
        $userId = (int)($roleUser['id'] ?? 0);
        echo json_encode(['success' => true, 'tickets' => dt_b2b_get_tickets($pdo, $userId, 'wholesale')]);
        exit;
    }

    if ($action === 'create_ticket' || $action === 'credit_limit_boost') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'create Wholesale support ticket');
        dt_api_require_csrf(null, $data);
        $userId = (int)($roleUser['id'] ?? 0);
        $isBoost = ($action === 'credit_limit_boost');
        $resT = dt_b2b_create_ticket(
            $pdo,
            $userId,
            'wholesale',
            (string)($data['order_id'] ?? ($isBoost ? 'CREDIT-BOOST' : 'General')),
            (string)($data['category'] ?? ($isBoost ? 'Credit Limit Boost' : 'General Query')),
            (string)($data['message'] ?? ($isBoost ? 'Partner requested B2B credit limit review/boost on wholesale portal.' : ''))
        );
        if (empty($resT['success'])) {
            http_response_code(400);
        }
        echo json_encode($resT);
        exit;
    }

    if ($action === 'get_rfqs') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'view wholesale RFQ quotes');
        $userId = (int)($roleUser['id'] ?? 0);
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'Quotations database unavailable.']);
            exit;
        }
        if (dt_api_is_admin()) {
            $rows = $pdo->query('SELECT * FROM quotations ORDER BY id DESC LIMIT 100')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        } else {
            $st = $pdo->prepare('SELECT * FROM quotations WHERE customer_id = ? ORDER BY id DESC LIMIT 50');
            $st->execute([$userId]);
            $rows = $st->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        }
        echo json_encode(['success' => true, 'quotations' => $rows]);
        exit;
    }

    if ($action === 'submit_rfq') {
        $roleUser = dt_api_require_role($allowedPortalRoles, 'submit wholesale RFQ quote');
        dt_api_require_csrf(null, $data);
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'Quotations database unavailable.']);
            exit;
        }
        $userId = (int)($roleUser['id'] ?? 0);
        $rawItems = is_array($data['items'] ?? null) ? $data['items'] : [];
        if (empty($rawItems) && !empty($data['product_id'])) {
            $rawItems = [[
                'product_id' => (int)$data['product_id'],
                'lot_type' => (string)($data['lot_type'] ?? 'full_set'),
                'lots' => max(1, (int)($data['lots'] ?? ($data['qty'] ?? 1))),
            ]];
        }
        if (empty($rawItems)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'At least one SKU / lot is required for an RFQ quote.']);
            exit;
        }

        $totalPieces = 0;
        $estimatedSubtotal = 0.0;
        $summaryLines = [];
        foreach ($rawItems as $it) {
            $pid = (int)($it['product_id'] ?? 0);
            $lotType = (string)($it['lot_type'] ?? 'full_set');
            $lots = max(1, min(500, (int)($it['lots'] ?? 1)));
            $calc = dt_wholesale_compute_lot($pid, $lotType);
            if (empty($calc['success'])) {
                http_response_code((int)($calc['http_status'] ?? 400));
                echo json_encode(['success' => false, 'message' => $calc['message'] ?? 'Invalid RFQ item']);
                exit;
            }
            $linePieces = (int)$calc['pieces'] * $lots;
            $lineSubtotal = round((float)$calc['product']['lot_subtotal'] * $lots, 2);
            $totalPieces += $linePieces;
            $estimatedSubtotal += $lineSubtotal;
            $summaryLines[] = sprintf('%s (%s x%d = %d pcs)', $calc['product']['name'], $lotType, $lots, $linePieces);
        }

        $totals = PricingCalculator::calculateOrderTotal($estimatedSubtotal, 0.0, 0.0, 5.0);
        $quoteNo = 'DT-RFQ-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $custRow = $userId > 0 ? CustomerManager::getById($userId) : null;
        $companyName = trim((string)($data['company_name'] ?? ($custRow['business_name'] ?? ($custRow['name'] ?? ($roleUser['name'] ?? 'Wholesale Partner'))))) ?: 'Wholesale Partner';
        $contactPerson = trim((string)($data['contact_person'] ?? ($custRow['name'] ?? ($roleUser['name'] ?? 'Partner')))) ?: 'Partner';
        $phone = trim((string)($data['phone'] ?? ($custRow['phone'] ?? ($roleUser['phone'] ?? ''))));
        $email = trim((string)($data['email'] ?? ($custRow['email'] ?? ($roleUser['email'] ?? ''))));
        $gst = trim((string)($data['gst_number'] ?? ($custRow['gstin'] ?? '')));
        $loc = trim((string)($data['delivery_location'] ?? ($custRow['city'] ?? 'India')));
        $notes = implode('; ', $summaryLines) . (!empty($data['notes']) ? ' | ' . trim((string)$data['notes']) : '');

        $ins = $pdo->prepare(
            'INSERT INTO quotations (quote_number, customer_id, company_name, contact_person, phone, email, gst_number, total_pieces, estimated_total, discount_offered, final_quoted_amount, delivery_location, status, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0.00, ?, ?, ?, ?)'
        );
        $ins->execute([
            $quoteNo,
            $userId > 0 ? $userId : null,
            $companyName,
            $contactPerson,
            $phone,
            $email,
            $gst,
            $totalPieces,
            round($estimatedSubtotal, 2),
            round((float)$totals['grand_total'], 2),
            $loc,
            'pending',
            $notes,
        ]);
        $qid = (int)$pdo->lastInsertId();
        echo json_encode([
            'success' => true,
            'quotation' => [
                'id' => $qid,
                'quote_number' => $quoteNo,
                'total_pieces' => $totalPieces,
                'estimated_total' => round($estimatedSubtotal, 2),
                'gst_amount' => round((float)$totals['gst'], 2),
                'final_quoted_amount' => round((float)$totals['grand_total'], 2),
                'status' => 'pending',
                'notes' => $notes,
            ],
            'message' => "Wholesale RFQ {$quoteNo} logged for pricing desk review.",
        ], JSON_PRETTY_PRINT);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Invalid wholesale action specified']);
    exit;

} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Wholesale API error: ' . $e->getMessage()]);
    exit;
}

function dt_wholesale_compute_lot(int $productId, string $lotType): array
{
    if ($productId <= 0) {
        return ['success' => false, 'http_status' => 400, 'message' => 'Product ID is required'];
    }
    $product = ProductCatalog::getById($productId);
    if (!$product) {
        return ['success' => false, 'http_status' => 404, 'message' => 'Product not found'];
    }
    $lotKeys = ['single' => 'single', 'half_set' => 'half_set', 'full_set' => 'full_set', 'master_bale' => 'master_bale'];
    if (!isset($lotKeys[$lotType])) {
        $lotType = 'half_set';
    }
    $qty = (int)($product['moq_lots'][$lotType] ?? 0);
    if ($qty <= 0) {
        if ($lotType === 'full_set') {
            $qty = max(1, (int)($product['full_set_pieces'] ?? ($product['moq'] ?? 1)));
        } elseif ($lotType === 'half_set') {
            $fsPieces = (int)($product['full_set_pieces'] ?? ($product['moq'] ?? 2));
            $qty = max(1, (int)ceil($fsPieces / 2));
        } elseif ($lotType === 'single') {
            $qty = 1;
        } elseif ($lotType === 'master_bale') {
            $fsPieces = (int)($product['full_set_pieces'] ?? ($product['moq'] ?? 10));
            $qty = max(10, $fsPieces * 4);
        }
    }
    if ($qty <= 0) {
        return ['success' => false, 'http_status' => 200, 'lot_type' => $lotType, 'message' => 'No lot size recorded for this product MOQ.'];
    }
    $unitWholesalePrice = ($lotType === 'full_set' && !empty($product['full_set_wholesale_price']) && (float)$product['full_set_wholesale_price'] > 0)
        ? (float)$product['full_set_wholesale_price']
        : (float)($product['wholesale_price'] ?? ($product['effective_wholesale_price'] ?? 0));
    if ($unitWholesalePrice <= 0) {
        return ['success' => false, 'http_status' => 200, 'lot_type' => $lotType, 'pieces' => $qty, 'message' => 'This product has no wholesale rate set yet.'];
    }
    $mrp = (float)($product['mrp'] ?? ($product['retail_price'] ?? 0));
    $subtotal = $unitWholesalePrice * $qty;
    $orderCalc = PricingCalculator::calculateOrderTotal($subtotal, 0.0, 0.0, 5.0);
    return [
        'success' => true,
        'http_status' => 200,
        'lot_type' => $lotType,
        'pieces' => $qty,
        'product' => [
            'id' => $product['id'],
            'name' => $product['name'] ?? ($product['title'] ?? ''),
            'mrp' => $mrp,
            'lot_discount_percent' => $mrp > 0 ? round((($mrp - $unitWholesalePrice) / $mrp) * 100, 2) : 0,
            'unit_wholesale_price' => $unitWholesalePrice,
            'lot_subtotal' => $orderCalc['subtotal'],
            'gst_amount' => $orderCalc['gst'],
            'lot_grand_total' => $orderCalc['grand_total'],
        ],
    ];
}
