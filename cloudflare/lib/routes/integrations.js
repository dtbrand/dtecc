/**
 * Admin Integrations Route Handler (/api/integrations.php).
 * Extracted from routes/admin-reports.js to keep route modules compact and maintainable.
 */

import { jsonResponse, readRequestBody, requireAdminPermission, verifyToken } from '../utils.js';
import { getStorageStatus } from '../storage.js';
import { maskSecret } from '../ai-service.js';
import { resolveWhatsAppCloudConfig } from './whatsapp.js';

export async function handleIntegrationsRoute(request, url, env, session, { verifyAdminCsrf } = {}) {
        const INTEGRATIONS_ALLOWLIST = {
            razorpay: [
                'api_key',
                'api_secret',
                'key_id',
                'key_secret',
                'webhook_secret',
                'mode',
                'auto_capture',
                'currency',
                'secret_ref',
            ],
            cashfree: [
                'app_id',
                'api_key',
                'api_secret',
                'secret_key',
                'webhook_secret',
                'mode',
                'currency',
                'secret_ref',
            ],
            delhivery: [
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
                'api_key',
                'token',
                'surface_mode',
                'secret_ref',
            ],
            bluedart: ['api_key', 'license_key', 'login_id', 'customer_code', 'origin_area', 'mode', 'secret_ref'],
            tci: ['api_key', 'token', 'account_id', 'customer_code', 'mode', 'secret_ref'],
            shiprocket: ['email', 'api_key', 'token', 'pickup_location', 'channel_id', 'secret_ref'],
            whatsapp: [
                'access_token',
                'phone_number_id',
                'waba_id',
                'app_secret',
                'webhook_verify_token',
                'api_version',
                'secret_ref',
            ],
            whatsapp_cloud: [
                'access_token',
                'phone_number_id',
                'waba_id',
                'app_secret',
                'webhook_verify_token',
                'api_version',
                'secret_ref',
            ],
            email: ['host', 'port', 'encryption', 'username', 'password', 'from_email', 'from_name', 'secret_ref'],
            resend_email: ['api_key', 'from_email', 'from_name', 'mode'],
            sms: ['api_key', 'auth_key', 'sender_id', 'dlt_entity_id', 'template_id', 'route', 'secret_ref'],
            msg91_sms: ['auth_key', 'template_id', 'sender_id', 'dlt_entity_id', 'widget_id', 'widget_token_auth', 'mode'],
            fast2sms: ['api_key', 'sender_id', 'template_id', 'route', 'mode'],
            google_oauth: ['client_id', 'redirect_uri', 'mode'],
            firebase_auth: ['web_api_key', 'auth_domain', 'project_id', 'mode'],
            sentry: ['dsn_env_var', 'environment', 'traces_sample_rate'],
            cloudflare_d1: ['database_name', 'mode'],
            cloudflare_kv: ['namespace_binding', 'ttl_seconds'],
        };
        const DEFAULT_INTEGRATION_META = [
            { key: 'razorpay', name: 'Razorpay Payments', category: 'payment', description: 'Cards, UPI, NetBanking & Webhooks with HMAC verification.' },
            { key: 'cashfree', name: 'Cashfree Payments', category: 'payment', description: 'Indian payment gateway with instant settlement & webhooks.' },
            { key: 'delhivery', name: 'Delhivery Express', category: 'shipping', description: 'Surface & Express parcel AWB creation, rates & live tracking.' },
            { key: 'bluedart', name: 'BlueDart Courier', category: 'shipping', description: 'Air & surface priority shipping with automated tracking.' },
            { key: 'shiprocket', name: 'Shiprocket Aggregator', category: 'shipping', description: 'Multi-courier aggregator for labels, pickup & NDR.' },
            { key: 'tci', name: 'TCI Freight (B2B)', category: 'shipping', description: 'Bulk B2B saree bales & godown-to-godown transport tracking.' },
            { key: 'whatsapp_cloud', name: 'WhatsApp Business Cloud (Meta)', category: 'messaging', description: 'Official Meta WABA Cloud API for order alerts, OTP & Team Inbox.' },
            { key: 'resend_email', name: 'Resend Email & Marketing', category: 'messaging', description: 'Transactional Email OTP & bulk email marketing campaigns.' },
            { key: 'msg91_sms', name: 'MSG91 Branded SMS OTP (DLT)', category: 'messaging', description: 'TRAI DLT-registered Indian brand sender (DTBRND) OTP SMS.' },
            { key: 'fast2sms', name: 'Fast2SMS OTP Gateway', category: 'messaging', description: 'Fast Indian OTP SMS delivery fallback.' },
            { key: 'email', name: 'SMTP / Custom Mail Server', category: 'messaging', description: 'Hostinger or Google Workspace SMTP mail configuration.' },
            { key: 'google_oauth', name: 'Google Sign-In (OAuth 2.0)', category: 'auth', description: 'Continue with Google one-tap login & verified email signup.' },
            { key: 'firebase_auth', name: 'Google Firebase Phone OTP', category: 'auth', description: 'Google-managed mobile SMS OTP verification.' },
        ];
        const INTEGRATIONS_SECRET_RE =
            /(secret|token|password|passphrase|private_key|api_key|key_secret|auth_key|access_token)/i;
        const maskIntegrationRow = (row) => {
            if (!row || typeof row !== 'object') return {};
            const key = String(row.integration_key || row.slug || '').toLowerCase();
            let parsed = {};
            try {
                parsed = JSON.parse(row.config_json || '{}') || {};
            } catch {
                parsed = {};
            }
            const allowedKeys = INTEGRATIONS_ALLOWLIST[key] || Object.keys(parsed);
            const masked = {};
            for (const [k, v] of Object.entries(parsed)) {
                masked[k] = INTEGRATIONS_SECRET_RE.test(k) && v ? maskSecret(String(v)) : v;
            }
            return {
                ...row,
                slug: key,
                allowed_keys: allowedKeys,
                config: masked,
                config_json: JSON.stringify(masked),
            };
        };

        if (request.method === 'POST') {
            const denyPerm = await requireAdminPermission(
                env,
                session,
                'integrations',
                'manage_integrations',
                'modify integrations'
            );
            if (denyPerm) return denyPerm;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            const slug = String(body.slug || body.integration_key || '')
                .trim()
                .toLowerCase();
            if (action === 'toggle') {
                if (!slug) return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                const enabledVal = Number(body.is_enabled) ? 1 : 0;
                const existingRow = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? LIMIT 1')
                    .bind(slug)
                    .first();
                if (existingRow) {
                    let cfgObj = {};
                    try {
                        cfgObj = JSON.parse(existingRow.config_json || '{}') || {};
                    } catch {
                        cfgObj = {};
                    }
                    const hasAnyCfg = Object.values(cfgObj).some((v) => String(v ?? '').trim() !== '');
                    const nextStatus = enabledVal
                        ? hasAnyCfg
                            ? 'configured'
                            : 'active'
                        : hasAnyCfg
                          ? 'configured'
                          : 'unconfigured';
                    await env.DB.prepare(
                        'UPDATE integrations SET is_enabled = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                    )
                        .bind(enabledVal, nextStatus, slug)
                        .run();
                    return jsonResponse({
                        success: true,
                        slug,
                        is_enabled: Boolean(enabledVal),
                        status: nextStatus,
                        message: `${existingRow.name || slug} ${enabledVal ? 'activated' : 'deactivated'}.`,
                    });
                }
                const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
                if (!meta) {
                    return jsonResponse({ success: false, message: 'Integration not found.' }, 404);
                }
                await env.DB.prepare(
                    'INSERT INTO integrations (integration_key, name, category, description, config_json, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)'
                )
                    .bind(slug, meta.name, meta.category, meta.description, '{}', enabledVal, enabledVal ? 'active' : 'unconfigured')
                    .run();
                return jsonResponse({
                    success: true,
                    slug,
                    is_enabled: Boolean(enabledVal),
                    status: enabledVal ? 'active' : 'unconfigured',
                    message: `${meta.name} ${enabledVal ? 'activated' : 'deactivated'}.`,
                });
            }
            if (action === 'test_connection' || action === 'run_diagnostics') {
                if (!slug) {
                    return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                }
                const lookupSlug = slug === 'whatsapp' ? 'whatsapp_cloud' : slug;
                const row = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1')
                    .bind(slug, lookupSlug)
                    .first();
                if (!row) {
                    return jsonResponse({ success: false, message: `Unknown integration '${slug}'.` }, 404);
                }
                const dbIntegrationKey = String(row.integration_key || lookupSlug);
                const t0 = Date.now();
                let cfg = {};
                try {
                    cfg = JSON.parse(row.config_json || '{}') || {};
                } catch {
                    cfg = {};
                }
                const storageInfo = getStorageStatus(env);
                const dlvToken =
                    slug === 'delhivery'
                        ? String(
                              cfg.api_token ||
                                  cfg.token ||
                                  cfg.api_key ||
                                  env.DELHIVERY_API_TOKEN ||
                                  env.DELHIVERY_TOKEN ||
                                  env.DELHIVERY_API_KEY ||
                                  ''
                          ).trim()
                        : '';
                const hasEnvCred =
                    (slug === 'razorpay' && Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET)) ||
                    (slug === 'cashfree' && Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY)) ||
                    (slug === 'delhivery' && Boolean(dlvToken)) ||
                    (dbIntegrationKey === 'whatsapp_cloud' && Boolean(env.WA_ACCESS_TOKEN || cfg.access_token)) ||
                    (slug === 'cloudflare_d1' && Boolean(env.DB)) ||
                    (slug === 'cloudflare_kv' && Boolean(storageInfo.kv)) ||
                    Object.keys(cfg).some((k) => Boolean(cfg[k]));
                await env.DB.prepare('SELECT 1 AS ok').first();

                // Real live Meta WhatsApp Cloud API probe (phone + account mode + token scopes)
                if (slug === 'whatsapp_cloud' || slug === 'whatsapp') {
                    const waCfg = await resolveWhatsAppCloudConfig(env);
                    if (waCfg.configured) {
                        const wStart = Date.now();
                        const probeUrl = `https://graph.facebook.com/${waCfg.apiVersion}/${encodeURIComponent(waCfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,account_mode,status,code_verification_status`;
                        try {
                            const [wResp, pResp] = await Promise.all([
                                fetch(probeUrl, {
                                    method: 'GET',
                                    headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                                    signal: AbortSignal.timeout(8000),
                                }),
                                fetch(`https://graph.facebook.com/${waCfg.apiVersion}/me/permissions`, {
                                    method: 'GET',
                                    headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                                    signal: AbortSignal.timeout(6000),
                                }).catch(() => null),
                            ]);
                            const wMs = Math.max(1, Date.now() - wStart);
                            const wj = await wResp.json().catch(() => ({}));
                            let grantedScopes = [];
                            let scopesChecked = false;
                            if (pResp && pResp.ok) {
                                const pj = await pResp.json().catch(() => ({}));
                                if (Array.isArray(pj?.data)) {
                                    scopesChecked = true;
                                    grantedScopes = pj.data
                                        .filter((p) => String(p.status || '').toLowerCase() === 'granted')
                                        .map((p) => String(p.permission || ''));
                                }
                            }
                            const missingScopes = scopesChecked
                                ? ['whatsapp_business_messaging', 'whatsapp_business_management'].filter(
                                      (req) => !grantedScopes.includes(req)
                                  )
                                : [];
                            if (wResp.ok && wj?.id) {
                                const disp = String(wj.display_phone_number || waCfg.phoneNumberId);
                                const vName = String(wj.verified_name || "DT Brand's");
                                const qr = String(wj.quality_rating || 'UNKNOWN');
                                const acctMode = String(wj.account_mode || '').toUpperCase();
                                const numStatus = String(wj.status || '').toUpperCase();
                                const whReady = Boolean(waCfg.verifyToken && waCfg.appSecret);
                                const scopeWarn = missingScopes.length
                                    ? ` • MISSING TOKEN PERMISSION(S): ${missingScopes.join(', ')} (causes [#100] Authorization Error on send!)`
                                    : '';
                                await env.DB.prepare(
                                    "UPDATE integrations SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?"
                                )
                                    .bind(dbIntegrationKey)
                                    .run();
                                return jsonResponse({
                                    success: missingScopes.length === 0,
                                    slug,
                                    status: missingScopes.length ? 'missing_scope' : 'connected',
                                    configured: true,
                                    http_status: wResp.status,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    display_phone_number: disp,
                                    verified_name: vName,
                                    quality_rating: qr,
                                    account_mode: acctMode || undefined,
                                    number_status: numStatus || undefined,
                                    granted_scopes: grantedScopes,
                                    missing_scopes: missingScopes,
                                    webhook_signed_ready: whReady,
                                    message: missingScopes.length
                                        ? `Token connected to ${vName} (${disp}), BUT missing: ${missingScopes.join(', ')}. Regenerate System User token with whatsapp_business_messaging enabled.`
                                        : `Meta WhatsApp connected! ${vName} (${disp} • Quality: ${qr}${acctMode ? ' • ' + acctMode : ''}${numStatus ? ' • ' + numStatus : ''}) in ${wMs}ms${whReady ? ' • Webhook secured.' : ' • Add Webhook Verify Token & App Secret.'}${scopeWarn}`,
                                });
                            }
                            const mErr = String(wj?.error?.message || `Meta Graph HTTP ${wResp.status}`).slice(0, 180);
                            return jsonResponse(
                                {
                                    success: false,
                                    slug,
                                    status: 'auth_failed',
                                    configured: true,
                                    http_status: wResp.status,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    message: `Meta WhatsApp rejected token/phone ID (HTTP ${wResp.status}): ${mErr}`,
                                },
                                wResp.status >= 400 && wResp.status < 500 ? wResp.status : 502
                            );
                        } catch (err) {
                            const wMs = Math.max(1, Date.now() - wStart);
                            return jsonResponse(
                                {
                                    success: false,
                                    slug,
                                    status: 'unreachable',
                                    configured: true,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    message: `Could not reach Meta Graph API: ${String(err?.message || 'timeout')}`,
                                },
                                502
                            );
                        }
                    }
                }

                // Real live Delhivery One API probe via official Pincode Serviceability endpoint
                if (slug === 'delhivery' && dlvToken && !dlvToken.includes('fixture')) {
                    const dlvMode =
                        String(cfg.mode || 'live')
                            .trim()
                            .toLowerCase() === 'sandbox'
                            ? 'sandbox'
                            : 'live';
                    const dlvBase =
                        dlvMode === 'sandbox'
                            ? 'https://staging-express.delhivery.com'
                            : 'https://track.delhivery.com';
                    const probeUrl = `${dlvBase}/c/api/pin-codes/json/?filter_codes=395002`;
                    const pStart = Date.now();
                    try {
                        const ctrl = new AbortController();
                        const timer = setTimeout(() => ctrl.abort(), 8000);
                        const resp = await fetch(probeUrl, {
                            method: 'GET',
                            headers: {
                                Authorization: `Token ${dlvToken}`,
                                Accept: 'application/json',
                            },
                            signal: ctrl.signal,
                        });
                        clearTimeout(timer);
                        const pMs = Date.now() - pStart;
                        if (resp.ok) {
                            const j = await resp.json().catch(() => ({}));
                            const codes = Array.isArray(j?.delivery_codes) ? j.delivery_codes.length : 0;
                            let mcpNote = '';
                            let mcpStatus = 'not_configured';
                            const mcpClientId = String(cfg.d1_client_id || '').trim();
                            const mcpSecret = String(cfg.d1_client_secret || '').trim();
                            const mcpAuthBase = String(cfg.d1_auth_url || '').trim().replace(/\/+$/, '');
                            const mcpRealm = String(cfg.d1_realm || '').trim();
                            if (mcpClientId && mcpSecret && mcpAuthBase && mcpRealm) {
                                try {
                                    const au = new URL(mcpAuthBase);
                                    if (au.protocol === 'https:' && au.hostname === 'ucp-auth.delhivery.com') {
                                        const tCtrl = new AbortController();
                                        const tTimer = setTimeout(() => tCtrl.abort(), 6000);
                                        const tokUrl = `${mcpAuthBase.replace(/\/realms\/.*$/i, '')}/realms/${encodeURIComponent(mcpRealm)}/protocol/openid-connect/token`;
                                        const tokBody = new URLSearchParams({
                                            grant_type: 'client_credentials',
                                            client_id: mcpClientId,
                                            client_secret: mcpSecret,
                                        });
                                        let tokRes;
                                        try {
                                            tokRes = await fetch(tokUrl, {
                                                method: 'POST',
                                                headers: {
                                                    'Content-Type': 'application/x-www-form-urlencoded',
                                                    Accept: 'application/json',
                                                },
                                                body: tokBody.toString(),
                                                signal: tCtrl.signal,
                                            });
                                            if (tokRes.status === 401) {
                                                const basicAuth = btoa(`${mcpClientId}:${mcpSecret}`);
                                                tokRes = await fetch(tokUrl, {
                                                    method: 'POST',
                                                    headers: {
                                                        Authorization: `Basic ${basicAuth}`,
                                                        'Content-Type': 'application/x-www-form-urlencoded',
                                                        Accept: 'application/json',
                                                    },
                                                    body: 'grant_type=client_credentials',
                                                    signal: tCtrl.signal,
                                                });
                                            }
                                        } finally {
                                            clearTimeout(tTimer);
                                        }
                                        if (tokRes.ok) {
                                            mcpStatus = 'connected';
                                            mcpNote = ' • MCP OAuth connected!';
                                        } else {
                                            const ej = await tokRes.json().catch(() => ({}));
                                            const safeReason = String(ej?.error_description || ej?.error || '')
                                                .replace(mcpSecret, '[REDACTED]')
                                                .slice(0, 120);
                                            mcpStatus = `auth_failed_${tokRes.status}`;
                                            mcpNote = ` • MCP OAuth returned HTTP ${tokRes.status}${safeReason ? ` (${safeReason})` : ' (check D1_CLIENT_SECRET/D1_REALM)'}.`;
                                        }
                                    } else {
                                        mcpStatus = 'blocked_host';
                                        mcpNote = ' • MCP Auth URL must use https://ucp-auth.delhivery.com.';
                                    }
                                } catch {
                                    mcpStatus = 'unreachable';
                                    mcpNote = ' • MCP OAuth endpoint unreachable.';
                                }
                            }
                            await env.DB.prepare(
                                "UPDATE integrations SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE integration_key = 'delhivery'"
                            ).run();
                            return jsonResponse({
                                success: true,
                                slug,
                                status: 'connected',
                                mode: dlvMode,
                                configured: true,
                                mcp_status: mcpStatus,
                                http_status: resp.status,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: `Delhivery One (${dlvMode}) connected! Surat hub (395002) returned ${codes} serviceable record(s) in ${pMs}ms.${mcpNote}`,
                            });
                        }
                        const errMsg =
                            resp.status === 401 || resp.status === 403
                                ? `Delhivery One rejected the API Token (HTTP ${resp.status}). Copy your active token from one.delhivery.com → Settings → API Setup.`
                                : `Delhivery One returned HTTP ${resp.status} (${dlvMode}). Verify mode (live vs sandbox) and token.`;
                        return jsonResponse(
                            {
                                success: false,
                                slug,
                                status: 'auth_failed',
                                mode: dlvMode,
                                configured: true,
                                http_status: resp.status,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: errMsg,
                            },
                            resp.status >= 400 && resp.status < 500 ? resp.status : 502
                        );
                    } catch (err) {
                        const pMs = Date.now() - pStart;
                        return jsonResponse(
                            {
                                success: false,
                                slug,
                                status: 'unreachable',
                                mode: dlvMode,
                                configured: true,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: `Could not reach Delhivery One (${dlvMode}): ${String(err?.message || 'timeout')}`,
                            },
                            502
                        );
                    }
                }

                const elapsedMs = Math.max(1, Date.now() - t0);
                const liveStatus = hasEnvCred ? 'configured' : 'unconfigured';
                await env.DB.prepare(
                    'UPDATE integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                )
                    .bind(liveStatus, dbIntegrationKey)
                    .run();
                return jsonResponse(
                    {
                        success: hasEnvCred,
                        slug,
                        status: liveStatus,
                        configured: hasEnvCred,
                        http_status: hasEnvCred ? 200 : 422,
                        latency_ms: elapsedMs,
                        probe_ms: elapsedMs,
                        tested_at: new Date().toISOString(),
                        message: hasEnvCred
                            ? `Verified ${slug} configuration readiness in D1.`
                            : `Integration '${slug}' has no active credentials configured.`,
                    },
                    hasEnvCred ? 200 : 422
                );
            }
            if (action === 'save_config') {
                if (!slug) {
                    return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                }
                const allowedKeys = INTEGRATIONS_ALLOWLIST[slug];
                if (!allowedKeys) {
                    return jsonResponse(
                        { success: false, message: `Integration '${slug}' does not allow configuration writes.` },
                        400
                    );
                }
                const lookupSlug = slug === 'whatsapp' ? 'whatsapp_cloud' : slug;
                const row = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1')
                    .bind(slug, lookupSlug)
                    .first();
                const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
                if (!row && !meta) {
                    return jsonResponse({ success: false, message: `Integration '${slug}' not found.` }, 404);
                }
                const rawIncoming =
                    body.config && typeof body.config === 'object' && !Array.isArray(body.config)
                        ? body.config
                        : Object.fromEntries(
                              Object.entries(body).filter(
                                  ([k]) => !['action', 'slug', 'integration_key', 'csrf_token', '_csrf'].includes(k)
                              )
                          );
                let existingCfg = {};
                try {
                    existingCfg = JSON.parse(row?.config_json || '{}') || {};
                } catch {
                    existingCfg = {};
                }
                const merged = {};
                for (const [ek, ev] of Object.entries(existingCfg)) {
                    if (allowedKeys.includes(ek)) merged[ek] = ev;
                }
                for (const [kRaw, v] of Object.entries(rawIncoming)) {
                    const k = String(kRaw || '').trim();
                    if (!k || !allowedKeys.includes(k)) {
                        return jsonResponse(
                            {
                                success: false,
                                message: `Rejected unallowlisted configuration key '${k}' for '${slug}'.`,
                            },
                            400
                        );
                    }
                    if (v !== null && typeof v === 'object') {
                        return jsonResponse({ success: false, message: `Invalid non-scalar value for '${k}'.` }, 400);
                    }
                    if (k === 'port' && String(v ?? '') !== '' && (Number(v) < 1 || Number(v) > 65535)) {
                        return jsonResponse({ success: false, message: 'SMTP port must be between 1 and 65535.' }, 400);
                    }
                    if (
                        k === 'mode' &&
                        String(v ?? '').trim() !== '' &&
                        !['sandbox', 'test', 'live', 'production', 'production_hardened'].includes(
                            String(v || '')
                                .trim()
                                .toLowerCase()
                        )
                    ) {
                        return jsonResponse({ success: false, message: 'Invalid integration mode.' }, 400);
                    }
                    if (k === 'host') {
                        const cleanHost = String(v || '')
                            .trim()
                            .toLowerCase();
                        if (
                            cleanHost &&
                            (!/^[a-z0-9.-]{3,128}$/.test(cleanHost) ||
                                cleanHost === 'localhost' ||
                                cleanHost.endsWith('.internal'))
                        ) {
                            return jsonResponse({ success: false, message: 'Invalid SMTP host.' }, 400);
                        }
                    }
                    const sVal = v === null || v === undefined ? '' : String(v).trim();
                    if (sVal.includes('••••')) {
                        if (Object.prototype.hasOwnProperty.call(existingCfg, k)) {
                            merged[k] = existingCfg[k];
                        }
                    } else {
                        merged[k] = typeof v === 'boolean' || typeof v === 'number' ? v : sVal;
                    }
                }
                const hasAnyVal = Object.values(merged).some((val) => String(val ?? '').trim() !== '');
                if (row) {
                    await env.DB.prepare(
                        'UPDATE integrations SET config_json = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                    )
                        .bind(JSON.stringify(merged), hasAnyVal ? 'configured' : 'unconfigured', slug)
                        .run();
                } else {
                    await env.DB.prepare(
                        'INSERT INTO integrations (integration_key, name, category, description, config_json, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)'
                    )
                        .bind(
                            slug,
                            meta.name,
                            meta.category,
                            meta.description,
                            JSON.stringify(merged),
                            hasAnyVal ? 1 : 0,
                            hasAnyVal ? 'configured' : 'unconfigured'
                        )
                        .run();
                }
                return jsonResponse({
                    success: true,
                    slug,
                    status: hasAnyVal ? 'configured' : 'unconfigured',
                    saved_keys: Object.keys(merged),
                    message: 'Integration settings saved.',
                });
            }
            return jsonResponse({ success: false, message: 'Unknown integration action.' }, 400);
        }

        const denyView = await requireAdminPermission(env, session, 'integrations', 'view', 'view integrations');
        if (denyView) return denyView;
        const action = String(url.searchParams.get('action') || '').trim();
        const slug = String(url.searchParams.get('slug') || '')
            .trim()
            .toLowerCase();
        if (action === 'run_diagnostics' || action === 'test_connection') {
            return jsonResponse(
                { success: false, message: 'Live diagnostics and connection tests require POST.' },
                405
            );
        }
        if (action === 'logs') {
            const filterSlug = String(url.searchParams.get('slug') || 'all')
                .trim()
                .toLowerCase();
            const filterStatus = String(url.searchParams.get('status') || 'all')
                .trim()
                .toLowerCase();
            const limit = Math.max(10, Math.min(200, parseInt(String(url.searchParams.get('limit') || '50'), 10) || 50));
            const [whRes, msgRes, shipRes] = await Promise.all([
                env.DB.prepare('SELECT id, provider, event_type, status_code, verified, payload_json, created_at FROM webhook_logs ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare('SELECT id, channel, recipient, template_key, subject, content, provider, status, error_message, created_at FROM notifications_log ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare('SELECT id, event_type, carrier, awb_number, order_number, admin_user, details, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
            ]);
            const redactLogText = (s) =>
                String(s || '')
                    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ••••')
                    .replace(/Token\s+[A-Za-z0-9._\-]+/gi, 'Token ••••')
                    .replace(/"(access_token|app_secret|api_token|secret|password|verify_token|webhook_verify_token|d1_client_secret)"\s*:\s*"[^"]*"/gi, '"$1":"••••"')
                    .slice(0, 1200);
            const merged = [];
            for (const w of whRes.results || []) {
                const code = Number(w.status_code || 0);
                const st = code >= 200 && code < 300 ? 'success' : code >= 400 ? 'failed' : 'warning';
                merged.push({
                    id: `WH-${w.id}`,
                    source: 'webhook',
                    integration_slug: String(w.provider || 'webhook').toLowerCase(),
                    action: String(w.event_type || 'webhook'),
                    endpoint: `/api/webhooks/${String(w.provider || 'whatsapp').toLowerCase()}.php`,
                    http_status: code || 200,
                    verified: Number(w.verified || 0) === 1,
                    status: st,
                    payload_summary: redactLogText(w.payload_json || ''),
                    latency_ms: null,
                    created_at: String(w.created_at || ''),
                });
            }
            for (const m of msgRes.results || []) {
                const rawSt = String(m.status || 'queued').toLowerCase();
                const st = ['sent', 'delivered', 'read', 'success'].includes(rawSt)
                    ? 'success'
                    : rawSt === 'failed'
                      ? 'failed'
                      : 'warning';
                merged.push({
                    id: `MSG-${m.id}`,
                    source: 'message',
                    integration_slug: String(m.provider || m.channel || 'whatsapp').toLowerCase(),
                    action: `${String(m.channel || 'whatsapp').toUpperCase()} → ${String(m.recipient || '')}`,
                    endpoint: String(m.template_key || m.subject || ''),
                    http_status: st === 'success' ? 200 : st === 'failed' ? 422 : 202,
                    verified: st === 'success',
                    status: st,
                    raw_status: rawSt,
                    payload_summary: redactLogText(
                        [m.subject, m.content, m.error_message ? `ERROR: ${m.error_message}` : ''].filter(Boolean).join(' · ')
                    ),
                    latency_ms: null,
                    created_at: String(m.created_at || ''),
                });
            }
            for (const s of shipRes.results || []) {
                const code = Number(s.status_code || 200);
                const st = code >= 200 && code < 300 ? 'success' : code >= 400 ? 'failed' : 'warning';
                merged.push({
                    id: `SHP-${s.id}`,
                    source: 'shipping',
                    integration_slug: String(s.carrier || 'delhivery').toLowerCase(),
                    action: String(s.event_type || 'shipping_event'),
                    endpoint: [s.order_number, s.awb_number].filter(Boolean).join(' · ') || 'Delhivery One',
                    http_status: code,
                    verified: st === 'success',
                    status: st,
                    payload_summary: redactLogText(s.details || ''),
                    latency_ms: null,
                    created_at: String(s.created_at || ''),
                });
            }
            merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
            const slugMatches = (itemSlug, target) => {
                if (!target || target === 'all') return true;
                if (target === 'whatsapp' || target === 'whatsapp_cloud') {
                    return itemSlug.includes('whatsapp') || itemSlug === 'manual_wa_me';
                }
                if (target === 'email' || target === 'resend_email') {
                    return itemSlug.includes('email') || itemSlug.includes('resend') || itemSlug.includes('smtp');
                }
                if (target === 'sms' || target === 'msg91_sms' || target === 'fast2sms') {
                    return itemSlug.includes('sms') || itemSlug.includes('msg91') || itemSlug.includes('fast2sms');
                }
                return itemSlug.includes(target);
            };
            const filtered = merged.filter(
                (r) =>
                    slugMatches(r.integration_slug, filterSlug) &&
                    (filterStatus === 'all' || r.status === filterStatus)
            );
            const sliced = filtered.slice(0, limit);
            return jsonResponse({
                success: true,
                logs: sliced,
                counts: {
                    total: merged.length,
                    filtered: filtered.length,
                    webhooks: merged.filter((x) => x.source === 'webhook').length,
                    messages: merged.filter((x) => x.source === 'message').length,
                    shipping: merged.filter((x) => x.source === 'shipping').length,
                    errors: merged.filter((x) => x.status === 'failed').length,
                },
            });
        }
        if (action === 'detail' || action === 'diagnostics') {
            const item = slug
                ? await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? LIMIT 1')
                      .bind(slug)
                      .first()
                : null;
            const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
            if (slug && !item && !meta) {
                return jsonResponse({ success: false, message: 'Integration not found.' }, 404);
            }
            const baseRow =
                item ||
                (meta
                    ? {
                          integration_key: meta.key,
                          name: meta.name,
                          category: meta.category,
                          description: meta.description,
                          config_json: '{}',
                          is_enabled: 0,
                          status: 'unconfigured',
                      }
                    : null);
            const maskedRow = baseRow ? maskIntegrationRow(baseRow) : null;
            if (action === 'diagnostics') {
                let rawCfg = {};
                try {
                    rawCfg = JSON.parse(baseRow?.config_json || '{}') || {};
                } catch {
                    rawCfg = {};
                }
                const hasDbRow = Boolean(item);
                const isEnabled = Number(baseRow?.is_enabled || 0) === 1;
                const hasCreds =
                    (slug === 'delhivery' &&
                        Boolean(
                            rawCfg.api_token ||
                                rawCfg.token ||
                                rawCfg.api_key ||
                                env.DELHIVERY_API_TOKEN ||
                                env.DELHIVERY_TOKEN ||
                                env.DELHIVERY_API_KEY
                        )) ||
                    (slug === 'razorpay' &&
                        Boolean((rawCfg.api_key || rawCfg.key_id || env.RAZORPAY_KEY_ID) && (rawCfg.api_secret || rawCfg.key_secret || env.RAZORPAY_KEY_SECRET))) ||
                    (slug === 'cashfree' &&
                        Boolean((rawCfg.app_id || rawCfg.api_key || env.CASHFREE_APP_ID) && (rawCfg.secret_key || rawCfg.api_secret || env.CASHFREE_SECRET_KEY))) ||
                    Object.entries(rawCfg).some(([k, v]) => INTEGRATIONS_SECRET_RE.test(k) && String(v || '').trim() !== '');
                const whUrl = String(baseRow?.webhook_url || '').trim();
                const isWaSlug = slug === 'whatsapp_cloud' || slug === 'whatsapp';
                const hasWhSecret = isWaSlug
                    ? Boolean(
                          String(rawCfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || '').trim() &&
                              String(rawCfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET || '').trim()
                      )
                    : Boolean(String(rawCfg.webhook_secret || rawCfg.webhook_verify_token || '').trim());
                const hasWaVerifyOnly = isWaSlug
                    ? Boolean(String(rawCfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || '').trim())
                    : false;
                const hasWaAppSecretOnly = isWaSlug
                    ? Boolean(String(rawCfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET || '').trim())
                    : false;
                const whDetails = isWaSlug
                    ? hasWhSecret
                        ? `Listener ${whUrl} secured with Verify Token + App Secret (X-Hub-Signature-256).`
                        : `Listener ${whUrl} registered. Missing: ${!hasWaVerifyOnly ? 'WEBHOOK VERIFY TOKEN' : ''}${!hasWaVerifyOnly && !hasWaAppSecretOnly ? ' & ' : ''}${!hasWaAppSecretOnly ? 'APP SECRET (X-Hub-Signature-256)' : ''}.`
                    : whUrl
                      ? hasWhSecret
                          ? `Listener ${whUrl} registered with webhook secret protection.`
                          : `Listener ${whUrl} registered. Add optional webhook secret for signed push verification.`
                      : 'No inbound webhook required for this integration.';
                const checks = [
                    {
                        name: 'Database Storage Check',
                        status: hasDbRow ? 'passed' : 'warning',
                        details: hasDbRow
                            ? `Integration record '${slug}' found in Cloudflare D1.`
                            : `Default template loaded; save credentials once to persist '${slug}' in D1.`,
                    },
                    {
                        name: 'Activation Flag',
                        status: isEnabled ? 'passed' : 'warning',
                        details: isEnabled
                            ? `${maskedRow?.name || slug} is enabled and active.`
                            : `${maskedRow?.name || slug} is currently disabled (toggle ON to activate).`,
                    },
                    {
                        name: 'API Credentials',
                        status: hasCreds ? 'passed' : 'failed',
                        details: hasCreds
                            ? slug === 'delhivery'
                                ? `Delhivery One API Token configured (Mode: ${String(rawCfg.mode || 'live').toUpperCase()}, Pickup: ${rawCfg.pickup_location || 'Missing!'}).`
                                : 'Required API credentials are saved and masked safely.'
                            : `No live API credentials found for '${slug}'. Open Masked Keys to configure.`,
                    },
                    {
                        name: 'Webhook Endpoint',
                        status: whUrl ? (hasWhSecret ? 'passed' : 'warning') : 'passed',
                        details: whDetails,
                    },
                ];
                if (slug === 'delhivery') {
                    const hasMcp = Boolean(rawCfg.d1_client_id && rawCfg.d1_client_secret && rawCfg.d1_realm);
                    checks.push({
                        name: 'Delhivery One MCP & Pickup Readiness',
                        status: rawCfg.pickup_location ? 'passed' : 'warning',
                        details: rawCfg.pickup_location
                            ? `Pickup warehouse '${rawCfg.pickup_location}' set${hasMcp ? ' • MCP OAuth credentials configured' : ' • Optional MCP credentials not set'}.`
                            : 'Set exact registered Pickup Location (warehouse name) from one.delhivery.com to enable auto AWB/label generation.',
                    });
                }
                const allPassed = checks.every((c) => c.status !== 'failed');
                return jsonResponse({
                    success: true,
                    slug,
                    integration: maskedRow,
                    checks,
                    all_passed: allPassed,
                    status: allPassed ? 'healthy' : 'attention_required',
                    read_only: true,
                });
            }
            return jsonResponse({
                success: true,
                integration: maskedRow,
                status: baseRow?.status || 'snapshot',
                read_only: true,
            });
        }
        const [rows, latestWh, latestMsg, latestShip] = await Promise.all([
            env.DB.prepare('SELECT * FROM integrations ORDER BY id ASC').all(),
            env.DB.prepare('SELECT provider, event_type, status_code, created_at FROM webhook_logs ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare('SELECT channel, provider, status, created_at FROM notifications_log ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare('SELECT carrier, event_type, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const latestStatsFor = (slug) => {
            const s = String(slug || '').toLowerCase();
            let lastAt = '';
            let lastStatus = '';
            const pick = (ts, st) => {
                if (ts && String(ts) > lastAt) {
                    lastAt = String(ts);
                    lastStatus = String(st || '');
                }
            };
            for (const w of latestWh.results || []) {
                const p = String(w.provider || '').toLowerCase();
                if ((s.includes('whatsapp') && p.includes('whatsapp')) || p === s) {
                    pick(w.created_at, `HTTP ${w.status_code || 200}`);
                    break;
                }
            }
            for (const m of latestMsg.results || []) {
                const ch = String(m.channel || '').toLowerCase();
                const pr = String(m.provider || '').toLowerCase();
                if ((s.includes('whatsapp') && (ch === 'whatsapp' || pr.includes('whatsapp'))) || pr === s) {
                    pick(m.created_at, String(m.status || 'queued').toUpperCase());
                    break;
                }
            }
            for (const sh of latestShip.results || []) {
                const cr = String(sh.carrier || '').toLowerCase();
                if (s === cr || (s === 'delhivery' && cr.includes('delhivery'))) {
                    pick(sh.created_at, `HTTP ${sh.status_code || 200}`);
                    break;
                }
            }
            return { last_event_at: lastAt, last_event_status: lastStatus };
        };
        const existingMap = new Map();
        for (const r of rows.results || []) {
            existingMap.set(String(r.integration_key || '').toLowerCase(), r);
        }
        const enrich = (row) => {
            const masked = maskIntegrationRow(row);
            const rawKey = String(row.integration_key || row.slug || '').toLowerCase();
            let rawCfg = {};
            try {
                rawCfg = JSON.parse(row.config_json || '{}') || {};
            } catch {
                rawCfg = {};
            }
            const hasCreds = Object.values(rawCfg).some((v) => {
                const sv = String(v ?? '').trim();
                return sv !== '' && !sv.toLowerCase().includes('replace');
            });
            const stats = latestStatsFor(rawKey);
            return {
                ...masked,
                is_enabled: Number(row.is_enabled || 0) === 1 ? 1 : 0,
                configured: hasCreds,
                has_webhook_secret: Boolean(
                    String(rawCfg.webhook_secret || rawCfg.app_secret || rawCfg.webhook_verify_token || '').trim()
                ),
                last_event_at: stats.last_event_at,
                last_event_status: stats.last_event_status,
            };
        };
        const mergedList = [];
        for (const m of DEFAULT_INTEGRATION_META) {
            if (existingMap.has(m.key)) {
                mergedList.push(enrich(existingMap.get(m.key)));
                existingMap.delete(m.key);
            } else {
                mergedList.push(
                    enrich({
                        integration_key: m.key,
                        name: m.name,
                        category: m.category,
                        description: m.description,
                        config_json: '{}',
                        is_enabled: 0,
                        status: 'unconfigured',
                    })
                );
            }
        }
        for (const leftover of existingMap.values()) {
            mergedList.push(enrich(leftover));
        }
        return jsonResponse({
            success: true,
            integrations: mergedList,
            services: getStorageStatus(env),
        });
}
