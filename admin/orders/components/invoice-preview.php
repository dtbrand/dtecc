<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../../includes/adminguard.php')) { require_once __DIR__ . '/../../includes/adminguard.php'; }

/**
 * invoice-preview.php — Unified Classic Indian GST Tax Invoice Component
 * Shared design & real seller identity from `settings` (no hardcoded GSTIN/Bank/Arniya).
 */
require_once __DIR__ . '/../../../includes/seller_identity.php';
$seller = dt_seller_identity();

$order_id = !empty($order['id']) ? (string)$order['id'] : '—';
$inv_date = !empty($order['date']) ? (string)$order['date'] : date('d M Y');
$customer = !empty($order['customer']) ? (string)$order['customer'] : 'Direct Customer';
$billing_addr = !empty($order['address']['billing']) ? (string)$order['address']['billing'] : $seller['address'];
$shipping_addr = !empty($order['address']['shipping']) ? (string)$order['address']['shipping'] : $billing_addr;
$buyer_phone = preg_replace('/\D+/', '', (string)($order['customer_phone'] ?? ''));
if (strlen($buyer_phone) > 10) $buyer_phone = substr($buyer_phone, -10);
$buyer_gstin = trim((string)($order['customer_gstin'] ?? ''));
$buyer_state = trim((string)($order['shipping_state'] ?? 'Gujarat'));
$items = !empty($order['items']) && is_array($order['items']) ? $order['items'] : [];
$subtotal = isset($order['amount']) ? (float)$order['amount'] : 0.0;
$tax_gst = isset($order['gst_amount']) ? (float)$order['gst_amount'] : 0.0;
$grand_total = isset($order['total_amount']) ? (float)$order['total_amount'] : ($subtotal + $tax_gst);
$pay_status = strtolower((string)($order['payment_status'] ?? 'pending'));
$is_paid = in_array($pay_status, ['paid', 'captured', 'completed', 'settled', 'verified'], true);
$paid_amt = $is_paid ? $grand_total : 0.0;
$bal_amt = $is_paid ? 0.0 : $grand_total;
$total_qty = 0;
foreach ($items as $itQ) { $total_qty += max(1, (int)($itQ['qty'] ?? 1)); }
?>
<div class="dt-doc-container" style="background:#fff;border:1.5px solid #181512;padding:0;max-width:820px;margin:0 auto;font-family:Inter,sans-serif;color:#181512;font-size:11px;line-height:1.42;">
    <div style="height:4px;background:linear-gradient(90deg,#8A681F 0%,#E7CC7D 50%,#8A681F 100%);"></div>
    <div style="text-align:center;font-family:Cinzel,Georgia,serif;font-size:16px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:8px 12px;border-bottom:1.5px solid #181512;background:#FAF5E8;">
        Tax Invoice
        <small style="display:block;font-family:Inter,sans-serif;font-size:8.5px;font-weight:700;letter-spacing:0.12em;color:#8A681F;margin-top:1px;">Original For Recipient</small>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:12px 14px;border-bottom:1.2px solid #181512;">
        <div style="display:flex;align-items:center;gap:12px;">
            <img src="/assets/images/logo.png" alt="<?= htmlspecialchars($seller['name']) ?>" style="width:54px;height:54px;object-fit:contain;border-radius:8px;border:1px solid rgba(197,168,89,0.5);background:#fff;padding:3px;">
            <div>
                <h2 style="margin:0 0 2px;font-family:Cinzel,Georgia,serif;font-size:14.5px;font-weight:800;color:#181512;"><?= htmlspecialchars($seller['name']) ?></h2>
                <div style="font-size:10px;color:#3F3A33;">
                    <?= htmlspecialchars($seller['address']) ?><br>
                    Phone: <strong><?= htmlspecialchars($seller['phone']) ?></strong>
                    <?php if (!empty($seller['gstin'])): ?> &bull; GSTIN: <strong><?= htmlspecialchars($seller['gstin']) ?></strong><?php endif; ?><br>
                    State: <strong><?= htmlspecialchars($seller['state']) ?></strong>
                </div>
            </div>
        </div>
        <div style="text-align:right;font-size:10px;color:#3F3A33;white-space:nowrap;">
            <?php if (!empty($seller['email'])): ?>Email: <strong><?= htmlspecialchars($seller['email']) ?></strong><?php endif; ?>
        </div>
    </div>

    <div style="display:grid;grid-template-columns:1.35fr 1fr;border-bottom:1.2px solid #181512;">
        <div style="padding:10px 12px;border-right:1.2px solid #181512;">
            <div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:4px;">Bill To</div>
            <strong><?= htmlspecialchars($customer) ?></strong><br>
            <?= nl2br(htmlspecialchars($billing_addr)) ?><br>
            <?php if ($buyer_phone): ?>Contact: <strong>+91 <?= htmlspecialchars($buyer_phone) ?></strong><br><?php endif; ?>
            GSTIN: <strong><?= htmlspecialchars($buyer_gstin ?: 'Unregistered / Exempt') ?></strong> &nbsp; State: <strong><?= htmlspecialchars($buyer_state) ?></strong>
        </div>
        <div style="padding:10px 12px;">
            <div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:4px;">Invoice Details</div>
            No: <strong><?= htmlspecialchars($order_id) ?></strong><br>
            Date: <strong><?= htmlspecialchars($inv_date) ?></strong><br>
            Place of Supply: <strong><?= htmlspecialchars($buyer_state) ?></strong><br>
            Payment: <strong><?= strtoupper(htmlspecialchars((string)($order['payment_method'] ?? 'COD'))) ?></strong>
        </div>
    </div>

    <div style="padding:8px 12px;border-bottom:1.2px solid #181512;background:#FDFBF5;">
        <div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:2px;">Ship To</div>
        <strong><?= htmlspecialchars($customer) ?></strong> &mdash; <?= htmlspecialchars($shipping_addr) ?>
    </div>

    <table class="dt-doc-table" style="width:100%;border-collapse:collapse;font-size:10.3px;">
        <thead>
            <tr style="background:#181512;color:#FAF5E8;">
                <th style="padding:7px 6px;width:28px;text-align:center;">#</th>
                <th style="padding:7px 6px;text-align:left;">Item Name</th>
                <th style="padding:7px 6px;width:62px;text-align:center;">HSN/SAC</th>
                <th style="padding:7px 6px;width:46px;text-align:right;">Qty</th>
                <th style="padding:7px 6px;width:78px;text-align:right;">Price/Unit</th>
                <th style="padding:7px 6px;width:82px;text-align:right;">Amount (&#8377;)</th>
            </tr>
        </thead>
        <tbody>
            <?php if (empty($items)): ?>
            <tr><td colspan="6" style="padding:14px;text-align:center;color:#64748B;">No items recorded for this order invoice.</td></tr>
            <?php else: foreach ($items as $idx => $it):
                $q = max(1, (int)($it['qty'] ?? 1));
                $p = (float)($it['price'] ?? 0);
            ?>
            <tr>
                <td style="padding:7px 6px;text-align:center;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;"><?= ($idx + 1) ?></td>
                <td style="padding:7px 6px;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;">
                    <strong><?= htmlspecialchars($it['name']) ?></strong>
                    <div style="font-size:9px;color:#6B6255;">SKU: <?= htmlspecialchars($it['sku'] ?? 'DT-SR') ?><?= !empty($it['variant']) ? (' &bull; ' . htmlspecialchars($it['variant'])) : '' ?></div>
                </td>
                <td style="padding:7px 6px;text-align:center;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;">5407</td>
                <td style="padding:7px 6px;text-align:right;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;"><?= $q ?></td>
                <td style="padding:7px 6px;text-align:right;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;"><?= number_format($p, 2) ?></td>
                <td style="padding:7px 6px;text-align:right;font-weight:800;border-bottom:1px solid #C8C1B4;"><?= number_format($p * $q, 2) ?></td>
            </tr>
            <?php endforeach; endif; ?>
            <tr style="background:#FAF5E8;font-weight:800;border-top:1.2px solid #181512;border-bottom:1.2px solid #181512;">
                <td colspan="3" style="padding:7px 6px;">Total</td>
                <td style="padding:7px 6px;text-align:right;"><?= $total_qty ?></td>
                <td></td>
                <td style="padding:7px 6px;text-align:right;">&#8377; <?= number_format($subtotal, 2) ?></td>
            </tr>
        </tbody>
    </table>

    <div style="display:grid;grid-template-columns:1.18fr 1fr;border-bottom:1.2px solid #181512;">
        <div style="padding:8px 10px;border-right:1.2px solid #181512;">
            <div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:3px;">Tax Summary</div>
            <table style="width:100%;border-collapse:collapse;font-size:9.5px;">
                <tr style="background:#F3EBD8;"><th style="border:1px solid #B5AA96;padding:4px;">HSN</th><th style="border:1px solid #B5AA96;padding:4px;">Taxable</th><th style="border:1px solid #B5AA96;padding:4px;">GST</th></tr>
                <tr><td style="border:1px solid #B5AA96;padding:4px;text-align:center;">5407</td><td style="border:1px solid #B5AA96;padding:4px;text-align:right;"><?= number_format($subtotal, 2) ?></td><td style="border:1px solid #B5AA96;padding:4px;text-align:right;"><?= number_format($tax_gst, 2) ?></td></tr>
            </table>
        </div>
        <div style="padding:8px 10px;">
            <div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed #DFD7C8;"><span>Sub Total</span><strong>&#8377; <?= number_format($subtotal, 2) ?></strong></div>
            <div style="display:flex;justify-content:space-between;padding:5px 10px;margin:4px -10px;background:#FAF5E8;border-top:1.2px solid #8A681F;border-bottom:1.2px solid #8A681F;font-size:12px;font-weight:900;"><span>Total</span><strong style="color:#8A681F;">&#8377; <?= number_format($grand_total, 2) ?></strong></div>
            <div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed #DFD7C8;"><span>Received</span><strong style="color:<?= $is_paid ? '#15803D' : '#8A681F' ?>;">&#8377; <?= number_format($paid_amt, 2) ?></strong></div>
            <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Balance Due</span><strong style="color:<?= $bal_amt > 0 ? '#B91C1C' : '#15803D' ?>;">&#8377; <?= number_format($bal_amt, 2) ?></strong></div>
        </div>
    </div>

    <div style="display:grid;grid-template-columns:1.35fr 1fr;padding:10px 12px;align-items:end;gap:12px;">
        <div>
            <div style="font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;margin-bottom:2px;">Terms And Conditions</div>
            <div style="font-size:9.3px;color:#4B443A;">Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.</div>
        </div>
        <div style="text-align:right;">
            <strong>For <?= htmlspecialchars($seller['name']) ?>:</strong>
            <div style="width:130px;margin:22px 0 4px auto;border-top:1px dashed #8A681F;"></div>
            <span style="font-size:9px;color:#6B6255;">Authorized Signatory</span>
        </div>
    </div>
</div>
