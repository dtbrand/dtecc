<?php
require_once __DIR__ . '/_shared.php';
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * shipping.php — Shipping & Fulfilment Settings
 * DT Brand's & Jai Hanuman Tex
 *
 * Was one readonly fake input ("Ring Road Textile Market, Surat - 395002")
 * and a toast-only Save. Now reads/writes the `settings` table through
 * api/settings.php — these keys back the shipping quote logic (free-shipping
 * threshold, flat rates per channel) that api/shipping.php consults.
 */

$page_title = "Shipping & Fulfilment Settings";
$active_nav = "settings";
$dtKeys = [
    'warehouse_address', 'warehouse_city', 'warehouse_state', 'warehouse_pincode',
    'free_shipping_threshold', 'flat_shipping_retail', 'flat_shipping_trade', 'default_courier',
    'cod_fee', 'other_charges', 'gst_mode', 'gst_rate_apparel', 'gst_threshold_amount', 'gst_rate_above_threshold',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Shipping &amp; Fulfilment Settings — DT Brand's Admin</title>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800;900&family=Cinzel:wght@600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <link rel="stylesheet" href="/admin/settings/settings.css?v=<?= @filemtime(__DIR__ . '/settings.css') ?: '3.2.1' ?>">
</head>
<body>
<div class="adm-layout">
    <?php
include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php
include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="adm-page-head">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title">
                        <span>Shipping &amp; Fulfilment Settings</span>
                        <span class="adm-badge gold">Logistics</span>
                    </h1>
                    <p class="adm-page-subtitle">Dispatch origin and shipping charges applied at checkout.</p>
                </div>
                <div class="adm-page-actions">
                    <a href="/admin/settings/" class="adm-btn-secondary dt-btn dt-btn-pale"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Back to Settings Suite</a>
                    <a href="/admin" class="adm-btn-secondary">Main Console</a>
                </div>
            </div>

            <div class="adm-card">
                <div class="adm-card-head">
                    <h3 class="adm-card-title"><span>Dispatch Origin</span></h3>
                    <?php
echo dt_set_save_button(); ?>
                </div>
                <div class="adm-form-grid">
                    <div class="adm-form-group full" style="grid-column:1/-1;">
                        <label class="adm-form-label">Warehouse Depot Address *</label>
                        <input type="text" class="adm-form-input" id="dtSet-warehouse_address" required value="<?= htmlspecialchars(dt_set('warehouse_address', 'Ring Road Textile Market, Surat')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label">City</label>
                        <input type="text" class="adm-form-input" id="dtSet-warehouse_city" value="<?= htmlspecialchars(dt_set('warehouse_city', 'Surat')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label">State</label>
                        <input type="text" class="adm-form-input" id="dtSet-warehouse_state" value="<?= htmlspecialchars(dt_set('warehouse_state', 'Gujarat')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label">PIN Code</label>
                        <input type="text" class="adm-form-input" id="dtSet-warehouse_pincode" maxlength="6" value="<?= htmlspecialchars(dt_set('warehouse_pincode', '395002')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label">Default Courier (printed on dispatch notices)</label>
                        <input type="text" class="adm-form-input" id="dtSet-default_courier" value="<?= htmlspecialchars(dt_set('default_courier', 'Delhivery Express')) ?>">
                    </div>
                </div>
            </div>

            <div class="adm-card">
                <div class="adm-card-head">
                    <h3 class="adm-card-title"><span>Shipping Charges</span></h3>
                    <span style="font-size:11px; color:#94A3B8;">Applied by /api/shipping.php</span>
                </div>
                <div class="adm-form-grid">
                    <div class="adm-form-group">
                        <label class="adm-form-label" style="display:flex; align-items:center; gap:5px;">
                            <span>Free Shipping Above Threshold</span>
                            <span style="display:inline-flex; align-items:center; gap:2px; font-size:11px; color:#8A681F; font-weight:700;">
                                (<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg> 0 = Never)
                            </span>
                        </label>
                        <div class="dt-currency-input-wrap">
                            <span class="dt-currency-prefix">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                INR
                            </span>
                            <input type="number" min="0" id="dtSet-free_shipping_threshold" value="<?= htmlspecialchars(dt_set('free_shipping_threshold', '0')) ?>">
                        </div>
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label" style="display:flex; align-items:center; gap:5px;">
                            <span>Flat Rate — Retail Checkout</span>
                        </label>
                        <div class="dt-currency-input-wrap">
                            <span class="dt-currency-prefix">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                INR
                            </span>
                            <input type="number" min="0" id="dtSet-flat_shipping_retail" value="<?= htmlspecialchars(dt_set('flat_shipping_retail', '150')) ?>">
                        </div>
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label" style="display:flex; align-items:center; gap:5px;">
                            <span>Flat Rate — Trade / B2B Wholesaler</span>
                        </label>
                        <div class="dt-currency-input-wrap">
                            <span class="dt-currency-prefix">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                INR
                            </span>
                            <input type="number" min="0" id="dtSet-flat_shipping_trade" value="<?= htmlspecialchars(dt_set('flat_shipping_trade', '250')) ?>">
                        </div>
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>COD Handling Fee (INR)</span></label>
                        <input type="number" min="0" class="adm-form-input" id="dtSet-cod_fee" value="<?= htmlspecialchars(dt_set('cod_fee', '0')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>Other / Packaging Charges (INR)</span></label>
                        <input type="number" min="0" class="adm-form-input" id="dtSet-other_charges" value="<?= htmlspecialchars(dt_set('other_charges', '0')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>GST Pricing Mode</span></label>
                        <select class="adm-form-select" id="dtSet-gst_mode">
                            <option value="inclusive" <?= dt_set('gst_mode', 'inclusive') === 'inclusive' ? 'selected' : '' ?>>Inclusive (Split inside product price)</option>
                            <option value="exclusive" <?= dt_set('gst_mode', 'inclusive') === 'exclusive' ? 'selected' : '' ?>>Exclusive (Add GST on top)</option>
                        </select>
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>GST Base Apparel Rate (%)</span></label>
                        <input type="number" min="0" max="28" step="0.5" class="adm-form-input" id="dtSet-gst_rate_apparel" value="<?= htmlspecialchars(dt_set('gst_rate_apparel', '5')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>GST Slab Threshold (INR / pc)</span></label>
                        <input type="number" min="0" class="adm-form-input" id="dtSet-gst_threshold_amount" value="<?= htmlspecialchars(dt_set('gst_threshold_amount', '1000')) ?>">
                    </div>
                    <div class="adm-form-group">
                        <label class="adm-form-label"><span>GST Rate Above Threshold (%)</span></label>
                        <input type="number" min="0" max="28" step="0.5" class="adm-form-input" id="dtSet-gst_rate_above_threshold" value="<?= htmlspecialchars(dt_set('gst_rate_above_threshold', '12')) ?>">
                    </div>
                </div>
            </div>

        </main>
        <?php
include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>
<?php
echo dt_set_save_script($dtKeys); ?>
<script src="/admin/settings/settings.js?v=<?= @filemtime(__DIR__ . '/settings.js') ?: '3.2.1' ?>"></script>
<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
</body>
</html>
