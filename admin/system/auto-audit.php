<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/system/auto-audit.php — Daily AI Auto Audit, Controlled Auto-Repair & Automation Center
 * DT Brand's & Jai Hanuman Tex (U10 / AUD-AI-01..AUD-AI-02 & U11 / AUTO-01)
 */
$page_title = "Daily AI Audit & Safe Repair Center";
$active_nav = "system";
$active_subnav = "auto-audit";
$current_subnav = "auto-audit";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Daily AI Audit &amp; Safe Repair Center — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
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
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>
                        <span>Daily AI Audit &amp; Controlled Auto-Repair</span>
                        <span class="adm-badge gold" id="audHealthBadge">Not Yet Run</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0; color:#64748B; font-size:0.82rem;">Real database &amp; file diagnostics, allowlisted idempotent cleanup repairs, approval-gated proposals, and dry-run automation rules.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="dt-btn dt-btn-pale" onclick="audRunScan(false)">Run Read-Only Audit</button>
                    <button type="button" class="dt-btn dt-btn-gold" onclick="audRunScan(true)">Run + Apply Safe Repairs</button>
                    <a href="/admin/system/health.php" class="dt-btn dt-btn-pale" style="text-decoration:none;">System Health</a>
                </div>
            </div>

            <!-- Last Audit Run KPIs -->
            <div class="adm-kpi-grid" style="margin-bottom:16px;">
                <div class="adm-kpi-card"><div class="adm-kpi-top"><span class="adm-kpi-label">Checks Run</span></div><div class="adm-kpi-val" id="audKpiChecked">0</div></div>
                <div class="adm-kpi-card"><div class="adm-kpi-top"><span class="adm-kpi-label">Passed</span></div><div class="adm-kpi-val" id="audKpiPassed" style="color:#15803D;">0</div></div>
                <div class="adm-kpi-card"><div class="adm-kpi-top"><span class="adm-kpi-label">Attention / Failed</span></div><div class="adm-kpi-val" id="audKpiFailed" style="color:#DC2626;">0</div></div>
                <div class="adm-kpi-card"><div class="adm-kpi-top"><span class="adm-kpi-label">Skipped / Unavailable</span></div><div class="adm-kpi-val" id="audKpiSkipped" style="color:#B45309;">0</div></div>
            </div>

            <!-- Findings & Safe Auto-Repair -->
            <div class="adm-card" style="padding:16px; margin-bottom:16px;">
                <h3 class="adm-card-title" style="margin:0 0 10px;">Audit Findings &amp; Bounded Remediation</h3>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead><tr><th>Code</th><th>Severity</th><th>Title &amp; Observed State</th><th>Status</th><th style="text-align:right;">Action</th></tr></thead>
                        <tbody id="audFindingsBody"><tr><td colspan="5" style="text-align:center;">Loading findings...</td></tr></tbody>
                    </table>
                </div>
            </div>

            <!-- Repair Approval Queue -->
            <div class="adm-card" style="padding:16px; margin-bottom:16px;">
                <h3 class="adm-card-title" style="margin:0 0 10px;">Repair Proposals Requiring Human Approval</h3>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead><tr><th>ID</th><th>Title</th><th>Risk</th><th>Status</th><th style="text-align:right;">Decision</th></tr></thead>
                        <tbody id="audProposalsBody"><tr><td colspan="5" style="text-align:center;">No pending proposals.</td></tr></tbody>
                    </table>
                </div>
            </div>

            <!-- Automation Rules (AUTO-01) -->
            <div class="adm-card" style="padding:16px;">
                <h3 class="adm-card-title" style="margin:0 0 10px;">Safe Automation Rules (Toggle &amp; Dry-Run Preview)</h3>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead><tr><th>Rule</th><th>Trigger</th><th>State</th><th>Runs</th><th style="text-align:right;">Controls</th></tr></thead>
                        <tbody id="audRulesBody"><tr><td colspan="5" style="text-align:center;">Loading automation rules...</td></tr></tbody>
                    </table>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
<script>
function xEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

