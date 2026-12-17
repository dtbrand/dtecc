<?php
/**
 * razorpay.php — Official Razorpay Server-to-Server Webhook Receiver
 * Handles payment.captured, order.paid, payment.failed
 * DT Brand's & Jai Hanuman Tex
 */

header('Content-Type: application/json');

require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/PaymentManager.php';

use DTBrand\Database;
use DTBrand\PaymentManager;

$rawBody = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_RAZORPAY_SIGNATURE'] ?? '';

if (empty($rawBody)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Empty webhook payload']);
    exit;
}

$rzpGate = PaymentManager::getGateway('razorpay');
$cfg = $rzpGate['config'] ?? [];
$webhookSecret = trim((string)($cfg['webhook_secret'] ?? '')) ?: trim((string)(getenv('RAZORPAY_WEBHOOK_SECRET') ?: ''));

if ($webhookSecret === '') {
    http_response_code(503);
    echo json_encode(['status' => 'error', 'message' => 'Razorpay webhook secret not configured']);
    exit;
}

if (empty($signature)) {
    http_response_code(401);
    echo json_encode(['status' => 'error', 'message' => 'Missing X-Razorpay-Signature header']);
    exit;
}

if (!PaymentManager::verifyRazorpayWebhookSignature($rawBody, $signature)) {
    http_response_code(401);
    echo json_encode(['status' => 'error', 'message' => 'Invalid webhook signature']);
    exit;
}

$event = json_decode($rawBody, true) ?: [];
$eventType = $event['event'] ?? '';
$eventId = $_SERVER['HTTP_X_RAZORPAY_EVENT_ID'] ?? ($event['id'] ?? ($event['event_id'] ?? ('rzp_' . md5($rawBody))));

// Section 28: Webhook Replay Protection & Idempotency Audit
$webhookRec = PaymentManager::recordWebhookEvent('razorpay', $eventId, $eventType, $signature, $event, 'PROCESSED');
if (!$webhookRec['idempotent'] || ($webhookRec['status'] ?? '') === 'REPLAY_IGNORED') {
    http_response_code(200);
    echo json_encode([
        'status'  => 'success',
        'event'   => $eventType,
        'note'    => 'REPLAY_IGNORED',
        'message' => 'Duplicate webhook event received and ignored. Stock not decremented.'
    ]);
    exit;
}

$payload = $event['payload']['payment']['entity'] ?? ($event['payload']['order']['entity'] ?? []);

$paymentId = $payload['id'] ?? '';
$orderId = $payload['order_id'] ?? '';
$receipt = $payload['receipt'] ?? ($payload['notes']['order_number'] ?? '');
$amount = isset($payload['amount']) ? ($payload['amount'] / 100) : 0;
$status = $payload['status'] ?? '';

$db = Database::getConnection();

if (!empty($receipt)) {
    try {
        if ($eventType === 'payment.captured' || $eventType === 'order.paid') {
            // 1. Mark order paid and adjust stock (idempotent, prevents double decrement)
            PaymentManager::markOrderPaidAndAdjustStock($receipt, 'razorpay', $paymentId, $payload);

            // 2. Log / Update transaction audit ledger
            PaymentManager::recordTransaction([
                'order_number'        => $receipt,
                'gateway'             => 'razorpay',
                'payment_method'      => $payload['method'] ?? 'online',
                'amount'              => $amount,
                'currency'            => $payload['currency'] ?? 'INR',
                'status'              => 'captured',
                'gateway_order_id'    => $orderId,
                'gateway_payment_id'  => $paymentId,
                'gateway_event_id'    => $eventId,
                'webhook_payload'     => $event,
                'notes'               => "Webhook event: {$eventType}"
            ]);
        } elseif ($eventType === 'payment.failed') {
            $errorDesc = $payload['error_description'] ?? ($payload['error_reason'] ?? 'Payment failed');
            PaymentManager::recordTransaction([
                'order_number'        => $receipt,
                'gateway'             => 'razorpay',
                'payment_method'      => $payload['method'] ?? 'online',
                'amount'              => $amount,
                'currency'            => $payload['currency'] ?? 'INR',
                'status'              => 'failed',
                'failure_reason'      => $errorDesc,
                'gateway_order_id'    => $orderId,
                'gateway_payment_id'  => $paymentId,
                'gateway_event_id'    => $eventId,
                'webhook_payload'     => $event,
                'notes'               => "Payment failed: {$errorDesc}"
            ]);
        }
    } catch (\Throwable $e) {
        error_log("Razorpay webhook error: " . $e->getMessage());
    }
}

http_response_code(200);
echo json_encode(['status' => 'success', 'event' => $eventType, 'event_id' => $eventId]);
