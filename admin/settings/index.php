<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * index.php - DT Brand's Admin Settings Module
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/Database.php';

use DTBrand\Database;

$page_title = "Store Settings & Business Profile";
$active_nav = "settings";

$pdo = Database::getConnection();
$message = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['save_settings'])) {
    $brandName = trim($_POST['brand_name'] ?? '');
    $supportEmail = trim($_POST['support_email'] ?? '');
    $waPhone = trim($_POST['wa_phone'] ?? '');
    $gstin = trim($_POST['gstin'] ?? '');
    $address = trim($_POST['address'] ?? '');

    if ($pdo !== null && !Database::isMockMode()) {
        try {
            $settingsMap = [
                'site_name' => $brandName,
                'support_email' => $supportEmail,
                'whatsapp_number' => $waPhone,
                'company_gstin' => $gstin,
                'warehouse_address' => $address
            ];
            $driver = (string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME);
            foreach ($settingsMap as $k => $v) {
                if ($driver === 'sqlite') {
                    $stmt = $pdo->prepare("INSERT INTO settings (`key_name`, `value`, `updated_at`) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(`key_name`) DO UPDATE SET `value` = excluded.`value`, `updated_at` = CURRENT_TIMESTAMP");
                } else {
                    $stmt = $pdo->prepare("INSERT INTO settings (`key_name`, `value`, `updated_at`) VALUES (?, ?, CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updated_at` = CURRENT_TIMESTAMP");
                }
                $stmt->execute([$k, $v]);
            }
            $message = "Settings updated successfully in database!";
        } catch (\Exception $e) {
            error_log('admin/settings/index.php save error: ' . $e->getMessage());
            $message = "Error saving settings — database write failed. Changes were NOT saved.";
        }
    } else {
        $message = "Database unavailable — settings were NOT saved.";
    }
}

// Load settings from DB
$dbSettings = [
    'site_name' => "DT Brand's (Jai Hanuman Tex)",
    'support_email' => '',
    'whatsapp_number' => '+91 70463 63528',
    'company_gstin' => '',
    'warehouse_address' => 'Ring Road Textile Market, Surat, Gujarat - 395002'
];

