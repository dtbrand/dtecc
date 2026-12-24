<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/whatsapp/inbox.php — Official WhatsApp Team Inbox, Consent & AI Lock Console
 * DT Brand's & Jai Hanuman Tex (U8 / WA-02..WA-09)
 */
$page_title = "WhatsApp Team Inbox";
$active_nav = "whatsapp";
$current_subnav = "inbox";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WhatsApp Team Inbox — DT Brand's &amp; Jai Hanuman Tex</title>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <link rel="stylesheet" href="/admin/whatsapp/whatsapp.css?v=<?= @filemtime(__DIR__ . '/whatsapp.css') ?: '3.2.1' ?>">
    <style>
        .wa-inbox-shell { display: grid; grid-template-columns: minmax(280px, 340px) 1fr; gap: 14px; align-items: stretch; }
        .wa-inbox-panel { background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; min-height: 540px; }
        .wa-thread-item { padding: 11px 13px; border-bottom: 1px solid #F1F5F9; cursor: pointer; transition: background 0.15s; text-align: left; width: 100%; background: #fff; border-left: 3px solid transparent; border-top: none; border-right: none; }
        .wa-thread-item:hover { background: #FAF5E8; }
        .wa-thread-item.active { background: #FAF5E8; border-left-color: #8A681F; }
        .wa-msg-stream { flex: 1; padding: 14px; background: #EFEAE2; overflow-y: auto; max-height: 410px; display: flex; flex-direction: column; gap: 10px; }
        .wa-bubble { max-width: 80%; padding: 9px 12px; border-radius: 10px; font-size: 12.5px; line-height: 1.45; box-shadow: 0 1px 2px rgba(0,0,0,0.08); word-break: break-word; }
        .wa-bubble.inbound { align-self: flex-start; background: #FFFFFF; border: 1px solid #E2E8F0; color: #111827; }
        .wa-bubble.outbound { align-self: flex-end; background: #DCF8C6; border: 1px solid #B7E49C; color: #111827; }
        .wa-bubble-meta { font-size: 10.5px; color: #64748B; margin-top: 4px; display: flex; justify-content: space-between; gap: 10px; }
        @media (max-width: 900px) { .wa-inbox-shell { grid-template-columns: 1fr; } .wa-inbox-panel { min-height: 360px; } }
    </style>
</head>
<body class="wa-suite">
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">

            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0;">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.3"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                        <span>WhatsApp Team Inbox &amp; Consent</span>
                        <span class="adm-badge gold" id="inboxMetaStateBadge" style="font-size:0.7rem;">Loading...</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">Multi-agent conversation inbox with AI bot ownership lock, STOP opt-out enforcement, and verified delivery ticks.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="wa-btn-gold" onclick="waInboxOpenStartModal()">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                        <span>Start Conversation</span>
                    </button>
                    <button type="button" class="wa-btn-pale" onclick="waInboxLoadList()">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            <div class="wa-subnav-tabs">
                <a href="/admin/whatsapp/" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Concierge Hub</a>
                <a href="/admin/whatsapp/inbox.php" class="wa-btn-emerald" style="padding:6px 12px; font-size:12px;">Team Inbox</a>
                <a href="/admin/whatsapp/broadcast.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Broadcast Studio</a>
                <a href="/admin/whatsapp/leads.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Lead Pipeline</a>
                <a href="/admin/whatsapp/templates.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Message Templates &amp; HSM</a>
                <a href="/admin/whatsapp/templates.php?tab=gateway" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Cloud API Gateway</a>
            </div>

            <div class="wa-inbox-shell" style="margin-top:14px;">
                <!-- Conversation List -->
                <div class="wa-inbox-panel">
                    <div style="padding:10px 12px; border-bottom:1px solid #E2E8F0; background:#F8FAFC; display:flex; flex-direction:column; gap:8px;">
                        <input type="search" id="waInboxSearch" class="wa-input" placeholder="Search phone, contact or preview..." oninput="waInboxLoadList()" style="width:100%; height:34px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12.5px; box-sizing:border-box;">
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" class="wa-btn-pale wa-filter-btn active" data-status="all" onclick="waInboxSetFilter('all', this)" style="padding:4px 9px; font-size:11px;">All <span id="cntAll">(0)</span></button>
                            <button type="button" class="wa-btn-pale wa-filter-btn" data-status="open" onclick="waInboxSetFilter('open', this)" style="padding:4px 9px; font-size:11px;">Open <span id="cntOpen">(0)</span></button>
                            <button type="button" class="wa-btn-pale wa-filter-btn" data-status="unread" onclick="waInboxSetFilter('unread', this)" style="padding:4px 9px; font-size:11px;">Unread <span id="cntUnread">(0)</span></button>
                            <button type="button" class="wa-btn-pale wa-filter-btn" data-status="closed" onclick="waInboxSetFilter('closed', this)" style="padding:4px 9px; font-size:11px;">Closed</button>
                        </div>
                    </div>
                    <div id="waInboxListBody" style="overflow-y:auto; flex:1;">
                        <div style="padding:24px; text-align:center; color:#64748B; font-size:12.5px;">Loading conversations...</div>
                    </div>
                </div>

                <!-- Active Conversation Thread -->
                <div class="wa-inbox-panel" id="waThreadPanel">
                    <div id="waThreadHeader" style="padding:12px 14px; border-bottom:1px solid #E2E8F0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div>
                            <strong id="waActiveTitle" style="font-size:14px; color:#111827;">Select a conversation</strong>
                            <div id="waActiveSub" style="font-size:11.5px; color:#64748B;">Inbound Meta messages, AI bot handoffs, and opt-out controls appear here.</div>
                        </div>
                        <div id="waThreadControls" style="display:none; gap:6px; flex-wrap:wrap; align-items:center;">
                            <button type="button" class="wa-btn-pale" id="btnClaimHuman" onclick="waInboxClaimHuman()" style="padding:5px 10px; font-size:11px;">Claim (Lock Bot)</button>
                            <button type="button" class="wa-btn-pale" id="btnToggleOptIn" onclick="waInboxToggleOpt()" style="padding:5px 10px; font-size:11px;">Opt Status</button>
                            <button type="button" class="wa-btn-pale" id="btnCloseThread" onclick="waInboxToggleClosed()" style="padding:5px 10px; font-size:11px;">Close</button>
                        </div>
                    </div>

                    <div id="waMsgStream" class="wa-msg-stream">
                        <div style="margin:auto; text-align:center; color:#64748B; max-width:340px; font-size:12.5px;">
                            Choose any thread on the left or click <strong>Start Conversation</strong> to initiate a compliant WhatsApp conversation.
                        </div>
                    </div>

                    <div id="waReplyBox" style="padding:12px 14px; border-top:1px solid #E2E8F0; background:#fff; display:none; flex-direction:column; gap:8px;">
                        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:space-between;">
                            <button type="button" class="wa-btn-pale" onclick="waInboxAiDraft()" style="padding:5px 10px; font-size:11.5px;">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                <span>AI Draft Reply (Grounded)</span>
                            </button>
                            <a id="waManualDeepLink" href="#" target="_blank" rel="noopener" class="wa-btn-pale" style="padding:5px 10px; font-size:11.5px; text-decoration:none;">Open wa.me Link</a>
                        </div>
                        <textarea id="waReplyText" class="wa-textarea" rows="3" placeholder="Type reply message..." style="width:100%; border:1.5px solid #CBD5E1; border-radius:8px; padding:8px 10px; font-size:12.5px; box-sizing:border-box; resize:vertical;"></textarea>
                        <div style="display:flex; gap:8px; justify-content:space-between; align-items:center; flex-wrap:wrap;">
                            <input type="text" id="waInternalNotes" class="wa-input" placeholder="Staff notes..." style="flex:1; min-width:180px; height:34px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12px;">
                            <button type="button" class="wa-btn-pale" onclick="waInboxSaveNotes()" style="padding:6px 12px; font-size:11.5px;">Save Notes</button>
                            <button type="button" class="wa-btn-emerald" id="waSendReplyBtn" onclick="waInboxSendReply()" style="padding:7px 14px; font-size:12px;">Send Reply</button>
                        </div>
                    </div>
                </div>
            </div>

        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<!-- Start Conversation Modal -->
<div id="waStartConvModal" style="display:none; position:fixed; inset:0; background:rgba(17,24,39,0.55); z-index:9999; align-items:center; justify-content:center; padding:16px;">
    <div style="background:#fff; border-radius:14px; max-width:420px; width:100%; padding:18px 20px; border:1.5px solid #D4AF37;">
        <h3 style="margin:0 0 10px; font-size:15px; font-weight:800; color:#111827;">Start WhatsApp Inbox Thread</h3>
        <div style="display:flex; flex-direction:column; gap:10px;">
            <input type="text" id="waNewPhone" class="wa-input" placeholder="10-digit or 91-prefixed WhatsApp phone *" style="height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px;">
            <input type="text" id="waNewName" class="wa-input" placeholder="Contact or Firm Name" style="height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px;">
            <select id="waNewOpt" class="wa-select" style="height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px;">
                <option value="opted_in">Opted In (Consent Confirmed)</option>
                <option value="unknown">Consent Unknown</option>
            </select>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
            <button type="button" class="wa-btn-pale" onclick="document.getElementById('waStartConvModal').style.display='none'">Cancel</button>
            <button type="button" class="wa-btn-gold" onclick="waInboxCreateThread()">Open Thread</button>
        </div>
    </div>
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.2.1' ?>"></script>
<script>
let waInboxFilter = 'all';
let waActiveConv = null;

function waEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

async function waApiCall(payload) {
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const f = window.dtAdminFetch || fetch;
    const res = await f('/api/whatsapp.php', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
}

function waInboxSetFilter(status, btn) {
    waInboxFilter = status;
    document.querySelectorAll('.wa-filter-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    waInboxLoadList();
}

async function waInboxLoadList() {
    const q = (document.getElementById('waInboxSearch')?.value || '').trim();
    const res = await fetch('/api/whatsapp.php?action=inbox_list&status=' + encodeURIComponent(waInboxFilter) + '&q=' + encodeURIComponent(q), { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    const body = document.getElementById('waInboxListBody');
    const badge = document.getElementById('inboxMetaStateBadge');
    if (badge) {
        badge.textContent = data.meta_configured ? 'Meta Cloud Connected' : 'Manual wa.me Outbox';
    }
    if (!res.ok || !data.success) {
        body.innerHTML = `<div style="padding:22px; text-align:center; color:#DC2626; font-size:12.5px;">${waEsc(data.message || 'Inbox unavailable')}</div>`;
        return;
    }
    const c = data.counts || {};
    document.getElementById('cntAll').textContent = `(${c.total || 0})`;
    document.getElementById('cntOpen').textContent = `(${c.open || 0})`;
    document.getElementById('cntUnread').textContent = `(${c.unread || 0})`;

    const rows = data.conversations || [];
    if (!rows.length) {
        body.innerHTML = '<div style="padding:26px; text-align:center; color:#64748B; font-size:12.5px;">No conversations recorded yet.</div>';
        return;
    }
    body.innerHTML = rows.map(r => `
        <button type="button" class="wa-thread-item ${waActiveConv && Number(waActiveConv.id) === Number(r.id) ? 'active' : ''}" onclick="waInboxOpenThread(${Number(r.id)})">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <strong style="font-size:13px; color:#111827;">${waEsc(r.contact_name || 'Contact')}</strong>
                ${Number(r.unread_count) > 0 ? `<span class="adm-badge gold" style="font-size:10px;">${Number(r.unread_count)}</span>` : ''}
            </div>
            <div style="font-size:11px; color:#64748B; margin-top:2px;">+${waEsc(r.phone)} &bull; ${waEsc(r.channel_role)} &bull; ${waEsc(r.opt_in_status)}</div>
            <div style="font-size:11.5px; color:#334155; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${waEsc(r.last_message_preview || 'No messages yet')}</div>
        </button>
    `).join('');
}

async function waInboxOpenThread(id) {
    const res = await fetch('/api/whatsapp.php?action=inbox_thread&conversation_id=' + Number(id), { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
        if (typeof window.showToast === 'function') window.showToast(data.message || 'Could not load thread', 'error');
        return;
    }
    waActiveConv = data.conversation;
    document.getElementById('waThreadControls').style.display = 'flex';
    document.getElementById('waReplyBox').style.display = 'flex';
    document.getElementById('waActiveTitle').textContent = `${waActiveConv.contact_name} (+${waActiveConv.phone})`;
    document.getElementById('waActiveSub').textContent = `Role: ${waActiveConv.channel_role} | Status: ${waActiveConv.status} | Consent: ${waActiveConv.opt_in_status} | Orders: ${data.customer_orders_count || 0}`;
    document.getElementById('btnClaimHuman').textContent = Number(waActiveConv.bot_enabled) ? 'Claim & Lock Bot' : 'Release to AI Bot';
    document.getElementById('btnToggleOptIn').textContent = waActiveConv.opt_in_status === 'opted_out' ? 'Mark Opted In' : 'Mark Opted Out';
    document.getElementById('btnCloseThread').textContent = waActiveConv.status === 'closed' ? 'Reopen' : 'Close';
    document.getElementById('waInternalNotes').value = waActiveConv.notes || '';
    document.getElementById('waManualDeepLink').href = data.wa_me_link || '#';

    const msgs = data.messages || [];
    const stream = document.getElementById('waMsgStream');
    stream.innerHTML = msgs.length ? msgs.map(m => {
        const dst = String(m.delivery_status || '').toLowerCase();
        const tick = dst === 'read' ? '✓✓ Read' : dst === 'delivered' ? '✓✓ Delivered' : dst === 'sent' ? '✓ Sent' : dst === 'failed' ? '✗ Failed' : dst;
        const errHtml = m.error_message ? `<div style="color:#DC2626; font-size:11px; margin-top:4px; font-weight:600;">${waEsc(m.error_message)}</div>` : '';
        return `
        <div class="wa-bubble ${m.direction === 'inbound' ? 'inbound' : 'outbound'}">
            <div>${waEsc(m.body)}</div>
            ${errHtml}
            <div class="wa-bubble-meta">
                <span>${waEsc(m.sender_type)}${Number(m.is_ai_generated) ? ' (AI)' : ''}</span>
                <span style="${dst === 'read' ? 'color:#2563EB;font-weight:700;' : dst === 'failed' ? 'color:#DC2626;font-weight:700;' : ''}">${waEsc(tick)} &bull; ${waEsc((m.created_at || '').slice(11, 16))}</span>
            </div>
        </div>`;
    }).join('') : '<div style="margin:auto; color:#64748B; font-size:12.5px;">No messages in this thread yet.</div>';
    stream.scrollTop = stream.scrollHeight;
    waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, mark_read: true }).then(() => waInboxLoadList());
}

async function waInboxSendReply() {
    if (!waActiveConv) return;
    const box = document.getElementById('waReplyText');
    const msg = (box.value || '').trim();
    if (!msg) return;
    const out = await waApiCall({ action: 'inbox_reply', conversation_id: waActiveConv.id, message: msg });
    if (!out.ok || !out.json.success) {
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Send failed', 'error');
        return;
    }
    box.value = '';
    if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Reply saved');
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxAiDraft() {
    if (!waActiveConv) return;
    const out = await waApiCall({ action: 'inbox_ai_suggest', conversation_id: waActiveConv.id });
    if (out.ok && out.json.success) {
        document.getElementById('waReplyText').value = out.json.draft_reply || '';
        if (typeof window.showToast === 'function') {
            const src = out.json.llm_used && out.json.provider ? ` via ${out.json.provider}` : '';
            window.showToast(`Grounded AI draft populated${src} for review.`);
        }
    } else if (typeof window.showToast === 'function') {
        window.showToast((out.json && out.json.message) || 'Could not generate draft.', 'error');
    }
}

async function waInboxClaimHuman() {
    if (!waActiveConv) return;
    const claim = Number(waActiveConv.bot_enabled) === 1;
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, claim_human: claim, release_to_bot: !claim });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxToggleOpt() {
    if (!waActiveConv) return;
    const next = waActiveConv.opt_in_status === 'opted_out' ? 'opted_in' : 'opted_out';
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, opt_in_status: next });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxToggleClosed() {
    if (!waActiveConv) return;
    const next = waActiveConv.status === 'closed' ? 'open' : 'closed';
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, status: next });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxSaveNotes() {
    if (!waActiveConv) return;
    const notes = document.getElementById('waInternalNotes').value || '';
    const out = await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, notes });
    if (out.ok && out.json.success && typeof window.showToast === 'function') window.showToast('Notes saved.');
}

function waInboxOpenStartModal() {
    document.getElementById('waStartConvModal').style.display = 'flex';
}

async function waInboxCreateThread() {
    const phone = document.getElementById('waNewPhone').value.trim();
    const contact_name = document.getElementById('waNewName').value.trim();
    const opt_in_status = document.getElementById('waNewOpt').value;
    const out = await waApiCall({ action: 'inbox_start', phone, contact_name, opt_in_status });
    if (!out.ok || !out.json.success) {
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Invalid phone', 'error');
        return;
    }
    document.getElementById('waStartConvModal').style.display = 'none';
    await waInboxLoadList();
    if (out.json.conversation?.id) await waInboxOpenThread(out.json.conversation.id);
}

document.addEventListener('DOMContentLoaded', async function() {
    await waInboxLoadList();
    try {
        const sp = new URLSearchParams(window.location.search);
        const ph = (sp.get('phone') || '').replace(/\D+/g, '');
        if (ph.length >= 10) {
            const norm = ph.length === 10 ? '91' + ph : ph;
            const out = await waApiCall({ action: 'inbox_start', phone: norm, opt_in_status: 'opted_in' });
            if (out.ok && out.json && out.json.conversation && out.json.conversation.id) {
                await waInboxLoadList();
                await waInboxOpenThread(out.json.conversation.id);
            }
        }
    } catch (_) {}
    setInterval(function() {
        if (document.visibilityState !== 'visible') return;
        waInboxLoadList();
        if (waActiveConv && waActiveConv.id) waInboxOpenThread(waActiveConv.id);
    }, 15000);
});

document.addEventListener('DOMContentLoaded', waInboxLoadList);
</script>
</body>
</html>
