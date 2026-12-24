/**
 * DT Brand's & Jai Hanuman Tex — Section 32: Integrations Admin Controller
 * AJAX actions for test connection, safe diagnostics, toggle status, and masked config saving.
 */

(function () {
    'use strict';

    function csrfHeaders() {
        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;
        return headers;
    }

    function escHtml(v) {
        return String(v == null ? '' : v).replace(
            /[&<>"']/g,
            (c) =>
                ({
                    '&': '&amp;',
                    '<': '&lt;',
                    '>': '&gt;',
                    '"': '&quot;',
                    "'": '&#39;',
                })[c]
        );
    }

    window.testIntegrationConnection = function (slug, btnElement) {
        if (!slug) return;
        const btn = btnElement || (typeof event !== 'undefined' ? event.currentTarget : null);
        const originalHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="itg-pulse-dot"></span> Testing...';
        }

        fetch('/api/integrations.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: csrfHeaders(),
            body: JSON.stringify({ action: 'test_connection', slug: slug }),
        })
            .then(async (response) => ({ ok: response.ok, data: await response.json().catch(() => ({})) }))
            .then(({ ok, data }) => {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = originalHtml;
                }
                if (ok && data && data.success) {
                    const ms = Number(data.latency_ms ?? data.probe_ms ?? 0);
                    const httpCode = data.http_status || 200;
                    const toastMsg =
                        data.message || `${slug.toUpperCase()} Verified (${httpCode} · ${ms} ms)`;
                    if (typeof window.showToast === 'function') {
                        window.showToast(toastMsg, 'success');
                    }
                    const latencyEl = document.getElementById(`latency-${slug}`);
                    if (latencyEl) {
                        latencyEl.textContent = `${ms} ms`;
                    }
                    const card = btn ? btn.closest('.itg-card, tr') : null;
                    if (card) {
                        card.querySelectorAll('.itg-metric-item').forEach((mi) => {
                            const lbl = (mi.querySelector('.itg-metric-label')?.textContent || '').trim().toLowerCase();
                            const valEl = mi.querySelector('.itg-metric-val');
                            if (lbl.includes('last ping') && valEl) {
                                valEl.textContent = 'Just now';
                            } else if (lbl.includes('latency') && valEl) {
                                valEl.textContent = `${ms} ms`;
                            }
                        });
                    }
                } else {
                    var errNotice = `Connection Check Failed for ${slug}: ${(data && (data.diagnosis || data.message)) || 'Unknown error'}`;
                    if (typeof window.showToast === 'function') window.showToast(errNotice, 'error');
                    else console.warn(errNotice);
                }
            })
            .catch((err) => {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = originalHtml;
                }
                var netErr = `Network error while testing ${slug}: ` + err.message;
                if (typeof window.showToast === 'function') window.showToast(netErr, 'error');
                else console.warn(netErr);
            });
    };

    window.toggleIntegration = function (slug, isChecked) {
        fetch('/api/integrations.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: csrfHeaders(),
            body: JSON.stringify({
                action: 'toggle',
                slug: slug,
                is_enabled: isChecked ? 1 : 0,
            }),
        })
            .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }))
            .then(({ ok, data }) => {
                if (ok && data && data.success) {
                    const badge = document.getElementById(`badge-${slug}`);
                    if (badge) {
                        if (isChecked) {
                            badge.className = 'itg-status-badge active';
                            badge.innerHTML = '<span class="itg-pulse-dot"></span> Active';
                        } else {
                            badge.className = 'itg-status-badge inactive';
                            badge.innerHTML = 'Inactive';
                        }
                    }
                } else {
                    var errNotice = 'Failed to update status: ' + ((data && data.message) || 'Unknown error');
                    if (typeof window.showToast === 'function') window.showToast(errNotice, 'error');
                    else console.warn(errNotice);
                }
            })
            .catch((err) => {
                var netErr = 'Error toggling integration: ' + err.message;
                if (typeof window.showToast === 'function') window.showToast(netErr, 'error');
                else console.warn(netErr);
            });
    };

    window.openDiagnosticsModal = function (slug, name) {
        const modal = document.getElementById('itgDiagnosticsModal');
        const title = document.getElementById('itgDiagTitle');
        const container = document.getElementById('itgDiagResults');
        if (!modal || !container) return;

        if (title) title.textContent = `Safe Diagnostics: ${name || slug}`;
        container.innerHTML =
            '<div style="text-align:center; padding: 24px;"><span class="itg-pulse-dot"></span> Running 5-point safe diagnostic tests...</div>';
        modal.style.display = 'flex';

        fetch(`/api/integrations.php?action=diagnostics&slug=${encodeURIComponent(slug)}`, {
            credentials: 'same-origin',
            cache: 'no-store',
        })
            .then((res) => res.json())
            .then((data) => {
                if (data.success && Array.isArray(data.checks)) {
                    let html = '';
                    data.checks.forEach((c) => {
                        const statusClass =
                            c.status === 'passed' ? 'passed' : c.status === 'warning' ? 'warning' : 'failed';
                        const icon =
                            c.status === 'passed'
                                ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>'
                                : c.status === 'failed'
                                  ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>'
                                  : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';

                        html += `
                    <div class="itg-diag-item ${statusClass}">
                        <div class="itg-diag-icon">${icon}</div>
                        <div>
                            <div style="font-weight:700; color:#111827; font-size:0.88rem;">${escHtml(c.name || '')}</div>
                            <div style="font-size:0.8rem; color:#475569; margin-top:2px;">${escHtml(c.details || '')}</div>
                        </div>
                    </div>`;
                    });
                    container.innerHTML = html;
                } else {
                    container.innerHTML = `<div style="color:#DC2626; padding:16px;">Failed to run diagnostics: ${escHtml(data.message || data.error || 'Unknown error')}</div>`;
                }
            })
            .catch((err) => {
                container.innerHTML = `<div style="color:#DC2626; padding:16px;">Error: ${err.message}</div>`;
            });
    };

    window.closeDiagnosticsModal = function () {
        const modal = document.getElementById('itgDiagnosticsModal');
        if (modal) modal.style.display = 'none';
    };

    window.openConfigModal = function (slug, name) {
        const modal = document.getElementById('itgConfigModal');
        const title = document.getElementById('itgConfigTitle');
        const container = document.getElementById('itgConfigFields');
        const slugInput = document.getElementById('itgConfigSlug');
        if (!modal || !container) return;

        if (title) title.textContent = `Configure ${name || slug}`;
        if (slugInput) slugInput.value = slug;
        container.innerHTML =
            '<div style="text-align:center; padding: 24px;"><span class="itg-pulse-dot"></span> Loading credentials...</div>';
        modal.style.display = 'flex';

        fetch(`/api/integrations.php?action=detail&slug=${encodeURIComponent(slug)}`, {
            credentials: 'same-origin',
            cache: 'no-store',
        })
            .then((res) => res.json())
            .then((data) => {
                if (data.success && data.integration) {
                    const config = data.integration.config || {};
                    const isDelhivery = String(slug || '').toLowerCase() === 'delhivery';
                    const isWhatsApp = ['whatsapp_cloud', 'whatsapp'].includes(String(slug || '').toLowerCase());
                    const allowed = isDelhivery
                        ? [
                              'api_token',
                              'pickup_location',
                              'client_name',
                              'shipping_mode',
                              'mode',
                              'webhook_secret',
                              'd1_client_id',
                              'd1_client_secret',
                              'd1_auth_url',
                              'd1_realm',
                              'd1_client_cms',
                              'd1_mcp_url',
                          ]
                        : Array.isArray(data.integration.allowed_keys) && data.integration.allowed_keys.length
                          ? data.integration.allowed_keys
                          : Object.keys(config);
                    const allKeys = isDelhivery
                        ? allowed
                        : [...new Set([...allowed, ...Object.keys(config)])];
                    const labels = {
                        api_token: 'DELHIVERY ONE API TOKEN',
                        pickup_location: 'PICKUP LOCATION (WAREHOUSE NAME)',
                        shipping_mode: 'SHIPPING MODE',
                        webhook_secret: 'WEBHOOK SECRET (OPTIONAL)',
                        d1_client_id: 'MCP CLIENT ID (D1_CLIENT_ID)',
                        d1_client_secret: 'MCP CLIENT SECRET (D1_CLIENT_SECRET)',
                        d1_auth_url: 'MCP AUTH URL (D1_AUTH_URL)',
                        d1_realm: 'MCP REALM (D1_REALM)',
                        d1_client_cms: 'MCP CLIENT CMS (D1_CLIENT_CMS)',
                        d1_mcp_url: 'MCP SERVER URL (D1_MCP_URL)',
                    };
                    const hints = {
                        api_token: 'Paste token from one.delhivery.com → Settings → API Setup',
                        pickup_location: 'Exact registered warehouse name (e.g. DT BRANDS SURAT)',
                        client_name: 'Registered company / client name on Delhivery One',
                        webhook_secret: 'Optional push-tracking secret for /api/webhooks/delhivery.php',
                        d1_client_id: 'e.g. ucp-service-cli',
                        d1_client_secret: 'Paste D1_CLIENT_SECRET from API and MCP Setup',
                        d1_auth_url: 'https://ucp-auth.delhivery.com/holyknight',
                        d1_realm: 'e.g. ucp-XXXXXXXXXXXX',
                        d1_client_cms: 'e.g. cms::client::...',
                        d1_mcp_url: 'https://mcp-client.delhivery.com/mcp',
                        client_id: 'e.g. 123456.apps.googleusercontent.com',
                        web_api_key: 'Firebase Web API Key (AIza...)',
                        auth_domain: 'e.g. dt-brands.firebaseapp.com',
                        project_id: 'e.g. dt-brands-prod',
                        from_email: 'e.g. noreply@yourdomain.com',
                        from_name: "DT Brand's & Jai Hanuman Tex",
                        sender_id: '6-char DLT Sender ID (e.g. DTBRND)',
                        template_id: 'TRAI DLT Template ID',
                        dlt_entity_id: 'TRAI DLT Entity ID',
                        phone_number_id: 'Meta WhatsApp Phone Number ID',
                        waba_id: 'Meta WhatsApp Business Account ID',
                        api_version: 'e.g. v21.0 (default)',
                        app_secret: 'Meta App Settings → Basic → App Secret (for X-Hub-Signature-256)',
                        webhook_verify_token: 'Any custom secret — paste same token in Meta Webhook Verify Token',
                        key_id: 'e.g. rzp_live_...',
                        app_id: 'Cashfree App ID',
                        mode: 'live or sandbox',
                    };
                    let html = '';
                    if (isDelhivery) {
                        const whUrl = `${window.location.origin}/api/webhooks/delhivery.php`;
                        html += `
                    <div style="background:#FFFBEB; border:1px solid #FDE68A; border-radius:10px; padding:11px 13px; margin-bottom:14px; font-size:0.75rem; line-height:1.48; color:#78350F;">
                        <div style="font-weight:800; color:#92400E; margin-bottom:4px;">Delhivery One Official Setup</div>
                        <div>1. Open <a href="https://one.delhivery.com/" target="_blank" rel="noopener noreferrer" style="color:#B45309; font-weight:700; text-decoration:underline;">one.delhivery.com</a> &rarr; <strong>Settings &rarr; API Setup</strong> and copy your static token.</div>
                        <div>2. Header format used automatically: <code style="background:#FEF3C7; padding:1px 4px; border-radius:4px;">Authorization: Token &lt;API_TOKEN&gt;</code></div>
                        <div>3. Live endpoint: <code style="background:#FEF3C7; padding:1px 4px; border-radius:4px;">track.delhivery.com</code> &bull; Sandbox: <code style="background:#FEF3C7; padding:1px 4px; border-radius:4px;">staging-express.delhivery.com</code></div>
                        <div style="margin-top:4px;">Webhook URL: <code style="background:#FEF3C7; padding:1px 4px; border-radius:4px; word-break:break-all;">${escHtml(whUrl)}</code></div>
                        <div style="margin-top:4px;"><a href="https://ucp.delhivery.com/developer-portal/documents" target="_blank" rel="noopener noreferrer" style="color:#B45309; font-weight:700; text-decoration:underline;">Open Delhivery Developer Portal Docs &nearr;</a></div>
                    </div>`;
                    }
                    if (isWhatsApp) {
                        const waWhUrl = `${window.location.origin}/api/webhooks/whatsapp.php`;
                        html += `
                    <div style="background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; padding:11px 13px; margin-bottom:14px; font-size:0.75rem; line-height:1.48; color:#065F46;">
                        <div style="font-weight:800; color:#047857; margin-bottom:4px;">Meta WhatsApp Cloud API &amp; Webhook Setup</div>
                        <div>1. Callback URL in Meta Dashboard: <code style="background:#D1FAE5; padding:1px 4px; border-radius:4px; word-break:break-all;">${escHtml(waWhUrl)}</code></div>
                        <div>2. Set a custom <strong>WEBHOOK VERIFY TOKEN</strong> below, save, then paste the <strong>exact same token</strong> in Meta &rarr; <strong>Verify and save</strong>.</div>
                        <div>3. Add your <strong>APP SECRET</strong> (Meta &rarr; App Settings &rarr; Basic) so incoming webhooks pass <code>X-Hub-Signature-256</code> verification.</div>
                        <div>4. Subscribe to webhook field: <code>messages</code>.</div>
                    </div>`;
                    }
                    for (const k of allKeys) {
                        if (isDelhivery && k === 'd1_client_id') {
                            html += `
                    <div style="margin:18px 0 12px; padding:9px 12px; border-radius:8px; background:#F1F5F9; border:1px solid #CBD5E1; font-size:0.74rem; color:#334155;">
                        <strong style="color:#0F172A;">Delhivery One MCP Server (Optional)</strong><br />
                        <span style="color:#475569;">From <strong>one.delhivery.com &rarr; Settings &rarr; API and MCP Setup</strong>. Never share or commit <code>D1_CLIENT_SECRET</code> publicly.</span>
                    </div>`;
                        }
                        let v = config[k] == null ? '' : config[k];
                        if (isDelhivery && k === 'api_token' && !v) {
                            v = config.token || config.api_key || '';
                        }
                        if (isDelhivery && k === 'shipping_mode' && !v) {
                            v = config.surface_mode || 'Surface';
                        }
                        if (k === 'mode' && !v) {
                            v = 'live';
                        }
                        const isSecretKey = /(secret|token|password|api_key|key_secret|auth_key|access_token)/i.test(k);
                        const isMasked = typeof v === 'string' && v.includes('••••');
                        const safeKey = escHtml(k);
                        const safeVal = escHtml(v);
                        const safeHint = escHtml(hints[k] || `Enter ${k.replace(/_/g, ' ')}`);
                        const label = escHtml(labels[k] || k.replace(/_/g, ' ').toUpperCase());
                        if (k === 'mode') {
                            const curMode = String(v || 'live').toLowerCase() === 'sandbox' ? 'sandbox' : 'live';
                            html += `
                    <div style="margin-bottom:13px;">
                        <label style="display:block; font-size:0.74rem; font-weight:700; color:#334155; margin-bottom:4px;">${label}</label>
                        <select name="config[${safeKey}]" class="dt-input-field" style="width:100%; height:38px; padding:0 11px; border:1.5px solid #CBD5E1; border-radius:8px; box-sizing:border-box; background:#fff;">
                            <option value="live" ${curMode === 'live' ? 'selected' : ''}>${isDelhivery ? 'Live (Production — track.delhivery.com)' : 'Live (Production)'}</option>
                            <option value="sandbox" ${curMode === 'sandbox' ? 'selected' : ''}>${isDelhivery ? 'Sandbox (Staging — staging-express.delhivery.com)' : 'Sandbox (Test)'}</option>
                        </select>
                    </div>`;
                            continue;
                        }
                        if (isDelhivery && k === 'shipping_mode') {
                            const curShip = String(v || 'Surface').toLowerCase() === 'express' ? 'Express' : 'Surface';
                            html += `
                    <div style="margin-bottom:13px;">
                        <label style="display:block; font-size:0.74rem; font-weight:700; color:#334155; margin-bottom:4px;">${label}</label>
                        <select name="config[${safeKey}]" class="dt-input-field" style="width:100%; height:38px; padding:0 11px; border:1.5px solid #CBD5E1; border-radius:8px; box-sizing:border-box; background:#fff;">
                            <option value="Surface" ${curShip === 'Surface' ? 'selected' : ''}>Surface (Standard &amp; Heavy B2B)</option>
                            <option value="Express" ${curShip === 'Express' ? 'selected' : ''}>Express (Fast Air)</option>
                        </select>
                    </div>`;
                            continue;
                        }
                        html += `
                    <div style="margin-bottom:13px;">
                        <label style="display:block; font-size:0.74rem; font-weight:700; color:#334155; margin-bottom:4px;">
                            ${label} ${isMasked ? '<span style="color:#B45309; font-size:0.69rem;">(Saved Secret — leave unchanged to keep)</span>' : isSecretKey ? '<span style="color:#64748B; font-size:0.69rem;">(Secret)</span>' : ''}
                        </label>
                        <input type="${isSecretKey && !isMasked ? 'password' : 'text'}" name="config[${safeKey}]" value="${safeVal}" placeholder="${safeHint}" autocomplete="off" class="dt-input-field ${isMasked ? 'itg-secret-field' : ''}" style="width:100%; height:38px; padding:0 11px; border:1.5px solid #CBD5E1; border-radius:8px; box-sizing:border-box;" />
                    </div>`;
                    }
                    container.innerHTML = html || '<div style="color:#64748B;">No configurable keys available.</div>';
                } else {
                    container.innerHTML = `<div style="color:#DC2626;">Error: ${escHtml(data.message || 'Could not load')}</div>`;
                }
            })
            .catch((err) => {
                container.innerHTML = `<div style="color:#DC2626;">Error: ${escHtml(err.message)}</div>`;
            });
    };

    window.closeConfigModal = function () {
        const modal = document.getElementById('itgConfigModal');
        if (modal) modal.style.display = 'none';
    };

    window.saveIntegrationConfig = function (event) {
        if (event) event.preventDefault();
        const form = document.getElementById('itgConfigForm');
        if (!form) return;
        const formData = new FormData(form);
        const slug = formData.get('slug');
        const config = {};

        for (const [key, val] of formData.entries()) {
            if (key.startsWith('config[')) {
                const match = key.match(/config\[(.*?)\]/);
                if (match) {
                    config[match[1]] = val;
                }
            }
        }

        fetch('/api/integrations.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: csrfHeaders(),
            body: JSON.stringify({
                action: 'save_config',
                slug: slug,
                config: config,
            }),
        })
            .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }))
            .then(({ ok, data }) => {
                if (ok && data && data.success) {
                    if (typeof window.showToast === 'function')
                        window.showToast('Credentials and configuration saved securely!', 'success');
                    window.closeConfigModal();
                } else {
                    var errNotice = 'Failed to save config: ' + ((data && data.message) || 'Unknown error');
                    if (typeof window.showToast === 'function') window.showToast(errNotice, 'error');
                    else console.warn(errNotice);
                }
            })
            .catch((err) => {
                var netErr = 'Network error: ' + err.message;
                if (typeof window.showToast === 'function') window.showToast(netErr, 'error');
                else console.warn(netErr);
            });
    };
})();
