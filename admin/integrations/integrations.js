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
                            } else if (lbl === 'status' && valEl) {
                                valEl.textContent = 'Connected';
                                valEl.style.color = '#15803D';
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

    window.toggleIntegration = function (slug, isChecked, checkboxEl) {
        const inputEl =
            checkboxEl ||
            document.querySelector(`#card-${slug} input[type="checkbox"]`) ||
            (typeof event !== 'undefined' && event && event.target && event.target.type === 'checkbox'
                ? event.target
                : null);
        if (inputEl) inputEl.disabled = true;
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
                if (inputEl) inputEl.disabled = false;
                if (ok && data && data.success) {
                    const enabled = Boolean(data.is_enabled);
                    const badge = document.getElementById(`badge-${slug}`);
                    if (badge) {
                        if (enabled) {
                            badge.className = 'itg-status-badge active';
                            badge.innerHTML = '<span class="itg-pulse-dot"></span> Active';
                        } else {
                            badge.className = 'itg-status-badge inactive';
                            badge.innerHTML = 'Inactive';
                        }
                    }
                    if (inputEl) inputEl.checked = enabled;
                    if (typeof window.showToast === 'function') {
                        window.showToast(
                            data.message || `${slug.toUpperCase()} ${enabled ? 'activated' : 'deactivated'}.`,
                            'success'
                        );
                    }
                } else {
                    if (inputEl) inputEl.checked = !isChecked;
                    var errNotice = 'Failed to update status: ' + ((data && data.message) || 'Unknown error');
                    if (typeof window.showToast === 'function') window.showToast(errNotice, 'error');
                    else console.warn(errNotice);
                }
            })
            .catch((err) => {
                if (inputEl) {
                    inputEl.disabled = false;
                    inputEl.checked = !isChecked;
                }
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
                        : isWhatsApp
                          ? [...new Set([...allowed, 'catalog_id', 'otp_phone_number_id', 'otp_waba_id', 'otp_template_name', 'otp_template_lang', ...Object.keys(config)])]
                          : [...new Set([...allowed, ...Object.keys(config)])];
                    const labels = {
                        api_token: 'DELHIVERY ONE API TOKEN',
                        catalog_id: 'META COMMERCE CATALOG ID (OPTIONAL)',
                        otp_phone_number_id: 'OTP PHONE NUMBER ID (DEDICATED OTP NUMBER)',
                        otp_waba_id: 'OTP WABA ID (OPTIONAL — SAME AS MAIN IF BLANK)',
                        otp_template_name: 'OTP AUTH TEMPLATE NAME',
                        otp_template_lang: 'OTP TEMPLATE LANGUAGE',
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
                        catalog_id: 'Optional: Meta Commerce Catalog ID (enables native WhatsApp Cart slider)',
                        otp_phone_number_id: 'Separate Meta Phone Number ID dedicated ONLY to Register / Login / Reset OTP',
                        otp_waba_id: 'Optional: WABA ID for OTP number (reuses main WABA ID if left blank)',
                        otp_template_name: 'Approved Meta AUTHENTICATION template name (default: dt_auth_otp)',
                        otp_template_lang: 'Template language code (default: en_US)',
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
                        const waFeedUrl = `${window.location.origin}/api/whatsapp/catalog-feed.xml`;
                        html += `
                    <div style="background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; padding:11px 13px; margin-bottom:14px; font-size:0.75rem; line-height:1.48; color:#065F46;">
                        <div style="font-weight:800; color:#047857; margin-bottom:4px;">Meta WhatsApp Cloud API &amp; Webhook Setup</div>
                        <div>1. Callback URL in Meta Dashboard: <code style="background:#D1FAE5; padding:1px 4px; border-radius:4px; word-break:break-all;">${escHtml(waWhUrl)}</code></div>
                        <div>2. Set a custom <strong>WEBHOOK VERIFY TOKEN</strong> below, save, then paste the <strong>exact same token</strong> in Meta &rarr; <strong>Verify and save</strong>.</div>
                        <div>3. Add your <strong>APP SECRET</strong> (Meta &rarr; App Settings &rarr; Basic) so incoming webhooks pass <code>X-Hub-Signature-256</code> verification.</div>
                        <div>4. Subscribe to webhook field: <code>messages</code>.</div>
                        <div>5. Product Catalog Feed URL (paste in Meta Commerce Manager &rarr; Data Sources): <code style="background:#D1FAE5; padding:1px 4px; border-radius:4px; word-break:break-all;">${escHtml(waFeedUrl)}</code></div>
                    </div>`;
                    }
                    for (const k of allKeys) {
                        if (isWhatsApp && k === 'otp_phone_number_id') {
                            html += `
                    <div style="margin:16px 0 10px; padding:9px 12px; border-radius:8px; background:#EFF6FF; border:1px solid #BFDBFE; font-size:0.74rem; color:#1E40AF;">
                        <strong style="color:#1E3A8A;">Dedicated WhatsApp OTP Number (Optional)</strong><br />
                        <span style="color:#1D4ED8;">Reuses the same Access Token, App Secret &amp; API Version above. Manage template approval &amp; mandatory Register/Login toggles in <a href="/admin/whatsapp/templates.php?tab=otp" style="font-weight:700; color:#1E3A8A; text-decoration:underline;">OTP Studio &nearr;</a></span>
                    </div>`;
                        }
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
                        if (isWhatsApp && k === 'otp_template_lang') {
                            const rawL = String(v || 'en_US').trim();
                            const curLang = /^english\s*\(?us\)?$/i.test(rawL) ? 'en_US' : /^english\s*\(?uk\)?$/i.test(rawL) ? 'en_GB' : /^english\s*\(?india\)?$/i.test(rawL) ? 'en_IN' : /^english$/i.test(rawL) ? 'en' : /^hindi$/i.test(rawL) ? 'hi' : /^gujarati$/i.test(rawL) ? 'gu' : rawL;
                            const langOpts = [['en_US','en_US — English (US)'],['en','en — English'],['en_IN','en_IN — English (India)'],['en_GB','en_GB — English (UK)'],['hi','hi — Hindi'],['gu','gu — Gujarati']];
                            html += `
                    <div style="margin-bottom:13px;">
                        <label style="display:block; font-size:0.74rem; font-weight:700; color:#334155; margin-bottom:4px;">${label}</label>
                        <select name="config[${safeKey}]" class="dt-input-field" style="width:100%; height:38px; padding:0 11px; border:1.5px solid #CBD5E1; border-radius:8px; box-sizing:border-box; background:#fff;">
                            ${langOpts.map(([code, lbl]) => `<option value="${code}" ${curLang === code ? 'selected' : ''}>${lbl}</option>`).join('')}
                        </select>
                    </div>`;
                            continue;
                        }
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
                    hydrateIntegrationsPage();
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

    function fmtTs(raw) {
        const s = String(raw || '').trim();
        if (!s) return 'Never';
        const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
        if (Number.isNaN(d.getTime())) return s.slice(0, 16);
        return d.toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
    }

    function openPayloadModal(title, payloadText) {
        let modal = document.getElementById('itgPayloadModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'itgPayloadModal';
            modal.className = 'itg-modal-backdrop';
            modal.innerHTML =
                '<div class="itg-modal-box" style="max-width:680px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-bottom:1px solid #E2E8F0;padding-bottom:10px;">' +
                '<h3 id="itgPayloadTitle" style="margin:0;font-size:1rem;font-weight:800;color:#111827;"></h3>' +
                '<button type="button" onclick="document.getElementById(\'itgPayloadModal\').style.display=\'none\'" style="background:none;border:none;cursor:pointer;font-size:1.3rem;">&times;</button>' +
                '</div>' +
                '<pre id="itgPayloadPre" style="margin:0;padding:14px;background:#0F172A;color:#E2E8F0;border-radius:10px;font-size:0.75rem;line-height:1.5;max-height:420px;overflow:auto;white-space:pre-wrap;word-break:break-word;"></pre>' +
                '<div style="margin-top:14px;text-align:right;">' +
                '<button type="button" class="dt-btn dt-btn-dark" style="height:34px;" onclick="document.getElementById(\'itgPayloadModal\').style.display=\'none\'">Close</button>' +
                '</div></div>';
            document.body.appendChild(modal);
        }
        document.getElementById('itgPayloadTitle').textContent = title || 'Log Payload Detail';
        let pretty = String(payloadText || '');
        try {
            pretty = JSON.stringify(JSON.parse(pretty), null, 2);
        } catch {
            // keep plain text
        }
        document.getElementById('itgPayloadPre').textContent = pretty || '(empty payload)';
        modal.style.display = 'flex';
    }

    function applyCardHydration(card, item) {
        const slug = String(item.integration_key || item.slug || '').toLowerCase();
        const enabled = Number(item.is_enabled || 0) === 1;
        const badge = document.getElementById(`badge-${slug}`);
        if (badge) {
            badge.className = `itg-status-badge ${enabled ? 'active' : 'inactive'}`;
            badge.innerHTML = enabled ? '<span class="itg-pulse-dot"></span> Active' : 'Inactive';
        }
        const cb = card.querySelector('input[type="checkbox"]');
        if (cb) cb.checked = enabled;
        const latEl = document.getElementById(`latency-${slug}`);
        if (latEl && (latEl.textContent.trim() === '45 ms' || latEl.textContent.trim() === 'ms')) {
            latEl.textContent = item.last_ping_latency_ms ? `${item.last_ping_latency_ms} ms` : '—';
        }
        card.querySelectorAll('.itg-metric-item').forEach((mi) => {
            const lbl = (mi.querySelector('.itg-metric-label')?.textContent || '').trim().toLowerCase();
            const valEl = mi.querySelector('.itg-metric-val');
            if (!valEl) return;
            if (lbl.includes('last dispatch') || lbl.includes('last ping') || lbl.includes('last activity')) {
                valEl.textContent = item.last_event_at ? fmtTs(item.last_event_at) : 'Never';
            } else if (lbl === 'status') {
                if (item.last_event_status) {
                    valEl.textContent = item.last_event_status;
                    valEl.style.color = /4\d\d|5\d\d|FAIL|ERR/i.test(item.last_event_status)
                        ? '#DC2626'
                        : '#15803D';
                } else if (item.configured) {
                    valEl.textContent = enabled ? 'Live Ready' : 'Saved (Off)';
                    valEl.style.color = enabled ? '#15803D' : '#B45309';
                } else {
                    valEl.textContent = 'Setup Req.';
                    valEl.style.color = '#64748B';
                }
            }
        });
    }

    function renderMessagingCardHtml(item) {
        const slug = String(item.integration_key || item.slug || '').toLowerCase();
        const name = String(item.name || slug);
        const desc = String(item.description || '');
        const enabled = Number(item.is_enabled || 0) === 1;
        const lastTxt = item.last_event_at ? fmtTs(item.last_event_at) : 'Never';
        const stTxt = item.last_event_status
            ? item.last_event_status
            : item.configured
              ? enabled
                  ? 'Live Ready'
                  : 'Saved (Off)'
              : 'Setup Req.';
        const stColor = /4\d\d|5\d\d|FAIL|ERR/i.test(stTxt)
            ? '#DC2626'
            : item.configured && enabled
              ? '#15803D'
              : item.configured
                ? '#B45309'
                : '#64748B';
        return `<div class="itg-card" id="card-${escHtml(slug)}">
            <div>
                <div class="itg-card-header">
                    <div class="itg-card-brand">
                        <div class="itg-avatar">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        </div>
                        <div>
                            <div class="itg-card-cat">COMMUNICATION CLOUD</div>
                            <div class="itg-card-title">${escHtml(name)}</div>
                        </div>
                    </div>
                    <div id="badge-${escHtml(slug)}" class="itg-status-badge ${enabled ? 'active' : 'inactive'}">
                        ${enabled ? '<span class="itg-pulse-dot"></span> Active' : 'Inactive'}
                    </div>
                </div>
                <div class="itg-card-desc">${escHtml(desc)}</div>
                <div class="itg-metrics-row">
                    <div class="itg-metric-item">
                        <span class="itg-metric-label">Latency</span>
                        <span class="itg-metric-val latency" id="latency-${escHtml(slug)}">—</span>
                    </div>
                    <div class="itg-metric-item">
                        <span class="itg-metric-label">Last Dispatch</span>
                        <span class="itg-metric-val">${escHtml(lastTxt)}</span>
                    </div>
                    <div class="itg-metric-item">
                        <span class="itg-metric-label">Status</span>
                        <span class="itg-metric-val" style="color:${stColor};">${escHtml(stTxt)}</span>
                    </div>
                </div>
            </div>
            <div class="itg-card-actions">
                <div style="display:flex;align-items:center;gap:8px;">
                    <label class="itg-switch">
                        <input type="checkbox" ${enabled ? 'checked' : ''} onchange="toggleIntegration('${escHtml(slug)}', this.checked, this)">
                        <span class="itg-slider"></span>
                    </label>
                    <button type="button" class="dt-btn dt-btn-gold" style="height:32px;font-size:11px;padding:0 12px;" onclick="testIntegrationConnection('${escHtml(slug)}', this)">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                        <span>Test Ping</span>
                    </button>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button type="button" class="dt-btn dt-btn-pale" style="height:32px;font-size:11px;padding:0 10px;display:inline-flex;align-items:center;gap:5px;" onclick="openDiagnosticsModal('${escHtml(slug)}', '${escHtml(name)}')">
                        <span>Diagnostics</span>
                    </button>
                    <button type="button" class="dt-btn dt-btn-dark" style="height:32px;font-size:11px;padding:0 10px;display:inline-flex;align-items:center;gap:5px;" onclick="openConfigModal('${escHtml(slug)}', '${escHtml(name)}')">
                        <span>Masked Keys</span>
                    </button>
                </div>
            </div>
        </div>`;
    }

    async function hydrateLogsPage() {
        const tableBody = document.querySelector('table.adm-table tbody');
        const form = document.querySelector('form[method="GET"]');
        if (!tableBody) return;
        const slugSel = form?.querySelector('select[name="slug"]');
        const statusSel = form?.querySelector('select[name="status"]');
        const limitSel = form?.querySelector('select[name="limit"]');
        const slugVal = slugSel?.value || new URLSearchParams(window.location.search).get('slug') || 'all';
        const statusVal = statusSel?.value || new URLSearchParams(window.location.search).get('status') || 'all';
        const limitVal = limitSel?.value || new URLSearchParams(window.location.search).get('limit') || '50';
        try {
            const res = await fetch(
                `/api/integrations.php?action=logs&slug=${encodeURIComponent(slugVal)}&status=${encodeURIComponent(statusVal)}&limit=${encodeURIComponent(limitVal)}&_ts=${Date.now()}`,
                { credentials: 'same-origin', cache: 'no-store' }
            );
            const data = await res.json().catch(() => null);
            if (!res.ok || !data || !data.success) return;
            const rows = Array.isArray(data.logs) ? data.logs : [];
            const cnt = data.counts || {};
            let kpiBar = document.getElementById('itgLogsKpiBar');
            if (!kpiBar && form) {
                kpiBar = document.createElement('div');
                kpiBar.id = 'itgLogsKpiBar';
                kpiBar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;';
                form.parentNode.insertBefore(kpiBar, form);
            }
            if (kpiBar) {
                const pill = (lbl, val, bg, fg) =>
                    `<div style="background:${bg};color:${fg};padding:7px 13px;border-radius:999px;font-size:0.75rem;font-weight:800;">${lbl}: ${Number(val || 0)}</div>`;
                kpiBar.innerHTML =
                    pill('Total Events', cnt.total, '#F1F5F9', '#0F172A') +
                    pill('Webhooks', cnt.webhooks, '#EFF6FF', '#1D4ED8') +
                    pill('Messages', cnt.messages, '#ECFDF5', '#15803D') +
                    pill('Shipping', cnt.shipping, '#FFFBEB', '#B45309') +
                    pill('Errors', cnt.errors, '#FEF2F2', '#DC2626');
            }
            if (!rows.length) {
                tableBody.innerHTML =
                    '<tr><td colspan="9" style="text-align:center;padding:32px;color:#64748B;">No live logs matching this filter in Cloudflare D1.</td></tr>';
                return;
            }
            tableBody.innerHTML = rows
                .map((lg) => {
                    const isOk = lg.status === 'success';
                    const isWarn = lg.status === 'warning';
                    const badgeBg = isOk ? '#DCFCE7' : isWarn ? '#FEF3C7' : '#FEF2F2';
                    const badgeFg = isOk ? '#15803D' : isWarn ? '#B45309' : '#DC2626';
                    const encoded = encodeURIComponent(String(lg.payload_summary || ''));
                    const titleEnc = encodeURIComponent(`${lg.id} · ${lg.integration_slug} · ${lg.action}`);
                    return `<tr style="border-bottom:1px solid #F1F5F9;font-size:0.8rem;cursor:pointer;" onclick="window.__itgShowLogPayload('${titleEnc}','${encoded}')">
                        <td style="padding:11px 14px;color:#64748B;font-weight:700;white-space:nowrap;">${escHtml(lg.id)}</td>
                        <td style="padding:11px 14px;color:#475569;font-size:0.74rem;white-space:nowrap;">${escHtml(fmtTs(lg.created_at))}</td>
                        <td style="padding:11px 14px;font-weight:800;color:#111827;text-transform:uppercase;white-space:nowrap;">${escHtml(lg.integration_slug)}</td>
                        <td style="padding:11px 14px;font-weight:600;color:#0F172A;">${escHtml(lg.action)}</td>
                        <td style="padding:11px 14px;font-family:monospace;font-size:0.73rem;color:#1D4ED8;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(lg.endpoint || '—')}</td>
                        <td style="padding:11px 14px;font-weight:700;color:#475569;white-space:nowrap;">${lg.latency_ms ? `${Number(lg.latency_ms)} ms` : escHtml(String(lg.source || '').toUpperCase())}</td>
                        <td style="padding:11px 14px;white-space:nowrap;"><span style="background:${badgeBg};color:${badgeFg};padding:2px 8px;border-radius:4px;font-size:0.71rem;font-weight:800;">${escHtml(String(lg.http_status || ''))} ${escHtml(String(lg.raw_status || lg.status || '').toUpperCase())}</span></td>
                        <td style="padding:11px 14px;font-family:monospace;font-size:0.72rem;color:#64748B;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(lg.payload_summary || 'Click to inspect')}</td>
                        <td style="padding:11px 14px;color:#1D4ED8;font-size:0.73rem;font-weight:700;white-space:nowrap;">Inspect</td>
                    </tr>`;
                })
                .join('');
        } catch {
            // Leave existing state
        }
    }

    async function hydrateWebhooksPage(itgMap) {
        const tables = document.querySelectorAll('table.adm-table');
        if (tables.length < 2) return;
        const listenerBody = tables[0].querySelector('tbody');
        const ledgerBody = tables[1].querySelector('tbody');
        if (listenerBody) {
            const slugOrder = ['razorpay', 'delhivery', 'whatsapp_cloud', 'cashfree'];
            let activeCount = 0;
            const trs = listenerBody.querySelectorAll('tr');
            trs.forEach((tr, idx) => {
                const key = slugOrder[idx];
                const it = itgMap.get(key) || (key === 'whatsapp_cloud' ? itgMap.get('whatsapp') : null);
                if (!it) return;
                const enabled = Number(it.is_enabled || 0) === 1;
                const ready = Boolean(it.configured && it.has_webhook_secret);
                if (enabled && it.configured) activeCount++;
                const badgeEl = tr.querySelector('.itg-status-badge');
                if (badgeEl) {
                    const cls = enabled && ready ? 'active' : 'inactive';
                    const lbl =
                        enabled && ready
                            ? 'Signed & Active'
                            : enabled && it.configured
                              ? 'Active (Add Secret)'
                              : it.configured
                                ? 'Saved (Off)'
                                : 'Unconfigured';
                    badgeEl.className = `itg-status-badge ${cls}`;
                    badgeEl.innerHTML =
                        cls === 'active' ? `<span class="itg-pulse-dot"></span> ${lbl}` : lbl;
                }
                const lastDiv = tr.querySelector('td div');
                if (lastDiv && it.last_event_at) {
                    lastDiv.textContent = `Last activity: ${fmtTs(it.last_event_at)} (${it.last_event_status || 'OK'})`;
                }
            });
            const hdrCount = tables[0]
                .closest('div')
                ?.parentElement?.querySelector('span[style*="font-weight:700"]');
            if (hdrCount && /Endpoints/i.test(hdrCount.textContent || '')) {
                hdrCount.textContent = `${activeCount}/${trs.length} Active Endpoints`;
                hdrCount.style.color = activeCount > 0 ? '#15803D' : '#B45309';
            }
        }
        if (ledgerBody) {
            try {
                const res = await fetch(`/api/integrations.php?action=logs&limit=20&_ts=${Date.now()}`, {
                    credentials: 'same-origin',
                    cache: 'no-store',
                });
                const data = await res.json().catch(() => null);
                if (!res.ok || !data || !data.success) return;
                const whRows = (data.logs || []).filter((x) => x.source === 'webhook').slice(0, 12);
                const rowsToShow = whRows.length ? whRows : (data.logs || []).slice(0, 10);
                if (!rowsToShow.length) {
                    ledgerBody.innerHTML =
                        '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No webhook activity recorded in Cloudflare D1 yet.</td></tr>';
                    return;
                }
                ledgerBody.innerHTML = rowsToShow
                    .map((lg) => {
                        const isOk = lg.status === 'success';
                        const encoded = encodeURIComponent(String(lg.payload_summary || ''));
                        const titleEnc = encodeURIComponent(`${lg.id} · ${lg.integration_slug} · ${lg.action}`);
                        return `<tr style="border-bottom:1px solid #F1F5F9;font-size:0.81rem;cursor:pointer;" onclick="window.__itgShowLogPayload('${titleEnc}','${encoded}')">
                            <td style="padding:11px 16px;color:#64748B;font-size:0.74rem;white-space:nowrap;">${escHtml(fmtTs(lg.created_at))}</td>
                            <td style="padding:11px 16px;font-weight:800;text-transform:uppercase;color:#111827;">${escHtml(lg.integration_slug)}</td>
                            <td style="padding:11px 16px;font-weight:600;color:#0F172A;">${escHtml(lg.action)}</td>
                            <td style="padding:11px 16px;font-family:monospace;font-size:0.73rem;color:#475569;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(lg.payload_summary || '—')}</td>
                            <td style="padding:11px 16px;"><span style="background:${isOk ? '#DCFCE7' : '#FEF2F2'};color:${isOk ? '#15803D' : '#DC2626'};padding:2px 8px;border-radius:4px;font-size:0.72rem;font-weight:800;">${escHtml(String(lg.http_status || 200))}</span></td>
                            <td style="padding:11px 16px;color:#1D4ED8;font-size:0.74rem;font-weight:700;">View</td>
                        </tr>`;
                    })
                    .join('');
            } catch {
                // Keep existing state
            }
        }
    }

    async function hydrateIntegrationsPage() {
        const path = String(window.location.pathname || '').toLowerCase();
        if (path.includes('/integrations/logs')) {
            await hydrateLogsPage();
            return;
        }
        try {
            const res = await fetch(`/api/integrations.php?_ts=${Date.now()}`, {
                credentials: 'same-origin',
                cache: 'no-store',
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data || !data.success || !Array.isArray(data.integrations)) return;
            const itgMap = new Map();
            data.integrations.forEach((it) => {
                itgMap.set(String(it.integration_key || it.slug || '').toLowerCase(), it);
            });
            if (path.includes('/integrations/webhooks')) {
                await hydrateWebhooksPage(itgMap);
                return;
            }
            // Hydrate existing card DOM nodes
            document.querySelectorAll('.itg-card[id^="card-"]').forEach((card) => {
                const slug = card.id.replace(/^card-/, '').toLowerCase();
                const item = itgMap.get(slug);
                if (item) applyCardHydration(card, item);
            });
            // On messaging.php, also append any other messaging gateways from D1 (Resend, MSG91, Fast2SMS, SMTP)
            if (path.includes('/integrations/messaging')) {
                const wa = itgMap.get('whatsapp_cloud') || itgMap.get('whatsapp');
                const bannerBadge = document.getElementById('waOfficialBannerBadge');
                if (bannerBadge && wa) {
                    const ok = Number(wa.is_enabled || 0) === 1 && wa.configured;
                    bannerBadge.className = `itg-status-badge ${ok ? 'active' : 'inactive'}`;
                    bannerBadge.innerHTML = ok
                        ? '<span class="itg-pulse-dot"></span> Cloud API Active'
                        : wa.configured
                          ? 'Saved (Toggle ON)'
                          : 'Setup Required';
                }
                const grid = document.querySelector('.itg-cards-grid');
                if (grid) {
                    data.integrations
                        .filter((it) => String(it.category || '').toLowerCase() === 'messaging')
                        .forEach((it) => {
                            const slug = String(it.integration_key || it.slug || '').toLowerCase();
                            if (!document.getElementById(`card-${slug}`)) {
                                grid.insertAdjacentHTML('beforeend', renderMessagingCardHtml(it));
                            }
                        });
                }
            }
        } catch {
            // Keep existing DOM safely
        }
    }

    window.__itgShowLogPayload = function (titleEnc, payloadEnc) {
        try {
            openPayloadModal(decodeURIComponent(titleEnc || ''), decodeURIComponent(payloadEnc || ''));
        } catch {
            openPayloadModal('Log Detail', String(payloadEnc || ''));
        }
    };

    document.addEventListener('DOMContentLoaded', function () {
        const path = String(window.location.pathname || '').toLowerCase();
        if (path.includes('/integrations/logs')) {
            const form = document.querySelector('form[method="GET"]');
            if (form) {
                form.addEventListener('submit', function (e) {
                    e.preventDefault();
                    hydrateLogsPage();
                });
            }
        }
        hydrateIntegrationsPage();
    });
})();
