<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../../includes/adminguard.php')) { require_once __DIR__ . '/../../includes/adminguard.php'; }

/**
 * invoice-preview.php — B2B GST Tax Invoice Preview Component
 * DT Brand's & Jai Hanuman Tex
 */
$order_id = !empty($order['id']) ? $order['id'] : '—';
$inv_date = !empty($order['date']) ? $order['date'] : date('d M Y');
$customer = !empty($order['customer']) ? $order['customer'] : 'Direct Customer';
$billing_addr = !empty($order['address']['billing']) ? $order['address']['billing'] : 'Surat Central Textile Depot, Ring Road, Surat, Gujarat - 395002';
$shipping_addr = !empty($order['address']['shipping']) ? $order['address']['shipping'] : 'Surat Central Textile Depot, Ring Road, Surat, Gujarat - 395002';
$items = !empty($order['items']) ? $order['items'] : [];
$subtotal = isset($order['amount']) ? (float)$order['amount'] : 0.0;
$tax_gst = isset($order['gst_amount']) ? (float)$order['gst_amount'] : round($subtotal * 0.05, 2);
$grand_total = isset($order['total_amount']) ? (float)$order['total_amount'] : ($subtotal + $tax_gst);
?>
<div class="dt-doc-container">
    <!-- Letterhead Header with Real Brand Logo -->
    <div class="dt-doc-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #8A681F; padding-bottom:16px; margin-bottom:20px;">
        <div style="display:flex; align-items:center; gap:16px;">
            <img src="/assets/images/logo.png" onerror="this.onerror=null; this.src='/assets/images/logo.png';" alt="DT Brand's Logo" style="height:54px; width:auto; max-width:180px; object-fit:contain; display:block; flex-shrink:0;">
            <div>
                <h2 class="dt-doc-brand-title" style="margin:0; font-size:20px; font-weight:800; color:#181512; letter-spacing:-0.02em; line-height:1.2;">DT BRAND'S &amp; JAI HANUMAN TEX</h2>
                <div class="dt-doc-brand-subtitle" style="font-size:11px; color:#64748B; margin-top:3px; line-height:1.35;">
                    Surat Central Textile Depot, Ring Road, Surat, Gujarat - 395002<br>
                    GSTIN: <strong>24AAECJ1928K1Z5</strong> • Silk Mark Certified Wholesale Handlooms
                </div>
            </div>
        </div>
        <div class="dt-doc-meta-box">
            <span class="dt-doc-meta-title" style="font-size:17px; font-weight:800; color:#8A681F; letter-spacing:0.5px;">TAX INVOICE</span>
            <div><span style="font-size:9.5px; background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F; font-weight:800; padding:1px 6px; border-radius:4px;">ORIGINAL FOR RECIPIENT</span></div>
            <span style="margin-top:2px;">Invoice No: <strong>INV-<?php echo substr($order_id, 4); ?>-<?= date('Y') ?></strong></span>
            <span>Order ID: <strong><?php echo $order_id; ?></strong></span>
            <span>Date: <strong><?php echo $inv_date; ?></strong></span>
        </div>
    </div>

    <!-- 2-Column Address Cards -->
    <div class="dt-doc-grid-2" style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px;">
        <div class="dt-doc-address-card" style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:6px; padding:12px 14px; font-size:11.5px; line-height:1.5;">
            <div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Billed To (Customer):</div>
            <strong style="font-size:13px; color:#181512;"><?php echo htmlspecialchars($customer); ?></strong><br>
            <?php echo nl2br(htmlspecialchars($billing_addr)); ?>
        </div>
        <div class="dt-doc-address-card" style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:6px; padding:12px 14px; font-size:11.5px; line-height:1.5;">
            <div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Shipped Destination (Godown):</div>
            <strong style="font-size:13px; color:#181512;"><?php echo htmlspecialchars($customer); ?></strong><br>
            <?php echo nl2br(htmlspecialchars($shipping_addr)); ?>
        </div>
    </div>

    <!-- Items Table -->
    <table class="dt-doc-table" style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:11.5px;">
        <thead>
            <tr style="background:#181512; color:#FAF5E8;">
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:left;">#</th>
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:left;">Item Description</th>
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:center;">HSN Code</th>
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:center;">Qty</th>
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:right;">Rate (₹)</th>
                <th style="padding:8px 10px; font-size:10.5px; text-transform:uppercase; text-align:right;">Amount (₹)</th>
            </tr>
        </thead>
        <tbody>
            <?php if (empty($items)): ?>
            <tr>
                <td colspan="6" style="padding:16px; text-align:center; color:#64748B;">No items recorded for this order invoice.</td>
            </tr>
            <?php else: ?>
            <?php foreach ($items as $idx => $it): ?>
            <tr style="border-bottom:1px solid #E2E8F0;">
                <td style="padding:10px; color:#64748B; vertical-align:middle;"><?php echo ($idx + 1); ?></td>
                <td style="padding:10px; vertical-align:middle;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <img src="<?php echo $it['image'] ?? '/assets/images/product1.png'; ?>" onerror="this.onerror=null; this.src='/assets/images/product1.png';" alt="Product Photo" style="width:42px; height:42px; border-radius:6px; object-fit:cover; border:1px solid #E2DFD7; background:#FAF8F4; flex-shrink:0;">
                        <div>
                            <strong style="color:#181512; font-size:12.5px; line-height:1.3; display:block;"><?php echo htmlspecialchars($it['name']); ?></strong>
                            <div style="display:flex; align-items:center; gap:8px; margin-top:2px;">
                                <span style="font-size:10px; color:#8A681F; font-weight:700; font-family:monospace;">SKU: <?php echo htmlspecialchars($it['sku'] ?? 'DT-SR'); ?></span>
                                <?php if (!empty($it['variant'])): ?>
                                <span style="display:inline-flex; align-items:center; gap:4px; font-size:10px; color:#475569; background:#FAF8F4; padding:1px 6px; border-radius:4px; border:1px solid #E2DFD7;">
                                    <span><?php echo htmlspecialchars($it['variant']); ?></span>
                                </span>
                                <?php endif; ?>
                            </div>
                        </div>
                    </div>
                </td>
                <td style="padding:10px; text-align:center; font-family:monospace; color:#475569; vertical-align:middle;">5007</td>
                <td style="padding:10px; text-align:center; font-weight:800; font-size:12px; vertical-align:middle;"><?php echo (int)($it['qty'] ?? 1); ?> pcs</td>
                <td style="padding:10px; text-align:right; font-weight:600; vertical-align:middle;">₹<?php echo number_format((float)($it['price'] ?? 0)); ?></td>
                <td style="padding:10px; text-align:right; font-weight:800; color:#181512; vertical-align:middle;">₹<?php echo number_format(((float)($it['price'] ?? 0)) * ((int)($it['qty'] ?? 1))); ?></td>
            </tr>
            <?php endforeach; ?>
            <?php endif; ?>
        </tbody>
    </table>

    <!-- Payment Strip & Totals Grid -->
    <div style="display:grid; grid-template-columns:1fr auto; gap:20px; align-items:start; margin-bottom:20px;">
        <div style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:6px; padding:12px 14px; font-size:11px; line-height:1.5;">
            <div style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:3px;">Settlement &amp; Bank Clearance:</div>
            <strong>Payment Mode:</strong> <?php echo htmlspecialchars($order['payment_method'] ?? 'UPI / Bank Wire'); ?><br>
            <strong>Bank A/c:</strong> ICICI Bank Corporate • <strong>IFSC:</strong> ICIC0000982<br>
            <strong>Settlement Status:</strong> <span style="color:<?php echo (($order['payment_status'] ?? '') === 'paid') ? '#15803D' : '#B45309'; ?>; font-weight:800;"><?php echo strtoupper(htmlspecialchars($order['payment_status'] ?? 'PENDING')); ?></span>
        </div>

        <div class="dt-doc-totals-wrap" style="min-width:280px;">
            <table class="dt-doc-totals" style="width:100%; border-collapse:collapse; font-size:11.5px;">
                <tr>
                    <td style="padding:4px 8px; color:#64748B;">Item Subtotal:</td>
                    <td style="padding:4px 8px; text-align:right; font-weight:700;">₹<?php echo number_format($subtotal); ?></td>
                </tr>
                <tr>
                    <td style="padding:4px 8px; color:#64748B;">SGST (2.5%):</td>
                    <td style="padding:4px 8px; text-align:right; color:#181512;">+ ₹<?php echo number_format($tax_gst / 2); ?></td>
                </tr>
                <tr>
                    <td style="padding:4px 8px; color:#64748B;">CGST (2.5%):</td>
                    <td style="padding:4px 8px; text-align:right; color:#181512;">+ ₹<?php echo number_format($tax_gst / 2); ?></td>
                </tr>
                <tr>
                    <td style="padding:4px 8px; color:#64748B;">Depot Freight:</td>
                    <td style="padding:4px 8px; text-align:right; color:#15803D; font-weight:700;">FREE (Surat Central)</td>
                </tr>
                <tr class="total-row" style="background:#FAF5E8; border-top:2px solid #8A681F; border-bottom:2px solid #8A681F;">
                    <td style="padding:8px; font-weight:800; font-size:13px; color:#181512;">Grand Total:</td>
                    <td style="padding:8px; text-align:right; font-weight:800; font-size:15px; color:#8A681F;">₹<?php echo number_format($grand_total); ?></td>
                </tr>
            </table>
        </div>
    </div>

    <!-- Authorized Signatory Stamp Footer -->
    <div class="dt-doc-footer" style="border-top:1px solid #E2DFD7; padding-top:12px; font-size:10px; color:#64748B; display:flex; justify-content:space-between; align-items:center;">
        <div>
            This is a computer-generated GST Tax Invoice from DT Brand's &amp; Jai Hanuman Tex Surat Central Depot.<br>
            <?php $__invMail = trim((string)(getenv('SMTP_FROM') ?: '')); ?>
            <?= ($__invMail !== '' && stripos($__invMail, 'yourdomain.com') === false) ? ('Direct Central Inquiries: ' . htmlspecialchars($__invMail) . ' • ') : '' ?>Helpline: +91 70463 63528
        </div>
        <div style="text-align:right; font-weight:700; color:#181512;">
            Authorized Accounting Signatory<br>
            <span style="font-weight:400; font-size:9px; color:#8A681F;">Surat Central Depot Dock HQ</span>
        </div>
    </div>
</div>
