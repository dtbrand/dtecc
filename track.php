<?php
/**
 * track.php — Real-Time Order & Shipment Tracking Portal
 * DT Brand's & Jai Hanuman Tex — Production Architecture
 *
 * Self-Service Secure Verification:
 * Requires matching Order Number + Phone Number to prevent IDOR enumeration.
 * Live sync with OrderManager, Courier AWB records & Delhivery/BlueDart status.
 */

require_once __DIR__ . '/includes/bootstrap.php';
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/OrderManager.php';
require_once __DIR__ . '/src/Auth.php';

use DTBrand\OrderManager;
use DTBrand\Auth;

$trackAuthContext = Auth::resolveVerifiedUserRole();
$currentUser = $trackAuthContext['user'];

$orderNoInput = trim($_GET['order_number'] ?? ($_GET['order'] ?? ($_POST['order_number'] ?? '')));
$phoneInput   = trim($_GET['phone'] ?? ($_POST['phone'] ?? ''));

$searched = (!empty($orderNoInput) || !empty($phoneInput));
$order = null;
$error = null;

$digits = static function ($v) {
    $d = preg_replace('/\D+/', '', (string)$v);
    return strlen($d) > 10 ? substr($d, -10) : $d;
};

if ($searched) {
    if (empty($orderNoInput)) {
        $error = "Please enter your Order Number (e.g. DT-ORD-XXXXXX).";
    } elseif (empty($phoneInput)) {
        $error = "Please enter the 10-digit mobile number associated with this order.";
    } else {
        $foundOrder = OrderManager::getByOrderNumber($orderNoInput);
        if ($foundOrder) {
            $orderPhone = $digits($foundOrder['customer_phone'] ?? '');
            $inputPhone = $digits($phoneInput);
            if ($orderPhone !== '' && $orderPhone === $inputPhone) {
                $order = $foundOrder;
            } else {
                $error = "No matching order found for this Order Number and Mobile Number. Please double check and try again.";
            }
        } else {
            $error = "No matching order found for this Order Number and Mobile Number. Please double check and try again.";
        }
    }
}

// Stage map
$statusPipeline = [
    'pending'          => 1,
    'unfulfilled'      => 1,
    'confirmed'        => 1,
    'processing'       => 2,
    'packed'           => 3,
    'shipped'          => 4,
    'dispatched'       => 4,
    'in_transit'       => 4,
    'in-transit'       => 4,
    'out-for-delivery' => 4,
    'out_for_delivery' => 4,
    'delivered'        => 5,
    'cancelled'        => 0,
    'returned'         => 0,
    'refunded'         => 0
];

