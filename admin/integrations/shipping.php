<?php
/**
 * admin/integrations/shipping.php — Shipping & Logistics Integration Console
 * Section 32 (Integrations Admin)
 * DT Brand's & Jai Hanuman Tex
 */

$__dtg = __DIR__ . '/../includes/adminguard.php';
if (!is_file($__dtg)) {
    $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php';
}
if (is_file($__dtg)) require_once $__dtg;

// Database Connection
require_once __DIR__ . '/../../src/Database.php';
$pdo = \DTBrand\Database::getConnection();

require_once __DIR__ . '/../../src/IntegrationManager.php';
use DT\Services\IntegrationManager;

$manager = IntegrationManager::getInstance($pdo);

$page_title = "Shipping & Logistics Integrations";
$active_nav = "integrations";
$active_subnav = "shipping";

$shippingGateways = $manager->getAll('shipping');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Shipping &amp; Logistics — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/integrations/integrations.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">

            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:24px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:10px; margin:0;">
                        <span>Shipping &amp; Logistics Integrations</span>
                        <span class="adm-badge gold" style="font-size:0.72rem; font-weight:800;">PAN-INDIA DISPATCH</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">
                        Automated AWB generation, live tracking webhooks, and B2B surface cargo routing.
                    </p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px;">
                    <a href="/admin/integrations/" class="dt-btn dt-btn-pale" style="text-decoration:none; height:36px; font-size:12px; font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                        <span>All Integrations</span>
                    </a>
                </div>
            </div>

            <!-- Logistics Architecture Highlight -->
            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; padding:18px 20px; margin-bottom:24px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                <div>
                    <div style="font-size:0.95rem; font-weight:800; color:#111827; display:flex; align-items:center; gap:8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                        <span>Surat Central Distribution Hub (Pincode: 395002)</span>
                    </div>
                    <div style="font-size:0.8rem; color:#475569; margin-top:4px;">
                        B2C Retail/Reseller Parcels ➔ <strong>Delhivery Express &amp; BlueDart Air</strong> | Wholesaler B2B Lots ➔ <strong>TCI Freight Surface Cargo</strong>
                    </div>
                </div>
                <div style="display:flex; align-items:center; gap:10px;">
                    <span class="itg-status-badge active"><span class="itg-pulse-dot"></span> 28,000+ Pincodes Serviceable</span>
                </div>
            </div>

            <!-- Gateways List -->
            <div class="itg-cards-grid">
                <?php foreach ($shippingGateways as $item): ?>
                    <?php
                        $slug = htmlspecialchars((string)($item['slug'] ?? $item['integration_key'] ?? ''));
                        $name = htmlspecialchars((string)($item['name'] ?? ''));
                        $desc = htmlspecialchars((string)($item['description'] ?? ''));
                        $isEnabled = !empty($item['is_enabled']);
                        $latency = !empty($item['last_ping_latency_ms']) ? ((int)$item['last_ping_latency_ms'] . ' ms') : '—';
                        $lastReq = !empty($item['last_request_at']) ? date('M j, H:i', strtotime((string)$item['last_request_at'])) : 'Never';
                        $reqStatus = htmlspecialchars((string)($item['last_request_status'] ?? '200 OK'));
                        $hasWebhook = !empty($item['webhook_url']);
                    ?>
                    <div class="itg-card" id="card-<?php echo $slug; ?>">
                        <div>
                            <div class="itg-card-header">
                                <div class="itg-card-brand">
                                    <div class="itg-avatar">
                                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                    </div>
                                    <div>
                                        <div class="itg-card-cat">LOGISTICS PARTNER</div>
                                        <div class="itg-card-title"><?php echo $name; ?></div>
                                    </div>
                                </div>
                                <div id="badge-<?php echo $slug; ?>" class="itg-status-badge <?php echo $isEnabled ? 'active' : 'inactive'; ?>">
                                    <?php if ($isEnabled): ?>
                                        <span class="itg-pulse-dot"></span> Active
                                    <?php else: ?>
                                        Inactive
                                    <?php endif; ?>
                                </div>
                            </div>

                            <div class="itg-card-desc"><?php echo $desc; ?></div>

                            <div class="itg-metrics-row">
                                <div class="itg-metric-item">
                                    <span class="itg-metric-label">Latency</span>
                                    <span class="itg-metric-val latency" id="latency-<?php echo $slug; ?>"><?php echo $latency; ?></span>
                                </div>
                                <div class="itg-metric-item">
                                    <span class="itg-metric-label">Last Ping</span>
                                    <span class="itg-metric-val"><?php echo $lastReq; ?></span>
                                </div>
                                <div class="itg-metric-item">
                                    <span class="itg-metric-label">Webhook</span>
                                    <span class="itg-metric-val" style="color:<?php echo $hasWebhook ? '#15803D' : '#64748B'; ?>;">
                                        <?php echo $hasWebhook ? 'Active Listener' : 'Polling'; ?>
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div class="itg-card-actions">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <label class="itg-switch">
                                    <input type="checkbox" <?php echo $isEnabled ? 'checked' : ''; ?> onchange="toggleIntegration('<?php echo $slug; ?>', this.checked)">
                                    <span class="itg-slider"></span>
                                </label>
                                <button type="button" class="dt-btn dt-btn-gold" style="height:32px; font-size:11px; padding:0 12px;" onclick="testIntegrationConnection('<?php echo $slug; ?>', this)">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                    <span>Test Ping</span>
                                </button>
                            </div>

                            <div style="display:flex; align-items:center; gap:6px;">
                                <button type="button" class="dt-btn dt-btn-pale" style="height:32px; font-size:11px; padding:0 10px; display:inline-flex; align-items:center; gap:5px;" onclick="openDiagnosticsModal('<?php echo $slug; ?>', '<?php echo addslashes($name); ?>')">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                    <span>Diagnostics</span>
                                </button>
                                <button type="button" class="dt-btn dt-btn-dark" style="height:32px; font-size:11px; padding:0 10px; display:inline-flex; align-items:center; gap:5px;" onclick="openConfigModal('<?php echo $slug; ?>', '<?php echo addslashes($name); ?>')">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    <span>Masked Keys</span>
                                </button>
                            </div>
                        </div>
                    </div>
                <?php endforeach; ?>
            </div>

            <!-- Diagnostics Modal -->
            <div id="itgDiagnosticsModal" class="itg-modal-backdrop">
                <div class="itg-modal-box">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; border-bottom:1px solid #E2E8F0; padding-bottom:12px;">
                        <h3 id="itgDiagTitle" style="margin:0; font-size:1.1rem; font-weight:800;">Safe Diagnostics</h3>
                        <button type="button" onclick="closeDiagnosticsModal()" style="background:none; border:none; cursor:pointer; font-size:1.3rem;">&times;</button>
                    </div>
                    <div id="itgDiagResults"></div>
                    <div style="margin-top:20px; text-align:right;">
                        <button type="button" class="dt-btn dt-btn-dark" style="height:34px;" onclick="closeDiagnosticsModal()">Close</button>
                    </div>
                </div>
            </div>

            <!-- Config Modal -->
            <div id="itgConfigModal" class="itg-modal-backdrop">
                <div class="itg-modal-box">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; border-bottom:1px solid #E2E8F0; padding-bottom:12px;">
                        <h3 id="itgConfigTitle" style="margin:0; font-size:1.1rem; font-weight:800;">Configure Credentials</h3>
                        <button type="button" onclick="closeConfigModal()" style="background:none; border:none; cursor:pointer; font-size:1.3rem;">&times;</button>
                    </div>
                    <form id="itgConfigForm" onsubmit="saveIntegrationConfig(event)">
                        <input type="hidden" name="slug" id="itgConfigSlug" value="">
                        <div id="itgConfigFields"></div>
                        <div style="margin-top:20px; display:flex; justify-content:space-between; align-items:center;">
                            <span style="font-size:0.75rem; color:#64748B;">Masked secrets are protected.</span>
                            <div style="display:flex; gap:8px;">
                                <button type="button" class="dt-btn dt-btn-pale" style="height:34px;" onclick="closeConfigModal()">Cancel</button>
                                <button type="submit" class="dt-btn dt-btn-gold" style="height:34px;">Save Credentials</button>
                            </div>
                        </div>
                    </form>
                </div>
            </div>

        </main>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
<script src="/admin/integrations/integrations.js?v=<?php echo time(); ?>"></script>
</body>
</html>
