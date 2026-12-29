/**
 * DT Brand's API Domain Module: Notifications, Email Campaigns & Opt-Out
 * Owns: /api/notifications.php (queue, retry, test send, templates, bell feed)
 */

import {
    jsonResponse,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';
import { getStorageStatus, sendMarketingEmailCampaign } from '../storage.js';
import { resolveWhatsAppCloudConfig, sendMetaWhatsAppMessage } from '../phase2-handlers.js';

const ALLOWED_NOTIFICATION_PROVIDERS = {
    cloudflare_email: 'email',
    smtp_mailer: 'email',
    whatsapp_cloud: 'whatsapp',
    msg91_sms: 'sms',
    fcm_push: 'push',
};

export async function handleNotificationRoutes(request, url, env, session, deps) {
    const { requireAdmin, verifyAdminCsrf } = deps;
    return handleNotifications(request, url, env, session);

function defaultProviderForChannel(channel) {
    if (channel === 'email') return 'cloudflare_email';
    if (channel === 'sms') return 'msg91_sms';
    if (channel === 'push') return 'fcm_push';
    return 'whatsapp_cloud';
}

function isWorkerNotificationProviderConfigured(env, channel, providerKey = '') {
    const prov = String(providerKey || defaultProviderForChannel(channel))
        .trim()
        .toLowerCase();
    const ch = String(channel || ALLOWED_NOTIFICATION_PROVIDERS[prov] || '')
        .trim()
        .toLowerCase();
    if (ch === 'whatsapp') {
        return Boolean(String(env.WA_ACCESS_TOKEN || '').trim() && String(env.WA_PHONE_NUMBER_ID || '').trim());
    }
    if (ch === 'sms') {
        return Boolean(
            (String(env.MSG91_AUTH_KEY || '').trim() && String(env.MSG91_TEMPLATE_ID || '').trim()) ||
            String(env.FAST2SMS_API_KEY || '').trim()
        );
    }
    if (ch === 'push') {
        return Boolean(String(env.FCM_SERVER_KEY || '').trim());
    }
    if (ch === 'email') {
        return Boolean(
            env.EMAIL ||
            String(env.RESEND_API_KEY || env.MAILCHANNELS_API_KEY || env.SMTP_HOST || env.EMAIL_API_KEY || '').trim()
        );
    }
    return false;
}

async function isWorkerRecipientOptedOut(env, channel, recipient) {
    const ch = String(channel || '').toLowerCase();
    const rec = String(recipient || '').trim();
    if (!rec || (ch !== 'whatsapp' && ch !== 'sms')) return false;
    const digits = rec.replace(/\D+/g, '');
    const last10 = digits.length > 10 ? digits.slice(-10) : digits;
    if (!last10) return false;
    const row = await env.DB.prepare(
        'SELECT opt_in_status FROM wa_conversations WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
    )
        .bind(rec, `%${last10}`)
        .first()
        .catch(() => null);
    return Boolean(row && String(row.opt_in_status || '').toLowerCase() === 'opted_out');
}

async function handleNotifications(request, url, env, session) {
    const deny = requireAdmin(session, 'manage email & notifications');
    if (deny) return deny;
    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || '')
        .trim()
        .toLowerCase();

    const writeActions = new Set([
        'save_template',
        'delete_template',
        'send_test',
        'dispatch',
        'retry',
        'batch_retry',
        'process_queue',
        'test_provider',
        'mark_read',
        'create',
        'delete',
        'email_marketing_send',
    ]);
    if (writeActions.has(action)) {
        if (request.method !== 'POST') {
            return jsonResponse(
                { success: false, error: 'method_not_allowed', message: 'POST required for notification mutations.' },
                405
            );
        }
        const csrfErr = await verifyAdminCsrf(request, url, env, session);
        if (csrfErr) return csrfErr;
        const permErr = await requireAdminPermission(
            env,
            session,
            'notifications',
            action === 'create' ? 'create' : 'edit',
            'modify notification settings or dispatches'
        );
        if (permErr) return permErr;
    }

    const currentAdminId = Number(session.admin?.id || 0);

    if (action === 'stats') {
        const [outStats, logStats] = await Promise.all([
            env.DB.prepare(
                "SELECT COUNT(*) AS total, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued FROM email_outbox"
            ).first(),
            env.DB.prepare(
                "SELECT COUNT(*) AS total_logs, SUM(CASE WHEN LOWER(status)='sent' THEN 1 ELSE 0 END) AS sent_logs, SUM(CASE WHEN LOWER(status)='failed' THEN 1 ELSE 0 END) AS failed_logs, SUM(CASE WHEN LOWER(status)='queued' THEN 1 ELSE 0 END) AS queued_logs, SUM(CASE WHEN date(COALESCE(sent_at, created_at)) = date('now') THEN 1 ELSE 0 END) AS dispatched_today FROM notifications_log"
            )
                .first()
                .catch(() => null),
        ]);
        const totL = Number(logStats?.total_logs || 0);
        const sentL = Number(logStats?.sent_logs || 0);
        const failL = Number(logStats?.failed_logs || 0);
        const rate = totL > 0 ? Math.round((sentL / totL) * 1000) / 10 : null;
        return jsonResponse({
            success: true,
            stats: {
                ...(outStats || {}),
                dispatched_today: Number(logStats?.dispatched_today || 0),
                total_logged: totL,
                sent_count: sentL,
                failed_count: failL,
                queued_count: Number(logStats?.queued_logs || outStats?.queued || 0),
                delivery_rate: rate,
            },
            email_services: getStorageStatus(env),
        });
    }
    if (action === 'email_marketing_status') {
        const aud = await env.DB.prepare(
            "SELECT COUNT(*) AS cnt FROM customers WHERE status = 'active' AND email LIKE '%@%'"
        ).first();
        return jsonResponse({
            success: true,
            audience_count: Number(aud?.cnt || 0),
            services: getStorageStatus(env),
            note: 'Cloudflare Email Service (`send_email`) handles transactional OTP & order emails. Bulk marketing campaigns require RESEND_API_KEY + EMAIL_FROM.',
        });
    }
    if (action === 'email_marketing_send') {
        const subject = String(body.subject || '').trim();
        const html = String(body.html || body.content || '').trim();
        const campaignName = String(body.campaign_name || body.title || 'DT Brand Campaign').trim();
        const segment = String(body.segment || 'all').trim().toLowerCase();
        if (!subject || !html) {
            return jsonResponse({ success: false, message: 'Subject and email HTML/content are required.' }, 400);
        }
        const custRes = await env.DB.prepare(
            segment === 'all'
                ? "SELECT email FROM customers WHERE status = 'active' AND email LIKE '%@%' LIMIT 100"
                : "SELECT email FROM customers WHERE status = 'active' AND LOWER(type) = ? AND email LIKE '%@%' LIMIT 100"
        )
            .bind(...(segment === 'all' ? [] : [segment]))
            .all();
        const emails = (custRes?.results || []).map((r) => r.email).filter(Boolean);
        const result = await sendMarketingEmailCampaign(env, {
            recipients: emails,
            subject,
            html,
            campaignName,
        });
        return jsonResponse(result, result.status === 'unconfigured' ? 422 : result.success || result.partial ? 200 : 400);
    }
    if (action === 'templates') {
        const res = await env.DB.prepare('SELECT * FROM notification_templates ORDER BY id ASC').all();
        return jsonResponse({ success: true, templates: res.results || [] });
    }
    if (action === 'save_template') {
        const key = String(body.template_key || '').trim();
        const title = String(body.title || '').trim();
        const content = String(body.content || '').trim();
        if (!key || !title || !content)
            return jsonResponse({ success: false, message: 'template_key, title, content required.' }, 400);
        await env.DB.prepare(
            `INSERT INTO notification_templates (template_key, channel, category, title, subject, content)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(template_key) DO UPDATE SET channel = excluded.channel, category = excluded.category, title = excluded.title, subject = excluded.subject, content = excluded.content`
        )
            .bind(
                key,
                String(body.channel || 'email'),
                String(body.category || 'order'),
                title,
                String(body.subject || title),
                content
            )
            .run();
        return jsonResponse({ success: true, message: 'Template saved.' });
    }
    if (action === 'delete_template') {
        const tid = Number(body.id || url.searchParams.get('id') || 0);
        const tkey = String(body.template_key || '').trim();
        if (tid <= 0 && !tkey) {
            return jsonResponse({ success: false, message: 'Template id or template_key required.' }, 400);
        }
        const delRes =
            tid > 0
                ? await env.DB.prepare('DELETE FROM notification_templates WHERE id = ?').bind(tid).run()
                : await env.DB.prepare('DELETE FROM notification_templates WHERE template_key = ?').bind(tkey).run();
        if (Number(delRes.meta?.changes || 0) < 1) {
            return jsonResponse({ success: false, message: 'Notification template not found.' }, 404);
        }
        return jsonResponse({ success: true, id: tid || undefined, deleted: true, message: 'Notification template deleted.' });
    }
    if (action === 'send_test' || action === 'dispatch') {
        const isTest = action === 'send_test';
        const mode = isTest ? 'test' : 'dispatch';
        const channel = String(body.channel || 'email')
            .trim()
            .toLowerCase();
        const to = String(body.recipient || body.to_email || '').trim();
        const recipientName = String(body.recipient_name || 'Customer').trim();
        const subject = String(body.subject || `DT Brand's ${channel.toUpperCase()} Notification`).trim();
        const content = String(body.content || body.message || '').trim();
        const templateKey = String(body.template_key || '').trim();
        if (!to || (!content && !templateKey)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'Recipient and template/content required.',
                    message: 'Recipient and template/content required.',
                },
                400
            );
        }
        const optOut = await isWorkerRecipientOptedOut(env, channel, to);
        const provider = String(body.provider || defaultProviderForChannel(channel));
        const waCfgNotif = channel === 'whatsapp' ? await resolveWhatsAppCloudConfig(env) : null;
        const configured =
            !optOut &&
            (channel === 'whatsapp'
                ? waCfgNotif.configured
                : isWorkerNotificationProviderConfigured(env, channel, provider));
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const msgId = templateKey || `${channel}-${Date.now()}`;

        if (optOut || !configured) {
            const failStatus = optOut ? 'failed' : 'unconfigured';
            const errMsg = optOut
                ? 'Recipient opted out of notifications (STOP suppressed).'
                : `Provider gateway credentials are not configured (${provider}).`;
            const ins = await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, error_message, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)'
            )
                .bind(
                    channel,
                    to,
                    msgId,
                    `${recipientName} — ${subject}`,
                    content || templateKey,
                    provider,
                    failStatus,
                    mode,
                    errMsg
                )
                .run()
                .catch(() => null);
            return jsonResponse(
                {
                    success: false,
                    channel,
                    provider,
                    mode,
                    status: failStatus,
                    log_id: Number(ins?.meta?.last_row_id || 0),
                    error: errMsg,
                    message: errMsg,
                },
                422
            );
        }

        if (channel === 'whatsapp' && waCfgNotif?.configured && body.dispatch_live === true) {
            const waSend = await sendMetaWhatsAppMessage(env, {
                to,
                text: content || templateKey,
                templateName: String(body.template_name || '').trim(),
                templateLang: String(body.template_lang || 'en_US').trim(),
                previewUrl: true,
            });
            const finalId = waSend.messageId || msgId;
            const insWa = await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, error_message, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    'whatsapp',
                    to,
                    finalId,
                    recipientName || subject,
                    content || templateKey,
                    waSend.provider,
                    waSend.status,
                    mode,
                    waSend.ok ? '' : String(waSend.error || '').slice(0, 300),
                    now,
                    waSend.ok ? now : null
                )
                .run();
            return jsonResponse(
                {
                    success: waSend.ok,
                    channel: 'whatsapp',
                    provider: waSend.provider,
                    mode,
                    recipient: to,
                    message_id: finalId,
                    log_id: Number(insWa?.meta?.last_row_id || 0),
                    status: waSend.status,
                    error: waSend.ok ? '' : waSend.error,
                    queued_at: now,
                    sent_at: waSend.ok ? now : null,
                    message: waSend.ok
                        ? `WhatsApp notification sent LIVE to ${to} (${finalId})!`
                        : `WhatsApp delivery failed: ${waSend.error}`,
                },
                waSend.ok ? 200 : waSend.httpStatus >= 400 && waSend.httpStatus < 500 ? waSend.httpStatus : 502
            );
        }

        const ins = await env.DB.prepare(
            'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)'
        )
            .bind(channel, to, msgId, recipientName || subject, content || templateKey, provider, 'queued', mode, now)
            .run();
        return jsonResponse({
            success: true,
            channel,
            provider,
            mode,
            recipient: to,
            message_id: msgId,
            log_id: Number(ins?.meta?.last_row_id || 0),
            status: 'queued',
            queued_at: now,
            sent_at: null,
            message: `${channel.toUpperCase()} notification queued cleanly (${mode}).`,
        });
    }
    if (action === 'retry' || action === 'batch_retry') {
        const rawIds = action === 'batch_retry' ? (Array.isArray(body.log_ids) ? body.log_ids : []) : [body.log_id];
        const uniqueIds = [...new Set(rawIds.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))];
        if (uniqueIds.length === 0) {
            return jsonResponse(
                { success: false, status: 'invalid', message: 'Valid notification log_id(s) required.' },
                400
            );
        }
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        let recovered = 0;
        let skipped = 0;
        const skippedReasons = {};
        for (const lid of uniqueIds) {
            const row = await env.DB.prepare('SELECT * FROM notifications_log WHERE id = ? LIMIT 1').bind(lid).first();
            if (!row) {
                skipped++;
                skippedReasons[lid] = 'not_found';
                if (action === 'retry')
                    return jsonResponse({ success: false, status: 'not_found', message: 'Log record not found.' }, 404);
                continue;
            }
            const curStatus = String(row.status || '').toLowerCase();
            if (curStatus !== 'failed' && curStatus !== 'unconfigured') {
                skipped++;
                skippedReasons[lid] = 'ineligible';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'ineligible',
                            message: `Notification #${lid} with status '${curStatus}' is not eligible for retry.`,
                        },
                        409
                    );
                }
                continue;
            }
            if (Number(row.retry_count || 0) >= 5) {
                skipped++;
                skippedReasons[lid] = 'max_retries_exceeded';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'max_retries_exceeded',
                            message: 'Maximum retry attempts reached.',
                        },
                        409
                    );
                }
                continue;
            }
            const optOut = await isWorkerRecipientOptedOut(env, row.channel, row.recipient);
            if (optOut) {
                skipped++;
                skippedReasons[lid] = 'opted_out';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'opted_out',
                            message: 'Recipient has opted out of notifications.',
                        },
                        409
                    );
                }
                continue;
            }
            const isWaRow = String(row.channel || '').toLowerCase() === 'whatsapp';
            const waCfgRetry = isWaRow ? await resolveWhatsAppCloudConfig(env) : null;
            const configured = isWaRow
                ? Boolean(waCfgRetry?.configured)
                : isWorkerNotificationProviderConfigured(env, row.channel, row.provider);
            if (!configured) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'unconfigured', retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, sent_at = NULL, error_message = ? WHERE id = ? AND LOWER(status) IN ('failed', 'unconfigured')"
                )
                    .bind(now, 'Provider gateway credentials are not configured.', lid)
                    .run();
                skipped++;
                skippedReasons[lid] = 'unconfigured';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'unconfigured',
                            message: 'Cannot redeliver: provider gateway credentials are not configured.',
                        },
                        422
                    );
                }
                continue;
            }
            if (isWaRow && waCfgRetry?.configured && body.dispatch_live === true) {
                const waRes = await sendMetaWhatsAppMessage(env, {
                    to: row.recipient,
                    text: String(row.content || row.subject || '').trim(),
                    previewUrl: true,
                });
                const finalId = waRes.messageId || row.template_key || `wamid.${Date.now()}`;
                await env.DB.prepare(
                    'UPDATE notifications_log SET status = ?, template_key = ?, provider = ?, retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, sent_at = ?, error_message = ? WHERE id = ?'
                )
                    .bind(
                        waRes.status,
                        finalId,
                        waRes.provider,
                        now,
                        waRes.ok ? now : null,
                        waRes.ok ? '' : String(waRes.error || '').slice(0, 300),
                        lid
                    )
                    .run();
                if (waRes.ok) {
                    recovered++;
                } else {
                    skipped++;
                    skippedReasons[lid] = 'failed';
                    if (action === 'retry') {
                        return jsonResponse(
                            {
                                success: false,
                                log_id: lid,
                                status: 'failed',
                                message: `WhatsApp retry failed: ${waRes.error}`,
                            },
                            502
                        );
                    }
                }
                continue;
            }
            const upd = await env.DB.prepare(
                "UPDATE notifications_log SET status = 'queued', retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, queued_at = ?, sent_at = NULL, error_message = '' WHERE id = ? AND LOWER(status) IN ('failed', 'unconfigured')"
            )
                .bind(now, now, lid)
                .run();
            if (Number(upd.meta?.changes || 0) === 1) {
                recovered++;
            } else {
                skipped++;
                skippedReasons[lid] = 'ineligible';
            }
        }
        return jsonResponse({
            success: recovered > 0,
            status: recovered > 0 ? 'queued' : 'ineligible',
            recovered_count: recovered,
            attempted_count: uniqueIds.length,
            skipped_count: skipped,
            skipped_reasons: skippedReasons,
            message:
                recovered > 0
                    ? `${recovered} notification(s) queued for redelivery (${skipped} skipped).`
                    : 'No eligible notifications could be re-queued.',
        });
    }
    if (action === 'process_queue') {
        const limit = Math.min(50, Math.max(1, Number(body.limit || url.searchParams.get('limit') || 20)));
        const result = await processQueuedNotifications(env, { limit });
        return jsonResponse({ success: true, ...result });
    }
    if (action === 'test_provider') {
        const providerKey = String(body.provider_key || '')
            .trim()
            .toLowerCase();
        if (!providerKey || !ALLOWED_NOTIFICATION_PROVIDERS[providerKey]) {
            return jsonResponse(
                {
                    success: false,
                    provider_key: providerKey,
                    status: 'invalid',
                    message: 'Valid provider_key required.',
                },
                400
            );
        }
        const t0 = Date.now();
        await env.DB.prepare('SELECT 1 AS ok').first();
        const latencyMs = Date.now() - t0;
        const channel = ALLOWED_NOTIFICATION_PROVIDERS[providerKey];
        const hasCreds = isWorkerNotificationProviderConfigured(env, channel, providerKey);
        if (!hasCreds) {
            return jsonResponse(
                {
                    success: false,
                    provider_key: providerKey,
                    status: 'unconfigured',
                    db_ready: true,
                    credentials_configured: false,
                    external_probe: false,
                    latency_ms: latencyMs,
                    message: `D1 database is ready, but ${providerKey} credentials are not configured.`,
                },
                422
            );
        }
        return jsonResponse({
            success: true,
            provider_key: providerKey,
            status: 'configured',
            db_ready: true,
            credentials_configured: true,
            external_probe: false,
            latency_ms: latencyMs,
            message: `Provider ${providerKey} configuration verified in environment (${latencyMs}ms); external endpoint not probed.`,
        });
    }
    if (action === 'mark_read') {
        const nid = Number(body.id || url.searchParams.get('id') || 0);
        const mode = String(body.mode || body.scope || '')
            .trim()
            .toLowerCase();
        if (nid > 0) {
            const row = await env.DB.prepare('SELECT id, user_id, customer_id FROM notifications WHERE id = ? LIMIT 1')
                .bind(nid)
                .first();
            if (!row)
                return jsonResponse({ success: false, error: 'not_found', message: 'Notification not found.' }, 404);
            const rowUid = Number(row.user_id || 0);
            const rowCid = Number(row.customer_id || 0);
            if (!(rowCid === 0 && (rowUid === currentAdminId || rowUid === 0))) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'forbidden_notification_scope',
                        message: 'You cannot modify notifications belonging to another account.',
                    },
                    403
                );
            }
            const upd = await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND is_read = 0')
                .bind(nid)
                .run();
            return jsonResponse({
                success: true,
                affected_count: Number(upd.meta?.changes || 0),
                message: 'Notification marked as read.',
            });
        }
        if (mode !== 'all_own') {
            return jsonResponse(
                { success: false, error: 'id_or_mode_required', message: 'Provide notification id or mode=all_own.' },
                400
            );
        }
        const updAll = await env.DB.prepare(
            'UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND (user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0)))'
        )
            .bind(currentAdminId)
            .run();
        const cnt = Number(updAll.meta?.changes || 0);
        return jsonResponse({ success: true, affected_count: cnt, message: `Marked ${cnt} notification(s) as read.` });
    }
    if (action === 'create') {
        const title = String(body.title || '').trim();
        const message = String(body.message || '').trim();
        if (!title || !message) {
            return jsonResponse({ success: false, error: 'Title and message are required.' }, 400);
        }
        const uid = body.user_id ? Number(body.user_id) : null;
        const cid = body.customer_id ? Number(body.customer_id) : null;
        const ins = await env.DB.prepare(
            'INSERT INTO notifications (user_id, customer_id, type, title, message, link, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)'
        )
            .bind(uid, cid, String(body.type || 'info'), title, message, String(body.link || ''))
            .run();
        return jsonResponse({ success: true, notification_id: Number(ins.meta?.last_row_id || 0) });
    }
    if (action === 'delete') {
        const nid = Number(body.id || url.searchParams.get('id') || 0);
        if (nid <= 0) return jsonResponse({ success: false, error: 'Valid notification ID required.' }, 400);
        const row = await env.DB.prepare('SELECT id, user_id, customer_id FROM notifications WHERE id = ? LIMIT 1')
            .bind(nid)
            .first();
        if (!row) return jsonResponse({ success: false, error: 'Notification not found.' }, 404);
        const rowUid = Number(row.user_id || 0);
        const rowCid = Number(row.customer_id || 0);
        if (!(rowCid === 0 && (rowUid === currentAdminId || rowUid === 0))) {
            return jsonResponse(
                { success: false, error: 'forbidden_notification_scope', message: 'Forbidden notification scope.' },
                403
            );
        }
        const del = await env.DB.prepare('DELETE FROM notifications WHERE id = ?').bind(nid).run();
        return jsonResponse({ success: true, affected_count: Number(del.meta?.changes || 0) });
    }

    if (action === 'logs') {
        const logs = await env.DB.prepare('SELECT * FROM notifications_log ORDER BY id DESC LIMIT 50').all();
        return jsonResponse({ success: true, logs: logs.results || [] });
    }

    const outbox = await env.DB.prepare('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 50').all();
    const logs = await env.DB.prepare('SELECT * FROM notifications_log ORDER BY id DESC LIMIT 50').all();
    const bell = await env.DB.prepare(
        'SELECT * FROM notifications WHERE (user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0))) ORDER BY id DESC LIMIT 50'
    )
        .bind(currentAdminId)
        .all()
        .catch(() => ({ results: [] }));
    const bellRows = bell.results || [];
    const unreadCnt = bellRows.filter((n) => Number(n.is_read || 0) === 0).length;
    return jsonResponse({
        success: true,
        outbox: outbox.results || [],
        logs: logs.results || [],
        notifications: bellRows,
        unread_count: unreadCnt,
        services: getStorageStatus(env),
    });
}
}