if ($pdo !== null && !Database::isMockMode()) {
    try {
        $rows = $pdo->query("SELECT `key_name`, `value` FROM settings")->fetchAll(\PDO::FETCH_KEY_PAIR);
        if (!empty($rows)) {
            foreach ($rows as $k => $v) {
                $dbSettings[$k] = $v;
            }
        }
    } catch (\Exception $e) {}
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Store Settings &amp; Business Profile — DT Brand's Admin</title>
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
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="adm-page-head">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title">
                        <span>Store Settings &amp; Business Profile</span>
                        <span class="adm-badge gold">DT Brand's System</span>
                    </h1>
                    <p class="adm-page-subtitle">Configure company details, GSTIN, WhatsApp API credentials, and payment gateways.</p>
                </div>
                <div class="adm-page-actions">
                    <a href="/admin" class="dt-btn dt-btn-pale" style="text-decoration:none; display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; height:32px; padding:0 12px;">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                        <span>Back to Main Console</span>
                    </a>
                </div>
            </div>

            <!-- Store Settings Quick Navigation Suite -->
            <div class="dt-settings-nav-grid">
                <a href="/admin/settings/general.php" class="dt-settings-nav-card">
                    <div class="dt-settings-nav-icon">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>
                    </div>
                    <div class="dt-settings-nav-content">
                        <div class="dt-settings-nav-title">
                            <span>Store Profile &amp; General</span>
                            <span class="adm-badge gold" style="font-size:10px; padding:2px 6px;">Identity</span>
                        </div>
                        <div class="dt-settings-nav-desc">Brand name, taglines, order prefixes, timezones, and support contacts.</div>
                    </div>
                </a>

                <a href="/admin/settings/company.php" class="dt-settings-nav-card">
                    <div class="dt-settings-nav-icon">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                    </div>
                    <div class="dt-settings-nav-content">
                        <div class="dt-settings-nav-title">
                            <span>Company &amp; Legal Profile</span>
                            <span class="adm-badge emerald" style="font-size:10px; padding:2px 6px;">GST / Tax</span>
                        </div>
                        <div class="dt-settings-nav-desc">Registered entity, official GSTIN, PAN, state, and registered invoice address.</div>
                    </div>
                </a>

                <a href="/admin/settings/payment.php" class="dt-settings-nav-card">
                    <div class="dt-settings-nav-icon">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                    </div>
                    <div class="dt-settings-nav-content">
                        <div class="dt-settings-nav-title">
                            <span>Payment Gateways Studio</span>
                            <span class="adm-badge amber" style="font-size:10px; padding:2px 6px;">Multi-PG</span>
                        </div>
                        <div class="dt-settings-nav-desc">Direct UPI Deep Linking, Dynamic Laser QR, Razorpay, Cashfree, COD &amp; WhatsApp Pay.</div>
                    </div>
                </a>

                <a href="/admin/settings/shipping.php" class="dt-settings-nav-card">
                    <div class="dt-settings-nav-icon">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                    </div>
                    <div class="dt-settings-nav-content">
                        <div class="dt-settings-nav-title">
                            <span>Shipping Logistics Setup</span>
                            <span class="adm-badge blue" style="font-size:10px; padding:2px 6px;">Freight</span>
                        </div>
                        <div class="dt-settings-nav-desc">Depot origin, free shipping threshold, courier partner, and flat rate charges.</div>
                    </div>
                </a>
            </div>

            <!-- KPI Metric Cards -->
            <div class="adm-kpi-grid">
                <div class="adm-kpi-card">
                    <div class="adm-kpi-top">
                        <span class="adm-kpi-label">Store Status</span>
                        <div class="adm-kpi-icon-box">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                        </div>
                    </div>
                    <div class="adm-kpi-val">Online</div>
                    <div class="adm-kpi-bottom">
                        <span class="adm-kpi-delta up">Live Production Mode</span>
                    </div>
                </div>

                <div class="adm-kpi-card">
                    <div class="adm-kpi-top">
                        <span class="adm-kpi-label">GST Active</span>
                        <div class="adm-kpi-icon-box">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                        </div>
                    </div>
                    <div class="adm-kpi-val"><?= htmlspecialchars($dbSettings['company_gstin'] ?? '24AAACV1234F1Z5') ?></div>
                    <div class="adm-kpi-bottom">
                        <span class="adm-kpi-delta up">Verified Surat Hub</span>
                    </div>
                </div>

                <div class="adm-kpi-card">
                    <div class="adm-kpi-top">
                        <span class="adm-kpi-label">Payment Gateway</span>
                        <div class="adm-kpi-icon-box">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                        </div>
                    </div>
                    <div class="adm-kpi-val">Razorpay Active</div>
                    <div class="adm-kpi-bottom">
                        <span class="adm-kpi-delta up">UPI / Cards / Netbanking / COD</span>
                    </div>
                </div>

                <div class="adm-kpi-card">
                    <div class="adm-kpi-top">
                        <span class="adm-kpi-label">WhatsApp API</span>
                        <div class="adm-kpi-icon-box">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        </div>
                    </div>
                    <div class="adm-kpi-val" id="dtSettingsWaStatus">Check API Hub</div>
                    <div class="adm-kpi-bottom">
                        <a href="/admin/integrations/messaging.php" class="adm-kpi-delta up" style="text-decoration:none;">Configure WhatsApp API &rarr;</a>
                    </div>
                </div>
            </div>

            <!-- Module Specific Interactive Content -->
            <div class="adm-card">
                <form method="POST" action="">
                    <div class="adm-card-head">
                        <h3 class="adm-card-title"><span>Store Profile Configuration</span></h3>
                        <button type="submit" name="save_settings" value="1" class="dt-btn dt-btn-gold" style="padding:7px 16px; display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:800;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span>Save Configuration</span>
                        </button>
                    </div>
                    <div class="adm-form-grid">
                        <div class="adm-form-group">
                            <label class="adm-form-label">Brand Name</label>
                            <input type="text" name="brand_name" class="adm-form-input" value="<?= htmlspecialchars($dbSettings['site_name'] ?? '') ?>" required>
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label">Support Email</label>
                            <input type="email" name="support_email" class="adm-form-input" value="<?= htmlspecialchars($dbSettings['support_email'] ?? '') ?>" required>
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label">WhatsApp Business Number</label>
                            <input type="text" name="wa_phone" class="adm-form-input" value="<?= htmlspecialchars($dbSettings['whatsapp_number'] ?? '') ?>" required>
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label">GSTIN Registration</label>
                            <input type="text" name="gstin" class="adm-form-input" value="<?= htmlspecialchars($dbSettings['company_gstin'] ?? '') ?>" required>
                        </div>
                        <div class="adm-form-group full">
                            <label class="adm-form-label">Warehouse Address</label>
                            <textarea name="address" class="adm-form-textarea" rows="2" required><?= htmlspecialchars($dbSettings['warehouse_address'] ?? '') ?></textarea>
                        </div>
                    </div>
                </form>
            </div>

            <!-- All API Keys & External Integrations Quick Hub -->
            <div class="adm-card" style="margin-top:20px;">
                <div class="adm-card-head">
                    <h3 class="adm-card-title"><span>API Keys &amp; External Integrations Hub</span></h3>
                    <a href="/admin/integrations/" class="dt-btn dt-btn-gold" style="text-decoration:none;padding:7px 14px;font-size:12px;font-weight:800;">Open All APIs &rarr;</a>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;padding:16px;">
                    <a href="/admin/integrations/payment.php" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">Payment Gateways API</div>
                        <div style="font-size:11.5px;color:#64748B;">Razorpay, Cashfree, UPI &amp; Webhook secrets</div>
                    </a>
                    <a href="/admin/integrations/shipping.php" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">Shipping &amp; Courier APIs</div>
                        <div style="font-size:11.5px;color:#64748B;">Delhivery, BlueDart, Shiprocket &amp; TCI Freight</div>
                    </a>
                    <a href="/admin/integrations/messaging.php" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">WhatsApp Cloud API (Meta)</div>
                        <div style="font-size:11.5px;color:#64748B;">Access Token, Phone ID, WABA ID &amp; Verify Token</div>
                    </a>
                    <a href="/admin/integrations/?cat=messaging" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">Email OTP &amp; Marketing</div>
                        <div style="font-size:11.5px;color:#64748B;">Resend API, SMTP &amp; Cloudflare Email Service</div>
                    </a>
                    <a href="/admin/integrations/?cat=messaging" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">SMS Branded OTP (DLT)</div>
                        <div style="font-size:11.5px;color:#64748B;">MSG91 (DTBRND) &amp; Fast2SMS API keys</div>
                    </a>
                    <a href="/admin/integrations/?cat=auth" style="display:block;padding:14px;border:1.5px solid #E5DEC9;border-radius:12px;background:#FAF8F4;text-decoration:none;color:#111827;">
                        <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">Google Sign-In &amp; Firebase OTP</div>
                        <div style="font-size:11.5px;color:#64748B;">OAuth Client ID &amp; Firebase Phone Auth keys</div>
                    </a>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>
<?php if (!empty($message)): ?>
<script>
document.addEventListener('DOMContentLoaded', function() {
    window.showToast("<?= addslashes($message) ?>");
});
</script>
<?php endif; ?>
<script src="/admin/settings/settings.js?v=<?= @filemtime(__DIR__ . '/settings.js') ?: '3.2.1' ?>"></script>
<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
</body>
</html>
