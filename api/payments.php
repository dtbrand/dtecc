<?php
/**
 * api/payments.php — Unified Payment Gateway REST API (Razorpay, COD, Bank Transfer, Wallet)
 * DT Brand's & Jai Hanuman Tex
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
require_once __DIR__ . '/../src/PaymentManager.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\PaymentManager;

Auth::initSession();

$rpCfg = PaymentManager::getConfig('razorpay');
$razorpayKeyId = !empty($rpCfg['key_id']) ? $rpCfg['key_id'] : (getenv('RAZORPAY_KEY_ID') ?: '');
$razorpayKeySecret = !empty($rpCfg['key_secret']) ? $rpCfg['key_secret'] : (getenv('RAZORPAY_KEY_SECRET') ?: '');

try {
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true) ?: [];
    $data = !empty($jsonData) ? $jsonData : $_POST;
    $action = $data['action'] ?? ($_GET['action'] ?? 'get_methods');

    $pdo = Database::getConnection();

    // ── 1. GET PAYMENT METHODS ──
    if ($action === 'get_methods' || ($method === 'GET' && empty($_GET['action']))) {
        $channel = trim($_GET['channel'] ?? 'retail');
        $methods = [
            [
                'id' => 'razorpay',
                'name' => 'Razorpay Secure (UPI, Cards, NetBanking)',
                'enabled' => true,
                'type' => 'online',
                'key_id' => $razorpayKeyId,
                'channels' => ['retail', 'wholesale', 'reseller', 'retailer']
            ],
            [
                'id' => 'cod',
                'name' => 'Cash on Delivery (COD)',
                'enabled' => true,
                'type' => 'offline',
                'max_limit' => 25000,
                'channels' => ['retail']
            ],
            [
                'id' => 'bank_transfer',
                'name' => 'Direct RTGS / NEFT Bank Transfer',
                'enabled' => true,
                'type' => 'offline',
                'bank_details' => [
                    'account_name' => "JAI HANUMAN TEX / DT BRAND'S",
                    'bank_name' => 'HDFC Bank Ltd',
                    'account_number' => '50200088921102',
                    'ifsc_code' => 'HDFC0000240',
                    'branch' => 'Ring Road Textile Market, Surat'
                ],
                'channels' => ['wholesale', 'reseller', 'retailer']
            ],
            [
                'id' => 'wallet',
                'name' => 'Reseller Wallet Balance',
                'enabled' => true,
                'type' => 'wallet',
                'channels' => ['reseller']
            ]
        ];

        echo json_encode([
            'success' => true,
            'channel' => $channel,
            'methods' => $methods
        ], JSON_PRETTY_PRINT);
        exit;
    }

    // ── 2. CREATE RAZORPAY ORDER ──
    if ($action === 'create_order') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'POST required']);
            exit;
        }
        $orderNumber = trim((string)($data['order_number'] ?? ''));
        $currency = 'INR';

        if ($orderNumber === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'order_number is required']);
            exit;
        }

        if (empty($razorpayKeyId) || empty($razorpayKeySecret)) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'Razorpay API credentials are not configured']);
            exit;
        }

        $amount = 0.0;
        if ($pdo !== null && !Database::isMockMode()) {
            $ordStmt = $pdo->prepare("SELECT id, customer_id, total_amount, payment_status FROM orders WHERE order_number = ? LIMIT 1");
            $ordStmt->execute([$orderNumber]);
            $ordRow = $ordStmt->fetch(\PDO::FETCH_ASSOC);
            if (!$ordRow) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Order not found']);
                exit;
            }
            if (strtolower((string)($ordRow['payment_status'] ?? '')) === 'paid') {
                http_response_code(409);
                echo json_encode(['success' => false, 'error' => 'Order is already paid']);
                exit;
            }
            $ordCustId = (int)($ordRow['customer_id'] ?? 0);
            $sessUid = (int)($_SESSION['user']['id'] ?? 0);
            if ($ordCustId > 0 && !dt_api_is_admin() && $sessUid !== $ordCustId) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Forbidden']);
                exit;
            }
            $amount = (float)$ordRow['total_amount'];
        } elseif (Database::isMockMode()) {
            $amount = (float)($data['amount'] ?? 0);
        } else {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'Database unavailable']);
            exit;
        }

        if ($amount <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Valid order amount is required']);
            exit;
        }

        $amountInPaise = (int)round($amount * 100);
        $razorpayOrderId = '';

        $ch = curl_init('https://api.razorpay.com/v1/orders');
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_USERPWD, $razorpayKeyId . ':' . $razorpayKeySecret);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
            'amount' => $amountInPaise,
            'currency' => $currency,
            'receipt' => $orderNumber,
            'payment_capture' => 1
        ]));
        curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
        curl_setopt($ch, CURLOPT_TIMEOUT, 10);
        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($httpCode >= 200 && $httpCode < 300 && $response) {
            $rzpRes = json_decode($response, true);
            if (!empty($rzpRes['id'])) {
                $razorpayOrderId = (string)$rzpRes['id'];
            }
        }

        if ($razorpayOrderId === '') {
            http_response_code(502);
            echo json_encode(['success' => false, 'error' => 'Failed to create order with Razorpay']);
            exit;
        }

        PaymentManager::recordTransaction([
            'order_number'     => $orderNumber,
            'gateway'          => 'razorpay',
            'payment_method'   => 'online',
            'amount'           => $amount,
            'currency'         => $currency,
            'status'           => 'pending',
            'gateway_order_id' => $razorpayOrderId,
            'notes'            => 'Razorpay Order Created'
        ]);

        echo json_encode([
            'success' => true,
            'order_id' => $razorpayOrderId,
            'order_number' => $orderNumber,
            'amount' => $amount,
            'amount_paise' => $amountInPaise,
            'currency' => $currency,
            'key_id' => $razorpayKeyId
        ]);
        exit;
    }

    // ── 3. VERIFY PAYMENT SIGNATURE ──
    if ($action === 'verify_signature') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'POST required']);
            exit;
        }
        $rzpOrderId = trim((string)($data['razorpay_order_id'] ?? ''));
        $rzpPaymentId = trim((string)($data['razorpay_payment_id'] ?? ''));
        $rzpSignature = trim((string)($data['razorpay_signature'] ?? ''));
        $orderNumber = trim((string)($data['order_number'] ?? ''));

        if ($razorpayKeySecret === '') {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'Razorpay secret not configured']);
            exit;
        }
        if (empty($rzpOrderId) || empty($rzpPaymentId) || empty($rzpSignature) || empty($orderNumber)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Missing Razorpay verification parameters']);
            exit;
        }

        if ($pdo !== null && !Database::isMockMode()) {
            $ordStmt = $pdo->prepare("SELECT id, total_amount, payment_status FROM orders WHERE order_number = ? LIMIT 1");
            $ordStmt->execute([$orderNumber]);
            $ordRow = $ordStmt->fetch(\PDO::FETCH_ASSOC);
            if (!$ordRow) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Order not found']);
                exit;
            }
            $txBind = $pdo->prepare("SELECT id, amount FROM payment_transactions WHERE order_number = ? AND gateway = 'razorpay' AND gateway_order_id = ? ORDER BY id DESC LIMIT 1");
            $txBind->execute([$orderNumber, $rzpOrderId]);
            $txRow = $txBind->fetch(\PDO::FETCH_ASSOC);
            if (!$txRow || abs((float)$txRow['amount'] - (float)$ordRow['total_amount']) > 1.0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Transaction binding mismatch for order']);
                exit;
            }
        }

        $expectedSig = hash_hmac('sha256', $rzpOrderId . '|' . $rzpPaymentId, $razorpayKeySecret);
        $isValid = hash_equals($expectedSig, $rzpSignature);

        if ($isValid) {
            if (!PaymentManager::markOrderPaidAndAdjustStock($orderNumber, 'razorpay', $rzpPaymentId, $data)) {
                http_response_code(500);
                echo json_encode(['success' => false, 'error' => 'Failed to mark order paid cleanly']);
                exit;
            }
            if ($pdo !== null && !Database::isMockMode()) {
                try {
                    $nowTs = date('Y-m-d H:i:s');
                    $pdo->prepare("UPDATE payment_transactions SET status = 'captured', gateway_payment_id = ?, gateway_signature = ?, updated_at = ? WHERE order_number = ? AND gateway = 'razorpay' AND gateway_order_id = ?")
                        ->execute([$rzpPaymentId, $rzpSignature, $nowTs, $orderNumber, $rzpOrderId]);
                    $ordIdStmt = $pdo->prepare("SELECT id FROM orders WHERE order_number = ? LIMIT 1");
                    $ordIdStmt->execute([$orderNumber]);
                    $ordId = (int)$ordIdStmt->fetchColumn();
                    if ($ordId > 0) {
                        $pdo->prepare("INSERT INTO order_status_history (order_id, previous_status, new_status, comment, updated_by) VALUES (?, 'pending', 'paid', ?, 'Razorpay Gateway')")
                            ->execute([$ordId, "Payment verified via Razorpay ID: {$rzpPaymentId}"]);
                    }
                } catch (\Throwable $he) {}
            }

            echo json_encode([
                'success' => true,
                'verified' => true,
                'message' => 'Payment verified successfully',
                'payment_id' => $rzpPaymentId,
                'order_number' => $orderNumber
            ]);
        } else {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'verified' => false,
                'error' => 'Invalid payment signature'
            ]);
        }
        exit;
    }

    // ── 4. COD ORDER INITIALIZATION ──
    if ($action === 'cod_init') {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'POST required']);
            exit;
        }
        $orderNumber = trim((string)($data['order_number'] ?? ''));
        if (empty($orderNumber)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Order number is required']);
            exit;
        }

        if ($pdo !== null && !Database::isMockMode()) {
            $ordStmt = $pdo->prepare("SELECT id, customer_id, payment_status FROM orders WHERE order_number = ? LIMIT 1");
            $ordStmt->execute([$orderNumber]);
            $ordRow = $ordStmt->fetch(\PDO::FETCH_ASSOC);
            if (!$ordRow) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Order not found']);
                exit;
            }
            if (strtolower((string)($ordRow['payment_status'] ?? '')) === 'paid') {
                http_response_code(409);
                echo json_encode(['success' => false, 'error' => 'Cannot convert a paid order to COD']);
                exit;
            }
            $ordCustId = (int)($ordRow['customer_id'] ?? 0);
            $sessUid = (int)($_SESSION['user']['id'] ?? 0);
            if ($ordCustId > 0 && !dt_api_is_admin() && $sessUid !== $ordCustId) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Forbidden']);
                exit;
            }
            $nowTs = date('Y-m-d H:i:s');
            $stmt = $pdo->prepare("UPDATE orders SET payment_method = 'cod', payment_status = 'pending', updated_at = ? WHERE order_number = ? AND LOWER(COALESCE(payment_status, 'pending')) != 'paid'");
            $stmt->execute([$nowTs, $orderNumber]);
        }

        echo json_encode([
            'success' => true,
            'message' => 'Cash on Delivery order confirmed',
            'order_number' => $orderNumber
        ]);
        exit;
    }

    // ── 5. ADMIN PAYMENT LEDGER & UTR RECONCILIATION ──
    if ($action === 'transactions') {
        dt_api_require_admin('view payment ledger');
        if ($pdo === null && !Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'error' => 'Database unavailable']);
            exit;
        }
        $qStatus = strtolower(trim((string)($_GET['status'] ?? 'all')));
        $qGateway = strtolower(trim((string)($_GET['gateway'] ?? 'all')));
        $qSearch = strtolower(trim((string)($_GET['search'] ?? '')));

        $txList = [];
        $ordList = [];
        if ($pdo !== null && !Database::isMockMode()) {
            $txList = $pdo->query('SELECT * FROM payment_transactions ORDER BY id DESC LIMIT 200')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
            $ordList = $pdo->query('SELECT id, order_number, customer_name, customer_phone, payment_method, payment_status, total_amount, utr_reference, created_at FROM orders ORDER BY id DESC LIMIT 200')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        }
        if ($qStatus !== '' && $qStatus !== 'all') {
            $txList = array_values(array_filter($txList, static fn($t) => strtolower((string)($t['status'] ?? '')) === $qStatus));
        }
        if ($qGateway !== '' && $qGateway !== 'all') {
            $txList = array_values(array_filter(
                $txList,
                static fn($t) => strpos(strtolower((string)(($t['gateway'] ?? '') . ' ' . ($t['payment_method'] ?? ''))), $qGateway) !== false
            ));
        }
        if ($qSearch !== '') {
            $txList = array_values(array_filter(
                $txList,
                static fn($t) => strpos(strtolower((string)(($t['order_number'] ?? '') . ' ' . ($t['customer_name'] ?? '') . ' ' . ($t['utr_reference'] ?? '') . ' ' . ($t['gateway'] ?? ''))), $qSearch) !== false
            ));
        }
        echo json_encode([
            'success' => true,
            'source_state' => (!empty($txList) || !empty($ordList)) ? 'REAL_DATA' : 'EMPTY',
            'transactions' => $txList,
            'orders' => $ordList,
        ]);
        exit;
    }

    if (in_array($action, ['approve_utr', 'reject_utr', 'reject', 'reconcile', 'refund', 'issue_refund'], true)) {
        if ($method !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'POST required']);
            exit;
        }
        dt_api_require_admin('reconcile payment transactions');
        dt_api_require_csrf(null, $data);
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'error' => 'Database unavailable']);
            exit;
        }

        $txId = (int)($data['tx_id'] ?? ($data['transaction_id'] ?? ($data['id'] ?? 0)));
        $orderNumber = strtoupper(trim((string)($data['order_number'] ?? '')));
        $utrRef = trim((string)($data['utr_ref'] ?? ($data['utr_reference'] ?? ($data['utr_number'] ?? ''))));
        $reason = trim((string)($data['reason'] ?? 'Admin payment status update'));
        $nowTs = date('Y-m-d H:i:s');

        if ($txId <= 0 && $orderNumber === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Transaction ID or order_number is required']);
            exit;
        }

        if ($orderNumber === '' && $txId > 0) {
            $tStmt = $pdo->prepare('SELECT order_number FROM payment_transactions WHERE id = ? LIMIT 1');
            $tStmt->execute([$txId]);
            $orderNumber = strtoupper(trim((string)($tStmt->fetchColumn() ?: '')));
        }

        $ordExists = false;
        if ($orderNumber !== '') {
            $oChk = $pdo->prepare('SELECT id FROM orders WHERE UPPER(order_number) = ? LIMIT 1');
            $oChk->execute([$orderNumber]);
            $ordExists = (bool)$oChk->fetchColumn();
        }
        $txExists = false;
        if ($txId > 0) {
            $txChk = $pdo->prepare('SELECT id FROM payment_transactions WHERE id = ? LIMIT 1');
            $txChk->execute([$txId]);
            $txExists = (bool)$txChk->fetchColumn();
        }
        if (!$ordExists && !$txExists) {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Transaction or order record not found']);
            exit;
        }

        if ($action === 'approve_utr') {
            if ($txId > 0) {
                $pdo->prepare("UPDATE payment_transactions SET status = 'captured' WHERE id = ?")->execute([$txId]);
            }
            if ($orderNumber !== '') {
                $payId = $utrRef !== '' ? $utrRef : ('UTR-' . ($txId > 0 ? $txId : time()));
                if ($ordExists) {
                    PaymentManager::markOrderPaidAndAdjustStock($orderNumber, 'direct_upi', $payId, $data);
                }
                if ($utrRef !== '') {
                    $pdo->prepare('UPDATE orders SET utr_reference = ? WHERE UPPER(order_number) = ?')->execute([$utrRef, $orderNumber]);
                }
                $pdo->prepare("UPDATE payment_transactions SET status = 'captured' WHERE UPPER(order_number) = ?")->execute([$orderNumber]);
            }
            echo json_encode(['success' => true, 'order_number' => $orderNumber, 'status' => 'captured', 'message' => 'Payment verified & marked Paid in database.']);
            exit;
        }

        if ($action === 'reject_utr' || $action === 'reject') {
            if ($txId > 0) {
                $pdo->prepare("UPDATE payment_transactions SET status = 'failed' WHERE id = ?")->execute([$txId]);
            }
            if ($orderNumber !== '') {
                $pdo->prepare("UPDATE orders SET payment_status = 'pending' WHERE UPPER(order_number) = ? AND LOWER(COALESCE(payment_status, 'pending')) != 'paid'")->execute([$orderNumber]);
                $pdo->prepare("UPDATE payment_transactions SET status = 'failed' WHERE UPPER(order_number) = ?")->execute([$orderNumber]);
            }
            echo json_encode(['success' => true, 'order_number' => $orderNumber, 'status' => 'failed', 'reason' => $reason, 'message' => 'UTR marked rejected/unverified.']);
            exit;
        }

        if ($action === 'refund' || $action === 'issue_refund') {
            if ($orderNumber === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'order_number is required for refund']);
                exit;
            }
            $refundAmt = isset($data['amount']) ? (float)$data['amount'] : 0.0;
            if ($refundAmt <= 0) {
                $oAmtStmt = $pdo->prepare('SELECT total_amount, COALESCE(refunded_amount, 0) AS refunded_amount FROM orders WHERE UPPER(order_number) = ? LIMIT 1');
                $oAmtStmt->execute([$orderNumber]);
                $oAmtRow = $oAmtStmt->fetch(\PDO::FETCH_ASSOC);
                if ($oAmtRow) {
                    $refundAmt = max(0.0, round((float)$oAmtRow['total_amount'] - (float)$oAmtRow['refunded_amount'], 2));
                }
            }
            $refundRef = trim((string)($data['refund_reference'] ?? ($utrRef !== '' ? $utrRef : ('REF-' . $orderNumber . '-' . ($txId > 0 ? $txId : 'MANUAL')))));
            $gateway = trim((string)($data['gateway'] ?? 'manual'));
            $actor = (string)($_SESSION['admin_user']['email'] ?? $_SESSION['admin_email'] ?? 'Admin');
            $refRes = PaymentManager::recordRefund($orderNumber, $refundAmt, $refundRef, $gateway, $reason, $actor);
            if (empty($refRes['success'])) {
                http_response_code((int)($refRes['http_status'] ?? 400));
                echo json_encode($refRes);
                exit;
            }
            if ($txId > 0) {
                $pdo->prepare("UPDATE payment_transactions SET status = ? WHERE id = ?")->execute([$refRes['payment_status'] ?? 'refunded', $txId]);
            }
            echo json_encode($refRes);
            exit;
        }

        $nextStatus = 'captured';
        if ($txId > 0) {
            $pdo->prepare('UPDATE payment_transactions SET status = ? WHERE id = ?')->execute([$nextStatus, $txId]);
        }
        if ($orderNumber !== '') {
            if ($ordExists) {
                PaymentManager::markOrderPaidAndAdjustStock($orderNumber, 'manual_reconcile', $utrRef !== '' ? $utrRef : ('REC-' . time()), $data);
            }
            $pdo->prepare('UPDATE payment_transactions SET status = ? WHERE UPPER(order_number) = ?')->execute([$nextStatus, $orderNumber]);
        }
        echo json_encode(['success' => true, 'status' => $nextStatus, 'order_number' => $orderNumber, 'message' => "Transaction updated to {$nextStatus}."]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Invalid payment action']);
    exit;

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/payments.php');
}
