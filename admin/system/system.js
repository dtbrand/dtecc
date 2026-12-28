/**
 * system.js — DT Brand's System Admin Suite JavaScript Controller
 * Section 36 — Enterprise System Governance
 */
'use strict';

/* ══════════════════════════════════════════
   TAB NAVIGATION
══════════════════════════════════════════ */
function sysTab(id) {
    document.querySelectorAll('.sys-tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.sys-tab-pane').forEach((p) => p.classList.remove('active'));
    const btn = document.querySelector(`.sys-tab-btn[data-tab="${id}"]`);
    const pane = document.getElementById('sys-pane-' + id);
    if (btn) btn.classList.add('active');
    if (pane) pane.classList.add('active');
    // Persist in sessionStorage so refresh keeps active tab
    try {
        sessionStorage.setItem('sysActiveTab', id);
    } catch {
        /* ignore sessionStorage unavailability */
    }
}

/* ══════════════════════════════════════════
   DANGER OPERATION — show re-auth modal
══════════════════════════════════════════ */
function sysDangerAction(action, label) {
    const modal = document.getElementById('sysDangerModal');
    if (!modal) {
        if (typeof window.showToast === 'function') window.showToast('Security modal not found.', 'error');
        else console.warn('Security modal not found.');
        return;
    }
    const act = document.getElementById('sysDangerAction');
    if (act) act.value = action;
    const lbl = document.getElementById('sysDangerLabel');
    if (lbl) lbl.textContent = label;
    const pwd = document.getElementById('sysDangerPwd');
    if (pwd) pwd.value = '';
    modal.style.display = 'flex';
    setTimeout(() => {
        if (pwd) pwd.focus();
    }, 80);
}
function sysCloseDangerModal() {
    const modal = document.getElementById('sysDangerModal');
    if (modal) modal.style.display = 'none';
}

/* ══════════════════════════════════════════
   TOAST NOTIFICATIONS
══════════════════════════════════════════ */
function sysToast(msg, type = 'success') {
    let wrap = document.getElementById('sysToastWrap');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'sysToastWrap';
        wrap.style.cssText =
            'position:fixed;bottom:24px;right:24px;z-index:99999;display:flex;flex-direction:column;gap:8px;max-width:360px;';
        document.body.appendChild(wrap);
    }
    const colors = {
        success: { bg: '#DCFCE7', bd: '#86EFAC', txt: '#15803D' },
        error: { bg: '#FEF2F2', bd: '#FECACA', txt: '#DC2626' },
        warn: { bg: '#FEF3C7', bd: '#FDE68A', txt: '#B45309' },
        info: { bg: '#EFF6FF', bd: '#BFDBFE', txt: '#1D4ED8' },
    };
    const c = colors[type] || colors.info;
    const t = document.createElement('div');
    t.style.cssText = `background:${c.bg};border:1px solid ${c.bd};color:${c.txt};padding:12px 16px;border-radius:10px;font-size:13px;font-weight:700;box-shadow:0 4px 16px rgba(0,0,0,0.1);display:flex;align-items:center;gap:8px;animation:sysSlideIn .25s ease;font-family:'Inter',sans-serif;`;
    t.innerHTML = `<span style="flex:1;">${msg}</span><button onclick="this.parentNode.remove()" style="background:none;border:none;cursor:pointer;color:inherit;font-size:16px;line-height:1;padding:0 2px;">&times;</button>`;
    wrap.appendChild(t);
    setTimeout(() => {
        t.style.opacity = '0';
        t.style.transition = 'opacity .3s';
        setTimeout(() => t.remove(), 350);
    }, 4200);
}
const style = document.createElement('style');
style.textContent =
    '@keyframes sysSlideIn { from { transform:translateX(30px); opacity:0; } to { transform:translateX(0); opacity:1; } }';
document.head.appendChild(style);

/* ══════════════════════════════════════════
   AJAX HELPER — POST JSON
══════════════════════════════════════════ */
async function sysPost(url, payload) {
    const liveCsrf =
        window.DT_ADMIN_CSRF_TOKEN ||
        window.DT_CSRF_TOKEN ||
        (document.querySelector('meta[name="csrf-token"]') &&
            document.querySelector('meta[name="csrf-token"]').content) ||
        (document.querySelector('input[name="_csrf"]') && document.querySelector('input[name="_csrf"]').value) ||
        '';
    const csrfToken = liveCsrf || (payload && (payload._csrf || payload.csrf_token)) || '';
    const bodyObj = payload && typeof payload === 'object' ? { ...payload } : {};
    if (csrfToken) bodyObj._csrf = csrfToken;
    const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(bodyObj),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
        throw new Error((data && data.message) || 'HTTP ' + res.status);
    }
    return data || { success: true };
}

