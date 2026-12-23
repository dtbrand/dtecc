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
    if (payload && !payload._csrf) {
        const csrfInput =
            document.querySelector('input[name="_csrf"]') || document.querySelector('meta[name="csrf-token"]');
        if (csrfInput) {
            payload._csrf = csrfInput.value || csrfInput.content || '';
        }
    }
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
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
async function sysPurgeCache(type) {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Purging…';
    try {
        const data = await sysPost('/api/system.php', { action: 'cache_purge', type });
        sysToast(data.message || 'Cache purged.', data.success ? 'success' : 'error');
    } catch (e) {
        sysToast('Purge failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Purge';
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

function sysRenderHealthPillarCard(p) {
    const cls = sysNormalizeHealthStatus(p.status);
    const hasLat = typeof p.latency === 'number' && Number.isFinite(p.latency);
    const latency = hasLat ? Math.round(p.latency) : null;
    const latPct = latency === null ? 0 : Math.min(100, Math.round((latency / 500) * 100));
    const latColor =
        latency === null ? '#64748B' : latency < 50 ? '#15803D' : latency < 200 ? '#D4AF37' : '#DC2626';
    const bdColor =
        cls === 'pass' ? '#86EFAC' : cls === 'warn' ? '#FCD34D' : cls === 'fail' ? '#FCA5A5' : '#E2E8F0';
    const bgColor =
        cls === 'pass' ? '#F0FDF4' : cls === 'warn' ? '#FFFBEB' : cls === 'fail' ? '#FFF5F5' : '#F8FAFC';
    const rawName = String(p.name || 'service');
    const title = rawName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const desc = p.description ? String(p.description) : 'Live runtime health check';
    return `
        <div class="sys-health-card sys-health-card-detail ${cls}" data-pillar="${sysEscapeHtml(rawName)}" style="background:${bgColor};border:1.5px solid ${bdColor};">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px;">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                    <div class="sys-health-icon ${cls}" style="width:36px;height:36px;border-radius:10px;">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>
                    </div>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px;font-weight:800;color:#111827;letter-spacing:-.01em;">${sysEscapeHtml(title)}</div>
                        <div style="font-size:11px;color:#64748B;font-weight:600;margin-top:1px;">${sysEscapeHtml(desc)}</div>
                    </div>
                </div>
                <span class="sys-health-badge ${cls}" style="flex-shrink:0;">${cls.toUpperCase()}</span>
            </div>
            <div class="sys-health-value sys-health-value-text">${sysEscapeHtml(p.value ?? '—')}</div>
            ${p.threshold ? `<div style="font-size:11px;color:#64748B;margin-bottom:4px;">Threshold: ${sysEscapeHtml(p.threshold)}</div>` : ''}
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
                <div style="font-size:10.5px;color:#94A3B8;font-weight:600;">Response time</div>
                <div class="sys-health-meta" style="font-size:11px;font-weight:800;color:${latColor};margin-top:0;">${latency === null ? '—' : `${latency} ms`}</div>
            </div>
            <div class="sys-latency-bar-outer">
                <div class="sys-latency-bar-inner" style="width:${latPct}%;background:${latColor};"></div>
            </div>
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

        const existingNames = Array.from(grid.querySelectorAll('[data-pillar]')).map((el) =>
            el.getAttribute('data-pillar')
        );
        const liveNames = data.pillars.map((p) => String(p.name || ''));
        const sameSet =
            existingNames.length === liveNames.length &&
            liveNames.every((n) => existingNames.includes(n));

        if (!sameSet) {
            grid.innerHTML = data.pillars.map(sysRenderHealthPillarCard).join('');
        } else {
            data.pillars.forEach((p) => {
                const cls = sysNormalizeHealthStatus(p.status);
                const card = grid.querySelector(`.sys-health-card[data-pillar="${p.name}"]`);
                if (!card) return;
                card.className = `sys-health-card sys-health-card-detail ${cls}`;
                card.style.borderColor =
                    cls === 'pass' ? '#86EFAC' : cls === 'warn' ? '#FCD34D' : cls === 'fail' ? '#FCA5A5' : '#E2E8F0';
                card.style.background =
                    cls === 'pass' ? '#F0FDF4' : cls === 'warn' ? '#FFFBEB' : cls === 'fail' ? '#FFF5F5' : '#F8FAFC';
                const badge = card.querySelector('.sys-health-badge');
                if (badge) {
                    badge.className = `sys-health-badge ${cls}`;
                    badge.textContent = cls.toUpperCase();
                }
                const val = card.querySelector('.sys-health-value');
                if (val && p.value != null) val.textContent = p.value;
                const meta = card.querySelector('.sys-health-meta');
                if (meta && typeof p.latency === 'number') meta.textContent = `${Math.round(p.latency)} ms`;
            });
        }

        const passCount = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'pass').length;
        const warnCount = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'warn').length;
        const failCount = data.pillars.filter((p) => sysNormalizeHealthStatus(p.status) === 'fail').length;
        const overall = failCount > 0 ? 'fail' : warnCount > 0 ? 'warn' : 'pass';
        const banner = document.getElementById('sysOverallBanner');
        const titleEl = document.getElementById('sysOverallTitle');
        const metaEl = document.getElementById('sysOverallMeta');
        if (banner) banner.className = `sys-overall-banner ${overall}`;
        if (titleEl) {
            titleEl.textContent =
                overall === 'pass'
                    ? '100% Operational — All Systems Go'
                    : overall === 'warn'
                      ? 'Degraded Performance — Attention Required'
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
