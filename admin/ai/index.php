<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/ai/index.php — AI Command Center, Multi-Provider Registry, Knowledge & Governance Logs
 * DT Brand's & Jai Hanuman Tex (U9 / AI-01..AI-12)
 */
$page_title = "AI Command Center";
$active_nav = "ai";
$current_subnav = "index";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AI Command Center — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <style>
        .ai-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
        .ai-cmd-out { background: #FAF5E8; border: 1.5px solid #D4AF37; border-radius: 10px; padding: 14px; font-size: 13px; color: #111827; white-space: pre-wrap; margin-top: 10px; }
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
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                        <span>AI Command Center &amp; Governance</span>
                        <span class="adm-badge gold" id="aiKillSwitchBadge">Loading...</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0; color:#64748B; font-size:0.82rem;">Multi-provider API configuration (NVIDIA NIM, Gemini, OpenAI, Anthropic, DeepSeek, Groq, OpenRouter), all-Indian-language grounded assistant, approval-gated write proposals, and store knowledge base.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" id="aiKillBtn" class="dt-btn dt-btn-dark" onclick="aiToggleKillSwitch()">Toggle Emergency Kill Switch</button>
                    <a href="/admin/system/auto-audit.php" class="dt-btn dt-btn-pale" style="text-decoration:none;">Daily AI Auto Audit</a>
                </div>
            </div>

            <!-- Business Assistant & Proposal Preview -->
            <div class="adm-card" style="padding:16px; margin-bottom:16px;">
                <h3 class="adm-card-title" style="margin:0 0 10px;">Natural-Language Business &amp; Operations Assistant</h3>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                    <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px;" onclick="aiAskPrompt('Today and 30d sales summary')">30d Sales Report</button>
                    <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px;" onclick="aiAskPrompt('Show low stock products')">Low Stock SKUs</button>
                    <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px;" onclick="aiAskPrompt('Pending shipments report')">Pending Shipments</button>
                    <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px;" onclick="aiAskPrompt('Pending B2B KYC and top resellers')">B2B &amp; Resellers</button>
                    <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px;" onclick="aiAskPrompt('Draft SEO for Banarasi Silk')">Propose SEO Draft</button>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <input type="text" id="aiCmdInput" class="adm-form-input" placeholder="Ask about real orders, stock, pending KYC, failed payments, or propose SEO..." style="flex:1; min-width:240px; height:38px;">
                    <button type="button" class="dt-btn dt-btn-gold" onclick="aiSendCmd()">Run Assistant</button>
                </div>
                <div id="aiCmdOutput" class="ai-cmd-out" style="display:none;"></div>
                <div id="aiProposalBox" style="display:none; margin-top:10px; padding:12px; border:1.5px solid #15803D; border-radius:10px; background:#F0FDF4;">
                    <strong style="font-size:12.5px; color:#166534;">Pending Human Confirmation</strong>
                    <pre id="aiProposalPreview" style="font-size:11.5px; margin:8px 0; white-space:pre-wrap;"></pre>
                    <button type="button" class="dt-btn dt-btn-emerald" onclick="aiConfirmProposal()">Approve &amp; Execute Write</button>
                </div>
            </div>

            <div class="ai-grid-2">
                <!-- Providers Card -->
                <div class="adm-card" style="padding:16px;">
                    <h3 class="adm-card-title" style="margin:0 0 12px;">Configured AI Model Providers (AI-01)</h3>
                    <div id="aiProvidersList" style="display:flex; flex-direction:column; gap:10px;">Loading providers...</div>
                </div>

                <!-- Knowledge Docs Card -->
                <div class="adm-card" style="padding:16px;">
                    <h3 class="adm-card-title" style="margin:0 0 12px;">Approved Storefront Knowledge Docs</h3>
                    <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
                        <input type="text" id="kbTitle" class="adm-form-input" placeholder="Doc Title *" style="height:34px;">
                        <div style="display:flex; gap:8px;">
                            <input type="text" id="kbKey" class="adm-form-input" placeholder="doc-key (optional)" style="flex:1; height:34px;">
                            <select id="kbScope" class="adm-form-select" style="height:34px;">
                                <option value="all">All Roles</option>
                                <option value="retail">Retail</option>
                                <option value="wholesale">Wholesale</option>
                                <option value="reseller">Reseller</option>
                                <option value="admin">Admin Only</option>
                            </select>
                        </div>
                        <textarea id="kbContent" class="adm-form-input" rows="3" placeholder="Verified policy facts..."></textarea>
                        <button type="button" class="dt-btn dt-btn-gold" onclick="aiSaveKb()" style="align-self:flex-end;">Save Knowledge Doc</button>
                    </div>
                    <div id="aiKbList" style="display:flex; flex-direction:column; gap:8px;"></div>
                </div>
            </div>

            <!-- Action Logs -->
            <div class="adm-card" style="padding:16px; margin-top:16px;">
                <h3 class="adm-card-title" style="margin:0 0 10px;">Recent AI Tool &amp; Governance Audit Logs</h3>
                <div class="adm-table-responsive">
                    <table class="adm-table">
                        <thead><tr><th>Time</th><th>Channel / Role</th><th>Tool</th><th>Risk</th><th>Status</th><th>Prompt Preview</th></tr></thead>
                        <tbody id="aiLogsBody"><tr><td colspan="6" style="text-align:center;">Loading logs...</td></tr></tbody>
                    </table>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
<script>
let aiKillState = false;
let aiPendingProposal = null;

function aEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

async function aiPost(payload) {
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const f = window.dtAdminFetch || fetch;
    const r = await f('/api/ai.php', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
    return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) };
}