/* ══════════════════════════════════════════
   SETTINGS — SAVE SECTION
══════════════════════════════════════════ */
async function sysSaveSettings(section) {
    const form = document.getElementById('sysForm-' + section);
    if (!form) return;
    const btn = form.querySelector('[data-save-btn]');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving…';
    }

    const payload = { section };
    new FormData(form).forEach((v, k) => {
        payload[k] = v;
    });
    // Collect unchecked checkboxes as '0'
    form.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        if (!cb.checked) payload[cb.name] = '0';
    });

    try {
        const data = await sysPost('/api/system.php', payload);
        sysToast(data.message || 'Settings saved.', data.success ? 'success' : 'error');
    } catch (e) {
        sysToast('Save failed: ' + e.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Save Changes';
        }
    }
}

/* ══════════════════════════════════════════
   FEATURE FLAG — TOGGLE
══════════════════════════════════════════ */
async function sysFlagToggle(key, enabled) {
    try {
        const data = await sysPost('/api/system.php', { action: 'feature_flag_toggle', key, enabled: enabled ? 1 : 0 });
        sysToast(data.message || 'Flag updated.', data.success ? 'success' : 'error');
        if (!data.success) {
            // Revert toggle
            const cb = document.getElementById('flag-' + key);
            if (cb) cb.checked = !enabled;
        }
    } catch (e) {
        sysToast('Toggle failed: ' + e.message, 'error');
    }
}

/* ══════════════════════════════════════════
   CRON — MANUAL RUN
══════════════════════════════════════════ */
async function sysCronRun(jobName) {
    try {
        sysToast('Triggering scheduled job: ' + jobName + '…', 'info');
        const data = await sysPost('/api/system.php', { action: 'cron_run', job: jobName });
        sysToast(data.message || 'Job queued.', data.success ? 'success' : 'error');
    } catch (e) {
        sysToast('Cron trigger failed: ' + e.message, 'error');
    }
}

/* ══════════════════════════════════════════
   CACHE PURGE — with loading state
══════════════════════════════════════════ */
async function sysPurgeCache(type, btnEl) {
    const btn = btnEl || (typeof event !== 'undefined' && event && event.currentTarget) || null;
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Purging…';
    }
    try {
        const data = await sysPost('/api/system.php', { action: 'cache_purge', type });
        sysToast(data.message || 'Cache purged.', data.success ? 'success' : 'error');
        if (data.success && document.getElementById('sysCacheGrid')) {
            sysRefreshCache();
        }
    } catch (e) {
        sysToast('Purge failed: ' + e.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Purge';
        }
    }
}

async function sysRefreshCache() {
    const grid = document.getElementById('sysCacheGrid');
    if (!grid) return;
    try {
        const res = await fetch('/api/system.php?action=cache', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!data || !data.success) return;
        if (Array.isArray(data.stats) && data.stats.length) {
            grid.innerHTML = data.stats
                .map((s) => {
                    const cls = sysNormalizeHealthStatus(s.status);
                    return `
                        <div class="sys-health-card ${cls}">
                            <div class="sys-health-icon ${cls}">
                                ${sysPillarIconSvg(cls === 'warn' ? 'audit' : 'edge', cls)}
                            </div>
                            <div class="sys-health-label">${sysEscapeHtml(s.label)}</div>
                            <div class="sys-health-value">${sysEscapeHtml(s.value)}</div>
                            <div class="sys-health-meta">${sysEscapeHtml(s.meta || '')}</div>
                        </div>
                    `;
                })
                .join('');
        }
        const polWrap = document.getElementById('sysCachePolicyGrid');
        if (polWrap && Array.isArray(data.policies)) {
            polWrap.innerHTML = data.policies
                .map(
                    ([k, v]) => `
                        <div style="padding:12px;background:#DCFCE7;border:1px solid #BBF7D0;border-radius:8px;">
                            <div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#15803D;margin-bottom:4px;">${sysEscapeHtml(k)}</div>
                            <div style="font-size:13px;font-weight:800;color:#111827;">${sysEscapeHtml(v)}</div>
                        </div>
                    `
                )
                .join('');
        }
    } catch {
        /* ignore transient cache telemetry errors */
    } finally {
        if (typeof window.dtMarkLiveReady === 'function') window.dtMarkLiveReady();
    }
}

