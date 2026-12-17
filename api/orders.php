<?php
/**
 * api/orders.php — Order Creation & Tracking API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/PricingCalculator.php';
require_once __DIR__ . '/../src/OrderManager.php';
require_once __DIR__ . '/../src/CheckoutManager.php';
require_once __DIR__ . '/../src/PaymentManager.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\OrderManager;
use DTBrand\CheckoutManager;
use DTBrand\PaymentManager;
use DTBrand\Database;
use DTBrand\Auth;

function dt_orders_table_columns(\PDO $pdo, string $table): array
{
    if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
        return [];
    }
    try {
        $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
        if ($driver === 'sqlite') {
            $rows = $pdo->query('PRAGMA table_info("' . $table . '")')->fetchAll(\PDO::FETCH_ASSOC);
            return array_map(static fn($r) => strtolower((string)($r['name'] ?? '')), $rows ?: []);
        }
        $rows = $pdo->query("SHOW COLUMNS FROM `{$table}`")->fetchAll(\PDO::FETCH_ASSOC);
        return array_map(static fn($r) => strtolower((string)($r['Field'] ?? '')), $rows ?: []);
    } catch (\Throwable $e) {
        return [];
    }
}

function dt_orders_returns_table(\PDO $pdo): ?string
{
    foreach (['order_returns', 'returns'] as $tbl) {
        if (!empty(dt_orders_table_columns($pdo, $tbl))) {
            return $tbl;
        }
    }
    return null;
}

try {
    Auth::initSession();
    $method = $_SERVER['REQUEST_METHOD'];

    // Track order or list orders
    if ($method === 'GET') {
        $action = trim($_GET['action'] ?? '');
        if ($action === 'analytics') {
            // Admin-only: shop-wide revenue. The only caller is the admin
            // dashboard chart (admin/Asset/js/admin.js).
            dt_api_require_admin('view order analytics');

            // `range` used to be read and then ignored: both queries below
            // summed the whole order book, so 1W, 1M and 1Y all returned the
            // same lifetime figure. Each range now maps to a real window, and
            // the previous window of equal length comes back with it so the
            // caller can show a genuine growth number.
            $range = strtoupper(trim((string)($_GET['range'] ?? '1M')));
            $windows = ['1W' => 7, '1M' => 30, '1Y' => 365, 'ALL' => 0];
            if (!array_key_exists($range, $windows)) { $range = '1M'; }
            $days = $windows[$range];

            $pdo = Database::getConnection();
            $totalSales = 0.0;
            $orderCount = 0;
            $prevSales  = 0.0;
            $prevCount  = 0;
            // fulfillment_status != 'cancelled' evaluates to NULL, not TRUE, for
            // a NULL row, so NULL-status orders were silently dropped from both
            // aggregates. COALESCE keeps them counted.
            $notCancelled = "COALESCE(`fulfillment_status`, 'unfulfilled') <> 'cancelled'";
            if ($pdo !== null && !Database::isMockMode()) {
                try {
                    $curWhere  = $notCancelled;
                    $prevWhere = null;
                    $curParams = [];
                    $prevParams = [];
                    if ($days > 0) {
                        $curStart = date('Y-m-d 00:00:00', strtotime('-' . ($days - 1) . ' days'));
                        $prevStart = date('Y-m-d 00:00:00', strtotime('-' . (($days * 2) - 1) . ' days'));
                        $curWhere .= ' AND created_at >= ?';
                        $curParams[] = $curStart;
                        $prevWhere = $notCancelled . ' AND created_at >= ? AND created_at < ?';
                        $prevParams = [$prevStart, $curStart];
                    }
                    $curStmt = $pdo->prepare(
                        "SELECT COALESCE(SUM(total_amount), 0) AS s, COUNT(*) AS c FROM orders WHERE {$curWhere}"
                    );
                    $curStmt->execute($curParams);
                    $row = $curStmt->fetch(\PDO::FETCH_ASSOC) ?: [];
                    $totalSales = (float)($row['s'] ?? 0);
                    $orderCount = (int)($row['c'] ?? 0);

                    if ($prevWhere !== null) {
                        $pStmt = $pdo->prepare(
                            "SELECT COALESCE(SUM(total_amount), 0) AS s, COUNT(*) AS c FROM orders WHERE {$prevWhere}"
                        );
                        $pStmt->execute($prevParams);
                        $pRow = $pStmt->fetch(\PDO::FETCH_ASSOC) ?: [];
                        $prevSales = (float)($pRow['s'] ?? 0);
                        $prevCount = (int)($pRow['c'] ?? 0);
                    }
                } catch (\Throwable $e) {
                    error_log('Order analytics query failed: ' . $e->getMessage());
                }
            }
            $growth = $prevSales > 0
                ? round((($totalSales - $prevSales) / $prevSales) * 100, 1)
                : ($totalSales > 0 ? 100.0 : 0.0);
            echo json_encode([
                'success'          => true,
                'range'            => $range,
                'days'             => $days,
                'total_sales'      => round($totalSales, 2),
                'order_count'      => $orderCount,
                'prev_total_sales' => round($prevSales, 2),
                'prev_order_count' => $prevCount,
                'growth_pct'       => $growth,
            ]);
            exit;
        }

        if ($action === 'returns_list') {
            dt_api_require_admin('list returns & RMAs');
            $pdo = Database::getConnection();
            if ($pdo === null || Database::isMockMode()) {
                http_response_code(503);
                echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
                exit;
            }
            $retTable = dt_orders_returns_table($pdo);
            if ($retTable === null) {
                echo json_encode(['success' => true, 'returns' => []]);
                exit;
            }
            $ordCols = dt_orders_table_columns($pdo, 'orders');
            $joinSelect = [
                'r.*',
                'o.customer_name AS order_customer_name',
                'o.total_amount AS order_total',
                'o.payment_method',
            ];
            $joinSelect[] = in_array('city', $ordCols, true)
                ? 'o.city'
                : (in_array('shipping_city', $ordCols, true) ? 'o.shipping_city AS city' : "'' AS city");
            $joinSelect[] = in_array('state', $ordCols, true)
                ? 'o.state'
                : (in_array('shipping_state', $ordCols, true) ? 'o.shipping_state AS state' : "'' AS state");
            $joinSelect[] = in_array('tracking_number', $ordCols, true)
                ? 'o.tracking_number'
                : (in_array('awb_number', $ordCols, true) ? 'o.awb_number AS tracking_number' : "'' AS tracking_number");
            $joinSelect[] = in_array('courier_name', $ordCols, true)
                ? 'o.courier_name'
                : (in_array('courier_partner', $ordCols, true) ? 'o.courier_partner AS courier_name' : "'' AS courier_name");
            $joinSelect[] = in_array('fulfillment_status', $ordCols, true)
                ? 'o.fulfillment_status'
                : (in_array('order_status', $ordCols, true) ? 'o.order_status AS fulfillment_status' : "'' AS fulfillment_status");

            $stmt = $pdo->query(
                'SELECT ' . implode(', ', $joinSelect)
                . " FROM {$retTable} r LEFT JOIN orders o ON UPPER(r.order_number) = UPPER(o.order_number)"
                . ' ORDER BY r.id DESC LIMIT 200'
            );
            $rows = $stmt ? ($stmt->fetchAll(\PDO::FETCH_ASSOC) ?: []) : [];
            foreach ($rows as &$r) {
                if (empty($r['customer_name']) && !empty($r['order_customer_name'])) {
                    $r['customer_name'] = $r['order_customer_name'];
                }
                unset($r['order_customer_name']);
            }
            unset($r);
            echo json_encode(['success' => true, 'returns' => $rows]);
            exit;
        }

        // Customer Order History (My Orders) - Requires customer authentication
        if ($action === 'my_orders') {
            $currentUser = Auth::getCurrentUser();
            $isAdmin = dt_api_is_admin();
            $authUserId = (int)($currentUser['id'] ?? 0);

            if ($isAdmin) {
                $targetPhone = (string)($currentUser['phone'] ?? ($_GET['phone'] ?? ''));
                $targetId = (int)($currentUser['id'] ?? ($_GET['customer_id'] ?? 0));

                if ($targetId <= 0 && !empty($targetPhone)) {
                    $pdo = Database::getConnection();
                    if ($pdo !== null && !Database::isMockMode()) {
                        $digits = preg_replace('/\D+/', '', $targetPhone);
                        if (strlen($digits) >= 10) {
                            $pStmt = $pdo->prepare("SELECT id, phone FROM customers WHERE phone LIKE ? LIMIT 1");
                            $pStmt->execute(['%' . substr($digits, -10)]);
                            $pRow = $pStmt->fetch(\PDO::FETCH_ASSOC);
                            if ($pRow && !empty($pRow['id'])) {
                                $targetId = (int)$pRow['id'];
                                $targetPhone = (string)$pRow['phone'];
                            }
                        }
                    }
                }
            } else {
                $targetId = $authUserId;
                $targetPhone = (string)($currentUser['phone'] ?? '');
            }

            if ($targetId <= 0) {
                http_response_code(401);
                echo json_encode(['success' => false, 'error' => 'unauthorized', 'message' => 'Customer authentication required. Please sign in to view your orders.']);
                exit;
            }

            $orders = OrderManager::getByCustomerOrPhone($targetId, $targetPhone);
            echo json_encode([
                'success' => true,
                'count'   => count($orders),
                'orders'  => $orders
            ]);
            exit;
        }

        // Single Order Details with full line items & timeline history
        if ($action === 'details' || $action === 'get_order_details') {
            $orderId = trim($_GET['order_id'] ?? ($_GET['id'] ?? ($_GET['order_number'] ?? '')));
            if ($orderId === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID or order number required.']);
                exit;
            }

            $currentUser = Auth::getCurrentUser();
            $isAdmin = dt_api_is_admin();

            // Unauthenticated visitors cannot view order details; require login immediately
            if (!$isAdmin) {
                $userId = (int)($currentUser['id'] ?? 0);
                if ($userId <= 0) {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'error' => 'unauthorized', 'message' => 'Sign in required to view order details. For guest order tracking, please use track order with order number and phone number.']);
                    exit;
                }
            }

            $order = OrderManager::getOrderDetails($orderId);
            if (!$order) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Order not found.']);
                exit;
            }

            // Security verification: must be admin OR verified order owner
            if (!$isAdmin) {
                $userId = (int)($currentUser['id'] ?? 0);

                $userPhone = (string)($currentUser['phone'] ?? '');
                $digits = static function ($v) {
                    $d = preg_replace('/\D+/', '', (string)$v);
                    return strlen($d) > 10 ? substr($d, -10) : $d;
                };

                $orderCustId = (int)($order['customer_id'] ?? 0);
                $isOwner = ($orderCustId === $userId)
                    || (!empty($userPhone) && $digits($order['customer_phone'] ?? '') !== '' && $digits($order['customer_phone'] ?? '') === $digits($userPhone));

                if (!$isOwner) {
                    http_response_code(403);
                    echo json_encode(['success' => false, 'message' => 'Access denied to this order record.']);
                    exit;
                }
            }

            echo json_encode(['success' => true, 'order' => $order]);
            exit;
        }

        $orderNumber = trim($_GET['order_number'] ?? '');
        $phone = trim($_GET['phone'] ?? '');

        // Self-service order tracking. A buyer must present BOTH the order number
        // and the phone number on that order, so knowing one alone reveals
        // nothing. Order numbers are sequential (DT-ORD-90281, DT-ORD-89412...),
        // so accepting an order number by itself let anyone walk the whole order
        // book — names, phone numbers, addresses and amounts. Requiring the pair
        // keeps the feature usable without making it enumerable.
        if ($orderNumber !== '' && $phone !== '' && !dt_api_is_admin()) {
            $order = OrderManager::getByOrderNumber($orderNumber);
            $digits = static function ($v) {
                $d = preg_replace('/\D+/', '', (string)$v);
                return strlen($d) > 10 ? substr($d, -10) : $d;
            };
            if ($order && $digits($order['customer_phone'] ?? '') !== '' &&
                $digits($order['customer_phone'] ?? '') === $digits($phone)) {
                echo json_encode(['success' => true, 'order' => $order]);
            } else {
                // Deliberately identical for "no such order" and "wrong phone",
                // so this cannot be used to test whether an order exists.
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'No order found for that order number and phone number.']);
            }
            exit;
        }

        // Everything below reads other people's orders in bulk, so it is
        // admin-only. None of these had any authentication: a bare
        // GET /api/orders.php returned OrderManager::getAll() — every order in
        // the shop with customer names, phone numbers and totals — and
        // ?phone= let anyone dump a given customer's full order history.
        dt_api_require_admin('read order records');

        if (!empty($orderNumber)) {
            $order = OrderManager::getByOrderNumber($orderNumber);
            if ($order) {
                echo json_encode(['success' => true, 'order' => $order]);
            } else {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Order not found.']);
            }
            exit;
        }

        if (!empty($phone)) {
            $orders = OrderManager::getByPhone($phone);
            echo json_encode(['success' => true, 'count' => count($orders), 'orders' => $orders]);
            exit;
        }

        echo json_encode(['success' => true, 'orders' => OrderManager::getAll()]);
        exit;
    }

    // Order Actions (Create, Update Status, Delete)
    if ($method === 'POST') {
        $rawInput = file_get_contents('php://input');
        $jsonData = json_decode($rawInput, true);
        $data = is_array($jsonData) ? $jsonData : $_POST;
        if (empty($data) && !empty($rawInput)) {
            parse_str($rawInput, $data);
        }

        $action = trim($data['action'] ?? 'create');

        // Update Order Status / Tracking
        if ($action === 'update_status') {
            // Admin-only: the caller is the admin order screen
            // (admin/orders/assets/js/order-status.js). Unauthenticated, this let
            // anyone mark any order paid, dispatched or cancelled.
            dt_api_require_admin('update an order');
            dt_api_require_csrf(null, $data);

            $orderId = $data['order_id'] ?? ($data['id'] ?? '');
            $status = trim($data['status'] ?? 'processing');
            $tracking = !empty($data['tracking_number']) ? trim($data['tracking_number']) : null;
            $courier = !empty($data['courier_name']) ? trim($data['courier_name']) : null;

            if (empty($orderId)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID required.']);
                exit;
            }

            $ok = OrderManager::updateStatus($orderId, $status, $tracking, $courier);
            $updatedOrder = $ok ? OrderManager::getOrderDetails($orderId) : null;
            echo json_encode([
                'success' => $ok,
                'order_id' => $orderId,
                'status' => $status,
                'order' => $updatedOrder,
                'message' => $ok ? 'Order status updated in live database.' : 'Failed to update order status.'
            ]);
            exit;
        }

        // Cancel Order & Atomic Reservation/Stock Restoration
        if ($action === 'cancel') {
            dt_api_require_csrf(null, $data);
            $orderId = $data['order_id'] ?? ($data['id'] ?? ($data['order_number'] ?? ''));
            if (empty($orderId)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID or order number required.']);
                exit;
            }
            $isAdmin = dt_api_is_admin();
            $currentUser = Auth::getCurrentUser();
            if (!$isAdmin) {
                $uid = (int)($currentUser['id'] ?? 0);
                if ($uid <= 0) {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'error' => 'unauthorized', 'message' => 'Sign in required to cancel an order.']);
                    exit;
                }
                $ord = OrderManager::getOrderDetails($orderId);
                if (!$ord) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Order not found.']);
                    exit;
                }
                $digits = static function ($v) {
                    $d = preg_replace('/\D+/', '', (string)$v);
                    return strlen($d) > 10 ? substr($d, -10) : $d;
                };
                $uPhone = (string)($currentUser['phone'] ?? '');
                $isOwner = ((int)($ord['customer_id'] ?? 0) === $uid)
                    || ($uPhone !== '' && $digits($ord['customer_phone'] ?? '') === $digits($uPhone));
                if (!$isOwner) {
                    http_response_code(403);
                    echo json_encode(['success' => false, 'message' => 'Access denied.']);
                    exit;
                }
                $curFul = strtolower(trim((string)($ord['fulfillment_status'] ?? 'processing')));
                if (!in_array($curFul, ['pending', 'processing', 'unfulfilled'], true)) {
                    http_response_code(409);
                    echo json_encode(['success' => false, 'message' => 'Order cannot be self-cancelled after dispatch. Contact support.']);
                    exit;
                }
            }
            $actor = $isAdmin
                ? ((string)($_SESSION['admin_user']['email'] ?? $_SESSION['admin_email'] ?? 'Admin'))
                : ((string)($currentUser['name'] ?? 'Customer'));
            $reason = trim((string)($data['reason'] ?? 'Order cancelled'));
            $cancelRes = OrderManager::cancelOrder($orderId, $reason, $actor);
            if (empty($cancelRes['success'])) {
                http_response_code((int)($cancelRes['http_status'] ?? 400));
            }
            echo json_encode($cancelRes);
            exit;
        }

        // Expire Stale Unpaid Reservation Holds (Admin-only scheduled/manual sweep)
        if ($action === 'expire_holds' || $action === 'expire_reservations') {
            dt_api_require_admin('expire stale stock holds');
            dt_api_require_csrf(null, $data);
            $expRes = OrderManager::expirePendingReservations($data['now'] ?? null);
            echo json_encode($expRes);
            exit;
        }

        // Delete Order (Single)
        if ($action === 'delete') {
            // Admin-only, and irreversible.
            dt_api_require_admin('delete an order');
            dt_api_require_csrf(null, $data);

            $orderId = $data['order_id'] ?? ($data['id'] ?? '');
            if (empty($orderId)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID required for deletion.']);
                exit;
            }
            $ok = OrderManager::deleteOrder($orderId);
            echo json_encode(['success' => $ok, 'order_id' => $orderId, 'message' => $ok ? 'Order permanently removed from database.' : 'Failed to remove order.']);
            exit;
        }

        // Bulk Delete Orders (Multi-Select)
        if ($action === 'bulk_delete') {
            dt_api_require_admin('bulk delete orders');
            dt_api_require_csrf(null, $data);

            $orderIds = $data['order_ids'] ?? ($data['ids'] ?? []);
            if (!is_array($orderIds) || empty($orderIds)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Valid array of order IDs required for bulk deletion.']);
                exit;
            }
            $result = OrderManager::bulkDeleteOrders($orderIds);
            echo json_encode([
                'success' => $result['success'],
                'deleted_count' => $result['deleted_count'],
                'deleted_ids' => $result['deleted_ids'],
                'message' => $result['success']
                    ? "Successfully permanently deleted {$result['deleted_count']} order(s) from database."
                    : 'Failed to delete some or all selected orders.'
            ]);
            exit;
        }

        // Bulk Update Status (Multi-Select)
        if ($action === 'bulk_update_status') {
            dt_api_require_admin('bulk update order status');
            dt_api_require_csrf(null, $data);

            $orderIds = $data['order_ids'] ?? ($data['ids'] ?? []);
            $status = trim($data['status'] ?? 'processing');

            if (!is_array($orderIds) || empty($orderIds)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Valid array of order IDs required for bulk update.']);
                exit;
            }

            $result = OrderManager::bulkUpdateStatus($orderIds, $status);
            echo json_encode([
                'success' => $result['success'],
                'updated_count' => $result['updated_count'],
                'updated_ids' => $result['updated_ids'],
                'status' => $status,
                'message' => "Successfully updated {$result['updated_count']} order(s) to " . strtoupper(str_replace('_', ' ', $status)) . " in live database."
            ]);
            exit;
        }

        // Save / Update Internal Order Notes in DB
        if ($action === 'save_notes' || $action === 'add_note') {
            dt_api_require_admin('update order notes');
            dt_api_require_csrf(null, $data);
            $orderId = trim((string)($data['order_id'] ?? ($data['id'] ?? ($data['order_number'] ?? ''))));
            if ($orderId === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID required.']);
                exit;
            }
            $pdo = Database::getConnection();
            if ($pdo === null || Database::isMockMode()) {
                http_response_code(503);
                echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
                exit;
            }
            $lookupId = ctype_digit($orderId) ? (int)$orderId : -1;
            $chk = $pdo->prepare('SELECT id, order_number FROM orders WHERE UPPER(order_number) = UPPER(?) OR id = ? LIMIT 1');
            $chk->execute([$orderId, $lookupId]);
            $ord = $chk->fetch(\PDO::FETCH_ASSOC);
            if (!$ord) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Order not found.']);
                exit;
            }
            $notesRaw = $data['notes'] ?? ($data['note'] ?? '');
            $notesVal = is_array($notesRaw)
                ? json_encode(array_values($notesRaw), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                : (string)$notesRaw;
            $cols = dt_orders_table_columns($pdo, 'orders');
            $setClauses = ['notes = ?'];
            $params = [$notesVal];
            if (in_array('updated_at', $cols, true)) {
                $setClauses[] = 'updated_at = ?';
                $params[] = date('Y-m-d H:i:s');
            }
            $params[] = (int)$ord['id'];
            $st = $pdo->prepare('UPDATE orders SET ' . implode(', ', $setClauses) . ' WHERE id = ?');
            $ok = $st->execute($params);
            echo json_encode([
                'success' => (bool)$ok,
                'order_id' => (int)$ord['id'],
                'order_number' => $ord['order_number'],
                'message' => $ok ? 'Order notes saved in database.' : 'Failed to save order notes.'
            ]);
            exit;
        }

        // Update Order Shipping & Billing Address in DB
        if ($action === 'update_address') {
            dt_api_require_admin('update order shipping address');
            dt_api_require_csrf(null, $data);
            $orderId = trim((string)($data['order_id'] ?? ($data['id'] ?? ($data['order_number'] ?? ''))));
            $shippingAddress = trim((string)($data['shipping_address'] ?? ''));
            if ($orderId === '' || $shippingAddress === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Order ID and shipping address are required.']);
                exit;
            }
            $pdo = Database::getConnection();
            if ($pdo === null || Database::isMockMode()) {
                http_response_code(503);
                echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
                exit;
            }
            $lookupId = ctype_digit($orderId) ? (int)$orderId : -1;
            $chk = $pdo->prepare('SELECT id, order_number FROM orders WHERE UPPER(order_number) = UPPER(?) OR id = ? LIMIT 1');
            $chk->execute([$orderId, $lookupId]);
            $ord = $chk->fetch(\PDO::FETCH_ASSOC);
            if (!$ord) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Order not found.']);
                exit;
            }

            $recipient = trim((string)($data['customer_name'] ?? ''));
            $phone = trim((string)($data['customer_phone'] ?? ''));
            $city = trim((string)($data['city'] ?? ($data['shipping_city'] ?? '')));
            $state = trim((string)($data['state'] ?? ($data['shipping_state'] ?? '')));
            $pincode = trim((string)($data['pincode'] ?? ($data['shipping_pincode'] ?? '')));
            $billingAddress = trim((string)($data['billing_address'] ?? ''));
            $billingFirm = trim((string)($data['billing_firm'] ?? ''));
            $billingGstin = strtoupper(trim((string)($data['billing_gstin'] ?? '')));

            $cols = dt_orders_table_columns($pdo, 'orders');
            $setClauses = ['shipping_address = ?'];
            $params = [$shippingAddress];

            if ($recipient !== '' && in_array('customer_name', $cols, true)) {
                $setClauses[] = 'customer_name = ?';
                $params[] = $recipient;
            }
            if ($phone !== '' && in_array('customer_phone', $cols, true)) {
                $setClauses[] = 'customer_phone = ?';
                $params[] = $phone;
            }
            if ($city !== '') {
                if (in_array('city', $cols, true)) {
                    $setClauses[] = 'city = ?';
                    $params[] = $city;
                } elseif (in_array('shipping_city', $cols, true)) {
                    $setClauses[] = 'shipping_city = ?';
                    $params[] = $city;
                }
            }
            if ($state !== '') {
                if (in_array('state', $cols, true)) {
                    $setClauses[] = 'state = ?';
                    $params[] = $state;
                } elseif (in_array('shipping_state', $cols, true)) {
                    $setClauses[] = 'shipping_state = ?';
                    $params[] = $state;
                }
            }
            if ($pincode !== '') {
                if (in_array('pincode', $cols, true)) {
                    $setClauses[] = 'pincode = ?';
                    $params[] = $pincode;
                } elseif (in_array('shipping_pincode', $cols, true)) {
                    $setClauses[] = 'shipping_pincode = ?';
                    $params[] = $pincode;
                }
            }
            if ($billingAddress !== '' && in_array('billing_address', $cols, true)) {
                $setClauses[] = 'billing_address = ?';
                $params[] = $billingAddress;
            }
            if ($billingFirm !== '' && in_array('billing_firm', $cols, true)) {
                $setClauses[] = 'billing_firm = ?';
                $params[] = $billingFirm;
            }
            if ($billingGstin !== '' && in_array('billing_gstin', $cols, true)) {
                $setClauses[] = 'billing_gstin = ?';
                $params[] = $billingGstin;
            }
            if (in_array('updated_at', $cols, true)) {
                $setClauses[] = 'updated_at = ?';
                $params[] = date('Y-m-d H:i:s');
            }

            $params[] = (int)$ord['id'];
            $st = $pdo->prepare('UPDATE orders SET ' . implode(', ', $setClauses) . ' WHERE id = ?');
            $ok = $st->execute($params);
            echo json_encode([
                'success' => (bool)$ok,
                'order_id' => (int)$ord['id'],
                'order_number' => $ord['order_number'],
                'shipping_address' => $shippingAddress,
                'billing_address' => $billingAddress,
                'billing_firm' => $billingFirm,
                'billing_gstin' => $billingGstin,
                'message' => $ok ? 'Shipping & billing addresses saved in database.' : 'Failed to update shipping address.'
            ]);
            exit;
        }

        // Update RMA / Return Status
        if ($action === 'return_update') {
            dt_api_require_admin('update return status');
            dt_api_require_csrf(null, $data);
            $pdo = Database::getConnection();
            if ($pdo === null || Database::isMockMode()) {
                http_response_code(503);
                echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
                exit;
            }

            $retTable = dt_orders_returns_table($pdo);
            if ($retTable === null) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Return record not found.']);
                exit;
            }

            $id = (int)($data['id'] ?? 0);
            $rmaRaw = trim((string)($data['rma_number'] ?? ($data['return_number'] ?? '')));
            if ($id <= 0 && $rmaRaw === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Valid return ID required.']);
                exit;
            }

            $status = strtolower(trim((string)($data['status'] ?? 'approved')));
            $allowedStatuses = [
                'requested', 'pending', 'approved', 'pickup_scheduled', 'received',
                'inspected', 'inspecting', 'completed', 'refunded', 'replaced',
                'restocked', 'rejected', 'cancelled'
            ];
            if (!in_array($status, $allowedStatuses, true)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Invalid return status value.']);
                exit;
            }

            $retCols = dt_orders_table_columns($pdo, $retTable);
            $existing = null;
            if ($id > 0) {
                $st = $pdo->prepare("SELECT * FROM {$retTable} WHERE id = ? LIMIT 1");
                $st->execute([$id]);
                $existing = $st->fetch(\PDO::FETCH_ASSOC) ?: null;
            }
            if (!$existing && $rmaRaw !== '') {
                foreach (['rma_number', 'return_number'] as $colName) {
                    if (in_array($colName, $retCols, true)) {
                        $st = $pdo->prepare("SELECT * FROM {$retTable} WHERE UPPER({$colName}) = UPPER(?) LIMIT 1");
                        $st->execute([$rmaRaw]);
                        $existing = $st->fetch(\PDO::FETCH_ASSOC) ?: null;
                        if ($existing) {
                            break;
                        }
                    }
                }
                if (!$existing && preg_match('/(\d+)/', $rmaRaw, $m)) {
                    $num = (int)$m[1];
                    $candIds = $num >= 1000 ? [max(0, $num - 1000), $num] : [$num];
                    foreach ($candIds as $candId) {
                        if ($candId <= 0) continue;
                        $st = $pdo->prepare("SELECT * FROM {$retTable} WHERE id = ? LIMIT 1");
                        $st->execute([$candId]);
                        $existing = $st->fetch(\PDO::FETCH_ASSOC) ?: null;
                        if ($existing) {
                            break;
                        }
                    }
                }
            }

            if (!$existing) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Return record not found.']);
                exit;
            }

            $setClauses = ['status = ?'];
            $params = [$status];
            $qcStatus = trim((string)($data['qc_status'] ?? ''));
            $notes = trim((string)($data['notes'] ?? ($data['admin_notes'] ?? '')));
            if ($qcStatus !== '' && in_array('qc_status', $retCols, true)) {
                $setClauses[] = 'qc_status = ?';
                $params[] = $qcStatus;
            }
            if ($notes !== '') {
                if (in_array('admin_notes', $retCols, true)) {
                    $setClauses[] = 'admin_notes = ?';
                    $params[] = $notes;
                } elseif (in_array('notes', $retCols, true)) {
                    $setClauses[] = 'notes = ?';
                    $params[] = $notes;
                }
            }
            if (in_array('updated_at', $retCols, true)) {
                $setClauses[] = 'updated_at = ?';
                $params[] = date('Y-m-d H:i:s');
            }
            $params[] = (int)$existing['id'];
            $upd = $pdo->prepare("UPDATE {$retTable} SET " . implode(', ', $setClauses) . ' WHERE id = ?');
            $upd->execute($params);

            $inspectionRes = null;
            $disposition = strtolower(trim((string)($data['disposition'] ?? ($status === 'restocked' ? 'restock' : ($status === 'rejected' ? 'rejected' : '')))));
            if (in_array($disposition, ['restock', 'damaged', 'rejected'], true) || !empty($data['restock'])) {
                $disp = !empty($data['restock']) ? 'restock' : $disposition;
                $actor = (string)($_SESSION['admin_user']['email'] ?? $_SESSION['admin_email'] ?? 'Admin');
                $inspectionRes = OrderManager::processReturnInspection(
                    (int)$existing['id'],
                    $disp,
                    $actor,
                    $notes,
                    isset($data['order_item_id']) ? (int)$data['order_item_id'] : null,
                    isset($data['qty']) ? (int)$data['qty'] : null
                );
                if (empty($inspectionRes['success'])) {
                    http_response_code((int)($inspectionRes['http_status'] ?? 409));
                    echo json_encode($inspectionRes);
                    exit;
                }
            }

            $rmaOut = (string)($existing['rma_number'] ?? ($existing['return_number'] ?? ('RMA-' . (1000 + (int)$existing['id']))));
            echo json_encode([
                'success' => true,
                'id' => (int)$existing['id'],
                'rma_number' => $rmaOut,
                'status' => $status,
                'inspection' => $inspectionRes,
                'message' => "Return status updated to {$status}."
            ]);
            exit;
        }

        // Create Order
        if (!empty($data['items']) && is_string($data['items'])) {
            $data['items'] = json_decode($data['items'], true);
        }

        if (empty($data['items']) || !is_array($data['items'])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Order must contain items array.']);
            exit;
        }

        // Public storefront/customer orders MUST always pass full 14-step CheckoutManager validation
        if (!dt_api_is_admin()) {
            $idempotencyKey = trim((string)($data['idempotency_key'] ?? ''));
            if (empty($idempotencyKey)) {
                $hdrKey = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? ($_SERVER['HTTP_X_IDEMPOTENCY_KEY'] ?? '');
                $idempotencyKey = trim((string)$hdrKey);
            }

            $checkoutRes = CheckoutManager::processCheckout($data, $idempotencyKey ?: null);
            if (!empty($checkoutRes['success'])) {
                echo json_encode([
                    'success' => true,
                    'order'   => [
                        'id'             => (int)($checkoutRes['order_id'] ?? 0),
                        'order_number'   => (string)($checkoutRes['order_number'] ?? ''),
                        'customer_name'  => (string)($checkoutRes['customer_name'] ?? ''),
                        'customer_phone' => (string)($checkoutRes['customer_phone'] ?? ''),
                        'total_amount'   => (float)($checkoutRes['grand_total'] ?? 0),
                        'payment_method' => (string)($checkoutRes['payment_method'] ?? ($data['payment_method'] ?? 'direct_upi')),
                        'payment_status' => (string)($checkoutRes['payment_status'] ?? 'pending'),
                        'pricing'        => $checkoutRes['pricing'] ?? [],
                        'reused'         => $checkoutRes['reused_session'] ?? false
                    ],
                    'checkout' => $checkoutRes,
                    'message'  => $checkoutRes['message'] ?? 'Order created successfully.'
                ], JSON_PRETTY_PRINT);
            } else {
                $errTxt = (string)($checkoutRes['error'] ?? 'Checkout validation failed.');
                $httpErr = (int)($checkoutRes['http_status'] ?? (stripos($errTxt, 'exclusively available to verified') !== false ? 403 : 400));
                http_response_code($httpErr);
                echo json_encode([
                    'success' => false,
                    'step'    => $checkoutRes['step'] ?? null,
                    'conflict' => !empty($checkoutRes['conflict']) || $httpErr === 409,
                    'message' => $errTxt,
                    'errors'  => $checkoutRes['errors'] ?? [$errTxt]
                ], JSON_PRETTY_PRINT);
            }
            exit;
        }

        // Back-office admin direct order creation
        $res = OrderManager::createOrder($data);
        if ($res['success']) {
            echo json_encode([
                'success' => true,
                'order' => $res,
                'message' => 'Order successfully created in live database.'
            ], JSON_PRETTY_PRINT);
        } else {
            http_response_code(400);
            echo json_encode($res, JSON_PRETTY_PRINT);
        }
        exit;
    }

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/orders.php');
}