async function aiLoadOverview() {
    const r = await fetch('/api/ai.php?action=overview', { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) return;
    aiKillState = !!d.kill_switch;
    const kb = document.getElementById('aiKillSwitchBadge');
    kb.textContent = aiKillState ? 'KILL SWITCH ACTIVE' : 'Governance Armed';
    kb.style.background = aiKillState ? '#FEE2E2' : '#DCFCE7';
    kb.style.color = aiKillState ? '#DC2626' : '#15803D';

    document.getElementById('aiProvidersList').innerHTML = (d.providers || []).map(p => {
        const isNv = p.provider_key === 'nvidia';
        const keyHint = isNv ? 'nvapi-... (NVIDIA NIM API key)' : 'New API key (optional)';
        const modelHint = isNv ? 'auto (all best NVIDIA models)' : 'Model ID';
        const nvCount = isNv && Array.isArray(p.config?.available_models) ? p.config.available_models.length : 0;
        const nvPresets = isNv ? [
            'auto',
            'meta/llama-3.3-70b-instruct',
            'nvidia/llama-3.1-nemotron-70b-instruct',
            'meta/llama-3.1-70b-instruct',
            'qwen/qwen2.5-72b-instruct',
            'google/gemma-2-27b-it',
            'mistralai/mixtral-8x22b-instruct-v0.1',
            'meta/llama-3.1-8b-instruct',
            ...(Array.isArray(p.config?.available_models) ? p.config.available_models : [])
        ].filter((v, i, a) => v && a.indexOf(v) === i) : [];
        return `
        <div style="padding:11px 13px; border:1.5px solid ${p.is_default ? '#D4AF37' : (isNv ? '#86EFAC' : '#EAE5D9')}; border-radius:10px; background:${p.is_default ? '#FFFDF5' : '#fff'};">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>${aEsc(p.display_name)} (${aEsc(p.model_id)})${p.is_default ? ' <span class="adm-badge gold" style="font-size:10px;">DEFAULT</span>' : ''}${isNv ? ' <span class="adm-badge green" style="font-size:10px;">AUTO FALLBACK</span>' : ''}</strong>
                <span class="adm-badge ${p.last_status === 'healthy' ? 'green' : 'gold'}">${aEsc(p.last_status)}</span>
            </div>
            <div style="font-size:11.5px; color:#64748B; margin:4px 0;">Env: <code>${aEsc(p.api_key_env_var || 'none')}</code> &bull; Saved Key: <strong>${aEsc(p.masked_key || 'Unconfigured')}</strong>${isNv ? ` &bull; <code>integrate.api.nvidia.com/v1</code>${nvCount ? ` &bull; <strong>${nvCount} models ready</strong>` : ' &bull; Use <code>auto</code> to try all best models automatically'}` : ''}</div>
            ${p.last_error ? `<div style="font-size:11px; color:#DC2626; margin:2px 0;">Last error: ${aEsc(p.last_error)}</div>` : ''}
            <div style="display:flex; gap:6px; margin-top:7px; flex-wrap:wrap; align-items:center;">
                <input type="text" id="provModel_${aEsc(p.provider_key)}" ${isNv ? 'list="nvModelsList"' : ''} value="${aEsc(p.model_id)}" class="adm-form-input" style="height:32px; font-size:11.5px; flex:1; min-width:150px;" placeholder="${aEsc(modelHint)}">
                ${isNv ? `<datalist id="nvModelsList">${nvPresets.map(m => `<option value="${aEsc(m)}"></option>`).join('')}</datalist>` : ''}
                <input type="password" id="provKey_${aEsc(p.provider_key)}" value="" class="adm-form-input" style="height:32px; font-size:11.5px; flex:1; min-width:160px;" placeholder="${aEsc(keyHint)}" autocomplete="off">
                <input type="number" id="provBud_${aEsc(p.provider_key)}" value="${Number(p.daily_budget_usd || 5)}" min="1" step="0.5" title="Daily Budget USD" class="adm-form-input" style="height:32px; font-size:11.5px; width:64px;" placeholder="$">
                <label style="font-size:11px; display:inline-flex; align-items:center; gap:3px;"><input type="checkbox" id="provEn_${aEsc(p.provider_key)}" ${p.is_enabled ? 'checked' : ''}> On</label>
                <label style="font-size:11px; display:inline-flex; align-items:center; gap:3px;"><input type="checkbox" id="provDef_${aEsc(p.provider_key)}" ${p.is_default ? 'checked' : ''}> Default</label>
                <button type="button" class="dt-btn dt-btn-pale" style="height:30px; font-size:11px;" onclick="aiSaveProvider('${aEsc(p.provider_key)}')">Save</button>
                <button type="button" class="dt-btn dt-btn-gold" style="height:30px; font-size:11px;" id="btnTestProv_${aEsc(p.provider_key)}" onclick="aiTestProvider('${aEsc(p.provider_key)}')">Test</button>
            </div>
        </div>`;
    }).join('');

    document.getElementById('aiKbList').innerHTML = (d.knowledge_docs || []).map(k => `
        <div style="padding:8px 10px; border:1px solid #E2E8F0; border-radius:8px; display:flex; justify-content:space-between; gap:8px;">
            <div>
                <strong style="font-size:12.5px;">${aEsc(k.title)}</strong> <span class="adm-badge gold" style="font-size:10px;">${aEsc(k.role_scope)}</span>
                <div style="font-size:11.5px; color:#475569; margin-top:3px;">${aEsc(k.content)}</div>
            </div>
            <button type="button" class="dt-btn dt-btn-pale" style="height:26px; font-size:11px;" onclick="aiDelKb(${k.id})">Delete</button>
        </div>
    `).join('');

    document.getElementById('aiLogsBody').innerHTML = (d.logs || []).map(l => `
        <tr>
            <td><small>${aEsc(l.created_at || '')}</small></td>
            <td>${aEsc(l.channel)} / ${aEsc(l.actor_role)}</td>
            <td><code>${aEsc(l.tool_called)}</code></td>
            <td><span class="adm-badge ${l.action_risk === 'blocked' ? 'danger' : 'gold'}">${aEsc(l.action_risk)}</span></td>
            <td>${aEsc(l.status)}</td>
            <td><small>${aEsc(l.prompt_preview)}</small></td>
        </tr>
    `).join('') || '<tr><td colspan="6" style="text-align:center;">No AI logs yet.</td></tr>';
}

function aiAskPrompt(p) {
    document.getElementById('aiCmdInput').value = p;
    aiSendCmd();
}

async function aiSendCmd() {
    const prompt = document.getElementById('aiCmdInput').value.trim();
    if (!prompt) return;
    const out = await aiPost({ action: 'admin_chat', prompt });
    const box = document.getElementById('aiCmdOutput');
    box.style.display = 'block';
    const metaTag = out.json.llm_used
        ? `[AI: ${out.json.provider}${out.json.model_id ? ' / ' + out.json.model_id : ''}${out.json.latency_ms ? ' • ' + out.json.latency_ms + 'ms' : ''}]\n\n`
        : `[Grounded DB Tool: ${out.json.tool_called || 'overview'}]\n\n`;
    box.textContent = metaTag + (out.json.reply || out.json.message || 'Done') + (out.json.data ? '\n\n' + JSON.stringify(out.json.data, null, 2) : '');
    const propBox = document.getElementById('aiProposalBox');
    if (out.json.proposal && out.json.proposal.approval_token) {
        aiPendingProposal = out.json;
        propBox.style.display = 'block';
        document.getElementById('aiProposalPreview').textContent = JSON.stringify(out.json.proposal.preview, null, 2);
    } else {
        aiPendingProposal = null;
        propBox.style.display = 'none';
    }
    await aiLoadOverview();
}

async function aiConfirmProposal() {
    if (!aiPendingProposal?.proposal?.approval_token) return;
    const draft = aiPendingProposal.data?.draft || {};
    const out = await aiPost({
        action: 'confirm_action',
        approval_token: aiPendingProposal.proposal.approval_token,
        page_route: aiPendingProposal.data?.page_route || '/shop',
        meta_title: draft.title || '',
        meta_description: draft.description || '',
        meta_keywords: draft.keywords || ''
    });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
    if (out.ok) {
        document.getElementById('aiProposalBox').style.display = 'none';
        aiPendingProposal = null;
        await aiLoadOverview();
    }
}

async function aiSaveProvider(key) {
    const model_id = document.getElementById('provModel_' + key).value.trim();
    const api_key = document.getElementById('provKey_' + key).value.trim();
    const is_enabled = document.getElementById('provEn_' + key).checked ? 1 : 0;
    const is_default = document.getElementById('provDef_' + key)?.checked ? 1 : 0;
    const daily_budget_usd = Number(document.getElementById('provBud_' + key)?.value || 5);
    const out = await aiPost({ action: 'save_provider', provider_key: key, model_id, api_key, is_enabled, is_default, daily_budget_usd });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Saved', out.ok ? 'success' : 'error');
    if (out.ok) await aiLoadOverview();
}

async function aiTestProvider(key) {
    const btn = document.getElementById('btnTestProv_' + key);
    const typedKey = (document.getElementById('provKey_' + key)?.value || '').trim();
    if (btn) { btn.disabled = true; btn.textContent = 'Testing...'; }
    try {
        if (typedKey) {
            const saved = await aiPost({
                action: 'save_provider',
                provider_key: key,
                model_id: (document.getElementById('provModel_' + key)?.value || '').trim(),
                api_key: typedKey,
                is_enabled: document.getElementById('provEn_' + key)?.checked ? 1 : 1,
                is_default: document.getElementById('provDef_' + key)?.checked ? 1 : 0,
                daily_budget_usd: Number(document.getElementById('provBud_' + key)?.value || 5)
            });
            if (!saved.ok) {
                if (typeof window.showToast === 'function') window.showToast(saved.json.message || 'Save failed before test', 'error');
                return;
            }
        }
        const out = await aiPost({ action: 'test_provider', provider_key: key });
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
        await aiLoadOverview();
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Test'; }
    }
}

async function aiToggleKillSwitch() {
    const out = await aiPost({ action: 'toggle_kill_switch', active: !aiKillState });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Updated');
    await aiLoadOverview();
}

async function aiSaveKb() {
    const title = document.getElementById('kbTitle').value.trim();
    const doc_key = document.getElementById('kbKey').value.trim();
    const role_scope = document.getElementById('kbScope').value;
    const content = document.getElementById('kbContent').value.trim();
    const out = await aiPost({ action: 'save_knowledge', title, doc_key, role_scope, content });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
    if (out.ok) {
        document.getElementById('kbTitle').value = '';
        document.getElementById('kbKey').value = '';
        document.getElementById('kbContent').value = '';
        await aiLoadOverview();
    }
}

async function aiDelKb(id) {
    const out = await aiPost({ action: 'delete_knowledge', id });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Done', out.ok ? 'success' : 'error');
    if (out.ok) await aiLoadOverview();
}

document.addEventListener('DOMContentLoaded', aiLoadOverview);
</script>
</body>
</html>