/* ══════════════════════════════════════════
   LOG VIEWER — live tail
══════════════════════════════════════════ */
let sysLogInterval = null;
function sysStartLogTail(level) {
    const pre = document.getElementById('sysLogOutput');
    if (!pre) return;
    if (sysLogInterval) clearInterval(sysLogInterval);
    const load = () => {
        fetch('/api/system.php?action=logs_tail&level=' + encodeURIComponent(level) + '&limit=100')
            .then((r) => r.json())
            .then((d) => {
                if (d.success && Array.isArray(d.logs)) {
                    pre.innerHTML =
                        d.logs
                            .map((l) => {
                                const cls =
                                    l.level === 'error' || l.level === 'critical'
                                        ? 'log-error'
                                        : l.level === 'warning'
                                          ? 'log-warn'
                                          : l.level === 'info'
                                            ? 'log-info'
                                            : l.level === 'success'
                                              ? 'log-success'
                                              : '';
                                const line = `[${l.created_at}] [${l.level.toUpperCase().padEnd(8)}] [${l.channel}] ${l.message}`;
                                return cls ? `<span class="${cls}">${escHtml(line)}</span>` : escHtml(line);
                            })
                            .join('\n') || '(No logs)';
                    pre.scrollTop = pre.scrollHeight;
                }
            })
            .catch(() => {});
    };
    load();
    sysLogInterval = setInterval(load, 5000);
}
function sysStopLogTail() {
    if (sysLogInterval) {
        clearInterval(sysLogInterval);
        sysLogInterval = null;
    }
}
function escHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ══════════════════════════════════════════
   MAINTENANCE MODE
══════════════════════════════════════════ */
async function sysToggleMaintenance(enable) {
    const modal = document.getElementById('sysDangerModal');
    if (modal) {
        document.getElementById('sysDangerLabel').textContent =
            (enable ? 'Enable' : 'Disable') +
            ' site maintenance mode? Please enter your admin password to verify this change.';
        const pwd = document.getElementById('sysDangerPwd');
        if (pwd) pwd.value = '';
        modal.style.display = 'flex';
        setTimeout(() => {
            if (pwd) pwd.focus();
        }, 80);
        return;
    }
    try {
        sysToast('Updating maintenance mode…', 'info');
        const data = await sysPost('/api/system.php', { action: 'maintenance_toggle', enable: enable ? 1 : 0 });
        sysToast(data.message || 'Maintenance mode updated.', data.success ? 'success' : 'error');
        if (data.success) setTimeout(() => location.reload(), 1200);
    } catch (e) {
        sysToast('Operation failed: ' + e.message, 'error');
    }
}

