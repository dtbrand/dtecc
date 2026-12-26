<?php
/* DT admin access guard */ $__dtg = __DIR__ . '/../includes/adminguard.php'; if (!is_file($__dtg)) $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/customers/support.php — Support Tickets & AI Handoff Desk
 * DT Brand's & Jai Hanuman Tex (ENT-07)
 */
$page_title = "Support Tickets Desk";
$active_nav = "customers";
$current_subnav = "support";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Support Tickets Desk — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.2.1' ?>">
    <style>
        .sup-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 16px; }
        .sup-kpi-card { background: #FFFFFF; border: 1px solid #EAE5D9; border-radius: 12px; padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 2px 8px rgba(0,0,0,0.03); }
        .sup-kpi-val { font-size: 1.55rem; font-weight: 800; color: #111827; line-height: 1.1; }
        .sup-kpi-label { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748B; margin-top: 4px; }
        .sup-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 14px; }
        .sup-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .sup-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.58); display: none; align-items: center; justify-content: center; z-index: 1200; padding: 16px; }
        .sup-modal-backdrop.open { display: flex; }
        .sup-modal { width: 96%; max-width: 600px; max-height: 92vh; overflow-y: auto; background: #FFFDF9; border: 1.5px solid #D4AF37; border-radius: 16px; padding: 20px; box-shadow: 0 24px 60px rgba(0,0,0,0.26); }
        .sup-live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: #F0FDF4; border: 1px solid #86EFAC; color: #166534; font-size: 11px; font-weight: 700; }
        .sup-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #16A34A; box-shadow: 0 0 0 3px rgba(22,163,74,0.2); }
        .sup-thread-box { background: #FAF6ED; border: 1px solid #E8DCC0; border-radius: 12px; padding: 12px; max-height: 290px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
        .sup-msg { padding: 8px 11px; border-radius: 11px; max-width: 90%; font-size: 12.5px; line-height: 1.45; word-break: break-word; }
        .sup-msg.is-cust { align-self: flex-start; background: #FFFFFF; border: 1px solid #E2D5B7; color: #1F2937; }
        .sup-msg.is-adm { align-self: flex-end; background: #F0FDF4; border: 1px solid #86EFAC; color: #14532D; }
        .sup-msg.is-int { align-self: flex-end; background: #FEF9C3; border: 1px dashed #CA8A04; color: #713F12; }
        .sup-msg-head { display: flex; justify-content: space-between; gap: 10px; font-size: 10.5px; font-weight: 700; opacity: 0.78; margin-bottom: 3px; }
        .sup-new-reply-tag { display: inline-flex; align-items: center; gap: 4px; margin-top: 4px; padding: 2px 7px; border-radius: 999px; background: #DBEAFE; color: #1E40AF; border: 1px solid #93C5FD; font-size: 10px; font-weight: 800; }
        @media (max-width: 820px) {
            .sup-filters { width: 100%; }
            .sup-filters select, .sup-filters input { flex: 1; min-width: 130px; }
            .adm-table-responsive table { min-width: 0 !important; display: block; }
            .adm-table-responsive thead { display: none; }
            .adm-table-responsive tbody { display: flex; flex-direction: column; gap: 10px; }
            .adm-table-responsive tr { display: block; background: #FFFDF9; border: 1px solid #E8DCC0; border-radius: 12px; padding: 12px; }
            .adm-table-responsive td { display: block; border: none !important; padding: 4px 0 !important; max-width: none !important; text-align: left !important; }
        }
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
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                        <span>Support Tickets Desk</span>
                        <span class="adm-badge gold" id="supTotalBadge">0 Tickets</span>
                        <span class="sup-live-pill"><span class="sup-live-dot"></span>Live 15s</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0; color:#64748B; font-size:0.82rem;">Central inbox for Wholesale, Reseller, Retailer, and Storefront AI Assistant escalations.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <a href="/admin/customers/index.php" class="dt-btn dt-btn-pale" style="text-decoration:none;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                        <span>All Customers</span>
                    </a>
                    <button type="button" class="dt-btn dt-btn-gold" onclick="supLoadTickets()">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        <span>Refresh Queue</span>
                    </button>
                </div>
            </div>

            <!-- Live KPI Ribbon -->
            <div class="sup-kpi-grid">
                <div class="sup-kpi-card">
                    <div>
                        <div class="sup-kpi-val" id="supKpiTotal">0</div>
                        <div class="sup-kpi-label">Total Tickets</div>
                    </div>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                </div>
                <div class="sup-kpi-card">
                    <div>
                        <div class="sup-kpi-val" id="supKpiOpen" style="color:#B45309;">0</div>
                        <div class="sup-kpi-label">Open / In Progress</div>
                    </div>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                </div>
                <div class="sup-kpi-card">
                    <div>
                        <div class="sup-kpi-val" id="supKpiResolved" style="color:#15803D;">0</div>
                        <div class="sup-kpi-label">Resolved &amp; Closed</div>
                    </div>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                </div>
                <div class="sup-kpi-card">
                    <div>
                        <div class="sup-kpi-val" id="supKpiAi" style="color:#1D4ED8;">0</div>
                        <div class="sup-kpi-label">Storefront / AI Handoffs</div>
                    </div>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                </div>
            </div>

            <!-- Filter Bar & Queue Table -->
            <div class="adm-card" style="padding:16px;">
                <div class="sup-toolbar">
                    <div class="sup-filters">
                        <select id="supStatusFilter" class="adm-form-select" style="height:36px;" onchange="supLoadTickets()">
                            <option value="all">All Statuses</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Awaiting Customer">Awaiting Customer</option>
                            <option value="Resolved">Resolved</option>
                            <option value="Closed">Closed</option>
                        </select>
                        <select id="supChannelFilter" class="adm-form-select" style="height:36px;" onchange="supLoadTickets()">
                            <option value="all">All Channels</option>
                            <option value="wholesale">Wholesale B2B</option>
                            <option value="reseller">Reseller Partner</option>
                            <option value="retailer">Retailer Trade</option>
                            <option value="storefront">Storefront Help</option>
                        </select>
                    </div>
                    <div style="display:flex; gap:8px; flex:1; max-width:360px;">
                        <input type="text" id="supSearchInput" class="adm-form-input" placeholder="Search ticket #, order, phone, message..." style="flex:1; height:36px;" onkeydown="if(event.key==='Enter') supLoadTickets()">
                        <button type="button" class="dt-btn dt-btn-gold" onclick="supLoadTickets()">Search</button>
                    </div>
                </div>

                <div class="adm-table-responsive" style="overflow-x:auto;">
                    <table class="adm-table" style="width:100%; min-width:860px; border-collapse:collapse;">
                        <thead>
                            <tr>
                                <th>Ticket #</th>
                                <th>Customer / Partner</th>
                                <th>Channel</th>
                                <th>Order &amp; Category</th>
                                <th>Customer Message</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody id="supTableBody">
                            <tr><td colspan="7" style="text-align:center; padding:24px; color:#64748B;">Loading support queue...</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<!-- Ticket Reply Modal -->
<div class="sup-modal-backdrop" id="supReplyModal" role="dialog" aria-modal="true" aria-labelledby="supModalTitle">
    <div class="sup-modal">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h3 id="supModalTitle" style="margin:0; font-size:1.05rem; color:#111827;">Reply to Support Ticket</h3>
            <button type="button" class="dt-btn dt-btn-pale" style="height:30px; padding:0 10px;" onclick="supCloseModal()">Close</button>
        </div>
        <div id="supModalMeta" style="background:#FAF5E8; border:1px solid #D4AF37; border-radius:10px; padding:10px 12px; font-size:12.5px; color:#1F2937; margin-bottom:10px;"></div>
        <div style="font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:0.04em; color:#64748B; margin-bottom:6px;">Conversation Thread</div>
        <div class="sup-thread-box" id="supModalThread"><div style="text-align:center;color:#64748B;font-size:12px;padding:12px;">Loading thread...</div></div>
        <input type="hidden" id="supEditId" value="">
        <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Status</label>
        <select id="supEditStatus" class="adm-form-select" style="width:100%; height:36px; margin-bottom:10px;">
            <option value="In Progress">In Progress</option>
            <option value="Awaiting Customer">Awaiting Customer</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
        </select>
        <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">Admin Resolution Reply / Internal Note</label>
        <textarea id="supEditReply" class="adm-form-input" rows="4" style="width:100%; margin-bottom:10px;" placeholder="Enter verified response for the buyer or B2B partner..."></textarea>
        <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; color:#475569; margin-bottom:12px; cursor:pointer;">
            <input type="checkbox" id="supEditInternal">
            <span>Internal staff note only (do not expose to customer reply field)</span>
        </label>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="dt-btn dt-btn-pale" onclick="supCloseModal()">Cancel</button>
            <button type="button" class="dt-btn dt-btn-gold" onclick="supSaveReply()">Save Reply &amp; Update</button>
        </div>
    </div>
</div>

<script>
let supTicketsCache = [];

function supEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function supToast(msg, kind) {
    if (typeof window.showToast === 'function') window.showToast(msg, kind || 'success');
}

function supStatusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'resolved' || s === 'closed') return 'success';
    if (s === 'awaiting customer') return 'info';
    return 'warning';
}

async function supLoadTickets() {
    const status = document.getElementById('supStatusFilter').value;
    const channel = document.getElementById('supChannelFilter').value;
    const q = document.getElementById('supSearchInput').value.trim();
    const qs = new URLSearchParams({ action: 'list', status, channel, q });
    const res = await fetch('/api/support.php?' + qs.toString(), { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
        document.getElementById('supTableBody').innerHTML =
            '<tr><td colspan="7" style="text-align:center; padding:24px; color:#DC2626;">' + supEsc(data.message || 'Unable to load tickets.') + '</td></tr>';
        return;
    }

    supTicketsCache = Array.isArray(data.tickets) ? data.tickets : [];
    const kpis = data.kpis || {};
    document.getElementById('supKpiTotal').textContent = String(kpis.total || 0);
    document.getElementById('supKpiOpen').textContent = String(kpis.open_count || 0);
    document.getElementById('supKpiResolved').textContent = String(kpis.resolved_count || 0);
    document.getElementById('supKpiAi').textContent = String(kpis.ai_handoff_count || 0);
    document.getElementById('supTotalBadge').textContent = (kpis.total || 0) + ' Tickets';

    const tbody = document.getElementById('supTableBody');
    if (supTicketsCache.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:28px; color:#64748B;">No support tickets match the selected filters.</td></tr>';
        return;
    }

    tbody.innerHTML = supTicketsCache.map((t) => {
        const cleanPhone = String(t.customer_phone || '').replace(/\D+/g, '');
        const waPhone = cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone;
        const waText = encodeURIComponent('Hello ' + (t.customer_name || '') + ', update on Support Ticket #' + (t.ticket_code || '') + ': ');
        const waBtn = waPhone
            ? `<a class="dt-btn dt-btn-emerald" style="height:28px; font-size:11px; padding:0 9px; text-decoration:none;" target="_blank" rel="noopener" href="https://wa.me/${supEsc(waPhone)}?text=${waText}">WhatsApp</a>`
            : '';
        const custLink = Number(t.customer_id) > 0
            ? `<a href="/admin/customers/view.php?id=${Number(t.customer_id)}" style="font-weight:700; color:#8A681F; text-decoration:none;">${supEsc(t.customer_name || 'Buyer #' + t.customer_id)}</a>`
            : `<strong>${supEsc(t.customer_name || 'Guest Buyer')}</strong>`;

        return `
            <tr>
                <td>
                    <strong>${supEsc(t.ticket_code)}</strong>
                    <div style="font-size:11px; color:#64748B;">${supEsc(String(t.created_at || '').slice(0, 16))}</div>
                </td>
                <td>
                    ${custLink}
                    <div style="font-size:11.5px; color:#475569;">${supEsc(t.customer_phone || t.customer_email || '-')}</div>
                </td>
                <td><span class="adm-badge gold">${supEsc(t.channel || 'wholesale')}</span></td>
                <td>
                    <div style="font-weight:700; font-size:12px;">${supEsc(t.category || 'General Query')}</div>
                    <div style="font-size:11px; color:#64748B;">Order: ${supEsc(t.order_number || 'General')}</div>
                </td>
                <td style="max-width:300px;">
                    <div style="font-size:12.5px; color:#1F2937;">${supEsc(t.message)}</div>
                    ${Number(t.message_count || 0) > 1 ? `<div class="sup-new-reply-tag">${supEsc(String(t.last_sender_role || '').toLowerCase() === 'customer' ? 'New Partner Reply' : 'Thread')} • ${Number(t.message_count)} msgs</div>` : ''}
                    ${t.admin_reply ? `<div style="margin-top:4px; padding:4px 8px; background:#F0FDF4; border-left:2px solid #15803D; font-size:11.5px; color:#166534;">Latest Reply: ${supEsc(t.admin_reply)}</div>` : ''}
                </td>
                <td><span class="adm-badge ${supStatusBadgeClass(t.status)}">${supEsc(t.status || 'In Progress')}</span></td>
                <td>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="dt-btn dt-btn-gold" style="height:28px; font-size:11px; padding:0 10px;" onclick="supOpenReply(${Number(t.id)})">Reply</button>
                        ${waBtn}
                        <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11px; padding:0 9px;" onclick="supArchiveTicket(${Number(t.id)})">Archive</button>
                        <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11px; padding:0 9px;" onclick="supDeleteTicket(${Number(t.id)})">Remove</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function supLoadThread(id) {
    const host = document.getElementById('supModalThread');
    if (!host) return;
    host.innerHTML = '<div style="text-align:center;color:#64748B;font-size:12px;padding:12px;">Loading conversation...</div>';
    try {
        const res = await fetch('/api/support.php?action=detail&id=' + encodeURIComponent(id), { credentials: 'same-origin' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            host.innerHTML = '<div style="text-align:center;color:#DC2626;font-size:12px;padding:10px;">Unable to load thread.</div>';
            return;
        }
        if (data.ticket && data.ticket.version) {
            document.getElementById('supReplyModal').dataset.expectedVersion = String(data.ticket.version);
        }
        const msgs = Array.isArray(data.messages) ? data.messages : [];
        if (!msgs.length) {
            host.innerHTML = '<div style="text-align:center;color:#64748B;font-size:12px;padding:10px;">No messages yet.</div>';
            return;
        }
        host.innerHTML = msgs.map((m) => {
            const isInt = Boolean(Number(m.is_internal || 0));
            const isAdm = String(m.sender_role || '').toLowerCase() === 'admin';
            const cls = isInt ? 'is-int' : (isAdm ? 'is-adm' : 'is-cust');
            const who = isInt ? 'Internal Note' : (isAdm ? (m.sender_name || 'Support Admin') : (m.sender_name || 'Partner / Buyer'));
            const when = String(m.created_at || '').slice(0, 16);
            return `<div class="sup-msg ${cls}"><div class="sup-msg-head"><span>${supEsc(who)}</span><span>${supEsc(when)}</span></div><div>${supEsc(m.message || '')}</div></div>`;
        }).join('');
        host.scrollTop = host.scrollHeight;
    } catch {
        host.innerHTML = '<div style="text-align:center;color:#DC2626;font-size:12px;padding:10px;">Network error loading thread.</div>';
    }
}

function supOpenReply(id) {
    const t = supTicketsCache.find((row) => Number(row.id) === Number(id));
    if (!t) return;
    document.getElementById('supEditId').value = String(t.id);
    document.getElementById('supModalTitle').textContent = 'Ticket ' + (t.ticket_code || '#' + t.id);
    document.getElementById('supModalMeta').innerHTML =
        '<div><strong>Customer:</strong> ' + supEsc(t.customer_name) + ' (' + supEsc(t.channel) + ') &bull; <strong>Order:</strong> ' + supEsc(t.order_number || 'General') + '</div>' +
        '<div style="margin-top:3px;"><strong>Category:</strong> ' + supEsc(t.category || 'General Query') + '</div>';
    document.getElementById('supEditStatus').value = t.status || 'Awaiting Customer';
    document.getElementById('supEditReply').value = '';
    const intEl = document.getElementById('supEditInternal');
    if (intEl) intEl.checked = false;
    document.getElementById('supReplyModal').dataset.expectedVersion = String(t.version || 1);
    document.getElementById('supReplyModal').classList.add('open');
    supLoadThread(id);
}

function supCloseModal() {
    document.getElementById('supReplyModal').classList.remove('open');
}

async function supSaveReply() {
    const id = Number(document.getElementById('supEditId').value || 0);
    const status = document.getElementById('supEditStatus').value;
    const admin_reply = document.getElementById('supEditReply').value.trim();
    const is_internal = Boolean(document.getElementById('supEditInternal')?.checked);
    const expected_version = Number(document.getElementById('supReplyModal').dataset.expectedVersion || 0) || undefined;
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const res = await fetch('/api/support.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ action: 'reply', id, status, admin_reply, is_internal, expected_version, csrf_token: csrf }),
    });
    const data = await res.json().catch(() => ({}));
    supToast(data.message || 'Done', res.ok && data.success ? 'success' : 'error');
    if (res.ok && data.success) {
        supCloseModal();
        await supLoadTickets();
    }
}

async function supArchiveTicket(id) {
    if (!confirm('Archive this support ticket while keeping conversation history?')) return;
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const res = await fetch('/api/support.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ action: 'archive', id, csrf_token: csrf }),
    });
    const data = await res.json().catch(() => ({}));
    supToast(data.message || 'Archived', res.ok && data.success ? 'success' : 'error');
    if (res.ok && data.success) {
        await supLoadTickets();
    }
}

async function supDeleteTicket(id) {
    if (!confirm('Archive & remove this support ticket from active queue?')) return;
    const csrf = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const res = await fetch('/api/support.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ action: 'delete', id, csrf_token: csrf }),
    });
    const data = await res.json().catch(() => ({}));
    supToast(data.message || 'Deleted', res.ok && data.success ? 'success' : 'error');
    if (res.ok && data.success) {
        await supLoadTickets();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    supLoadTickets();
    setInterval(() => {
        const modal = document.getElementById('supReplyModal');
        if (document.visibilityState === 'hidden' || (modal && modal.classList.contains('open'))) return;
        supLoadTickets();
    }, 15000);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') supLoadTickets();
    });
});
</script>
</body>
</html>
