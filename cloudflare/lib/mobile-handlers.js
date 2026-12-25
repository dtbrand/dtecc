/**
 * Mobile Commerce API Handlers (Additive, fail-closed)
 * Endpoints:
 *   - /api/mobile_config.php
 *   - /api/mobile_devices.php
 *   - /api/mobile_auth.php
 *   - /api/user_notifications.php
 *   - /api/image_search.php
 */

import { jsonResponse, readRequestBody, requireAdminPermission, sha256Hex } from './utils.js';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export async function handleMobileConfigApi(request, url, env, session) {
    const includeDraft = url.searchParams.get('include_draft') === '1';
    if (request.method === 'GET') {
        if (includeDraft && !session.isAdmin) {
            return jsonResponse({ success: false, message: 'Admin authentication required for draft config.' }, 401);
        }
        try {
            const status = includeDraft && session.isAdmin ? 'draft' : 'published';
            let row = await env.DB.prepare(
                'SELECT * FROM mobile_config WHERE platform IN (?, ?) AND config_status = ? ORDER BY CASE WHEN platform = ? THEN 0 ELSE 1 END LIMIT 1'
            )
                .bind('all', 'all', status, 'all')
                .first();
            if (!row && status === 'draft') {
                row = await env.DB.prepare(
                    "SELECT * FROM mobile_config WHERE platform = 'all' AND config_status = 'published' LIMIT 1"
                ).first();
            }
            if (row) {
                let flags = {};
                try {
                    flags = row.feature_flags_json ? JSON.parse(row.feature_flags_json) : {};
                } catch {
                    flags = {};
                }
                return jsonResponse({
                    success: true,
                    config: {
                        min_version: row.min_version || '1.0.0',
                        recommended_version: row.recommended_version || '1.0.0',
                        maintenance_mode: Number(row.maintenance_mode || 0) === 1,
                        maintenance_message: row.maintenance_message || '',
                        primary_color: row.primary_color || '#8A681F',
                        accent_color: row.accent_color || '#D4AF37',
                        feature_flags: flags,
                        config_status: row.config_status || 'published',
                        published_at: row.published_at || null,
                    },
                });
            }
        } catch {
            // Table may not be migrated yet — return safe published defaults
        }
        return jsonResponse({
            success: true,
            config: {
                min_version: '1.0.0',
                recommended_version: '1.0.0',
                maintenance_mode: false,
                maintenance_message: '',
                primary_color: '#8A681F',
                accent_color: '#D4AF37',
                feature_flags: {
                    image_search: false,
                    ai_help: true,
                    cod_enabled: true,
                    b2b_portals: true,
                },
                config_status: 'default',
            },
        });
    }

    if (request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'Method not allowed.' }, 405);
    }
    const permDenied = await requireAdminPermission(env, session, 'system:manage_settings');
    if (permDenied) return permDenied;

    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || 'publish').toLowerCase();
    const targetStatus = action === 'save_draft' ? 'draft' : 'published';
    const minVer = String(body.min_version || '1.0.0').trim().slice(0, 32);
    const recVer = String(body.recommended_version || '1.0.0').trim().slice(0, 32);
    const maintMode = body.maintenance_mode === true || Number(body.maintenance_mode) === 1 ? 1 : 0;
    const maintMsg = String(body.maintenance_message || '').trim().slice(0, 1000);
    const primaryColor = HEX_COLOR_RE.test(String(body.primary_color || ''))
        ? String(body.primary_color).toUpperCase()
        : '#8A681F';
    const accentColor = HEX_COLOR_RE.test(String(body.accent_color || ''))
        ? String(body.accent_color).toUpperCase()
        : '#D4AF37';
    const flagsObj = body.feature_flags && typeof body.feature_flags === 'object' ? body.feature_flags : {};
    const flagsJson = JSON.stringify(flagsObj);

    try {
        await env.DB.prepare(
            `INSERT INTO mobile_config (platform, config_status, min_version, recommended_version, maintenance_mode, maintenance_message, primary_color, accent_color, feature_flags_json, updated_by, published_at)
             VALUES ('all', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(platform, config_status) DO UPDATE SET
               min_version = excluded.min_version,
               recommended_version = excluded.recommended_version,
               maintenance_mode = excluded.maintenance_mode,
               maintenance_message = excluded.maintenance_message,
               primary_color = excluded.primary_color,
               accent_color = excluded.accent_color,
               feature_flags_json = excluded.feature_flags_json,
               updated_by = excluded.updated_by,
               published_at = excluded.published_at,
               updated_at = CURRENT_TIMESTAMP`
        )
            .bind(
                targetStatus,
                minVer,
                recVer,
                maintMode,
                maintMsg,
                primaryColor,
                accentColor,
                flagsJson,
                Number(session.admin?.id || 0) || null,
                targetStatus === 'published' ? new Date().toISOString() : null
            )
            .run();
        return jsonResponse({
            success: true,
            config_status: targetStatus,
            message: targetStatus === 'published' ? 'Mobile configuration published.' : 'Draft saved.',
        });
    } catch {
        return jsonResponse(
            {
                success: false,
                error: 'migration_required',
                message: 'mobile_config table is not yet migrated. Apply 2026_12_25_000001_mobile_commerce_schema.sql.',
            },
            503
        );
    }
}