/* ══════════════════════════════════════════
   BACKUP — TRIGGER
══════════════════════════════════════════ */
async function sysRunBackup() {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Running…';
    try {
        const data = await sysPost('/api/system.php', { action: 'backup_run' });
        sysToast(data.message || 'Backup initiated.', data.success ? 'success' : 'error');
    } catch (e) {
        sysToast('Backup failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Run Backup Now';
    }
}

/* ══════════════════════════════════════════
   HEALTH CHECK — POLL & LIVE HYDRATION
══════════════════════════════════════════ */
function sysEscapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sysNormalizeHealthStatus(status) {
    const s = String(status || 'unknown').toLowerCase();
    if (s === 'pass' || s === 'healthy' || s === 'ok') return 'pass';
    if (s === 'warn' || s === 'warning' || s === 'degraded') return 'warn';
    if (s === 'fail' || s === 'critical' || s === 'error') return 'fail';
    return 'unknown';
}

function sysPillarIconSvg(name, cls) {
    const stroke = cls === 'pass' ? '#15803D' : cls === 'warn' ? '#B45309' : cls === 'fail' ? '#DC2626' : '#64748B';
    const attrs = `width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"`;
    const map = {
        database: `<svg ${attrs}><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`,
        storage: `<svg ${attrs}><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
        email: `<svg ${attrs}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
        edge: `<svg ${attrs}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
        security: `<svg ${attrs}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
        catalog: `<svg ${attrs}><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
        media: `<svg ${attrs}><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        audit: `<svg ${attrs}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
    };
    return (
        map[String(name || '').toLowerCase()] ||
        `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>`
    );
}

function sysBannerIconSvg(overall) {
    if (overall === 'pass') {
        return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg>';
    }
    if (overall === 'warn') {
        return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    }
    return '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
}

function sysRenderHealthPillarCard(p) {
    const cls = sysNormalizeHealthStatus(p.status);
    const hasLat = typeof p.latency === 'number' && Number.isFinite(p.latency);
    const latency = hasLat ? Math.round(p.latency) : null;
    const latPct = latency === null ? 0 : Math.min(100, Math.max(4, Math.round((latency / 500) * 100)));
    const latColor = latency === null ? '#64748B' : latency < 100 ? '#15803D' : latency < 300 ? '#B45309' : '#DC2626';
    const bdColor = cls === 'pass' ? '#86EFAC' : cls === 'warn' ? '#FCD34D' : cls === 'fail' ? '#FCA5A5' : '#E2E8F0';
    const bgColor = cls === 'pass' ? '#F0FDF4' : cls === 'warn' ? '#FFFBEB' : cls === 'fail' ? '#FFF5F5' : '#F8FAFC';
    const rawName = String(p.name || 'service');
    const title = p.label ? String(p.label) : rawName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const desc = p.description ? String(p.description) : 'Live runtime health check';
    const noteHtml = p.note
        ? `<div style="margin-top:10px;padding:8px 10px;background:#FEF3C7;border:1px solid #FDE68A;border-radius:7px;font-size:11px;color:#92400E;font-weight:600;line-height:1.4;">${sysEscapeHtml(p.note)}${
              p.action_url
                  ? ` <a href="${sysEscapeHtml(p.action_url)}" style="color:#78350F;font-weight:800;text-decoration:underline;white-space:nowrap;">${sysEscapeHtml(p.action_label || 'Configure')} →</a>`
                  : ''
          }</div>`
        : '';
    return `
        <div class="sys-health-card sys-health-card-detail ${cls}" data-pillar="${sysEscapeHtml(rawName)}" style="background:${bgColor};border:1.5px solid ${bdColor};display:flex;flex-direction:column;">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                    <div class="sys-health-icon ${cls}" style="width:36px;height:36px;border-radius:10px;flex-shrink:0;">
                        ${sysPillarIconSvg(rawName, cls)}
                    </div>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px;font-weight:800;color:#111827;letter-spacing:-.01em;">${sysEscapeHtml(title)}</div>
                        <div style="font-size:11px;color:#64748B;font-weight:600;margin-top:1px;">${sysEscapeHtml(desc)}</div>
                    </div>
                </div>
                <span class="sys-health-badge ${cls}" style="flex-shrink:0;">${cls.toUpperCase()}</span>
            </div>
            <div class="sys-health-value sys-health-value-text" style="font-size:15px;">${sysEscapeHtml(p.value ?? '—')}</div>
            ${p.threshold ? `<div style="font-size:10.5px;color:#64748B;margin-bottom:4px;">Threshold: ${sysEscapeHtml(p.threshold)}</div>` : ''}
            <div style="margin-top:auto;padding-top:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                    <div style="font-size:10.5px;color:#94A3B8;font-weight:600;">Response time</div>
                    <div class="sys-health-meta" style="font-size:11px;font-weight:800;color:${latColor};margin-top:0;">${latency === null ? '—' : `${latency} ms`}</div>
                </div>
                <div class="sys-latency-bar-outer">
                    <div class="sys-latency-bar-inner" style="width:${latPct}%;background:${latColor};"></div>
                </div>
            </div>
            ${noteHtml}
            ${p.error ? `<div style="margin-top:10px;padding:8px 10px;background:#FEF2F2;border:1px solid #FECACA;border-radius:7px;font-size:11px;color:#DC2626;font-weight:600;">${sysEscapeHtml(p.error)}</div>` : ''}
        </div>
    `;
}

async function sysRefreshHealth() {
    const grid = document.getElementById('sysHealthGrid');
    if (!grid) return;
    try {
        const res = await fetch('/api/system.php?action=health', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!data || !Array.isArray(data.pillars) || data.pillars.length === 0) return;

        grid.innerHTML = data.pillars.map(sysRenderHealthPillarCard).join('');

        const passCount = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'pass').length;
        const warnPillars = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'warn');
        const warnCount = warnPillars.length;
        const failCount = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'fail').length;
        const onlyEmailWarn = warnCount === 1 && String(warnPillars[0].name || '') === 'email';
        const overall = failCount > 0 ? 'fail' : warnCount > 0 ? 'warn' : 'pass';
        const banner = document.getElementById('sysOverallBanner');
        const iconWrap = document.getElementById('sysOverallIcon');
        const titleEl = document.getElementById('sysOverallTitle');
        const metaEl = document.getElementById('sysOverallMeta');
        if (banner) banner.className = `sys-overall-banner ${overall}`;
        if (iconWrap) {
            iconWrap.innerHTML = sysBannerIconSvg(overall);
        } else if (banner) {
            const firstIcon = banner.querySelector('svg');
            if (firstIcon && firstIcon.parentElement) firstIcon.parentElement.innerHTML = sysBannerIconSvg(overall);
        }
        if (titleEl) {
            titleEl.textContent =
                overall === 'pass'
                    ? `100% Operational — All ${data.pillars.length} Pillars Healthy`
                    : overall === 'warn'
                      ? onlyEmailWarn
                          ? 'Core Systems Healthy — Email Provider Optional'
                          : 'Attention Recommended — Review Warnings'
                      : 'CRITICAL FAILURE — Immediate Action Required';
        }
        if (metaEl) {
            const parts = [`<span style="color:#15803D;font-weight:700;">${passCount} Passed</span>`];
            if (warnCount > 0) parts.push(`<span style="color:#B45309;font-weight:700;">${warnCount} Warning</span>`);
            if (failCount > 0) parts.push(`<span style="color:#DC2626;font-weight:700;">${failCount} Failed</span>`);
            metaEl.innerHTML = `Live check: ${sysEscapeHtml(new Date().toLocaleTimeString())} &nbsp;|&nbsp; ${parts.join(' &nbsp;|&nbsp; ')}`;
        }
        const stamp = document.getElementById('healthLastRefresh');
        if (stamp) stamp.textContent = `Refreshed: ${new Date().toLocaleTimeString()}`;
    } catch {
        /* ignore transient health poll errors */
    } finally {
        if (typeof window.dtMarkLiveReady === 'function') window.dtMarkLiveReady();
    }
}

/* ══════════════════════════════════════════
   INIT
══════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', function () {
    // Restore last active tab
    try {
        const lastTab = sessionStorage.getItem('sysActiveTab');
        if (lastTab && document.querySelector(`.sys-tab-btn[data-tab="${lastTab}"]`)) {
            sysTab(lastTab);
        } else {
            const first = document.querySelector('.sys-tab-btn');
            if (first) sysTab(first.dataset.tab);
        }
    } catch {
        const first = document.querySelector('.sys-tab-btn');
        if (first) sysTab(first.dataset.tab);
    }

    // Close danger modal on backdrop click
    const modal = document.getElementById('sysDangerModal');
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) sysCloseDangerModal();
        });
    }

    // Hydrate live health immediately and refresh every 30 s if health grid is present
    if (document.getElementById('sysHealthGrid')) {
        sysRefreshHealth();
        setInterval(sysRefreshHealth, 30000);
    }

    // Hydrate live Cloudflare cache stats if cache grid is present
    if (document.getElementById('sysCacheGrid')) {
        sysRefreshCache();
    }

    // Animate storage bars
    document.querySelectorAll('.sys-storage-bar[data-pct]').forEach((bar) => {
        const pct = parseFloat(bar.dataset.pct);
        bar.style.width = '0%';
        setTimeout(() => {
            bar.style.width = pct + '%';
        }, 100);
    });
});

window.sysTab = sysTab;
window.sysDangerAction = sysDangerAction;
window.sysCloseDangerModal = sysCloseDangerModal;
window.sysToast = sysToast;
window.sysSaveSettings = sysSaveSettings;
window.sysFlagToggle = sysFlagToggle;
window.sysCronRun = sysCronRun;
window.sysPurgeCache = sysPurgeCache;
window.sysStartLogTail = sysStartLogTail;
window.sysStopLogTail = sysStopLogTail;
window.sysToggleMaintenance = sysToggleMaintenance;
window.sysRunBackup = sysRunBackup;
window.sysRefreshHealth = sysRefreshHealth;
window.sysRefreshCache = sysRefreshCache;
