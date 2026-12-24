<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../includes/adminguard.php')) { require_once __DIR__ . '/../includes/adminguard.php'; }

/**
 * shipping-label.php — Courier Shipping Label Page
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/OrderManager.php';

use DTBrand\OrderManager;

$order_id = isset($_GET['id']) ? trim($_GET['id']) : '';
$rawOrder = null;

if (!empty($order_id)) {
    $rawOrder = OrderManager::getOrderDetails($order_id);
}

if (!$rawOrder) {
    $recentOrders = OrderManager::getAll();
    if (!empty($recentOrders[0]['id'])) {
        $rawOrder = OrderManager::getOrderDetails($recentOrders[0]['id']);
    }
}

if ($rawOrder) {
    $totalQty = 0;
    $firstItemTitle = 'Handloom Pure Silk Saree';
    $firstSku = 'DT-SR';
    if (!empty($rawOrder['items']) && is_array($rawOrder['items'])) {
        foreach ($rawOrder['items'] as $it) {
            $totalQty += (int)($it['quantity'] ?? 1);
        }
        if (!empty($rawOrder['items'][0])) {
            $firstItemTitle = $rawOrder['items'][0]['product_title'] ?? $firstItemTitle;
            $firstSku = $rawOrder['items'][0]['sku'] ?? $firstSku;
        }
    }
    $totalQty = max(1, $totalQty);
    $summary = $firstItemTitle . ($totalQty > 1 ? " (Total {$totalQty} pcs)" : "");

    $order = [
        'id'            => $rawOrder['order_number'] ?? ('DTB-' . str_pad($rawOrder['id'], 6, '0', STR_PAD_LEFT)),
        'carrier'       => !empty($rawOrder['courier_name']) ? $rawOrder['courier_name'] : 'Surat Central Depot Express',
        'tracking_id'   => !empty($rawOrder['tracking_number']) ? $rawOrder['tracking_number'] : '-',
        'customer'      => $rawOrder['customer_name'] ?? 'Direct Customer',
        'phone'         => !empty($rawOrder['customer_phone']) ? $rawOrder['customer_phone'] : '+91 70463 63528',
        'items_count'   => $totalQty,
        'items_summary' => $summary,
        'size'          => 'Free Size (6.3m with Blouse)',
        'sku'           => $firstSku,
        'weight'        => round($totalQty * 0.75, 1) . ' Kg',
        'payment_method'=> (string)($rawOrder['payment_method'] ?? ''),
        'total_amount'  => (float)($rawOrder['total_amount'] ?? 0),
        'address'       => [
            'shipping'  => !empty($rawOrder['shipping_address']) ? $rawOrder['shipping_address'] : "Textile Market, Ring Road, Surat, Gujarat - 395002"
        ]
    ];
} else {
    $order = [
        'id'            => '—',
        'carrier'       => 'Surat Central Depot Express',
        'tracking_id'   => '—',
        'customer'      => 'No Order Found',
        'phone'         => '+91 70463 63528',
        'items_count'   => 0,
        'items_summary' => 'No items recorded',
        'size'          => '—',
        'sku'           => '—',
        'weight'        => '0.0 Kg',
        'address'       => [
            'shipping'  => "Surat Central Textile Depot, Ring Road, Surat, Gujarat - 395002"
        ]
    ];
}

$page_title = "Shipping Label " . $order['id'];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?php echo $page_title; ?> — DT Brand's</title>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <link rel="stylesheet" href="/admin/orders/assets/css/orders.css?v=<?= @filemtime(__DIR__ . '/assets/css/orders.css') ?: '3.2.1' ?>">
    <link rel="stylesheet" href="/admin/orders/assets/css/documents.css?v=<?= @filemtime(__DIR__ . '/assets/css/documents.css') ?: '3.2.1' ?>">
</head>
<body style="background:#F1F5F9; padding:24px 0;">

<div class="dt-doc-actions-bar" style="max-width:440px; margin:0 auto 12px auto; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
    <a href="/admin/orders/view.php?id=<?php echo urlencode($order['id']); ?>" class="dt-btn dt-btn-pale"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Back to Order</a>
    <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="dt-btn dt-btn-dark" id="btnAutoAwb" onclick="autoGenerateDelhiveryAwb(<?php echo json_encode((string)$order['id']); ?>, this)">
            <span>Auto-Generate AWB</span>
        </button>
        <button type="button" class="dt-btn dt-btn-gold" onclick="window.DT_DOCS.printDoc()">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
            <span>Print Label</span>
        </button>
    </div>
</div>
<div id="dtAwbStatusMsg" style="max-width:440px; margin:0 auto 12px auto; display:none; padding:10px 12px; border-radius:8px; font-size:0.8rem; font-weight:700;"></div>
<script>
window.autoGenerateDelhiveryAwb = function (orderRef, btn) {
    var msgEl = document.getElementById('dtAwbStatusMsg');
    if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
    var csrf = document.querySelector('meta[name="csrf-token"]')?.content || window.DT_CSRF_TOKEN || '';
    fetch('/api/shipping.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ action: 'create_delhivery_shipment', order_id: orderRef })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, data: j }; }); })
      .then(function (res) {
        if (msgEl) {
            msgEl.style.display = 'block';
            msgEl.style.background = res.ok && res.data.success ? '#ECFDF5' : '#FEF2F2';
            msgEl.style.border = res.ok && res.data.success ? '1px solid #BBF7D0' : '1px solid #FECACA';
            msgEl.style.color = res.ok && res.data.success ? '#166534' : '#991B1B';
            msgEl.textContent = (res.data && res.data.message) || 'AWB request finished.';
        }
        if (res.ok && res.data && res.data.waybill) {
            setTimeout(function () { window.location.reload(); }, 900);
        }
      })
      .catch(function (err) {
        if (msgEl) {
            msgEl.style.display = 'block';
            msgEl.style.background = '#FEF2F2';
            msgEl.style.color = '#991B1B';
            msgEl.textContent = 'Network error: ' + err.message;
        }
      })
      .finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = 'Auto-Generate AWB'; }
      });
};
</script>

<?php include __DIR__ . '/components/shipping-label-preview.php'; ?>

<script src="/admin/orders/assets/js/orders.js?v=<?= @filemtime(__DIR__ . '/assets/js/orders.js') ?: '3.2.1' ?>"></script>
<script src="/admin/orders/assets/js/documents.js?v=<?= @filemtime(__DIR__ . '/assets/js/documents.js') ?: '3.2.1' ?>"></script>
</body>
</html>
