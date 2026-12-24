<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * templates.php — DT Brand's & Jai Hanuman Tex WhatsApp Message Templates & Meta Cloud API Studio
 * Unified Master HSM Studio & Gateway Diagnostics
 */
require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/NotificationManager.php';

use DTBrand\NotificationManager;

$page_title = "WhatsApp Templates & Meta Cloud API Studio";
$active_nav = "whatsapp";

$activeTab = isset($_GET['tab']) && $_GET['tab'] === 'gateway' ? 'gateway' : (isset($_GET['tab']) && $_GET['tab'] === 'otp' ? 'otp' : 'templates');
$current_subnav = $activeTab === 'gateway' ? 'gateway' : ($activeTab === 'otp' ? 'otp' : 'templates');

NotificationManager::initMockDataIfNeeded();
$waTemplates = NotificationManager::getTemplates(['channel' => 'whatsapp']);
$waLogs = NotificationManager::getLogs(['channel' => 'whatsapp', 'limit' => 20]);
$waConfigured = trim((string)(getenv('WA_ACCESS_TOKEN') ?: '')) !== '' && trim((string)(getenv('WA_PHONE_NUMBER_ID') ?: '')) !== '';
$waLatency = '—';
foreach (NotificationManager::getProviders() as $__wp) {
    if (($__wp['provider_key'] ?? '') === 'whatsapp_cloud') {
        $__wcfg = json_decode((string)($__wp['config_json'] ?? '{}'), true);
        if (!empty($__wp['is_enabled']) && is_array($__wcfg) && !empty($__wcfg)) {
            $waConfigured = true;
        }
        if ((int)($__wp['latency_ms'] ?? 0) > 0) {
            $waLatency = ((int)$__wp['latency_ms']) . 'ms';
        }
        break;
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WhatsApp Templates &amp; Cloud API Studio — DT Brand's &amp; Jai Hanuman Tex</title>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800;900&family=Cinzel:wght@600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <link rel="stylesheet" href="/admin/whatsapp/whatsapp.css?v=<?= @filemtime(__DIR__ . '/whatsapp.css') ?: '3.2.1' ?>">
</head>
<body class="wa-suite">
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">

            <!-- Page Header -->
            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0;">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                        <span>WhatsApp Templates &amp; Meta Cloud API Studio</span>
                        <span class="adm-badge" id="waMetaVerBadge" style="background:#DCFCE7; color:#15803D; font-weight:800; font-size:0.7rem;"><span class="wa-radar-dot"></span> META CLOUD V21.0</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">Pre-approved HSM templates, dynamic token interpolation &amp; Meta Cloud delivery diagnostics.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <span class="wa-sync-pill" id="waSyncStatusBadge">Syncing D1...</span>
                    <button type="button" id="waSyncBtn" class="wa-btn-pale" onclick="DTWhatsApp.syncStudioData({ btn: this })">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                        <span>Sync SQL</span>
                    </button>
                    <button type="button" class="wa-btn-pale" onclick="DTWhatsApp.pingGateway('tplLatencyBadge', this)">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                        <span>Ping Gateway</span>
                        <small id="tplLatencyBadge" style="color:#15803D; font-weight:700;">Live</small>
                    </button>
                    <a href="/admin/whatsapp/" class="wa-btn-pale" style="text-decoration:none;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                        <span>Concierge Hub</span>
                    </a>
                </div>
            </div>

            <!-- Unified WhatsApp Tabs -->
            <div class="wa-subnav-tabs">
                <a href="/admin/whatsapp/" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                    <span>Concierge Hub</span>
                </a>
                <a href="/admin/whatsapp/inbox.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>
                    <span>Team Inbox</span>
                </a>
                <a href="/admin/whatsapp/broadcast.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                    <span>Broadcast Studio</span>
                </a>
                <a href="/admin/whatsapp/leads.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                    <span>Lead Pipeline</span>
                </a>
                <a href="/admin/whatsapp/templates.php" id="waTabBtnTemplates" class="<?= $activeTab === 'templates' ? 'wa-btn-emerald' : 'wa-btn-pale' ?>" style="padding:6px 12px; font-size:12px;" onclick="return switchWaStudioTab('templates', event)">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                    <span>Message Templates &amp; HSM</span>
                </a>
                <a href="/admin/whatsapp/templates.php?tab=gateway" id="waTabBtnGateway" class="<?= $activeTab === 'gateway' ? 'wa-btn-emerald' : 'wa-btn-pale' ?>" style="padding:6px 12px; font-size:12px;" onclick="return switchWaStudioTab('gateway', event)">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                    <span>Cloud API Gateway</span>
                </a>
                <a href="/admin/whatsapp/templates.php?tab=otp" id="waTabBtnOtp" class="<?= $activeTab === 'otp' ? 'wa-btn-emerald' : 'wa-btn-pale' ?>" style="padding:6px 12px; font-size:12px;" onclick="return switchWaStudioTab('otp', event)">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    <span>OTP Number &amp; Auth Template</span>
                </a>
            </div>

            <!-- TAB 1: MESSAGE TEMPLATES & LIVE HSM COMPOSER -->
            <div id="waPanelTemplates" style="<?= $activeTab === 'templates' ? '' : 'display:none;' ?>">
            <div class="wa-grid-split" style="display:grid; grid-template-columns:1.2fr 1fr; gap:16px; margin-bottom:20px;">

                <!-- Composer & Template Selector -->
                <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:10px; padding:18px; margin-bottom:0;">
                    <div class="adm-card-head" style="margin-bottom:14px; padding-bottom:8px; border-bottom:1px solid #F1F5F9; display:flex; justify-content:space-between; align-items:center;">
                        <h3 class="adm-card-title" style="font-size:14px; font-weight:800; color:#111827; margin:0; display:flex; align-items:center; gap:6px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            <span>Test Meta HSM Message Dispatch</span>
                        </h3>
                        <span class="adm-badge gold" style="font-size:11px;">Interactive Simulator</span>
                    </div>

                    <form onsubmit="handleSendTestMessage(event)">
                        <div class="adm-form-group" style="margin-bottom:12px;">
                            <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Select Pre-Approved Meta HSM Template</label>
                            <select id="waTplSelect" class="wa-select" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; font-size:13px; padding:0 10px; box-sizing:border-box;" onchange="DTWhatsApp.applyTemplate('waTplSelect', 'waContent', 'waName', 'mockWaBody')">
                                <?php foreach ($waTemplates as $t): ?>
                                    <option value="<?= htmlspecialchars($t['template_key']) ?>" data-meta="<?= htmlspecialchars($t['meta_template_id'] ?: '') ?>" data-content="<?= htmlspecialchars($t['content']) ?>">
                                        <?= htmlspecialchars($t['title']) ?> (<?= htmlspecialchars($t['meta_template_id'] ?: 'HSM') ?>)
                                    </option>
                                <?php endforeach; ?>
                            </select>
                        </div>

                        <div class="wa-form-two-col">
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Customer WhatsApp Number *</label>
                                <input type="text" id="waTo" class="wa-input" value="+91 98201 12345" required style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Recipient Name</label>
                                <input type="text" id="waName" class="wa-input" value="Priya Sharma (Surat Boutique)" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;" oninput="DTWhatsApp.applyTemplate('waTplSelect', 'waContent', 'waName', 'mockWaBody')">
                            </div>
                        </div>

                        <div class="adm-form-group" style="margin-bottom:14px;">
                            <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Rendered WhatsApp Content (Synchronized)</label>
                            <textarea id="waContent" class="wa-textarea" rows="4" required style="width:100%; border:1px solid #CBD5E1; border-radius:6px; padding:8px 10px; font-size:12.5px; box-sizing:border-box; resize:none;" oninput="DTWhatsApp.syncMockup('waContent', 'mockWaBody')">Namaste Priya Sharma! 🙏 Your order #DT-88921 for 2 handloom items (Total: ₹4,890) has been placed successfully with DT Brand's. Our master weavers are packaging your order.</textarea>
                        </div>

                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                            <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#334155; cursor:pointer; font-weight:600;">
                                <input type="checkbox" id="waSendAsTemplate" style="accent-color:#15803D;">
                                <span>Send as Approved Meta Template (works outside 24h)</span>
                            </label>
                            <button type="submit" id="btnDispatchWa" class="wa-btn-emerald" style="height:38px;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>Dispatch via Meta Cloud API</span>
                            </button>
                        </div>
                    </form>
                </div>

                <!-- Phone Chat Frame Mockup -->
                <div class="wa-phone-container">
                    <div class="wa-phone-notch"></div>
                    <div class="wa-phone-screen">
                        <div class="wa-phone-header">
                            <div class="wa-phone-avatar">DT</div>
                            <div class="wa-phone-meta">
                                <h4>DT Brand's &amp; Jai Hanuman Tex</h4>
                                <span><span class="wa-radar-dot"></span> Official Business Account &bull; Online</span>
                            </div>
                        </div>
                        <div class="wa-phone-body">
                            <div class="wa-chat-bubble wa-bubble-sent">
                                <div id="mockWaBody">Namaste Priya Sharma! 🙏 Your order #DT-88921 for 2 handloom items (Total: ₹4,890) has been placed successfully with DT Brand's. Our master weavers are packaging your order.</div>
                                <div class="wa-bubble-time">
                                    <span>Just now</span>
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.4"><path d="M18 6L7 17l-5-5"></path><path d="M22 10l-7.5 7.5L13 16"></path></svg>
                                </div>
                            </div>
                        </div>
                        <div class="wa-phone-footer">
                            <input type="text" class="wa-phone-input" placeholder="Type a reply..." readonly value="Customer 1-Tap Response">
                            <button type="button" class="wa-phone-send-btn">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </div>
                    </div>
                </div>

            </div>

            <!-- Template Catalog Grid -->
            <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:10px; padding:18px;">
                <div class="adm-card-head" style="margin-bottom:14px; padding-bottom:8px; border-bottom:1px solid #F1F5F9; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <h3 class="adm-card-title" style="font-size:14px; font-weight:800; color:#111827; margin:0;">
                        <span id="waTplLibraryTitle">Pre-Approved WhatsApp HSM Templates Library (<?= count($waTemplates) ?> Templates)</span>
                    </h3>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="adm-badge gold" style="font-size:11px;">Meta Verified</span>
                        <button type="button" class="wa-btn-emerald" style="padding:5px 11px; font-size:11.5px;" onclick="DTWhatsApp.syncMetaTemplates(this)">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                            <span>Sync from Meta</span>
                        </button>
                    </div>
                </div>
                <div class="wa-template-grid" id="waTplGrid">
                    <?php foreach ($waTemplates as $tpl):
                        $cat = strtolower((string)($tpl['category'] ?? 'utility'));
                    ?>
                    <div class="wa-template-card">
                        <div>
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                                <strong style="color:#111827; font-size:13px;"><?= htmlspecialchars($tpl['title']) ?></strong>
                                <span class="wa-template-pill <?= $cat === 'marketing' ? 'marketing' : 'utility' ?>"><?= ucfirst($cat) ?></span>
                            </div>
                            <div style="font-size:11.5px; color:#64748B; margin-bottom:8px;">
                                Key: <code><?= htmlspecialchars($tpl['template_key']) ?></code> &bull; Ref: <code><?= htmlspecialchars($tpl['meta_template_id'] ?: 'HSM-V1') ?></code>
                            </div>
                            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:10px; font-size:12px; line-height:1.45; color:#1E293B; margin-bottom:10px;">
                                <?= nl2br(htmlspecialchars($tpl['content'])) ?>
                            </div>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #F1F5F9; padding-top:8px;">
                            <span style="font-size:11px; color:#15803D; font-weight:700;">Approved</span>
                            <button type="button" class="wa-btn-pale" style="padding:3px 8px; font-size:11px;" onclick="selectTemplateForTest('<?= htmlspecialchars($tpl['template_key']) ?>')">Use Template</button>
                        </div>
                    </div>
                    <?php endforeach; ?>
                </div>
            </div>

            <!-- Save New WhatsApp HSM Template in D1 -->
            <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:10px; padding:18px; margin-top:16px;">
                <div class="adm-card-head" style="margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid #F1F5F9; display:flex; justify-content:space-between; align-items:center;">
                    <h3 class="adm-card-title" style="font-size:14px; font-weight:800; color:#111827; margin:0;">Add / Update WhatsApp HSM Template (D1 SQL)</h3>
                    <span class="adm-badge gold" style="font-size:11px;">Live Sync</span>
                </div>
                <form id="waNewTplForm" onsubmit="return DTWhatsApp.saveTemplate(event);">
                    <div class="wa-form-two-col">
                        <div>
                            <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Template Key *</label>
                            <input type="text" id="tplNewKey" class="wa-input" placeholder="e.g. wa_dispatch_alert" required style="width:100%; height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12.5px; box-sizing:border-box;">
                        </div>
                        <div>
                            <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Display Title *</label>
                            <input type="text" id="tplNewTitle" class="wa-input" placeholder="e.g. Silk Order Dispatch Alert" required style="width:100%; height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12.5px; box-sizing:border-box;">
                        </div>
                    </div>
                    <div class="adm-form-group" style="margin-bottom:10px;">
                        <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Category</label>
                        <select id="tplNewCategory" class="wa-select" style="width:100%; height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12.5px; box-sizing:border-box;">
                            <option value="utility">Utility</option>
                            <option value="marketing">Marketing</option>
                        </select>
                    </div>
                    <div class="adm-form-group" style="margin-bottom:12px;">
                        <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Message Content *</label>
                        <textarea id="tplNewContent" class="wa-textarea" rows="3" required placeholder="Namaste {{customer_name}}! Your order #{{order_no}}..." style="width:100%; border:1px solid #CBD5E1; border-radius:6px; padding:8px 10px; font-size:12.5px; box-sizing:border-box;"></textarea>
                    </div>
                    <button type="submit" id="btnSaveWaTpl" class="wa-btn-gold" style="height:36px;">Save Template to D1 SQL</button>
                </form>
            </div>
            </div>

            <!-- TAB 2: META CLOUD API GATEWAY & DIAGNOSTICS -->
            <div id="waPanelGateway" style="<?= $activeTab === 'gateway' ? '' : 'display:none;' ?>">
            <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:10px; padding:18px; margin-bottom:18px; border-left:4px solid #15803D;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="width:40px; height:40px; border-radius:50%; background:#DCFCE7; display:flex; align-items:center; justify-content:center;">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        </div>
                        <div>
                            <strong style="font-size:0.95rem; color:#111827; display:block;">Official WhatsApp Business Account: +91 70463 63528</strong>
                            <span style="font-size:0.78rem; color:#64748B;">Gateway Mode: <strong id="gtwModeBadge" style="color:#8A681F;">Dual Mode (D1 Queue + Direct wa.me)</strong> &bull; Transport: HTTPS Edge</span>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
                        <?php if ($waConfigured): ?>
                            <span class="adm-badge success" id="gtwConfigBadge" style="font-weight:700;"><span class="wa-radar-dot"></span> Configured</span>
                        <?php else: ?>
                            <span class="adm-badge gold" id="gtwConfigBadge" style="font-weight:700;">Not Configured</span>
                        <?php endif; ?>
                        <span style="font-size:0.78rem; color:#64748B;">Latency: <strong id="gtwLatencyVal" style="color:#15803D;"><?= htmlspecialchars($waLatency) ?></strong></span>
                        <button type="button" class="wa-btn-pale" style="padding:5px 10px; font-size:11px;" onclick="DTWhatsApp.pingGateway('gtwLatencyVal', this)">Ping Meta Cloud</button>
                    </div>
                </div>
            </div>

            <!-- Delivery Logs Table -->
            <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:10px; padding:18px;">
                <div class="adm-card-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:8px; border-bottom:1px solid #F1F5F9;">
                    <h3 class="adm-card-title" style="font-size:14px; font-weight:800; color:#111827; margin:0;">
                        <span>Meta WhatsApp Cloud API Delivery Logs</span>
                    </h3>
                    <span style="font-size:0.78rem; color:#64748B;">Latest 20 WhatsApp transmissions</span>
                </div>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead>
                            <tr>
                                <th>Customer</th>
                                <th>WhatsApp Mobile</th>
                                <th>Message Snippet</th>
                                <th>WAMID / Cloud Ref</th>
                                <th>Status</th>
                                <th>Sent At</th>
                                <th style="text-align:right;">Action</th>
                            </tr>
                        </thead>
                        <tbody id="waDeliveryLogsBody">
                            <?php foreach ($waLogs as $l): ?>
                            <tr>
                                <td><strong style="color:#111827; font-size:13px;"><?= htmlspecialchars($l['recipient_name'] ?: 'Buyer') ?></strong></td>
                                <td><code style="color:#15803D; font-size:12px;"><?= htmlspecialchars($l['recipient']) ?></code></td>
                                <td style="font-size:12px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><?= htmlspecialchars($l['message']) ?></td>
                                <td><code style="font-size:11px; background:#F1F5F9; padding:2px 6px; border-radius:4px;"><?= htmlspecialchars(substr($l['provider_msg_id'] ?: 'wamid-ref', 0, 16)) ?>…</code></td>
                                <td><span class="adm-badge success"><?= htmlspecialchars($l['status']) ?></span></td>
                                <td style="font-size:11.5px; color:#64748B;"><?= htmlspecialchars(date('d M H:i', strtotime($l['sent_at']))) ?></td>
                                <td style="text-align:right;">
                                    <button type="button" class="wa-btn-pale" style="padding:3px 8px; font-size:11px;" onclick="window.location.href='/admin/notifications/templates.php'">Inspect</button>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
            </div>

            <!-- TAB 3: DEDICATED WHATSAPP OTP NUMBER & AUTH TEMPLATE STUDIO -->
            <div id="waPanelOtp" style="<?= $activeTab === 'otp' ? '' : 'display:none;' ?>">
                <div style="display:grid; grid-template-columns:1.25fr 1fr; gap:16px; margin-bottom:20px;" class="wa-grid-split">
                    <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:12px; padding:18px; margin-bottom:0;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #F1F5F9;">
                            <div>
                                <h3 style="margin:0; font-size:15px; font-weight:800; color:#111827;">Dedicated WhatsApp OTP Number</h3>
                                <div style="font-size:11.5px; color:#64748B; margin-top:2px;">Reuses your saved Access Token, App Secret &amp; API Version from Integrations.</div>
                            </div>
                            <span id="otpDedicatedBadge" class="adm-badge gold" style="font-size:11px;">Loading...</span>
                        </div>
                        <div class="wa-form-two-col" style="margin-bottom:12px;">
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">OTP Phone Number ID *</label>
                                <input type="text" id="otpPhoneIdInput" class="wa-input" placeholder="Separate Meta Phone Number ID for OTP" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">OTP WABA ID (Optional)</label>
                                <input type="text" id="otpWabaIdInput" class="wa-input" placeholder="Same as main WABA ID if blank" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;">
                            </div>
                        </div>
                        <div class="wa-form-two-col" style="margin-bottom:14px;">
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Auth Template Name</label>
                                <input type="text" id="otpTplNameInput" class="wa-input" value="dt_auth_otp" placeholder="dt_auth_otp" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;">
                            </div>
                            <div>
                                <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Template Language (Meta Locale Code)</label>
                                <select id="otpTplLangInput" class="wa-select" style="width:100%; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px; box-sizing:border-box;">
                                    <option value="en_US">en_US — English (US)</option>
                                    <option value="en">en — English</option>
                                    <option value="en_IN">en_IN — English (India)</option>
                                    <option value="en_GB">en_GB — English (UK)</option>
                                    <option value="hi">hi — Hindi</option>
                                    <option value="gu">gu — Gujarati</option>
                                </select>
                            </div>
                        </div>
                        <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:11px 13px; margin-bottom:14px; display:flex; flex-direction:column; gap:8px;">
                            <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:700; color:#111827; cursor:pointer;">
                                <input type="checkbox" id="otpReqRegisterChk" style="accent-color:#15803D; width:16px; height:16px;">
                                <span>Require WhatsApp OTP on New Registration (cannot register without OTP)</span>
                            </label>
                            <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:700; color:#111827; cursor:pointer;">
                                <input type="checkbox" id="otpReqLoginChk" style="accent-color:#15803D; width:16px; height:16px;">
                                <span>Require WhatsApp OTP on Sign In (password + OTP or OTP-only login)</span>
                            </label>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" class="wa-btn-emerald" onclick="waOtpSaveConfig()">Save OTP Settings</button>
                            <button type="button" class="wa-btn-gold" onclick="waOtpSubmitTemplate()">Create &amp; Submit OTP Template to Meta</button>
                            <button type="button" class="wa-btn-pale" onclick="waOtpCheckStatus()">Check Approval Status</button>
                        </div>
                    </div>

                    <div class="adm-card" style="background:#fff; border:1px solid #E2E8F0; border-radius:12px; padding:18px; margin-bottom:0; display:flex; flex-direction:column; gap:14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:8px; border-bottom:1px solid #F1F5F9;">
                            <h3 style="margin:0; font-size:14.5px; font-weight:800; color:#111827;">Approval Status &amp; Live Test</h3>
                            <span id="otpTplStatusBadge" class="adm-badge" style="background:#F1F5F9; color:#334155; font-size:11px;">Unknown</span>
                        </div>
                        <div id="otpTplStatusNote" style="font-size:12px; color:#475569; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:10px 12px; line-height:1.45;">
                            Click <strong>Create &amp; Submit OTP Template to Meta</strong> to register a real Meta <code>AUTHENTICATION</code> template with a <strong>Copy Code</strong> button and 10-minute expiry.
                        </div>
                        <div style="background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; padding:12px;">
                            <div style="font-size:11px; font-weight:800; color:#047857; margin-bottom:4px;">META AUTHENTICATION PREVIEW</div>
                            <div style="background:#fff; border-radius:8px; padding:10px 12px; font-size:12.5px; color:#111827; box-shadow:0 1px 2px rgba(0,0,0,0.06);">
                                <strong>482910</strong> is your verification code. For your security, do not share this code.<br>
                                <span style="font-size:11px; color:#64748B;">This code expires in 10 minutes.</span>
                                <div style="margin-top:8px; padding-top:6px; border-top:1px solid #E2E8F0; text-align:center; color:#008069; font-weight:700; font-size:12px;">&#x1F4CB; Copy Code</div>
                            </div>
                        </div>
                        <div>
                            <label class="adm-form-label" style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Send Live Test OTP</label>
                            <div style="display:flex; gap:8px;">
                                <input type="text" id="otpTestPhoneInput" class="wa-input" placeholder="10-digit WhatsApp number" style="flex:1; height:38px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:13px;">
                                <button type="button" class="wa-btn-emerald" id="btnOtpSendTest" onclick="waOtpSendTest()" style="padding:0 14px; font-size:12px;">Send Test OTP</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
<script src="/admin/whatsapp/whatsapp.js?v=<?= @filemtime(__DIR__ . '/whatsapp.js') ?: '3.2.1' ?>"></script>
<script>
function switchWaStudioTab(tabName, ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    const t = tabName === 'gateway' ? 'gateway' : tabName === 'otp' ? 'otp' : 'templates';
    const pTpl = document.getElementById('waPanelTemplates');
    const pGtw = document.getElementById('waPanelGateway');
    const pOtp = document.getElementById('waPanelOtp');
    const bTpl = document.getElementById('waTabBtnTemplates');
    const bGtw = document.getElementById('waTabBtnGateway');
    const bOtp = document.getElementById('waTabBtnOtp');
    if (pTpl) pTpl.style.display = t === 'templates' ? '' : 'none';
    if (pGtw) pGtw.style.display = t === 'gateway' ? '' : 'none';
    if (pOtp) pOtp.style.display = t === 'otp' ? '' : 'none';
    if (bTpl) bTpl.className = t === 'templates' ? 'wa-btn-emerald' : 'wa-btn-pale';
    if (bGtw) bGtw.className = t === 'gateway' ? 'wa-btn-emerald' : 'wa-btn-pale';
    if (bOtp) bOtp.className = t === 'otp' ? 'wa-btn-emerald' : 'wa-btn-pale';
    try {
        const u = new URL(window.location.href);
        if (t === 'gateway' || t === 'otp') u.searchParams.set('tab', t);
        else u.searchParams.delete('tab');
        window.history.replaceState(null, '', u.pathname + u.search);
    } catch (_) {}
    if (t === 'otp') waOtpLoadStatus();
    return false;
}

function waOtpCsrfHeaders() {
    const csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    const h = { 'Content-Type': 'application/json' };
    if (csrf) h['X-CSRF-Token'] = csrf;
    return h;
}

async function waOtpLoadStatus() {
    try {
        const res = await fetch('/api/whatsapp.php?action=otp_status', { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json().catch(() => ({}));
        if (!d.success) return;
        document.getElementById('otpPhoneIdInput').value = d.otp_phone_number_id || '';
        document.getElementById('otpWabaIdInput').value = d.otp_waba_id || '';
        document.getElementById('otpTplNameInput').value = d.otp_template_name || 'dt_auth_otp';
        document.getElementById('otpTplLangInput').value = d.otp_template_lang || 'en_US';
        document.getElementById('otpReqRegisterChk').checked = Boolean(d.require_register_otp);
        document.getElementById('otpReqLoginChk').checked = Boolean(d.require_login_otp);
        const dedBadge = document.getElementById('otpDedicatedBadge');
        if (dedBadge) {
            dedBadge.textContent = d.otp_phone_number_id ? `Dedicated # (${d.otp_phone_number_id.slice(-4)})` : 'Using Main # (Fallback)';
            dedBadge.style.background = d.otp_phone_number_id ? '#DCFCE7' : '#FEF3C7';
            dedBadge.style.color = d.otp_phone_number_id ? '#166534' : '#92400E';
        }
        const tst = d.template_status || {};
        const stBadge = document.getElementById('otpTplStatusBadge');
        const stCode = String(tst.status || 'UNKNOWN').toUpperCase();
        if (stBadge) {
            stBadge.textContent = stCode;
            stBadge.style.background = stCode === 'APPROVED' ? '#DCFCE7' : stCode === 'PENDING' ? '#FEF3C7' : stCode === 'REJECTED' ? '#FEE2E2' : '#F1F5F9';
            stBadge.style.color = stCode === 'APPROVED' ? '#166534' : stCode === 'PENDING' ? '#92400E' : stCode === 'REJECTED' ? '#B91C1C' : '#334155';
        }
        if (tst.message) document.getElementById('otpTplStatusNote').textContent = tst.message;
    } catch (_) {}
}

async function waOtpSaveConfig() {
    const payload = {
        action: 'otp_save_config',
        otp_phone_number_id: document.getElementById('otpPhoneIdInput').value.trim(),
        otp_waba_id: document.getElementById('otpWabaIdInput').value.trim(),
        otp_template_name: document.getElementById('otpTplNameInput').value.trim(),
        otp_template_lang: document.getElementById('otpTplLangInput').value.trim(),
        require_register_otp: document.getElementById('otpReqRegisterChk').checked,
        require_login_otp: document.getElementById('otpReqLoginChk').checked,
    };
    const res = await fetch('/api/whatsapp.php', { method: 'POST', credentials: 'same-origin', headers: waOtpCsrfHeaders(), body: JSON.stringify(payload) });
    const d = await res.json().catch(() => ({}));
    DTWhatsApp.showToast(d.message || (res.ok ? 'Saved!' : 'Save failed'), res.ok ? 'success' : 'error');
    if (res.ok) waOtpLoadStatus();
}

async function waOtpSubmitTemplate() {
    await waOtpSaveConfig();
    const res = await fetch('/api/whatsapp.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: waOtpCsrfHeaders(),
        body: JSON.stringify({
            action: 'otp_submit_template',
            template_name: document.getElementById('otpTplNameInput').value.trim(),
            template_lang: document.getElementById('otpTplLangInput').value.trim(),
        }),
    });
    const d = await res.json().catch(() => ({}));
    DTWhatsApp.showToast(d.message || (d.ok ? 'Submitted!' : 'Submission failed'), d.ok ? 'success' : 'error');
    waOtpLoadStatus();
}

async function waOtpCheckStatus() {
    const res = await fetch('/api/whatsapp.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: waOtpCsrfHeaders(),
        body: JSON.stringify({
            action: 'otp_check_template',
            template_name: document.getElementById('otpTplNameInput').value.trim(),
        }),
    });
    const d = await res.json().catch(() => ({}));
    DTWhatsApp.showToast(d.message || 'Checked', d.ok ? 'success' : 'error');
    waOtpLoadStatus();
}

async function waOtpSendTest() {
    const ph = document.getElementById('otpTestPhoneInput').value.trim();
    if (!ph) return DTWhatsApp.showToast('Enter a 10-digit WhatsApp number.', 'error');
    const btn = document.getElementById('btnOtpSendTest');
    if (btn) btn.disabled = true;
    try {
        const res = await fetch('/api/whatsapp.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: waOtpCsrfHeaders(),
            body: JSON.stringify({ action: 'otp_send_test', phone: ph }),
        });
        const d = await res.json().catch(() => ({}));
        DTWhatsApp.showToast(d.message || (d.success ? 'Test OTP sent!' : 'Failed'), d.success ? 'success' : 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', function() {
    try {
        const sp = new URLSearchParams(window.location.search);
        const tab = sp.get('tab');
        if (tab === 'gateway' || tab === 'otp') {
            switchWaStudioTab(tab);
        }
    } catch (_) {}
});

function selectTemplateForTest(key) {
    const sel = document.getElementById('waTplSelect');
    if (sel) {
        sel.value = key;
        DTWhatsApp.applyTemplate('waTplSelect', 'waContent', 'waName', 'mockWaBody');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function handleSendTestMessage(e) {
    e.preventDefault();
    const to = document.getElementById('waTo').value.trim();
    const name = document.getElementById('waName').value.trim();
    const cont = document.getElementById('waContent').value.trim();
    const btn = document.getElementById('btnDispatchWa');

    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Dispatching via Cloud API…';
    }

    const params = new URLSearchParams();
    params.append('action', 'send_message');
    params.append('phone', to);
    params.append('name', name);
    params.append('message', cont);
    const asTpl = document.getElementById('waSendAsTemplate');
    const tplSel = document.getElementById('waTplSelect');
    if (asTpl && asTpl.checked && tplSel) {
        const opt = tplSel.options[tplSel.selectedIndex];
        const metaRef = opt ? (opt.getAttribute('data-meta') || '').trim() : '';
        if (metaRef) params.append('template_name', metaRef);
    }

    const csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    const hdrs = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (csrf) hdrs['X-CSRF-Token'] = csrf;

    fetch('/api/whatsapp.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: hdrs,
        body: params.toString()
    })
    .then(r => r.json())
    .then(d => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg><span>Dispatch via Meta Cloud API</span>`;
        }
        if (d && d.success) {
            DTWhatsApp.showToast(`Message dispatched to ${d.recipient || to}! Ref: ${d.message_id || 'queued'}`, 'success');
            if (DTWhatsApp.syncStudioData) DTWhatsApp.syncStudioData({ quiet: true });
        } else {
            DTWhatsApp.showToast((d && (d.error || d.message)) || 'Failed to dispatch', 'error');
        }
    })
    .catch(() => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<span>Dispatch via Meta Cloud API</span>`;
        }
        DTWhatsApp.showToast('Network error dispatching to Cloud API.', 'error');
    });
}
</script>
</body>
</html>