/**
 * Drain queued notifications from `notifications_log` atomically.
 * Never fakes `sent`: dispatches via configured live providers or marks `unconfigured`/`failed` honestly.
 */
export async function processQueuedNotifications(env, { limit = 20 } = {}) {
    const cap = Math.min(50, Math.max(1, Number(limit || 20)));
    const qRows = await env.DB.prepare(
        "SELECT id, channel, recipient, subject, content, template_key, provider FROM notifications_log WHERE LOWER(status) = 'queued' ORDER BY id ASC LIMIT ?"
    )
        .bind(cap)
        .all()
        .catch(() => ({ results: [] }));
    const rows = qRows.results || [];
    const out = { processed: 0, sent: 0, failed: 0, unconfigured: 0, skipped: 0 };
    if (!rows.length) return out;

    const waCfg = await resolveWhatsAppCloudConfig(env).catch(() => ({ configured: false }));
    const hasEmailCreds = Boolean(String(env?.RESEND_API_KEY || '').trim() && String(env?.EMAIL_FROM || '').trim());
    const hasSmsCreds = Boolean(String(env?.MSG91_AUTH_KEY || '').trim() && String(env?.MSG91_TEMPLATE_ID || '').trim());
    const hasPushCreds = Boolean(String(env?.FCM_SERVER_KEY || env?.FCM_SERVICE_ACCOUNT_JSON || '').trim());

    for (const row of rows) {
        const lid = Number(row.id || 0);
        if (lid <= 0) continue;
        // Atomic claim to avoid double-sending across concurrent cron/manual drains
        const claim = await env.DB.prepare(
            "UPDATE notifications_log SET status = 'processing', last_retry_at = CURRENT_TIMESTAMP WHERE id = ? AND LOWER(status) = 'queued'"
        )
            .bind(lid)
            .run()
            .catch(() => ({ meta: { changes: 0 } }));
        if (Number(claim.meta?.changes || 0) !== 1) {
            out.skipped++;
            continue;
        }
        out.processed++;
        const ch = String(row.channel || '').trim().toLowerCase();
        const to = String(row.recipient || '').trim();
        const subj = String(row.subject || "DT Brand's Update").trim();
        const text = String(row.content || row.subject || '').trim();
        const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

        if (ch === 'whatsapp') {
            if (!waCfg?.configured) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'unconfigured', error_message = ? WHERE id = ?"
                )
                    .bind('WhatsApp Cloud API credentials are not configured.', lid)
                    .run();
                out.unconfigured++;
                continue;
            }
            const waRes = await sendMetaWhatsAppMessage(env, { to, text, logEvent: false }).catch((e) => ({
                ok: false,
                error: String(e?.message || e),
            }));
            if (waRes?.ok) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'sent', sent_at = ?, error_message = '' WHERE id = ?"
                )
                    .bind(now, lid)
                    .run();
                out.sent++;
            } else {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'failed', error_message = ? WHERE id = ?"
                )
                    .bind(String(waRes?.error || 'WhatsApp dispatch failed.').slice(0, 300), lid)
                    .run();
                out.failed++;
            }
            continue;
        }

        if (ch === 'email') {
            if (!hasEmailCreds) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'unconfigured', error_message = ? WHERE id = ?"
                )
                    .bind('Email provider credentials (RESEND_API_KEY / EMAIL_FROM) not configured.', lid)
                    .run();
                out.unconfigured++;
                continue;
            }
            const emRes = await sendMarketingEmailCampaign(env, {
                recipients: [to],
                subject: subj,
                html: `<p>${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])}</p>`,
                text,
            }).catch((e) => ({ success: false, message: String(e?.message || e) }));
            if (emRes?.success && Number(emRes.sent || 0) > 0) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'sent', sent_at = ?, error_message = '' WHERE id = ?"
                )
                    .bind(now, lid)
                    .run();
                out.sent++;
            } else {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'failed', error_message = ? WHERE id = ?"
                )
                    .bind(String(emRes?.message || 'Email dispatch failed.').slice(0, 300), lid)
                    .run();
                out.failed++;
            }
            continue;
        }

        if (ch === 'sms' && !hasSmsCreds) {
            await env.DB.prepare(
                "UPDATE notifications_log SET status = 'unconfigured', error_message = ? WHERE id = ?"
            )
                .bind('SMS provider credentials (MSG91_AUTH_KEY / MSG91_TEMPLATE_ID) not configured.', lid)
                .run();
            out.unconfigured++;
            continue;
        }

        if (ch === 'push' && !hasPushCreds) {
            await env.DB.prepare(
                "UPDATE notifications_log SET status = 'unconfigured', error_message = ? WHERE id = ?"
            )
                .bind('Push provider credentials (FCM) not configured.', lid)
                .run();
            out.unconfigured++;
            continue;
        }

        // Credentials present for SMS/Push but no HTTP adapter wired yet — mark unconfigured honestly
        await env.DB.prepare(
            "UPDATE notifications_log SET status = 'unconfigured', error_message = ? WHERE id = ?"
        )
            .bind(`Direct ${ch.toUpperCase()} queue adapter is not yet enabled.`, lid)
            .run();
        out.unconfigured++;
    }
    return out;
}
