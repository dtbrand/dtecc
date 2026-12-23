<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/cms/customizer.php — Theme Customizer, Version Lifecycle, Dashboard Layout & Asset Scanner
 * DT Brand's & Jai Hanuman Tex (U7 / CUSTOM-01 & PERF-01)
 */
$page_title = "Theme & Storefront Customizer";
$active_nav = "cms";
$current_subnav = "customizer";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Theme &amp; Storefront Customizer — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <style>
        .cust-grid { display: grid; grid-template-columns: minmax(300px, 440px) 1fr; gap: 16px; align-items: start; }
        .cust-token-row { display: grid; grid-template-columns: 1fr 90px; gap: 10px; align-items: center; margin-bottom: 10px; }
        .cust-preview-frame { border: 2px solid #D4AF37; border-radius: 14px; overflow: hidden; background: #fff; box-shadow: 0 12px 30px rgba(0,0,0,0.08); transition: max-width 0.25s ease; margin: 0 auto; }
        .cust-preview-frame.mobile { max-width: 390px; }
        .cust-section-chip { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border: 1px solid #EAE5D9; border-radius: 8px; margin-bottom: 6px; background: #FAF5E8; }
        @media (max-width: 960px) { .cust-grid { grid-template-columns: 1fr; } }
    </style>
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0;">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><circle cx="13.5" cy="6.5" r=".5"></circle><circle cx="17.5" cy="10.5" r=".5"></circle><circle cx="8.5" cy="7.5" r=".5"></circle><circle cx="6.5" cy="12.5" r=".5"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>
                        <span>Theme &amp; Storefront Customizer</span>
                        <span class="adm-badge gold" id="custActiveVersionBadge">Loading...</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0; color:#64748B; font-size:0.82rem;">Schema-validated brand tokens, draft previews, safe CSS sanitization, instant rollback, dashboard widget layout, and asset health audit.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="dt-btn dt-btn-pale" onclick="custSaveDraft()">Save Draft</button>
                    <button type="button" class="dt-btn dt-btn-pale" onclick="custPreviewDraft()">Scoped Preview</button>
                    <button type="button" class="dt-btn dt-btn-gold" onclick="custPublishActive()">Publish Live</button>
                    <a href="/admin/cms/" class="dt-btn dt-btn-pale" style="text-decoration:none;">CMS Hub</a>
                </div>
            </div>

            <div class="cust-grid">
                <!-- Left Controls -->
                <div style="display:flex; flex-direction:column; gap:14px;">
                    <div class="adm-card" style="padding:16px;">
                        <h3 class="adm-card-title" style="margin:0 0 12px;">Brand Tokens &amp; Typography</h3>
                        <label style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Draft / Theme Name</label>
                        <input type="text" id="custThemeName" class="adm-form-input" value="Custom Theme Draft" style="width:100%; height:36px; margin-bottom:12px; box-sizing:border-box;">

                        <div class="cust-token-row"><label style="font-size:12px; font-weight:700;">Primary Gold</label><input type="color" id="tokPrimary" value="#8A681F" oninput="custRenderLivePreview()"></div>
                        <div class="cust-token-row"><label style="font-size:12px; font-weight:700;">Radiant Accent</label><input type="color" id="tokAccent" value="#D4AF37" oninput="custRenderLivePreview()"></div>
                        <div class="cust-token-row"><label style="font-size:12px; font-weight:700;">Obsidian Dark</label><input type="color" id="tokObsidian" value="#181512" oninput="custRenderLivePreview()"></div>
                        <div class="cust-token-row"><label style="font-size:12px; font-weight:700;">Cream Surface</label><input type="color" id="tokCream" value="#FAF5E8" oninput="custRenderLivePreview()"></div>
                        <div class="cust-token-row"><label style="font-size:12px; font-weight:700;">Border Radius (px)</label><input type="number" id="tokRadius" min="0" max="24" value="10" class="adm-form-input" style="height:32px;" oninput="custRenderLivePreview()"></div>

                        <label style="font-size:12px; font-weight:700; display:block; margin:8px 0 4px;">Body Typography</label>
                        <select id="tokFontBody" class="adm-form-select" style="width:100%; height:34px; margin-bottom:8px;" onchange="custRenderLivePreview()">
                            <option value="Inter">Inter (TailAdmin Clean)</option>
                            <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                            <option value="Roboto">Roboto</option>
                        </select>

                        <label style="font-size:12px; font-weight:700; display:block; margin:8px 0 4px;">Heading Display Font</label>
                        <select id="tokFontHeading" class="adm-form-select" style="width:100%; height:34px; margin-bottom:10px;" onchange="custRenderLivePreview()">
                            <option value="Cinzel">Cinzel (Royal Serif)</option>
                            <option value="Playfair Display">Playfair Display</option>
                            <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                        </select>

                        <label style="font-size:12px; font-weight:700; display:block; margin:8px 0 4px;">Announcement Ticker Copy</label>
                        <input type="text" id="shellAnnouncement" class="adm-form-input" style="width:100%; height:34px; box-sizing:border-box;" oninput="custRenderLivePreview()">

                        <label style="display:flex; align-items:center; gap:8px; margin-top:10px; font-size:12px; font-weight:700; cursor:pointer;">
                            <input type="checkbox" id="shellAiHelp" checked>
                            <span>Show Storefront AI Help Widget</span>
                        </label>

                        <label style="font-size:12px; font-weight:700; display:block; margin:12px 0 4px;">Sanitized Custom CSS Override</label>
                        <textarea id="custCustomCss" class="adm-form-input" rows="4" placeholder=":root { /* safe style tweaks */ }" style="width:100%; font-family:monospace; font-size:11.5px; box-sizing:border-box;"></textarea>
                    </div>

                    <div class="adm-card" style="padding:16px;">
                        <h3 class="adm-card-title" style="margin:0 0 10px;">Import / Export Schema Bundle</h3>
                        <textarea id="custBundleJson" class="adm-form-input" rows="4" placeholder="Paste exported JSON bundle to validate..." style="width:100%; font-family:monospace; font-size:11px; box-sizing:border-box; margin-bottom:8px;"></textarea>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" class="dt-btn dt-btn-pale" onclick="custExportBundle()">Export Active JSON</button>
                            <button type="button" class="dt-btn dt-btn-pale" onclick="custImportBundle(true)">Dry-Run Validate</button>
                            <button type="button" class="dt-btn dt-btn-gold" onclick="custImportBundle(false)">Import as Draft</button>
                        </div>
                        <div id="custImportReport" style="margin-top:8px; font-size:11.5px; color:#334155;"></div>
                    </div>
                </div>

                <!-- Right Preview, Version History & Asset Scanner -->
                <div style="display:flex; flex-direction:column; gap:14px;">
                    <div class="adm-card" style="padding:16px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
                            <h3 class="adm-card-title" style="margin:0;">Responsive Token Simulator</h3>
                            <div style="display:flex; gap:6px;">
                                <button type="button" class="dt-btn dt-btn-gold" id="btnSimDesk" onclick="custSetViewport('desktop')" style="height:28px; font-size:11.5px;">Desktop</button>
                                <button type="button" class="dt-btn dt-btn-pale" id="btnSimMob" onclick="custSetViewport('mobile')" style="height:28px; font-size:11.5px;">Mobile (390px)</button>
                            </div>
                        </div>
                        <div id="custPreviewFrame" class="cust-preview-frame">
                            <div id="prevBanner" style="padding:8px 14px; font-size:11.5px; font-weight:700; text-align:center;"></div>
                            <div style="padding:18px; display:flex; flex-direction:column; gap:12px;">
                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                    <strong id="prevTitle" style="font-size:18px;">DT BRAND'S LUXURY ATELIER</strong>
                                    <span id="prevBtnPrimary" style="padding:7px 14px; font-size:12px; font-weight:800;">Explore Catalogues</span>
                                </div>
                                <div id="prevCard" style="padding:14px; border:1px solid #E5DEC9;">
                                    <div style="font-weight:700; font-size:13px;">Token-Styled Product Surface</div>
                                    <div style="font-size:12px; margin-top:4px; color:#64748B;">Authoritative role prices and checkout validation remain server-enforced and cannot be bypassed via theme configuration.</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="adm-card" style="padding:16px;">
                        <h3 class="adm-card-title" style="margin:0 0 10px;">Theme Versions &amp; Rollback</h3>
                        <div class="adm-table-responsive">
                            <table class="adm-table">
                                <thead><tr><th>Version</th><th>Name</th><th>Status</th><th>Updated</th><th style="text-align:right;">Actions</th></tr></thead>
                                <tbody id="custVersionsBody"><tr><td colspan="5" style="text-align:center; color:#64748B;">Loading versions...</td></tr></tbody>
                            </table>
                        </div>
                    </div>

                    <div class="adm-card" style="padding:16px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                            <h3 class="adm-card-title" style="margin:0;">Dashboard Widget Order (Saved Per User &amp; Role)</h3>
                            <button type="button" class="dt-btn dt-btn-gold" onclick="custSaveDashLayout()" style="height:28px; font-size:11.5px;">Save Dashboard Order</button>
                        </div>
                        <div id="custDashWidgetList"></div>
                    </div>

                    <div class="adm-card" style="padding:16px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                            <h3 class="adm-card-title" style="margin:0;">Asset Reference &amp; Optimization Scanner (PERF-01)</h3>
                            <button type="button" class="dt-btn dt-btn-pale" onclick="custRunAssetScan()" style="height:28px; font-size:11.5px;">Scan Assets Now</button>
                        </div>
                        <div id="custAssetScanResult" style="font-size:12.5px; color:#475569;">Click <strong>Scan Assets Now</strong> to verify referenced local assets and inspect oversized image candidates (&gt; 500 KB).</div>
                    </div>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
<script>
let custCurrentId = 0;
let custUpdatedAt = '';
let custDashWidgets = [];
const WIDGET_LABELS = {
    kpi_ribbon: 'Executive KPI Ribbon',
    sales_analytics: 'Sales & Revenue Chart',
    store_performance: 'Dispatch Performance Gauge',
    recent_orders: 'Recent Orders Stream',
    low_stock_radar: 'Low Stock Threshold Radar',
    system_health: 'System & Webhook Health'
};

function cEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

async function custPost(payload) {
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const f = window.dtAdminFetch || fetch;
    const r = await f('/api/customizer.php', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
    return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) };
}

function custGatherPayload() {
    return {
        id: custCurrentId,
        expected_updated_at: custUpdatedAt,
        name: document.getElementById('custThemeName').value.trim(),
        tokens: {
            primary: document.getElementById('tokPrimary').value,
            accent: document.getElementById('tokAccent').value,
            obsidian: document.getElementById('tokObsidian').value,
            cream: document.getElementById('tokCream').value,
            radius_px: Number(document.getElementById('tokRadius').value || 10),
            font_body: document.getElementById('tokFontBody').value,
            font_heading: document.getElementById('tokFontHeading').value
        },
        shell_config: {
            announcement_bar: document.getElementById('shellAnnouncement').value,
            show_ai_help: document.getElementById('shellAiHelp').checked
        },
        custom_css: document.getElementById('custCustomCss').value
    };
}

function custRenderLivePreview() {
    const p = custGatherPayload();
    const t = p.tokens;
    const frame = document.getElementById('custPreviewFrame');
    frame.style.borderColor = t.accent;
    frame.style.borderRadius = t.radius_px + 'px';
    frame.style.fontFamily = `${t.font_body}, sans-serif`;
    const b = document.getElementById('prevBanner');
    b.style.background = t.obsidian;
    b.style.color = t.cream;
    b.textContent = p.shell_config.announcement_bar || 'Announcement Banner';
    const ttl = document.getElementById('prevTitle');
    ttl.style.fontFamily = `${t.font_heading}, serif`;
    ttl.style.color = t.obsidian;
    const btn = document.getElementById('prevBtnPrimary');
    btn.style.background = t.accent;
    btn.style.color = '#111827';
    btn.style.borderRadius = t.radius_px + 'px';
    document.getElementById('prevCard').style.background = t.cream;
    document.getElementById('prevCard').style.borderRadius = t.radius_px + 'px';
}

function custSetViewport(mode) {
    const f = document.getElementById('custPreviewFrame');
    f.classList.toggle('mobile', mode === 'mobile');
    document.getElementById('btnSimDesk').className = mode === 'desktop' ? 'dt-btn dt-btn-gold' : 'dt-btn dt-btn-pale';
    document.getElementById('btnSimMob').className = mode === 'mobile' ? 'dt-btn dt-btn-gold' : 'dt-btn dt-btn-pale';
}

function custRenderDashWidgets() {
    const box = document.getElementById('custDashWidgetList');
    box.innerHTML = custDashWidgets.map((w, i) => `
        <div class="cust-section-chip">
            <strong style="font-size:12px;">#${i + 1} ${cEsc(WIDGET_LABELS[w] || w)}</strong>
            <div style="display:flex; gap:6px;">
                <button type="button" class="dt-btn dt-btn-pale" style="height:24px; padding:0 8px; font-size:11px;" onclick="custMoveWidget(${i}, -1)">Up</button>
                <button type="button" class="dt-btn dt-btn-pale" style="height:24px; padding:0 8px; font-size:11px;" onclick="custMoveWidget(${i}, 1)">Down</button>
            </div>
        </div>
    `).join('');
}

function custMoveWidget(idx, dir) {
    const tgt = idx + dir;
    if (tgt < 0 || tgt >= custDashWidgets.length) return;
    [custDashWidgets[idx], custDashWidgets[tgt]] = [custDashWidgets[tgt], custDashWidgets[idx]];
    custRenderDashWidgets();
}

async function custLoadAll() {
    const r = await fetch('/api/customizer.php?action=list', { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) return;
    const active = d.active_theme || {};
    custCurrentId = Number(active.id || 0);
    custUpdatedAt = active.updated_at || '';
    document.getElementById('custActiveVersionBadge').textContent = active.version_code || 'default';
    document.getElementById('custThemeName').value = active.name || 'Theme';
    const t = active.tokens || {};
    if (t.primary) document.getElementById('tokPrimary').value = t.primary;
    if (t.accent) document.getElementById('tokAccent').value = t.accent;
    if (t.obsidian) document.getElementById('tokObsidian').value = t.obsidian;
    if (t.cream) document.getElementById('tokCream').value = t.cream;
    if (t.radius_px !== undefined) document.getElementById('tokRadius').value = t.radius_px;
    if (t.font_body) document.getElementById('tokFontBody').value = t.font_body;
    if (t.font_heading) document.getElementById('tokFontHeading').value = t.font_heading;
    document.getElementById('shellAnnouncement').value = active.shell_config?.announcement_bar || '';
    document.getElementById('shellAiHelp').checked = active.shell_config?.show_ai_help !== false;
    document.getElementById('custCustomCss').value = active.custom_css || '';
    custRenderLivePreview();

    custDashWidgets = d.dashboard_config?.layout || Object.keys(WIDGET_LABELS);
    custRenderDashWidgets();

    const tbody = document.getElementById('custVersionsBody');
    const vers = d.versions || [];
    tbody.innerHTML = vers.length ? vers.map(v => `
        <tr>
            <td><code>${cEsc(v.version_code)}</code></td>
            <td>${cEsc(v.name)}</td>
            <td><span class="adm-badge ${v.status === 'published' ? 'green' : 'gold'}">${cEsc(v.status)}</span></td>
            <td><small>${cEsc(v.updated_at || '')}</small></td>
            <td style="text-align:right;">
                <button type="button" class="dt-btn dt-btn-pale" style="height:26px; padding:0 9px; font-size:11px;" onclick="custLoadVersion(${v.id}, '${cEsc(v.version_code)}', '${cEsc(v.updated_at || '')}')">Load</button>
                ${v.status !== 'published' ? `<button type="button" class="dt-btn dt-btn-gold" style="height:26px; padding:0 9px; font-size:11px;" onclick="custPublishId(${v.id})">${v.status === 'archived' ? 'Rollback' : 'Publish'}</button>` : ''}
            </td>
        </tr>
    `).join('') : '<tr><td colspan="5" style="text-align:center;">No saved versions yet.</td></tr>';
}

function custLoadVersion(id, code, upd) {
    custCurrentId = id;
    custUpdatedAt = upd;
    document.getElementById('custActiveVersionBadge').textContent = code;
    if (typeof window.showToast === 'function') window.showToast(`Selected ${code}. Save Draft updates drafts cleanly.`);
}

async function custSaveDraft() {
    const out = await custPost({ action: 'save_draft', ...custGatherPayload() });
    if (!out.ok || !out.json.success) {
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Save failed', 'error');
        return;
    }
    custCurrentId = out.json.version.id;
    custUpdatedAt = out.json.version.updated_at || '';
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Draft saved');
    await custLoadAll();
}

async function custPreviewDraft() {
    if (!custCurrentId) return;
    const out = await custPost({ action: 'issue_preview', id: custCurrentId });
    if (!out.ok || !out.json.success) {
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Select a draft version first.', 'error');
        return;
    }
    window.open(out.json.preview_url, '_blank');
}

async function custPublishActive() {
    await custPublishId(custCurrentId);
}

async function custPublishId(id) {
    if (!id) return;
    const out = await custPost({ action: 'publish', id });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
    if (out.ok) await custLoadAll();
}

async function custExportBundle() {
    if (!custCurrentId) return;
    const r = await fetch('/api/customizer.php?action=export_bundle&id=' + custCurrentId, { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (d.success && d.bundle) {
        document.getElementById('custBundleJson').value = JSON.stringify(d.bundle, null, 2);
        if (typeof window.showToast === 'function') window.showToast('Exported theme JSON bundle.');
    }
}

async function custImportBundle(dryRun) {
    const raw = document.getElementById('custBundleJson').value.trim();
    const out = await custPost({ action: 'import_bundle', bundle_json: raw, dry_run: dryRun });
    const rep = document.getElementById('custImportReport');
    rep.textContent = out.json.message || 'Done';
    rep.style.color = out.ok ? '#15803D' : '#DC2626';
    if (out.ok && !dryRun) await custLoadAll();
}

async function custSaveDashLayout() {
    const out = await custPost({ action: 'save_dashboard_config', layout: custDashWidgets });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Saved', out.ok ? 'success' : 'error');
}

async function custRunAssetScan() {
    const box = document.getElementById('custAssetScanResult');
    box.textContent = 'Scanning storefront templates and local assets...';
    const r = await fetch('/api/customizer.php?action=asset_scan', { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) {
        box.textContent = 'Asset scan failed.';
        return;
    }
    const broken = d.broken_refs || [];
    const big = d.oversized_images || [];
    box.innerHTML = `
        <div><strong>Checked Local Refs:</strong> ${d.checked_refs} &bull; <strong>Total Asset Files:</strong> ${d.total_assets_scanned}</div>
        <div style="margin-top:4px; color:${broken.length ? '#DC2626' : '#15803D'};"><strong>Broken References:</strong> ${broken.length}${broken.length ? ' (' + broken.map(b => cEsc(b.page + ':' + b.asset)).join(', ') + ')' : ' — All verified'}</div>
        <div style="margin-top:4px; color:#B45309;"><strong>Images &gt; 500 KB:</strong> ${big.length}${big.length ? ' (' + big.slice(0, 5).map(i => cEsc(i.path + ' [' + i.size_kb + ' KB]')).join(', ') + ')' : ' — None'}</div>
        ${d.ai_checkup_note ? `<div style="margin-top:6px; color:#475569;">${cEsc(d.ai_checkup_note)}</div>` : ''}
    `;
}

document.addEventListener('DOMContentLoaded', custLoadAll);
</script>
</body>
</html>
