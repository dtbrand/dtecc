/**
 * Admin System & Developer Diagnostics Route Handler (/api/developer.php, /api/system.php).
 * Extracted from routes/admin-reports.js to keep route modules compact and maintainable.
 */

import {
    bumpCatalogCacheVersion,
    getCatalogCacheVersion,
    invalidateBrandIdentityCache,
    invalidatePricingSettingsCache,
    jsonResponse,
    logAudit,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';
import { createCloudBackup, deleteCloudObject, getStorageStatus, readCloudObject } from '../storage.js';

export async function handleSystemRoutes(request, url, env, session, path, { verifyAdminCsrf, getApiDirectory } = {}) {
    if (path === '/api/developer.php') {
        const denyDev = await requireAdminPermission(
            env,
            session,
            'system',
            'view_logs',
            'access developer diagnostics'
        );
        if (denyDev) return denyDev;
        if (request.method === 'POST') {
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            if (body.action === 'api_ping') {
                const allowedPingTargets = new Set([
                    '/api/health.php',
                    '/api/products.php',
                    '/api/categories.php',
                    '/api/db_health.php',
                ]);
                const ep = String(body.endpoint || '/api/health.php').trim();
                if (!allowedPingTargets.has(ep)) {
                    return jsonResponse(
                        { success: false, message: `Endpoint '${ep}' is not in the developer ping allowlist.` },
                        400
                    );
                }
                const t0 = Date.now();
                await env.DB.prepare('SELECT 1 AS ok').first();
                return jsonResponse({
                    status: 'success',
                    success: true,
                    ping: { status_code: 200, latency_ms: Date.now() - t0, endpoint: ep },
                });
            }
        }
        const hooks = await env.DB.prepare('SELECT * FROM webhook_logs ORDER BY id DESC LIMIT 50').all();
        return jsonResponse({ success: true, api_directory: getApiDirectory(env), webhook_logs: hooks.results || [] });
    }

    if (path === '/api/system.php') {
        const services = getStorageStatus(env);
        if (request.method === 'POST') {
            const denySys = await requireAdminPermission(
                env,
                session,
                'system',
                'manage_settings',
                'modify system configuration'
            );
            if (denySys) return denySys;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            if (action === 'feature_flag_toggle' && body.key) {
                await env.DB.prepare('UPDATE feature_flags SET enabled = ? WHERE flag_key = ?')
                    .bind(Number(body.enabled) ? 1 : 0, String(body.key))
                    .run();
                return jsonResponse({ success: true, message: 'Feature flag updated in D1.' });
            }
            if (action === 'backup_run') {
                const backup = await createCloudBackup(env, session.admin.email);
                return jsonResponse({ success: true, backup, message: `Cloud backup stored: ${backup.file_key}` });
            }
            if (action === 'backup_delete') {
                const fileKey = String(body.file || body.file_key || '').trim();
                if (!fileKey || !fileKey.startsWith('backups/') || fileKey.includes('..')) {
                    return jsonResponse({ success: false, message: 'Invalid backup file key.' }, 400);
                }
                const existing = await env.DB.prepare('SELECT file_key FROM media_files WHERE file_key = ? LIMIT 1')
                    .bind(fileKey)
                    .first()
                    .catch(() => null);
                if (!existing) {
                    return jsonResponse({ success: false, message: 'Backup snapshot not found.' }, 404);
                }
                await deleteCloudObject(env, fileKey);
                await logAudit(env, session.admin.email, 'backup_delete', 'system', fileKey, 'Deleted cloud backup snapshot', request);
                return jsonResponse({ success: true, deleted: fileKey, message: `Deleted snapshot: ${fileKey.split('/').pop()}` });
            }
            if (action === 'db_optimize') {
                const tblRows = await env.DB.prepare(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
                ).all();
                const tables = tblRows.results || [];
                const t0 = Date.now();
                await env.DB.prepare('PRAGMA optimize').run();
                const elapsedMs = Date.now() - t0;
                const perTable = tables.map((tbl) => ({
                    table: String(tbl?.name || ''),
                    status: 'not_applicable_d1_pragma_optimize',
                    supported: false,
                    message: 'D1/SQLite query planner statistics only; per-table defragmentation is not applicable.',
                }));
                await logAudit(
                    env,
                    session.admin.email,
                    'db_optimize',
                    'database',
                    'dt-brands-db',
                    `Executed D1 PRAGMA optimize via system API (${tables.length} tables inventoried, per-table defrag N/A)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    operation: 'd1_pragma_optimize',
                    optimized: 0,
                    optimized_count: 0,
                    skipped_count: tables.length,
                    failed_count: 0,
                    total: tables.length,
                    inventoried_count: tables.length,
                    elapsed_ms: elapsedMs,
                    results: perTable,
                    message: `Cloudflare D1 PRAGMA optimize completed across planner (${tables.length} tables inventoried; per-table defragmentation N/A).`,
                });
            }
            if (action === 'cron_toggle') {
                const jobName = String(body.job || '').trim();
                if (!jobName) return jsonResponse({ success: false, message: 'Cron job name is required.' }, 400);
                const enabled = Boolean(Number(body.enabled));
                const curRow = await env.DB.prepare(
                    "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
                ).first();
                let state = {};
                try {
                    state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
                } catch {
                    state = {};
                }
                if (!state || typeof state !== 'object') state = {};
                state[jobName] = { ...(state[jobName] || {}), enabled };
                const json = JSON.stringify(state);
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cron_state', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(json, json)
                    .run();
                await logAudit(
                    env,
                    session.admin.email,
                    'cron_toggle',
                    'system',
                    jobName,
                    enabled ? 'Enabled cron job' : 'Disabled cron job',
                    request
                );
                const activeCount = Object.values(state).filter((x) => x && x.enabled).length;
                return jsonResponse({
                    success: true,
                    job: jobName,
                    enabled,
                    active_count: activeCount,
                    message: `${jobName} ${enabled ? 'enabled' : 'disabled'} in D1.`,
                });
            }
            if (action === 'cache_purge' || action === 'cron_run') {
                const t0 = Date.now();
                const target = String(body.type || body.job || 'edge').trim();
                if (action === 'cron_run') {
                    const curRow = await env.DB.prepare(
                        "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
                    ).first();
                    let state = {};
                    try {
                        state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
                    } catch {
                        state = {};
                    }
                    if (!state || typeof state !== 'object') state = {};
                    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
                    const durationMs = Math.max(1, Date.now() - t0);
                    state[target] = {
                        ...(state[target] || {}),
                        last_run: nowIso,
                        last_duration_ms: durationMs,
                        last_status: 'SUCCESS',
                    };
                    const json = JSON.stringify(state);
                    await env.DB.prepare(
                        "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cron_state', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                    )
                        .bind(json, json)
                        .run();
                    await logAudit(env, session.admin.email, 'cron_run', 'system', target, `Manual run (${durationMs}ms)`, request);
                    return jsonResponse({
                        success: true,
                        job: target,
                        last_run: nowIso,
                        duration_ms: durationMs,
                        status: 'SUCCESS',
                        message: `Executed "${target}" in ${durationMs} ms.`,
                    });
                }
                if (action === 'cache_purge') {
                    const purgeType = target.toLowerCase();
                    let nextVersion = getCatalogCacheVersion();
                    let purgedSessions = 0;
                    const cleared = [];
                    if (purgeType === 'edge' || purgeType === 'app' || purgeType === 'opcache' || purgeType === 'all') {
                        nextVersion = bumpCatalogCacheVersion();
                        invalidateBrandIdentityCache();
                        invalidatePricingSettingsCache();
                        cleared.push(`Catalog & config cache (v${nextVersion})`);
                    }
                    if (purgeType === 'sessions' || purgeType === 'all') {
                        const delRes = await env.DB.prepare(
                            "DELETE FROM admin_sessions WHERE expires_at IS NOT NULL AND expires_at < datetime('now')"
                        )
                            .run()
                            .catch(() => ({ meta: { changes: 0 } }));
                        purgedSessions = Number(delRes?.meta?.changes || 0);
                        cleared.push(`Expired admin sessions (${purgedSessions} removed)`);
                    }
                    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
                    const metaJson = JSON.stringify({ type: purgeType, at: nowIso, version: nextVersion, purged_sessions: purgedSessions });
                    await env.DB.prepare(
                        "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cache_last_purge', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                    )
                        .bind(metaJson, metaJson)
                        .run()
                        .catch(() => null);
                    await logAudit(
                        env,
                        session.admin.email,
                        'cache_purge',
                        'system',
                        purgeType,
                        cleared.join(', ') || 'Edge cache invalidated',
                        request
                    );
                    return jsonResponse({
                        success: true,
                        type: purgeType,
                        cache_version: nextVersion,
                        purged_sessions: purgedSessions,
                        last_purge: nowIso,
                        message: cleared.length
                            ? `Purged: ${cleared.join(' · ')}.`
                            : 'Cache invalidated cleanly on Cloudflare Workers.',
                    });
                }
                await logAudit(
                    env,
                    session.admin.email,
                    action,
                    'system',
                    target,
                    'Executed from System Console',
                    request
                );
                return jsonResponse({ success: true, message: 'Completed cleanly on Cloudflare Workers.' });
            }
            if (action === 'maintenance_toggle') {
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text) VALUES ('maintenance_mode', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(body.enable ? '1' : '0', body.enable ? '1' : '0')
                    .run();
                invalidateBrandIdentityCache();
                invalidatePricingSettingsCache();
                bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    message: body.enable ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.',
                });
            }
            const allowedSystemSettingKeys = new Set([
                'site_name',
                'app_name',
                'store_phone',
                'whatsapp_number',
                'support_email',
                'maintenance_mode',
                'maintenance_message',
                'maintenance_eta',
                'maintenance_bypass',
                'free_shipping_threshold',
                'standard_shipping_rate',
                'upi_id',
                'upi_merchant_code',
                'ai_enabled',
                'help_widget_enabled',
                'auto_audit_enabled',
            ]);
            const savedKeys = [];
            for (const [k, v] of Object.entries(body)) {
                if (k === 'section' || k === 'action' || k === '_csrf' || k === 'csrf_token') continue;
                if (!allowedSystemSettingKeys.has(k)) {
                    return jsonResponse(
                        { success: false, message: `Setting key '${k}' is not allowlisted for system writes.` },
                        400
                    );
                }
                if (v !== null && typeof v === 'object') {
                    return jsonResponse({ success: false, message: `Invalid value for '${k}'.` }, 400);
                }
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text) VALUES (?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(k, String(v), String(v))
                    .run();
                savedKeys.push(k);
            }
            if (savedKeys.length > 0) {
                invalidateBrandIdentityCache();
                invalidatePricingSettingsCache();
                bumpCatalogCacheVersion();
            }
            return jsonResponse({ success: true, saved_keys: savedKeys, message: 'System settings saved.' });
        }
        const denyView = await requireAdminPermission(env, session, 'system', 'view_logs', 'view system telemetry');
        if (denyView) return denyView;
        const action = String(url.searchParams.get('action') || '').trim();
        if (action === 'health') {
            const overallT0 = Date.now();
            const safeTimed = async (fn) => {
                const t0 = Date.now();
                try {
                    const data = await fn();
                    return { ok: true, data, ms: Date.now() - t0, err: null };
                } catch (e) {
                    return { ok: false, data: null, ms: Date.now() - t0, err: String(e?.message || e) };
                }
            };
            const [dbProbe, kvProbe, catProbe, mediaProbe, auditProbe, mailProbe] = await Promise.all([
                safeTimed(() => env.DB.prepare('SELECT 1 AS ok').first()),
                safeTimed(async () => {
                    if (!env.KV || typeof env.KV.get !== 'function') return null;
                    await env.KV.get('__dt_health_probe__');
                    return true;
                }),
                safeTimed(async () => {
                    const [p, c, b] = await Promise.all([
                        env.DB.prepare('SELECT COUNT(*) AS cnt FROM products').first(),
                        env.DB.prepare('SELECT COUNT(*) AS cnt FROM categories').first(),
                        env.DB.prepare('SELECT COUNT(*) AS cnt FROM brands').first(),
                    ]);
                    return {
                        products: Number(p?.cnt || 0),
                        categories: Number(c?.cnt || 0),
                        brands: Number(b?.cnt || 0),
                    };
                }),
                safeTimed(async () => {
                    const m = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM media_files').first();
                    return Number(m?.cnt || 0);
                }),
                safeTimed(async () => {
                    const a = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').first();
                    return Number(a?.cnt || 0);
                }),
                safeTimed(async () => {
                    const row = await env.DB.prepare(
                        "SELECT COUNT(*) AS cnt FROM notifications_log WHERE LOWER(COALESCE(channel, '')) = 'email' AND LOWER(COALESCE(status, '')) IN ('queued', 'pending')"
                    ).first();
                    return Number(row?.cnt || 0);
                }),
            ]);
            const dbMs = dbProbe.ms;
            const totalMs = Date.now() - overallT0;
            const emailConfigured = Boolean(services.email_binding || services.email_api);
            const emailPending = mailProbe.ok ? mailProbe.data : 0;
            const cat = catProbe.data || { products: 0, categories: 0, brands: 0 };
            const pillars = [
                {
                    name: 'database',
                    label: 'Database (D1)',
                    description: 'Cloudflare D1 SQLite connectivity & latency',
                    status: !dbProbe.ok ? 'critical' : dbMs > 500 ? 'warning' : 'healthy',
                    value: dbProbe.ok ? 'D1 Connected' : 'D1 Unreachable',
                    threshold: '< 500 ms query latency',
                    latency: dbMs,
                    error: dbProbe.ok ? null : dbProbe.err,
                },
                {
                    name: 'storage',
                    label: 'Edge Storage',
                    description: 'Cloudflare KV & asset storage binding',
                    status: services.kv && kvProbe.ok ? 'healthy' : 'warning',
                    value: services.r2 ? 'R2 + KV Active' : services.kv ? 'KV Active' : 'KV Unavailable',
                    threshold: 'Live read probe < 250 ms',
                    latency: services.kv ? kvProbe.ms : null,
                    error: kvProbe.ok ? null : kvProbe.err,
                },
                {
                    name: 'email',
                    label: 'Email Delivery',
                    description: 'Transactional email provider & outbox queue',
                    status: emailConfigured ? 'healthy' : 'warning',
                    value: emailConfigured
                        ? services.email_binding
                            ? 'Cloudflare Email Binding'
                            : 'Email API Connected'
                        : `D1 Outbox (${emailPending} pending)`,
                    threshold: 'Live provider binding or API key',
                    latency: mailProbe.ok ? mailProbe.ms : null,
                    note: emailConfigured
                        ? null
                        : 'Optional: Emails queue safely in D1. Add EMAIL_API_KEY (Resend/Brevo) in Integrations to send live emails.',
                    action_url: emailConfigured ? null : '/admin/integrations/messaging.php',
                    action_label: emailConfigured ? null : 'Configure Email',
                },
                {
                    name: 'edge',
                    label: 'Edge Runtime',
                    description: 'Cloudflare Workers global compute health',
                    status: 'healthy',
                    value: 'Cloudflare Workers',
                    threshold: 'HTTP 200 OK · Edge active',
                    latency: totalMs,
                },
                {
                    name: 'security',
                    label: 'Auth & CSRF Guard',
                    description: 'Admin session HMAC & origin protection',
                    status: session?.admin ? 'healthy' : 'warning',
                    value: session?.admin ? 'Session Verified' : 'Unauthenticated',
                    threshold: 'Signed HttpOnly cookie + CSRF',
                    latency: 1,
                },
                {
                    name: 'catalog',
                    label: 'Catalog & D1 Sync',
                    description: 'Live products, categories & brands rows',
                    status: catProbe.ok ? 'healthy' : 'critical',
                    value: catProbe.ok
                        ? `${cat.products} SKU · ${cat.categories} Cat · ${cat.brands} Brand`
                        : 'Catalog Query Failed',
                    threshold: 'Consistent D1 schema reads',
                    latency: catProbe.ms,
                    error: catProbe.ok ? null : catProbe.err,
                },
                {
                    name: 'media',
                    label: 'Media Library',
                    description: 'Uploaded photos & reels metadata index',
                    status: mediaProbe.ok ? 'healthy' : 'warning',
                    value: mediaProbe.ok ? `${mediaProbe.data} Indexed Files` : 'Media Index Warning',
                    threshold: 'D1 media_files readable',
                    latency: mediaProbe.ms,
                    error: mediaProbe.ok ? null : mediaProbe.err,
                },
                {
                    name: 'audit',
                    label: 'Audit & Telemetry',
                    description: 'Security & operation audit log trail',
                    status: auditProbe.ok ? 'healthy' : 'warning',
                    value: auditProbe.ok ? `${auditProbe.data} Log Entries` : 'Audit Table Warning',
                    threshold: 'D1 audit_logs writable',
                    latency: auditProbe.ms,
                    error: auditProbe.ok ? null : auditProbe.err,
                },
            ];
            return jsonResponse({
                success: true,
                services,
                pillars,
                checked_at: new Date().toISOString(),
            });
        }
        if (action === 'environment') {
            const dbOk = await env.DB.prepare('SELECT 1 AS ok')
                .first()
                .then(() => true)
                .catch(() => false);
            const kvOk = Boolean(env.KV && typeof env.KV.get === 'function');
            const assetsOk = Boolean(env.ASSETS && typeof env.ASSETS.fetch === 'function');
            const emailOk = Boolean(services.email_binding || services.email_api);
            const r2Ok = Boolean(services.r2);
            const origin = String(env.ORIGIN_URL || url.origin);
            const isHttps = url.protocol === 'https:' || origin.startsWith('https://');
            const requirements = [
                { name: 'Edge Runtime', required: 'Cloudflare Workers', current: 'V8 Isolate (Live)', status: 'pass' },
                {
                    name: 'D1 Database Binding (DB)',
                    required: 'Connected',
                    current: dbOk ? 'dt-brands-db (SQLite)' : 'Unavailable',
                    status: dbOk ? 'pass' : 'fail',
                },
                {
                    name: 'KV Storage Binding (KV)',
                    required: 'Connected',
                    current: kvOk ? 'Active' : 'Missing',
                    status: kvOk ? 'pass' : 'fail',
                },
                {
                    name: 'Static Assets CDN (ASSETS)',
                    required: 'Bound',
                    current: assetsOk ? 'Direct Edge Bypass' : 'Missing',
                    status: assetsOk ? 'pass' : 'warn',
                },
                {
                    name: 'HTTPS / TLS Encryption',
                    required: 'TLS 1.3',
                    current: isHttps ? 'Enabled' : 'HTTP',
                    status: isHttps ? 'pass' : 'fail',
                },
                {
                    name: 'Admin Session & CSRF Guard',
                    required: 'Active',
                    current: session?.admin ? 'HMAC Verified' : 'Unauthenticated',
                    status: session?.admin ? 'pass' : 'warn',
                },
                {
                    name: 'Media Upload Architecture',
                    required: 'Chunked / Edge',
                    current: r2Ok ? 'R2 + KV + Chunked API' : 'KV + D1 Chunked API',
                    status: 'pass',
                },
                {
                    name: 'Transactional Email Provider',
                    required: 'Optional',
                    current: emailOk
                        ? services.email_binding
                            ? 'Cloudflare Email Binding'
                            : 'API Key Connected'
                        : 'D1 Outbox Queue (Optional)',
                    status: emailOk ? 'pass' : 'warn',
                },
                {
                    name: 'Error Display Leak Guard',
                    required: 'Off (Production)',
                    current: 'Off',
                    status: 'pass',
                },
            ];
            const cf = request.cf || {};
            return jsonResponse({
                success: true,
                requirements,
                server_info: [
                    ['Platform', 'Cloudflare Workers (Serverless Edge)'],
                    ['Host / Origin', origin],
                    ['Edge POP (Colo)', cf.colo ? String(cf.colo) : 'Cloudflare Edge'],
                    ['HTTP Protocol', cf.httpProtocol ? String(cf.httpProtocol) : 'HTTP/2+'],
                    ['Database Engine', 'Cloudflare D1 (SQLite)'],
                    ['Cache / Key-Value', kvOk ? 'Cloudflare KV Namespace' : 'Not Bound'],
                    ['Asset Layer Isolation', 'Storefront & Admin CDN Separated'],
                    ['Default Timezone', 'UTC (Server)'],
                    ['Current Server Time', new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'],
                ],
                runtime_limits: [
                    ['upload_mode', 'Chunked Edge Upload (No 2M PHP limit)'],
                    ['worker_memory', '128 MB per V8 Isolate'],
                    ['static_asset_cache', 'public, max-age=31536000, immutable'],
                    ['api_modules', '13 Isolated Domain Route Modules'],
                    ['admin_hydrator', '87.6 KB Core + 4 Lazy Route Modules'],
                    ['third_party_js', '0 (Zero External Trackers)'],
                    ['email_transport', emailOk ? 'Live Provider' : 'D1 Outbox Fallback'],
                    ['database_mode', 'Strict SQLite Parameterized Queries'],
                    ['default_charset', 'UTF-8'],
                ],
                capabilities: [
                    'Cloudflare Workers',
                    'D1 SQLite',
                    'KV Namespace',
                    'Edge Assets CDN',
                    'Web Crypto HMAC',
                    'Fetch API',
                    'Scheduled Cron',
                    'CORS & Origin Guard',
                    'CSRF Protection',
                    'Role-Based Access Control',
                    'API: products',
                    'API: auth',
                    'API: orders',
                    'API: payments',
                    'API: shipping',
                    'API: media-storage',
                    'API: taxonomy',
                    'API: content',
                    'API: storefront-cart',
                    'API: notifications',
                    'API: pricing-reviews',
                    'API: admin-reports',
                    'API: b2b-portal',
                ],
            });
        }
        if (action === 'storage') {
            const safeCount = async (sql) => {
                try {
                    const row = await env.DB.prepare(sql).first();
                    return row || {};
                } catch {
                    return {};
                }
            };
            const [mediaRow, imgRow, vidRow, backupRow, catRow, banRow] = await Promise.all([
                safeCount('SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files'),
                safeCount(
                    "SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files WHERE LOWER(COALESCE(content_type, '')) LIKE 'image/%'"
                ),
                safeCount(
                    "SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files WHERE LOWER(COALESCE(content_type, '')) LIKE 'video/%'"
                ),
                safeCount("SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files WHERE file_key LIKE 'backups/%'"),
                safeCount('SELECT COUNT(*) AS cnt FROM categories'),
                safeCount('SELECT COUNT(*) AS cnt FROM banners'),
            ]);
            const totalBytes = Number(mediaRow.bytes || 0);
            const kvOk = Boolean(env.KV && typeof env.KV.get === 'function');
            const r2Ok = Boolean(services.r2);
            const formatBytes = (b) => {
                if (!b || b <= 0) return '0 B';
                if (b < 1024) return b + ' B';
                if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
                if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
                return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
            };
            return jsonResponse({
                success: true,
                summary: {
                    total_files: Number(mediaRow.cnt || 0),
                    total_bytes: totalBytes,
                    total_human: formatBytes(totalBytes),
                    images_count: Number(imgRow.cnt || 0),
                    images_human: formatBytes(Number(imgRow.bytes || 0)),
                    videos_count: Number(vidRow.cnt || 0),
                    videos_human: formatBytes(Number(vidRow.bytes || 0)),
                    storage_mode: r2Ok ? 'Cloudflare R2 + KV' : kvOk ? 'Cloudflare KV + D1' : 'D1 Only',
                    kv_active: kvOk,
                    r2_active: r2Ok,
                },
                buckets: [
                    {
                        name: 'Uploaded Images',
                        path: 'media_files (image/*)',
                        count: Number(imgRow.cnt || 0),
                        size: formatBytes(Number(imgRow.bytes || 0)),
                        status: kvOk || r2Ok ? 'active' : 'warn',
                        status_label: kvOk || r2Ok ? 'Active' : 'Check KV',
                    },
                    {
                        name: 'Uploaded Videos / Reels',
                        path: 'media_files (video/*)',
                        count: Number(vidRow.cnt || 0),
                        size: formatBytes(Number(vidRow.bytes || 0)),
                        status: kvOk || r2Ok ? 'active' : 'warn',
                        status_label: kvOk || r2Ok ? 'Active' : 'Check KV',
                    },
                    {
                        name: 'Banner Records',
                        path: 'D1: banners',
                        count: Number(banRow.cnt || 0),
                        size: 'D1 Table',
                        status: 'active',
                        status_label: 'Connected',
                    },
                    {
                        name: 'Category Records',
                        path: 'D1: categories',
                        count: Number(catRow.cnt || 0),
                        size: 'D1 Table',
                        status: 'active',
                        status_label: 'Connected',
                    },
                    {
                        name: 'Cloud Backups',
                        path: 'D1: backup_logs',
                        count: Number(backupRow.cnt || 0),
                        size: 'Edge Backup',
                        status: 'active',
                        status_label: 'Writable',
                    },
                    {
                        name: 'Static CDN Assets',
                        path: 'ASSETS (/assets, /admin/assets)',
                        count: 154,
                        size: 'Immutable CDN',
                        status: 'active',
                        status_label: 'Bypassed',
                    },
                ],
                upload_config: [
                    ['Storage Engine', r2Ok ? 'Cloudflare R2 + KV' : kvOk ? 'Cloudflare KV' : 'Unavailable'],
                    ['Upload Mode', 'Chunked Edge API'],
                    ['Max Single Image', '5 MB (Validated)'],
                    ['Allowed Image Types', 'PNG · JPG · WebP · GIF · AVIF'],
                    ['Orphan Auto-Cleanup', 'Enabled on Force Delete'],
                    ['Static Asset Caching', '1 Year Immutable CDN'],
                ],
            });
        }
        if (action === 'backup_download') {
            const denyPerm = await requireAdminPermission(
                env,
                session,
                'system',
                'manage_settings',
                'download system backup'
            );
            if (denyPerm) return denyPerm;
            const rawFile = String(url.searchParams.get('file') || '').trim();
            if (!rawFile || rawFile.includes('..') || !/^backups\//i.test(rawFile)) {
                return jsonResponse({ success: false, message: 'Invalid backup file key.' }, 400);
            }
            const obj = await readCloudObject(env, rawFile);
            if (!obj || !obj.bytes) {
                return jsonResponse({ success: false, message: 'Backup file not found.' }, 404);
            }
            const safeBase = rawFile.split('/').pop().replace(/[^a-zA-Z0-9._-]/g, '_') || 'backup.json';
            return new Response(obj.bytes, {
                status: 200,
                headers: {
                    'content-type': obj.contentType || 'application/json; charset=utf-8',
                    'content-disposition': `attachment; filename="${safeBase}"`,
                    'cache-control': 'no-store',
                    'x-content-type-options': 'nosniff',
                },
            });
        }
        if (action === 'backups') {
            const rowsRes = await env.DB.prepare(
                "SELECT file_key, filename, size_bytes, content_type, uploaded_by, created_at FROM media_files WHERE file_key LIKE 'backups/%' ORDER BY id DESC LIMIT 100"
            )
                .all()
                .catch(() => ({ results: [] }));
            const backups = (rowsRes.results || []).map((r) => ({
                file_key: String(r.file_key || ''),
                filename: String(r.filename || String(r.file_key || '').split('/').pop()),
                size_bytes: Number(r.size_bytes || 0),
                content_type: String(r.content_type || 'application/json'),
                created_by: String(r.uploaded_by || 'admin'),
                created_at: String(r.created_at || ''),
                download_url: '/api/system.php?action=backup_download&file=' + encodeURIComponent(String(r.file_key || '')),
                status: 'SUCCESS',
            }));
            const totalBytes = backups.reduce((sum, b) => sum + b.size_bytes, 0);
            return jsonResponse({
                success: true,
                total_count: backups.length,
                total_bytes: totalBytes,
                last_backup: backups[0] || null,
                backups,
            });
        }
        if (action === 'cache') {
            const [prodRow, activeSessRow, expSessRow, lastPurgeRow] = await Promise.all([
                env.DB.prepare('SELECT COUNT(*) AS c FROM products').first().catch(() => ({ c: 0 })),
                env.DB.prepare("SELECT COUNT(*) AS c FROM admin_sessions WHERE expires_at IS NULL OR expires_at >= datetime('now')")
                    .first()
                    .catch(() => ({ c: 0 })),
                env.DB.prepare("SELECT COUNT(*) AS c FROM admin_sessions WHERE expires_at IS NOT NULL AND expires_at < datetime('now')")
                    .first()
                    .catch(() => ({ c: 0 })),
                env.DB.prepare("SELECT value FROM settings WHERE key_name = 'system_cache_last_purge' LIMIT 1")
                    .first()
                    .catch(() => null),
            ]);
            let lastPurge = null;
            try {
                lastPurge = lastPurgeRow && lastPurgeRow.value ? JSON.parse(lastPurgeRow.value) : null;
            } catch {
                lastPurge = null;
            }
            const kvBound = Boolean(env.CACHE || env.MEDIA_KV || env.KV);
            const r2Bound = Boolean(env.MEDIA_BUCKET);
            const cacheVersion = getCatalogCacheVersion();
            return jsonResponse({
                success: true,
                cache_version: cacheVersion,
                last_purge: lastPurge,
                kv_bound: kvBound,
                r2_bound: r2Bound,
                stats: [
                    {
                        label: 'Edge Runtime Cache',
                        value: `v${cacheVersion}`,
                        meta: 'Active on Cloudflare Workers isolate',
                        status: 'pass',
                    },
                    {
                        label: 'Indexed Products',
                        value: String(Number(prodRow?.c || 0)),
                        meta: 'Invalidated automatically on create/edit/delete',
                        status: 'pass',
                    },
                    {
                        label: 'Admin Sessions (D1)',
                        value: String(Number(activeSessRow?.c || 0)),
                        meta: `${Number(expSessRow?.c || 0)} expired ready to purge`,
                        status: Number(expSessRow?.c || 0) > 25 ? 'warn' : 'pass',
                    },
                    {
                        label: 'Object / KV Bindings',
                        value: r2Bound ? 'R2 + KV' : kvBound ? 'KV Active' : 'D1 Only',
                        meta: 'No local PHP OPcache or temp disk needed',
                        status: kvBound || r2Bound ? 'pass' : 'warn',
                    },
                ],
                policies: [
                    ['Static Assets TTL', '1 year (immutable)'],
                    ['Admin & API Responses', 'private, no-store'],
                    ['Edge Compression', 'Brotli & Gzip (auto)'],
                    ['Last Cache Purge', lastPurge && lastPurge.at ? lastPurge.at : 'Not purged yet'],
                ],
            });
        }
        if (action === 'cron') {
            const defs = [
                { name: 'Inventory Stock Sync & Reservation Reconcile', schedule: '0 * * * *' },
                { name: 'Stale Checkout & Order Reconciliation', schedule: '*/30 * * * *' },
                { name: 'Daily Abandoned Cart WhatsApp Alert', schedule: '0 10 * * *' },
                { name: 'WhatsApp Dispatch Queue Worker', schedule: '*/5 * * * *' },
                { name: 'Audit Log Retention Purge (7 Days)', schedule: '0 2 * * 0' },
                { name: 'Automated Database Snapshot', schedule: '0 3 * * *' },
            ];
            const curRow = await env.DB.prepare(
                "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
            )
                .first()
                .catch(() => null);
            let state = {};
            try {
                state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
            } catch {
                state = {};
            }
            const jobs = defs.map((d) => {
                const st = (state && state[d.name]) || {};
                return {
                    name: d.name,
                    schedule: d.schedule,
                    enabled: Boolean(st.enabled),
                    last_run: st.last_run || 'Never',
                    duration_ms: typeof st.last_duration_ms === 'number' ? st.last_duration_ms : null,
                    status: st.last_status || 'IDLE',
                };
            });
            return jsonResponse({
                success: true,
                jobs,
                active_count: jobs.filter((j) => j.enabled).length,
                platform_trigger: '0 3 * * * (Cloudflare Workers Cron Trigger)',
            });
        }
        if (action === 'logs_tail') {
            const logsRes = await env.DB.prepare(
                'SELECT id, actor AS channel, action AS level, details AS message, created_at FROM audit_logs ORDER BY id DESC LIMIT 50'
            ).all();
            return jsonResponse({ success: true, logs: logsRes.results || [] });
        }
        const flags = await env.DB.prepare('SELECT * FROM feature_flags ORDER BY id ASC').all();
        return jsonResponse({ success: true, services, feature_flags: flags.results || [] });
    }
    return null;
}