async function audPost(payload) {
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const f = window.dtAdminFetch || fetch;
    const r = await f('/api/auto_audit.php', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
    return { ok: r.ok, json: await r.json().catch(() => ({})) };
}

async function audLoad() {
    const r = await fetch('/api/auto_audit.php?action=overview', { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) return;

    const latest = (d.runs || [])[0];
    if (latest) {
        document.getElementById('audHealthBadge').textContent = (latest.overall_health || 'unknown').toUpperCase();
        document.getElementById('audKpiChecked').textContent = latest.checked_count || 0;
        document.getElementById('audKpiPassed').textContent = latest.passed_count || 0;
        document.getElementById('audKpiFailed').textContent = latest.failed_count || 0;
        document.getElementById('audKpiSkipped').textContent = latest.skipped_count || 0;
    }

    document.getElementById('audFindingsBody').innerHTML = (d.findings || []).map(f => `
        <tr>
            <td><code>${xEsc(f.code)}</code></td>
            <td><span class="adm-badge ${f.severity === 'critical' || f.severity === 'high' ? 'danger' : 'gold'}">${xEsc(f.severity)}</span></td>
            <td><strong>${xEsc(f.title)}</strong><br><small style="color:#64748B;">${xEsc(f.observed_state)} — ${xEsc(f.details)}</small></td>
            <td><span class="adm-badge ${f.status === 'auto_repaired' || f.status === 'approved' ? 'green' : 'gold'}">${xEsc(f.status)}</span></td>
            <td style="text-align:right;">
                ${f.remediation_type === 'auto_safe' && f.status === 'open'
                    ? `<button type="button" class="dt-btn dt-btn-gold" style="height:26px; font-size:11px;" onclick="audApplySafe('${xEsc(f.remediation_action)}')">Apply Safe Repair</button>`
                    : '<small style="color:#64748B;">' + xEsc(f.remediation_type) + '</small>'}
            </td>
        </tr>
    `).join('') || '<tr><td colspan="5" style="text-align:center;">No findings recorded yet. Click Run Read-Only Audit above.</td></tr>';

    document.getElementById('audProposalsBody').innerHTML = (d.proposals || []).map(p => `
        <tr>
            <td>#${Number(p.id)}</td>
            <td><strong>${xEsc(p.title)}</strong><br><small><code>${xEsc(p.action_key)}</code></small></td>
            <td><span class="adm-badge gold">${xEsc(p.risk_level)}</span></td>
            <td>${xEsc(p.status)}</td>
            <td style="text-align:right;">
                ${p.status === 'pending' ? `
                    <button type="button" class="dt-btn dt-btn-emerald" style="height:26px; font-size:11px;" onclick="audReviewProposal(${p.id}, 'approve_proposal')">Approve</button>
                    <button type="button" class="dt-btn dt-btn-pale" style="height:26px; font-size:11px;" onclick="audReviewProposal(${p.id}, 'reject_proposal')">Reject</button>
                ` : '<small>Reviewed</small>'}
            </td>
        </tr>
    `).join('') || '<tr><td colspan="5" style="text-align:center;">No repair proposals pending.</td></tr>';

    document.getElementById('audRulesBody').innerHTML = (d.automation_rules || []).map(rule => `
        <tr>
            <td><strong>${xEsc(rule.name)}</strong><br><small><code>${xEsc(rule.rule_key)}</code></small></td>
            <td><code>${xEsc(rule.trigger_event)}</code></td>
            <td><span class="adm-badge ${Number(rule.is_enabled) ? 'green' : 'gold'}">${Number(rule.is_enabled) ? 'Enabled' : 'Paused'}</span></td>
            <td>${Number(rule.run_count || 0)}</td>
            <td style="text-align:right;">
                <button type="button" class="dt-btn dt-btn-pale" style="height:26px; font-size:11px;" onclick="audDryRunRule(${rule.id})">Dry-Run</button>
                <button type="button" class="dt-btn dt-btn-gold" style="height:26px; font-size:11px;" onclick="audToggleRule(${rule.id}, ${Number(rule.is_enabled) ? 0 : 1})">${Number(rule.is_enabled) ? 'Pause' : 'Enable'}</button>
            </td>
        </tr>
    `).join('') || '<tr><td colspan="5" style="text-align:center;">No automation rules found.</td></tr>';
}

async function audRunScan(applySafe) {
    const out = await audPost({ action: 'run_audit', apply_safe_repairs: applySafe });
    const msg = out.json.ai_summary || `Audit finished: ${(out.json.overall_health || 'unknown').toUpperCase()} (${out.json.checked_count || 0} checks).`;
    if (typeof window.showToast === 'function') window.showToast(msg, out.ok ? 'success' : 'error');
    let sumEl = document.getElementById('audAiSummaryBox');
    if (!sumEl && out.json.ai_summary) {
        const kpi = document.querySelector('.adm-kpi-grid');
        if (kpi) {
            sumEl = document.createElement('div');
            sumEl.id = 'audAiSummaryBox';
            sumEl.style.cssText = 'background:#FAF5E8;border:1.5px solid #D4AF37;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#111827;';
            kpi.parentNode.insertBefore(sumEl, kpi.nextSibling);
        }
    }
    if (sumEl && out.json.ai_summary) {
        sumEl.innerHTML = `<strong style="color:#8A681F;">Audit Summary (${xEsc(out.json.ai_summary_provider || 'deterministic')}):</strong> ${xEsc(out.json.ai_summary)}`;
    }
    await audLoad();
}

async function audApplySafe(actionKey) {
    const out = await audPost({ action: 'apply_safe_repair', action_key: actionKey });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
    await audLoad();
}

async function audReviewProposal(id, act) {
    const out = await audPost({ action: act, id });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Updated', out.ok ? 'success' : 'error');
    await audLoad();
}

async function audDryRunRule(id) {
    const out = await audPost({ action: 'dry_run_rule', id });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
}

async function audToggleRule(id, nextState) {
    const out = await audPost({ action: 'toggle_rule', id, is_enabled: nextState });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Updated', out.ok ? 'success' : 'error');
    await audLoad();
}

document.addEventListener('DOMContentLoaded', audLoad);
</script>
</body>
</html>