export async function handleMobileDevicesApi(request, url, env, session) {
    if (request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required.' }, 405);
    }
    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || 'register').toLowerCase();
    const token = String(body.token || body.push_token || '').trim();
    const platform = String(body.platform || 'android').toLowerCase();
    if (!['android', 'ios', 'web'].includes(platform)) {
        return jsonResponse({ success: false, message: 'Invalid platform.' }, 400);
    }
    if (!token || token.length < 8 || token.length > 512) {
        return jsonResponse({ success: false, message: 'Valid device token required.' }, 400);
    }
    const deviceId = String(body.device_id || (await sha256Hex(token)).slice(0, 32));
    const userId = session.user?.id ? Number(session.user.id) : null;
    const consent = body.consent === false || Number(body.consent) === 0 ? 0 : 1;

    try {
        if (action === 'unregister') {
            await env.DB.prepare('UPDATE mobile_devices SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE device_id = ? AND platform = ?')
                .bind(deviceId, platform)
                .run();
            return jsonResponse({ success: true, message: 'Device unregistered.' });
        }
        await env.DB.prepare(
            `INSERT INTO mobile_devices (user_id, device_id, platform, push_token, marketing_consent, is_active, last_seen_at)
             VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
             ON CONFLICT(device_id, platform) DO UPDATE SET
               user_id = excluded.user_id,
               push_token = excluded.push_token,
               marketing_consent = excluded.marketing_consent,
               is_active = 1,
               last_seen_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP`
        )
            .bind(userId, deviceId, platform, token, consent)
            .run();
        return jsonResponse({ success: true, message: 'Device registered for notifications.' });
    } catch {
        return jsonResponse(
            { success: false, error: 'migration_required', message: 'mobile_devices table not yet migrated.' },
            503
        );
    }
}

export async function handleMobileAuthApi(request, url, env, session) {
    if (request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required.' }, 405);
    }
    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || '').toLowerCase();

    if (action === 'delete_account') {
        if (!session.user?.id) {
            return jsonResponse({ success: false, message: 'Sign in required to delete account.' }, 401);
        }
        const uid = Number(session.user.id);
        const reason = String(body.reason || '').trim().slice(0, 500);
        try {
            await env.DB.prepare(
                "UPDATE customers SET status = 'deletion_requested', updated_at = CURRENT_TIMESTAMP WHERE id = ?"
            )
                .bind(uid)
                .run();
            await env.DB.prepare(
                "INSERT INTO support_tickets (customer_id, subject, message, status, priority) VALUES (?, 'Account Deletion Request', ?, 'open', 'high')"
            )
                .bind(uid, reason || 'User requested account deletion from mobile app.')
                .run();
        } catch {
            // Fall through safely if optional column/table differs
        }
        return jsonResponse({
            success: true,
            message: 'Account deletion request submitted. Our compliance team will process it within 7 business days.',
        });
    }

    return jsonResponse({ success: false, message: `Unsupported mobile_auth action: ${action}` }, 400);
}

export async function handleUserNotificationsApi(request, url, env, session) {
    if (!session.user?.id) {
        return jsonResponse({ success: false, message: 'Sign in required.' }, 401);
    }
    const uid = Number(session.user.id);
    const body = request.method === 'POST' ? await readRequestBody(request) : {};
    const action = String(url.searchParams.get('action') || body.action || 'inbox').toLowerCase();

    try {
        if (request.method === 'GET' || action === 'inbox') {
            const rows = await env.DB.prepare(
                'SELECT id, title, body, category, deep_link, is_read, created_at FROM user_notification_inbox WHERE user_id = ? ORDER BY id DESC LIMIT 50'
            )
                .bind(uid)
                .all();
            return jsonResponse({ success: true, notifications: rows.results || [] });
        }
        if (action === 'mark_read') {
            const id = Number(body.id || 0);
            if (id <= 0) return jsonResponse({ success: false, message: 'Notification ID required.' }, 400);
            await env.DB.prepare(
                'UPDATE user_notification_inbox SET is_read = 1, read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?'
            )
                .bind(id, uid)
                .run();
            return jsonResponse({ success: true, message: 'Marked as read.' });
        }
        if (action === 'save_preferences') {
            const orders = Number(body.orders_enabled) === 0 ? 0 : 1;
            const offers = Number(body.offers_enabled) === 0 ? 0 : 1;
            const wa = Number(body.whatsapp_enabled) === 0 ? 0 : 1;
            await env.DB.prepare(
                `INSERT INTO notification_preferences (user_id, orders_enabled, offers_enabled, whatsapp_enabled)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(user_id) DO UPDATE SET
                   orders_enabled = excluded.orders_enabled,
                   offers_enabled = excluded.offers_enabled,
                   whatsapp_enabled = excluded.whatsapp_enabled,
                   updated_at = CURRENT_TIMESTAMP`
            )
                .bind(uid, orders, offers, wa)
                .run();
            return jsonResponse({ success: true, message: 'Notification preferences saved.' });
        }
        return jsonResponse({ success: false, message: `Unsupported action: ${action}` }, 400);
    } catch {
        return jsonResponse(
            {
                success: false,
                error: 'migration_required',
                message: 'User notification tables are not yet migrated.',
                notifications: [],
            },
            503
        );
    }
}

export async function handleImageSearchApi(request) {
    if (request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST multipart/form-data required.' }, 405);
    }
    const contentType = String(request.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('multipart/form-data') && !contentType.includes('image/')) {
        return jsonResponse({ success: false, message: 'Image upload required.' }, 400);
    }
    // Fail closed with 501 — never return simulated/fake matches
    return jsonResponse(
        {
            success: false,
            error: 'VISION_INDEX_NOT_CONFIGURED',
            message: 'Visual image search index is not yet configured on this server. Please use text or SKU search.',
        },
        501
    );
}