$curStatus = strtolower(trim((string)($order['fulfillment_status'] ?? ($order['status'] ?? 'processing'))));
$curStage = array_key_exists($curStatus, $statusPipeline) ? $statusPipeline[$curStatus] : 2;
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Track Order &amp; Shipment — DT Brand's &amp; Jai Hanuman Tex</title>
    <meta name="description" content="Live real-time order and shipment tracking for DT Brand's & Jai Hanuman Tex. Enter your order ID and mobile number to track dispatch and delivery." />
    <?php
        $__trkEnvUrl = rtrim((string)(getenv('APP_URL') ?: ''), '/');
        if ($__trkEnvUrl !== '' && stripos($__trkEnvUrl, 'yourdomain.com') === false) {
            $__trkOrigin = $__trkEnvUrl;
        } else {
            $__trkHost = trim((string)($_SERVER['HTTP_HOST'] ?? ''));
            $__trkOrigin = ($__trkHost !== '' && preg_match('/^[a-zA-Z0-9.\-:\[\]]+$/', $__trkHost)) ? ('https://' . $__trkHost) : '';
        }
    ?>
    <link rel="canonical" href="<?= htmlspecialchars($__trkOrigin . '/track', ENT_QUOTES, 'UTF-8') ?>" />

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700;800&family=Cinzel:wght@600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
    <link rel="manifest" href="/manifest.json?v=5">
    <meta name="theme-color" content="#14110E">

    <style>
        :root {
            --dt-gold: #8A681F;
            --dt-gold-radiant: #D4AF37;
            --dt-gold-pale: #FAF5E8;
            --dt-obsidian: #181512;
            --dt-text-main: #111827;
            --dt-text-sub: #4B5563;
            --dt-border-soft: #E5E7EB;
        }

        * { box-sizing: border-box; }

        body {
            font-family: 'Inter', 'Plus Jakarta Sans', sans-serif;
            background: #F9FAFB;
            color: var(--dt-text-main);
            margin: 0;
            padding: 0;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
        }

        .track-hero {
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            border-bottom: 2px solid var(--dt-gold-radiant);
            padding: 40px 20px;
            text-align: center;
            color: #FFFFFF;
        }

        .track-hero h1 {
            font-family: 'Cinzel', serif;
            font-size: 1.85rem;
            margin: 0 0 8px;
            color: #FFFFFF;
            letter-spacing: 0.02em;
        }

        .track-hero p {
            font-size: 0.92rem;
            color: #D6D3D1;
            margin: 0 auto;
            max-width: 540px;
            line-height: 1.5;
        }

        .track-container {
            max-width: 860px;
            margin: -24px auto 60px;
            padding: 0 16px;
        }

        .track-card {
            background: #FFFFFF;
            border: 1px solid var(--dt-border-soft);
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.06);
            padding: 24px;
            margin-bottom: 24px;
        }

        .track-form-grid {
            display: grid;
            grid-template-columns: 1fr 1fr auto;
            gap: 12px;
            align-items: end;
        }

        @media (max-width: 700px) {
            .track-form-grid {
                grid-template-columns: 1fr;
            }
        }

        .track-form-group {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .track-form-label {
            font-size: 0.8rem;
            font-weight: 700;
            color: #374151;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }

        .track-input {
            height: 44px;
            padding: 0 14px;
            border: 1.5px solid #D1D5DB;
            border-radius: 8px;
            font-size: 0.95rem;
            font-weight: 500;
            color: #111827;
            outline: none;
            transition: all 0.2s ease;
        }

        .track-input:focus {
            border-color: var(--dt-gold-radiant);
            box-shadow: 0 0 0 3px rgba(212,175,55,0.2);
        }

        .track-submit-btn {
            height: 44px;
            padding: 0 24px;
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
            border: 1px solid #8A681F;
            border-radius: 8px;
            color: #111827;
            font-weight: 800;
            font-size: 0.92rem;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            box-shadow: 0 2px 8px rgba(184,134,11,0.35);
            transition: all 0.2s ease;
        }

        .track-submit-btn:hover {
            transform: translateY(-1px);
            box-shadow: 0 4px 14px rgba(184,134,11,0.48);
        }

        .track-alert-error {
            background: #FEF2F2;
            border: 1px solid #F87171;
            border-radius: 8px;
            padding: 14px 16px;
            color: #991B1B;
            font-size: 0.88rem;
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 20px;
        }

        /* Order Info Ribbon */
        .order-meta-ribbon {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
            gap: 14px;
            background: var(--dt-gold-pale);
            border: 1px solid rgba(212,175,55,0.4);
            border-radius: 8px;
            padding: 14px 18px;
            margin-bottom: 24px;
        }

        .order-meta-item .label {
            font-size: 0.72rem;
            font-weight: 700;
            color: #8A681F;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }

        .order-meta-item .value {
            font-size: 0.95rem;
            font-weight: 800;
            color: #181512;
            margin-top: 2px;
            display: flex;
            align-items: center;
            gap: 4px;
        }

        /* Step Timeline */
        .track-timeline {
            position: relative;
            display: flex;
            justify-content: space-between;
            margin: 32px 0 24px;
            padding: 0 10px;
        }

        .track-timeline::before {
            content: '';
            position: absolute;
            top: 18px;
            left: 30px;
            right: 30px;
            height: 3px;
            background: #E5E7EB;
            z-index: 1;
        }

        .timeline-step {
            position: relative;
            z-index: 2;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            flex: 1;
        }

        .step-circle {
            width: 38px;
            height: 38px;
            border-radius: 50%;
            background: #FFFFFF;
            border: 2px solid #D1D5DB;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #9CA3AF;
            transition: all 0.25s ease;
        }

        .timeline-step.completed .step-circle {
            background: #15803D;
            border-color: #15803D;
            color: #FFFFFF;
        }

        .timeline-step.active .step-circle {
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 100%);
            border-color: #8A681F;
            color: #111827;
            box-shadow: 0 0 0 5px rgba(212,175,55,0.25);
            animation: pulseGlow 1.8s infinite;
        }

        @keyframes pulseGlow {
            0% { transform: scale(0.96); box-shadow: 0 0 0 0 rgba(212,175,55,0.4); }
            70% { transform: scale(1.04); box-shadow: 0 0 0 8px rgba(212,175,55,0); }
            100% { transform: scale(0.96); box-shadow: 0 0 0 0 rgba(212,175,55,0); }
        }

        .step-label {
            margin-top: 10px;
            font-size: 0.78rem;
            font-weight: 700;
            color: #6B7280;
        }

        .timeline-step.completed .step-label,
        .timeline-step.active .step-label {
            color: #111827;
            font-weight: 800;
        }

        @media (max-width: 600px) {
            .track-hero { padding: 28px 16px; }
            .track-hero h1 { font-size: 1.38rem; }
            .track-card { padding: 16px; }
            .track-timeline {
                flex-direction: column;
                gap: 16px;
                padding: 0 0 0 10px;
                margin: 20px 0 16px;
            }
            .track-timeline::before {
                top: 16px;
                bottom: 16px;
                left: 25px;
                right: auto;
                width: 3px;
                height: auto;
            }
            .timeline-step {
                flex-direction: row;
                text-align: left;
                gap: 12px;
            }
            .step-circle { width: 32px; height: 32px; flex-shrink: 0; font-size: 0.75rem; }
            .step-label { margin-top: 0; font-size: 0.82rem; }
        }

        /* Items Section */
        .track-items-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 16px;
        }

        .track-items-table th {
            text-align: left;
            padding: 10px 12px;
            background: #F9FAFB;
            font-size: 0.75rem;
            font-weight: 700;
            color: #6B7280;
            border-bottom: 1px solid #E5E7EB;
        }

        .track-items-table td {
            padding: 12px;
            border-bottom: 1px solid #F3F4F6;
            vertical-align: middle;
            font-size: 0.88rem;
        }

        .track-item-img {
            width: 46px;
            height: 46px;
            border-radius: 6px;
            object-fit: cover;
            border: 1px solid #E5E7EB;
        }

        .courier-box {
            background: #EFF6FF;
            border: 1px solid #93C5FD;
            border-radius: 8px;
            padding: 14px 18px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
            margin-top: 20px;
        }

        .courier-left {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .courier-btn {
            height: 34px;
            padding: 0 14px;
            background: #1D4ED8;
            color: #FFFFFF;
            border-radius: 6px;
            font-size: 0.82rem;
            font-weight: 700;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }

        .wa-concierge-card {
            background: #DCFCE7;
            border: 1px solid #86EFAC;
            border-radius: 8px;
            padding: 16px 20px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 14px;
            margin-top: 20px;
        }

        .wa-btn {
            height: 38px;
            padding: 0 16px;
            background: #15803D;
            color: #FFFFFF;
            border-radius: 6px;
            font-size: 0.85rem;
            font-weight: 700;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 2px 6px rgba(21,128,61,0.3);
        }
    </style>
</head>
<body>

<?php include_once __DIR__ . '/includes/shopheader.php'; ?>

<section class="track-hero">
    <h1>Shipment &amp; Order Tracker</h1>
    <p>Live verified status from Surat Handloom Depot to your doorstep.</p>
</section>

<div class="track-container">
    <!-- Search Card -->
    <div class="track-card">
        <?php if ($error): ?>
        <div class="track-alert-error">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            <span><?= htmlspecialchars($error) ?></span>
        </div>
        <?php endif; ?>

        <form method="GET" action="/track" id="trackOrderForm" class="track-form-grid">
            <div class="track-form-group">
                <label class="track-form-label" for="orderNoInput">Order Number</label>
                <input type="text" id="orderNoInput" name="order_number" class="track-input" placeholder="e.g. DT-ORD-XXXXXX" value="<?= htmlspecialchars($orderNoInput) ?>" required autocomplete="off">
            </div>

            <div class="track-form-group">
                <label class="track-form-label" for="phoneInput">Mobile Number</label>
                <input type="tel" id="phoneInput" name="phone" class="track-input" placeholder="10-digit mobile number" value="<?= htmlspecialchars($phoneInput) ?>" maxlength="15" required autocomplete="tel">
            </div>

            <button type="submit" class="track-submit-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                <span>Track Order</span>
            </button>
        </form>
        <div id="dtTrackDynamicAlert" class="track-alert-error" style="display:none; margin-top:16px; margin-bottom:0;"></div>
    </div>

    <div id="dtTrackDynamicCard"></div>

    <?php if ($order): ?>
    <!-- Active Order Card -->
    <div class="track-card">
        <div class="order-meta-ribbon">
            <div class="order-meta-item">
                <div class="label">Order Number</div>
                <div class="value"><?= htmlspecialchars($order['order_number'] ?? ('#' . $order['id'])) ?></div>
            </div>
            <div class="order-meta-item">
                <div class="label">Placed On</div>
                <div class="value"><?= date('d M Y', strtotime($order['created_at'] ?? 'now')) ?></div>
            </div>
            <div class="order-meta-item">
                <div class="label">Total Amount</div>
                <div class="value">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                    <span><?= number_format((float)($order['total_amount'] ?? $order['total'] ?? 0), 2) ?></span>
                </div>
            </div>
            <div class="order-meta-item">
                <div class="label">Payment</div>
                <div class="value"><?= htmlspecialchars(ucwords(str_replace('_', ' ', $order['payment_method'] ?? 'Prepaid'))) ?></div>
            </div>
        </div>

        <!-- Visual Timeline -->
        <h3 style="margin: 0 0 12px; font-size: 1.05rem; font-weight: 800; color: #181512;">Shipment Status Pipeline</h3>
        <?php if ($curStage === 0): ?>
        <div class="track-alert-error dt-track-halt-alert" style="margin-bottom: 14px;">Order Status: <?= htmlspecialchars(ucfirst($curStatus)) ?> — This shipment is not advancing through the dispatch pipeline. Contact DT Concierge if assistance is needed.</div>
        <?php endif; ?>

        <div class="track-timeline">
            <div class="timeline-step <?= $curStage >= 1 ? ($curStage === 1 ? 'active' : 'completed') : '' ?>">
                <div class="step-circle">
                    <?php if ($curStage > 1): ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <?php else: ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    <?php endif; ?>
                </div>
                <div class="step-label">Order Confirmed</div>
            </div>

            <div class="timeline-step <?= $curStage >= 2 ? ($curStage === 2 ? 'active' : 'completed') : '' ?>">
                <div class="step-circle">
                    <?php if ($curStage > 2): ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <?php else: ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"></path></svg>
                    <?php endif; ?>
                </div>
                <div class="step-label">Loom QC &amp; Process</div>
            </div>

            <div class="timeline-step <?= $curStage >= 3 ? ($curStage === 3 ? 'active' : 'completed') : '' ?>">
                <div class="step-circle">
                    <?php if ($curStage > 3): ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <?php else: ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                    <?php endif; ?>
                </div>
                <div class="step-label">Luxury Box Packed</div>
            </div>

            <div class="timeline-step <?= $curStage >= 4 ? ($curStage === 4 ? 'active' : 'completed') : '' ?>">
                <div class="step-circle">
                    <?php if ($curStage > 4): ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <?php else: ?>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                    <?php endif; ?>
                </div>
                <div class="step-label">Dispatched (In Transit)</div>
            </div>

            <div class="timeline-step <?= $curStage >= 5 ? 'completed' : '' ?>">
                <div class="step-circle">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                </div>
                <div class="step-label">Delivered</div>
            </div>
        </div>

        <!-- Logistics Card -->
        <?php
        $courierName = !empty($order['courier_name']) ? $order['courier_name'] : 'Delhivery Logistics';
        $trackingNo  = !empty($order['tracking_number']) ? $order['tracking_number'] : ($order['awb_number'] ?? '');
        $courierLower = strtolower($courierName);
        $ssrTrackUrl = '';
        if (!empty($order['tracking_url']) && preg_match('#^https?://#i', $order['tracking_url'])) {
            $ssrTrackUrl = $order['tracking_url'];
        } elseif (!empty($trackingNo)) {
            $encAwb = urlencode($trackingNo);
            if (strpos($courierLower, 'bluedart') !== false || strpos($courierLower, 'blue dart') !== false) {
                $ssrTrackUrl = 'https://www.bluedart.com/tracking?trackFor=0&trackNo=' . $encAwb;
            } elseif (strpos($courierLower, 'dtdc') !== false) {
                $ssrTrackUrl = 'https://www.dtdc.in/trace.asp?strCnno=' . $encAwb;
            } elseif (strpos($courierLower, 'xpressbees') !== false) {
                $ssrTrackUrl = 'https://www.xpressbees.com/shipment/tracking?awbNo=' . $encAwb;
            } elseif (strpos($courierLower, 'ecom') !== false) {
                $ssrTrackUrl = 'https://ecomexpress.in/tracking/?awb_field=' . $encAwb;
            } elseif (strpos($courierLower, 'ekart') !== false) {
                $ssrTrackUrl = 'https://ekartlogistics.com/track/' . $encAwb;
            } elseif (strpos($courierLower, 'india post') !== false || strpos($courierLower, 'speed post') !== false) {
                $ssrTrackUrl = 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx';
            } elseif (strpos($courierLower, 'shadowfax') !== false) {
                $ssrTrackUrl = 'https://tracker.shadowfax.in/#/track/' . $encAwb;
            } elseif (strpos($courierLower, 'shiprocket') !== false) {
                $ssrTrackUrl = 'https://shiprocket.co/tracking/' . $encAwb;
            } elseif (strpos($courierLower, 'delhivery') !== false) {
                $ssrTrackUrl = 'https://www.delhivery.com/track/package/' . $encAwb;
            }
        }
        ?>
        <div class="courier-box">
            <div class="courier-left">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                <div>
                    <div style="font-size: 0.78rem; font-weight: 700; color: #1E40AF;">COURIER &amp; WAYBILL</div>
                    <div style="font-size: 0.95rem; font-weight: 800; color: #1E3A8A;">
                        <?= htmlspecialchars($courierName) ?> <?= $trackingNo ? ('— AWB: ' . htmlspecialchars($trackingNo)) : '— Generating Waybill' ?>
                    </div>
                </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <?php if (!empty($trackingNo)): ?>
                <button type="button" class="courier-btn" data-copy-text="<?= htmlspecialchars($trackingNo, ENT_QUOTES) ?>" data-copy-label="AWB" style="background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;cursor:pointer;">Copy AWB</button>
                <?php endif; ?>
                <?php if (!empty($ssrTrackUrl)): ?>
                <a href="<?= htmlspecialchars($ssrTrackUrl, ENT_QUOTES) ?>" target="_blank" rel="noopener noreferrer" class="courier-btn">
                    <span>Direct Courier Tracking</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                </a>
                <?php endif; ?>
            </div>
        </div>

        <!-- Items Ordered -->
        <h4 style="margin: 28px 0 10px; font-size: 0.95rem; font-weight: 800; color: #181512;">Items in this Package</h4>
        <div style="overflow-x: auto;">
            <table class="track-items-table">
                <thead>
                    <tr>
                        <th style="width:60px;">Image</th>
                        <th>Product Details</th>
                        <th>Color / Size</th>
                        <th style="text-align:center;">Qty</th>
                        <th style="text-align:right;">Price</th>
                    </tr>
                </thead>
                <tbody>
                    <?php
                    $orderItems = $order['items'] ?? [];
                    if (!empty($orderItems)):
                        foreach ($orderItems as $item):
                            $iImg = !empty($item['img']) ? $item['img'] : (!empty($item['primary_image']) ? $item['primary_image'] : '/assets/images/no-image.svg');
                            $iTitle = $item['product_title'] ?? ($item['title'] ?? 'Ethnic Silk Saree');
                            $iSku = $item['sku'] ?? '';
                            $iColor = $item['variant_color'] ?? ($item['color'] ?? 'Standard');
                            $iSize = $item['variant_size'] ?? ($item['size'] ?? 'Free Size');
                            $iQty = (int)($item['quantity'] ?? ($item['qty'] ?? 1));
                            $iPrice = (float)($item['unit_price'] ?? ($item['price'] ?? 0));
                    ?>
                    <tr>
                        <td>
                            <img src="<?= htmlspecialchars($iImg) ?>" alt="<?= htmlspecialchars($iTitle) ?>" class="track-item-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        </td>
                        <td>
                            <div style="font-weight:700; color:#181512;"><?= htmlspecialchars($iTitle) ?></div>
                            <?php if ($iSku): ?><div style="font-size:0.75rem; color:#6B7280;">SKU: <?= htmlspecialchars($iSku) ?></div><?php endif; ?>
                        </td>
                        <td>
                            <div style="font-size:0.82rem; color:#374151; font-weight:600;"><?= htmlspecialchars($iColor) ?></div>
                            <div style="font-size:0.75rem; color:#6B7280;"><?= htmlspecialchars($iSize) ?></div>
                        </td>
                        <td style="text-align:center; font-weight:700;"><?= $iQty ?></td>
                        <td style="text-align:right; font-weight:800; color:#8A681F;">
                            ₹<?= number_format($iPrice * $iQty, 2) ?>
                        </td>
                    </tr>
                    <?php endforeach; else: ?>
                    <tr>
                        <td colspan="5" style="text-align:center; color:#6B7280; padding:20px;">Order items verified and packed in mill dispatch.</td>
                    </tr>
                    <?php endif; ?>
                </tbody>
            </table>
        </div>

        <!-- WhatsApp Support Card -->
        <div class="wa-concierge-card">
            <div style="display:flex; align-items:center; gap:12px;">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"></path></svg>
                <div>
                    <div style="font-size:0.78rem; font-weight:700; color:#166534;">DEDICATED CONCIERGE</div>
                    <div style="font-size:0.88rem; font-weight:700; color:#14532D;">Need priority dispatch or delivery instructions?</div>
                </div>
            </div>
            <a href="https://wa.me/917046363528?text=<?= urlencode('Hello DT Brand, I would like an update on my order ' . ($order['order_number'] ?? '')) ?>" target="_blank" rel="noopener noreferrer" class="wa-btn">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="#FFFFFF"><path d="M12 2C6.48 2 2 6.48 2 12c0 1.95.56 3.77 1.53 5.31L2 22l4.82-1.5C8.32 21.46 10.1 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.42 14.19c-.23.64-1.32 1.25-1.84 1.32-.48.06-1.1.1-3.23-.78-2.56-1.06-4.22-3.66-4.35-3.83-.13-.17-1.04-1.38-1.04-2.63 0-1.25.66-1.86.89-2.12.23-.26.51-.32.68-.32.17 0 .34 0 .49.01.16.01.37-.06.58.44.22.53.75 1.83.82 1.96.07.13.11.29.02.47-.09.18-.14.29-.27.45-.13.16-.28.36-.4.48-.13.13-.26.28-.11.54.15.26.67 1.11 1.44 1.79.99.88 1.82 1.16 2.08 1.29.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.58-.13.24.09 1.52.72 1.78.85.26.13.43.19.49.3.06.11.06.66-.17 1.3z"/></svg>
                <span>WhatsApp Assistance</span>
            </a>
        </div>
    </div>
    <?php endif; ?>
</div>

<script>
(function () {
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function safeHttpUrl(u) {
        var s = String(u || '').trim();
        return /^https?:\/\//i.test(s) ? s : '';
    }
    function safeImgUrl(u) {
        var s = String(u || '').trim();
        return /^(?:\/(?!\/)|https?:\/\/)/i.test(s) ? s : '/assets/images/no-image.svg';
    }
    function stageFromStatus(status) {
        var st = String(status || 'processing').toLowerCase().trim();
        if (
            st.indexOf('cancel') !== -1 ||
            st.indexOf('return') !== -1 ||
            st.indexOf('refund') !== -1 ||
            st.indexOf('undeliver') !== -1 ||
            st.indexOf('not_deliver') !== -1 ||
            st.indexOf('delivery_fail') !== -1
        ) return 0;
        if (/out[_ -]?for[_ -]?delivery/.test(st)) return 4;
        if (/\bdelivered\b/.test(st)) return 5;
        if (st.indexOf('dispatch') !== -1 || st.indexOf('ship') !== -1 || st.indexOf('transit') !== -1) return 4;
        if (st.indexOf('pack') !== -1) return 3;
        if (st.indexOf('process') !== -1 || st.indexOf('loom') !== -1) return 2;
        return 1;
    }

    function renderDynamicOrder(order) {
        var cardWrap = document.getElementById('dtTrackDynamicCard');
        var alertEl = document.getElementById('dtTrackDynamicAlert');
        if (!cardWrap) return;
        if (alertEl) alertEl.style.display = 'none';

        var curStage = stageFromStatus(order.fulfillment_status || order.status);
        var checkSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        var steps = [
            { n: 1, label: 'Order Confirmed', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>' },
            { n: 2, label: 'Loom QC &amp; Process', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"></path></svg>' },
            { n: 3, label: 'Luxury Box Packed', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>' },
            { n: 4, label: 'Dispatched (In Transit)', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' },
            { n: 5, label: 'Delivered', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>' }
        ];
        var timelineHtml = steps.map(function (st) {
            var cls = curStage >= st.n ? (curStage === st.n && st.n < 5 ? 'active' : 'completed') : '';
            var ico = (curStage > st.n) ? checkSvg : st.icon;
            return '<div class="timeline-step ' + cls + '"><div class="step-circle">' + ico + '</div><div class="step-label">' + st.label + '</div></div>';
        }).join('');

        var ordNo = order.order_number || ('#' + (order.id || ''));
        var totalAmt = Number(order.total_amount || order.total || 0);
        var payLabel = String(order.payment_method || 'Prepaid').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
        var dateLabel = order.created_at_display || (order.created_at ? new Date(String(order.created_at).replace(' ', 'T')).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent');
        var courierName = order.courier_name || order.courier || '';
        var awb = order.tracking_number || order.awb_number || order.awb || '';
        function buildCourierTrackUrl(cName, awbNo) {
            if (!awbNo) return '';
            var enc = encodeURIComponent(awbNo);
            var low = String(cName || '').toLowerCase();
            if (low.indexOf('bluedart') !== -1 || low.indexOf('blue dart') !== -1) return 'https://www.bluedart.com/tracking?trackFor=0&trackNo=' + enc;
            if (low.indexOf('dtdc') !== -1) return 'https://www.dtdc.in/trace.asp?strCnno=' + enc;
            if (low.indexOf('xpressbees') !== -1) return 'https://www.xpressbees.com/shipment/tracking?awbNo=' + enc;
            if (low.indexOf('ecom') !== -1) return 'https://ecomexpress.in/tracking/?awb_field=' + enc;
            if (low.indexOf('ekart') !== -1) return 'https://ekartlogistics.com/track/' + enc;
            if (low.indexOf('india post') !== -1 || low.indexOf('speed post') !== -1) return 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx';
            if (low.indexOf('shadowfax') !== -1) return 'https://tracker.shadowfax.in/#/track/' + enc;
            if (low.indexOf('shiprocket') !== -1) return 'https://shiprocket.co/tracking/' + enc;
            if (low.indexOf('delhivery') !== -1) return 'https://www.delhivery.com/track/package/' + enc;
            return '';
        }
        var trackingUrl = safeHttpUrl(order.tracking_url) || buildCourierTrackUrl(courierName, awb);
        var shipEvents = Array.isArray(order.shipment_events) ? order.shipment_events : [];
        var eventsHtml = shipEvents.length > 0
            ? ('<div style="margin-top:16px;background:#FAF8F4;border:1px solid #E5E7EB;border-radius:8px;padding:12px 14px;">' +
                '<div style="font-size:0.74rem;font-weight:800;color:#8A681F;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:8px;">Live SQL Shipment Log (' + shipEvents.length + ')</div>' +
                shipEvents.slice(-5).reverse().map(function (ev) {
                    return '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;padding:6px 0;border-top:1px dashed #E5E7EB;font-size:0.8rem;">' +
                        '<span style="color:#111827;font-weight:600;">' + esc(ev.details || ev.event_type) + '</span>' +
                        '<span style="color:#64748B;">' + esc(ev.created_at_display || ev.created_at || '') + '</span>' +
                    '</div>';
                }).join('') +
               '</div>')
            : '';
        var items = Array.isArray(order.items) ? order.items : [];
        var itemsRows = items.length ? items.map(function (it) {
            var img = safeImgUrl(it.image || it.img || it.primary_image || '/assets/images/no-image.svg');
            var title = it.product_title || it.title || 'Ethnic Silk Saree';
            var qty = Number(it.quantity || it.qty || 1);
            var price = Number(it.unit_price || it.price || 0);
            var lineTotal = Number(it.total_price || (price * qty));
            return '<tr>' +
                '<td><img src="' + esc(img) + '" alt="' + esc(title) + '" class="track-item-img" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';"></td>' +
                '<td><div style="font-weight:700;color:#181512;">' + esc(title) + '</div>' + (it.sku ? '<div style="font-size:0.75rem;color:#6B7280;">SKU: ' + esc(it.sku) + '</div>' : '') + '</td>' +
                '<td><div style="font-size:0.82rem;color:#374151;font-weight:600;">' + esc(it.variant_color || it.color || 'Standard') + '</div><div style="font-size:0.75rem;color:#6B7280;">' + esc(it.variant_size || it.size || 'Free Size') + '</div></td>' +
                '<td style="text-align:center;font-weight:700;">' + qty + '</td>' +
                '<td style="text-align:right;font-weight:800;color:#8A681F;">₹' + lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</td>' +
                '</tr>';
        }).join('') : '<tr><td colspan="5" style="text-align:center;color:#6B7280;padding:20px;">Order items verified and packed in mill dispatch.</td></tr>';

        var customerLine = order.customer_name ? (' &bull; Buyer: <strong>' + esc(order.customer_name) + '</strong>' + (order.city ? ' (' + esc(order.city) + ')' : '')) : '';
        var courierHeading = courierName ? (esc(courierName) + (awb ? (' — AWB: ' + esc(awb)) : ' — Waybill Queued')) : (awb ? ('Express Carrier — AWB: ' + esc(awb)) : 'Surat Atelier Dispatch Queue — Awaiting Courier AWB');
        cardWrap.innerHTML =
            '<div class="track-card">' +
            '  <div class="order-meta-ribbon">' +
            '    <div class="order-meta-item"><div class="label">Order Number</div><div class="value" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>' + esc(ordNo) + '</span><button type="button" data-copy-text="' + esc(ordNo) + '" data-copy-label="Order ID" style="font-size:0.68rem;font-weight:700;padding:2px 7px;border-radius:6px;border:1px solid #D9C487;background:#FAF6EA;color:#6E5116;cursor:pointer;">Copy</button></div></div>' +
            '    <div class="order-meta-item"><div class="label">Placed On</div><div class="value">' + esc(dateLabel) + '</div></div>' +
            '    <div class="order-meta-item"><div class="label">Total Amount</div><div class="value"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg><span>' + totalAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</span></div></div>' +
            '    <div class="order-meta-item"><div class="label">Payment</div><div class="value">' + esc(payLabel) + '</div></div>' +
            '  </div>' +
            '  <h3 style="margin:0 0 6px;font-size:1.05rem;font-weight:800;color:#181512;">Shipment Status Pipeline — ' + esc(String(order.fulfillment_status || 'Processing').toUpperCase()) + '</h3>' +
            '  <div style="font-size:0.84rem;color:#64748B;margin-bottom:14px;">Customer verified' + customerLine + ' &bull; Auto-synced with SQL database</div>' +
            (curStage === 0 ? '<div class="track-alert-error dt-track-halt-alert" style="margin-bottom:14px;">Order Status: ' + esc(String(order.fulfillment_status || order.status || 'Halted')) + ' — Shipment is halted. Please contact DT Concierge for support.</div>' : '') +
            '  <div class="track-timeline">' + timelineHtml + '</div>' +
            '  <div class="courier-box">' +
            '    <div class="courier-left">' +
            '      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
            '      <div><div style="font-size:0.78rem;font-weight:700;color:#1E40AF;">COURIER &amp; WAYBILL</div><div style="font-size:0.95rem;font-weight:800;color:#1E3A8A;">' + courierHeading + '</div></div>' +
            '    </div>' +
            '    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            (awb ? ('<button type="button" class="courier-btn" data-copy-text="' + esc(awb) + '" data-copy-label="AWB" style="background:#EFF6FF;color:#1E40AF;border:1px solid #BFDBFE;cursor:pointer;">Copy AWB</button>') : '') +
            (trackingUrl ? ('<a href="' + esc(trackingUrl) + '" target="_blank" rel="noopener noreferrer" class="courier-btn"><span>Direct Courier Tracking</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>') : '') +
            '    </div>' +
            '  </div>' +
            eventsHtml +
            '  <h4 style="margin:24px 0 10px;font-size:0.95rem;font-weight:800;color:#181512;">Items in this Package</h4>' +
            '  <div style="overflow-x:auto;"><table class="track-items-table"><thead><tr><th style="width:60px;">Image</th><th>Product Details</th><th>Color / Size</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Price</th></tr></thead><tbody>' + itemsRows + '</tbody></table></div>' +
            '  <div class="wa-concierge-card">' +
            '    <div style="display:flex;align-items:center;gap:12px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"></path></svg><div><div style="font-size:0.78rem;font-weight:700;color:#166534;">DEDICATED CONCIERGE</div><div style="font-size:0.88rem;font-weight:700;color:#14532D;">Need priority dispatch or delivery instructions?</div></div></div>' +
            '    <a href="https://wa.me/917046363528?text=' + encodeURIComponent('Hello DT Brand, I would like an update on my order ' + ordNo) + '" target="_blank" rel="noopener noreferrer" class="wa-btn"><span>WhatsApp Assistance</span></a>' +
            '  </div>' +
            '</div>';
    }

    var activeLookupOrd = '';
    var activeLookupPhone = '';
    var trackPollTimer = null;
    var trackAbortCtrl = null;
    var trackReqSeq = 0;

    function stopTrackPolling() {
        if (trackPollTimer) { clearInterval(trackPollTimer); trackPollTimer = null; }
    }
    window.addEventListener('pagehide', stopTrackPolling);

    document.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-copy-text]') : null;
        if (!btn) return;
        var text = btn.getAttribute('data-copy-text') || '';
        var label = btn.getAttribute('data-copy-label') || 'Text';
        if (!text) return;
        var orig = btn.textContent;
        function done() {
            btn.textContent = label + ' Copied!';
            setTimeout(function () { btn.textContent = orig; }, 1600);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(function () {
                if (typeof window.showToast === 'function') window.showToast(label + ': ' + text);
            });
        } else {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                done();
            } catch (_e) {}
        }
    });

    async function lookupOrder(ordNo, phone, quiet) {
        var alertEl = document.getElementById('dtTrackDynamicAlert');
        var cardWrap = document.getElementById('dtTrackDynamicCard');
        if (!quiet && cardWrap) cardWrap.innerHTML = '';
        if (!quiet && alertEl) alertEl.style.display = 'none';
        if (!ordNo || !phone) return;
        activeLookupOrd = ordNo;
        activeLookupPhone = phone;
        if (trackAbortCtrl) { try { trackAbortCtrl.abort(); } catch (_a) {} }
        trackAbortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
        var mySeq = ++trackReqSeq;
        var submitBtn = document.querySelector('#trackOrderForm button[type="submit"]');
        if (!quiet && submitBtn) submitBtn.disabled = true;
        try {
            var res = await fetch('/api/orders.php?order_number=' + encodeURIComponent(ordNo) + '&phone=' + encodeURIComponent(phone) + '&_t=' + Date.now(), {
                cache: 'no-store',
                signal: trackAbortCtrl ? trackAbortCtrl.signal : undefined
            });
            if (mySeq !== trackReqSeq) return;
            if (!res.ok) {
                stopTrackPolling();
                if (!quiet && alertEl) {
                    alertEl.textContent = 'Tracking service returned an error (HTTP ' + res.status + '). Please retry.';
                    alertEl.style.display = 'flex';
                }
                return;
            }
            var data = await res.json();
            if (mySeq !== trackReqSeq) return;
            if (data && data.success && data.order) {
                renderDynamicOrder(data.order);
                var stNow = stageFromStatus(data.order.fulfillment_status || data.order.status);
                if (stNow === 0 || stNow === 5) {
                    stopTrackPolling();
                } else if (!trackPollTimer) {
                    trackPollTimer = setInterval(function () {
                        if (navigator.onLine !== false && document.visibilityState === 'visible' && activeLookupOrd && activeLookupPhone) {
                            lookupOrder(activeLookupOrd, activeLookupPhone, true);
                        }
                    }, 15000);
                }
            } else {
                stopTrackPolling();
                if (!quiet && alertEl) {
                    alertEl.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg><span>' + esc((data && data.message) || 'No order found matching that Order Number and Mobile Number.') + '</span>';
                    alertEl.style.display = 'flex';
                }
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            if (!quiet && alertEl) {
                alertEl.textContent = 'Unable to connect to tracking server. Please try again.';
                alertEl.style.display = 'flex';
            }
        } finally {
            if (!quiet && submitBtn) submitBtn.disabled = false;
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        var form = document.getElementById('trackOrderForm');
        var ordInp = document.getElementById('orderNoInput');
        var phInp = document.getElementById('phoneInput');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                var o = ordInp ? ordInp.value.trim() : '';
                var p = phInp ? phInp.value.trim() : '';
                if (!o || !p) return;
                if (window.history && window.history.replaceState) {
                    window.history.replaceState(null, '', '/track?order_number=' + encodeURIComponent(o));
                }
                lookupOrder(o, p);
            });
        }
        var qs = new URLSearchParams(window.location.search);
        var qOrd = (qs.get('order_number') || qs.get('order') || '').trim();
        var qPh = (qs.get('phone') || '').trim();
        if (qs.get('upi') === '1') {
            var tcUpi = document.querySelector('.track-container');
            if (tcUpi && !document.getElementById('dtUpiReviewHint')) {
                var hint = document.createElement('div');
                hint.id = 'dtUpiReviewHint';
                hint.style.cssText = 'margin:0 0 14px;padding:12px 16px;border-radius:12px;background:#FFF8DF;border:1px solid #E5C86B;color:#513708;font-size:0.84rem;font-weight:700;';
                hint.textContent = 'Direct UPI Review: Enter your Order Number and mobile number below to view your payment verification and UTR review status.';
                tcUpi.insertBefore(hint, tcUpi.firstChild);
            }
        }
        if (qOrd && ordInp && !ordInp.value.trim()) ordInp.value = qOrd;
        if (qPh && phInp && !phInp.value.trim()) phInp.value = qPh;
        if (qOrd && qPh && !document.querySelector('.order-meta-ribbon') && !document.querySelector('.track-alert-error')) {
            lookupOrder(qOrd, qPh);
        } else {
            // Auto-fill signed-in user's phone, auto-track their order, and show direct link to their CRM Orders tab
            fetch('/api/auth.php?action=session', { cache: 'no-store', credentials: 'same-origin' })
                .then(function (r) { return r.json().catch(function () { return null; }); })
                .then(function (sess) {
                    if (!sess || (!sess.authenticated && !sess.admin_authenticated)) return;
                    var u = sess.user || {};
                    var role = sess.admin_authenticated ? 'admin' : String(u.type || u.role || 'customer').toLowerCase();
                    if (role === 'wholesaler') role = 'wholesale';
                    var ordQ = qOrd ? '&order=' + encodeURIComponent(qOrd) : '';
                    var dashUrl =
                        role === 'wholesale' ? ('/wholesale.php?tab=orders' + ordQ) :
                        role === 'retailer' ? ('/retailer.php?tab=orders' + ordQ) :
                        role === 'reseller' ? ('/reseller.php?tab=orders' + ordQ) :
                        role === 'admin' ? ('/admin/orders/' + (qOrd ? '?order=' + encodeURIComponent(qOrd) : '')) :
                        ('/account.php?tab=orders' + ordQ);
                    var dashLabel =
                        role === 'wholesale' ? 'Open Wholesale Orders Dashboard →' :
                        role === 'retailer' ? 'Open Retailer Orders Dashboard →' :
                        role === 'reseller' ? 'Open Reseller Orders Dashboard →' :
                        role === 'admin' ? 'Open Admin Orders Desk →' :
                        'Open My Account Orders →';
                    var trackContainer = document.querySelector('.track-container');
                    if (trackContainer && !document.getElementById('dtTrackDashJump')) {
                        var jump = document.createElement('a');
                        jump.id = 'dtTrackDashJump';
                        jump.href = dashUrl;
                        jump.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px;padding:12px 16px;border-radius:12px;background:linear-gradient(135deg,#18130D 0%,#2E2417 100%);border:1px solid #C5A859;color:#FAF5E8;font-size:0.84rem;font-weight:800;text-decoration:none;box-shadow:0 8px 20px rgba(24,19,13,0.18);';
                        jump.innerHTML = '<span>' + dashLabel + '</span><span style="color:#E7CC7D;font-size:0.75rem;">Invoices &amp; Live Status</span>';
                        trackContainer.insertBefore(jump, trackContainer.firstChild);
                    }
                    var uPhone = String(u.phone || '').replace(/\D+/g, '');
                    if (uPhone.length > 10) uPhone = uPhone.slice(-10);
                    if (phInp && !phInp.value.trim() && uPhone.length === 10) {
                        phInp.value = uPhone;
                    }
                    var curOrd = (ordInp && ordInp.value.trim()) || qOrd;
                    var curPh = (phInp && phInp.value.trim()) || uPhone;
                    if (curOrd && curPh && !document.querySelector('.order-meta-ribbon')) {
                        lookupOrder(curOrd, curPh);
                    }
                })
                .catch(function () {});
        }
    });
})();
</script>

<?php include_once __DIR__ . '/includes/shopfooter.php'; ?>

</body>
</html>
