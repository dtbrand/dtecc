/**
 * Cloudflare Cloud Storage (R2 + KV + D1 metadata) and Transactional Email Service.
 */

import { toBase64Url } from './utils.js';

export function getStorageStatus(env) {
    return {
        d1: Boolean(env.DB),
        kv: Boolean(env.KV),
        r2: Boolean(env.MEDIA_BUCKET),
        email_binding: Boolean(env.EMAIL),
        email_api: Boolean(env.RESEND_API_KEY),
        email_from_configured: Boolean(String(env.EMAIL_FROM || '').trim()),
        sms_msg91: Boolean(String(env.MSG91_AUTH_KEY || '').trim()),
        sms_fast2sms: Boolean(String(env.FAST2SMS_API_KEY || '').trim()),
        sms_sender_id: String(env.MSG91_SENDER_ID || env.FAST2SMS_SENDER_ID || 'DTBRND').trim(),
        google_signin: Boolean(String(env.GOOGLE_CLIENT_ID || '').trim()),
        firebase_phone_auth: Boolean(String(env.FIREBASE_WEB_API_KEY || '').trim()),
    };
}

/**
 * Store a binary/text object in Cloudflare R2 (when enabled & bound) and/or Cloudflare KV,
 * and register searchable metadata in D1 `media_files`.
 */
export async function storeCloudObject(env, { fileKey, filename, bytes, contentType, uploadedBy = 'admin' }) {
    const sizeBytes = bytes.byteLength;
    let backend = 'd1_metadata';

    if (env.MEDIA_BUCKET) {
        await env.MEDIA_BUCKET.put(fileKey, bytes, {
            httpMetadata: { contentType },
            customMetadata: { filename, uploadedBy },
        });
        backend = 'cloudflare_r2';
    } else if (env.KV) {
        await env.KV.put(`blob:${fileKey}`, bytes, {
            metadata: { contentType, filename, sizeBytes },
        });
        backend = 'cloudflare_kv';
    }

    const publicUrl = `/media/${encodeURIComponent(fileKey)}`;
    await env.DB.prepare(
        `INSERT INTO media_files (file_key, filename, content_type, size_bytes, storage_backend, public_url, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(file_key) DO UPDATE SET
           filename = excluded.filename,
           content_type = excluded.content_type,
           size_bytes = excluded.size_bytes,
           storage_backend = excluded.storage_backend`
    )
        .bind(fileKey, filename, contentType, sizeBytes, backend, publicUrl, uploadedBy)
        .run();

    return {
        file_key: fileKey,
        filename,
        content_type: contentType,
        size_bytes: sizeBytes,
        storage_backend: backend,
        url: publicUrl,
    };
}

export async function readCloudObject(env, fileKey) {
    const meta = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1').bind(fileKey).first();

    if (env.MEDIA_BUCKET) {
        const obj = await env.MEDIA_BUCKET.get(fileKey);
        if (obj) {
            return {
                body: obj.body,
                contentType: obj.httpMetadata?.contentType || meta?.content_type || 'application/octet-stream',
            };
        }
    }

    if (env.KV) {
        const res = await env.KV.getWithMetadata(`blob:${fileKey}`, { type: 'arrayBuffer' });
        if (res && res.value) {
            return {
                body: res.value,
                contentType: res.metadata?.contentType || meta?.content_type || 'application/octet-stream',
            };
        }
    }

    return null;
}

export async function deleteCloudObject(env, fileKey) {
    if (env.MEDIA_BUCKET) {
        await env.MEDIA_BUCKET.delete(fileKey);
    }
    if (env.KV) {
        await env.KV.delete(`blob:${fileKey}`);
    }
    await env.DB.prepare('DELETE FROM media_files WHERE file_key = ?').bind(fileKey).run();
    return true;
}

/**
 * Generate and store a live D1 SQL/JSON snapshot backup in Cloudflare KV / R2.
 */
export async function createCloudBackup(env, actor = 'admin') {
    const tables = [
        'categories',
        'products',
        'customers',
        'orders',
        'order_items',
        'coupons',
        'reviews',
        'settings',
        'media_files',
        'notifications_log',
        'email_outbox',
    ];
    const snapshot = {
        created_at: new Date().toISOString(),
        actor,
        database: 'dt-brands-db',
        tables: {},
    };
    for (const tbl of tables) {
        try {
            const res = await env.DB.prepare(`SELECT * FROM ${tbl} LIMIT 5000`).all();
            snapshot.tables[tbl] = res.results || [];
        } catch {
            snapshot.tables[tbl] = [];
        }
    }

    const bytes = new TextEncoder().encode(JSON.stringify(snapshot, null, 2));
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const rand = new Uint8Array(4);
    crypto.getRandomValues(rand);
    const key = `backups/dt-d1-backup-${stamp}-${toBase64Url(rand)}.json`;

    const saved = await storeCloudObject(env, {
        fileKey: key,
        filename: key.split('/').pop(),
        bytes,
        contentType: 'application/json; charset=utf-8',
        uploadedBy: actor,
    });

    return { ...saved, record_counts: Object.fromEntries(tables.map((t) => [t, snapshot.tables[t].length])) };
}

export async function resolveIntegrationConfig(env, keys = []) {
    const clean = (v) => {
        const s = String(v ?? '').trim();
        if (!s || s.includes('••••') || s.toLowerCase().includes('replace')) return '';
        return s;
    };
    const merged = {};
    const list = Array.isArray(keys) ? keys.map((k) => String(k || '').trim().toLowerCase()).filter(Boolean) : [];
    if (!list.length || !env?.DB) return merged;
    try {
        const placeholders = list.map(() => '?').join(', ');
        const res = await env.DB.prepare(
            `SELECT integration_key, config_json FROM integrations WHERE LOWER(integration_key) IN (${placeholders})`
        )
            .bind(...list)
            .all();
        const byKey = new Map();
        for (const row of res?.results || []) {
            try {
                byKey.set(String(row.integration_key || '').toLowerCase(), JSON.parse(row.config_json || '{}') || {});
            } catch {
                byKey.set(String(row.integration_key || '').toLowerCase(), {});
            }
        }
        for (let i = list.length - 1; i >= 0; i--) {
            const obj = byKey.get(list[i]);
            if (!obj || typeof obj !== 'object') continue;
            for (const [k, v] of Object.entries(obj)) {
                const cv = clean(v);
                if (cv) merged[k] = cv;
            }
        }
    } catch {
        // Non-fatal; callers fall back to env vars
    }
    return merged;
}

/**
 * Dispatch transactional email via Cloudflare Email Service (`env.EMAIL`),
 * fallback Resend API (`env.RESEND_API_KEY` or D1 `integrations.resend_email`),
 * and always record in D1 `email_outbox` & `notifications_log`.
 */
export async function sendTransactionalEmail(
    env,
    { to, from = '', subject, html, text = '', eventType = 'transactional', orderNumber = '' }
) {
    const resendDb =
        !env?.EMAIL || !env?.EMAIL_FROM || !env?.RESEND_API_KEY
            ? await resolveIntegrationConfig(env, ['resend_email', 'email'])
            : {};
    const cleanFrom = String(from || env?.EMAIL_FROM || resendDb.from_email || '').trim();
    const resendKey = String(env?.RESEND_API_KEY || resendDb.api_key || '').trim();
    const cleanTo = String(to || '').trim();
    const cleanText =
        text ||
        html
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    let provider = 'd1_outbox';
    let status = 'queued';
    let messageId = '';
    let errorMessage = '';

    if (!cleanTo || !cleanTo.includes('@')) {
        return { success: false, status: 'invalid_recipient', message: 'Valid recipient email required.' };
    }

    if (!cleanFrom) {
        provider = 'cloudflare_outbox_pending_domain';
        status = 'queued';
        errorMessage = 'Set EMAIL_FROM env variable and bind a verified email sender before external delivery.';
    } else if (env.EMAIL && typeof env.EMAIL.send === 'function') {
        provider = 'cloudflare_email_service';
        try {
            const res = await env.EMAIL.send({
                from: { email: cleanFrom, name: "DT Brand's & Jai Hanuman Tex" },
                to: [cleanTo],
                subject,
                html,
                text: cleanText,
            });
            status = 'sent';
            messageId = res?.messageId || '';
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else if (resendKey) {
        provider = 'resend_api';
        try {
            const resp = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${resendKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ from: cleanFrom, to: [cleanTo], subject, html, text: cleanText }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                status = 'sent';
                messageId = data.id || '';
            } else {
                status = 'failed';
                errorMessage = data.message || `HTTP ${resp.status}`;
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else {
        provider = 'cloudflare_outbox_pending_domain';
        status = 'queued';
        errorMessage =
            'Bind a verified domain to Cloudflare Email Service (`send_email`) or set RESEND_API_KEY secret for external delivery.';
    }

    await env.DB.prepare(
        `INSERT INTO email_outbox (to_email, from_email, subject, html_body, text_body, event_type, order_number, provider, status, provider_message_id, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(
            cleanTo,
            cleanFrom,
            subject,
            html,
            cleanText,
            eventType,
            orderNumber,
            provider,
            status,
            messageId,
            errorMessage
        )
        .run();

    await env.DB.prepare(
        `INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message)
         VALUES ('email', ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(cleanTo, eventType, subject, cleanText.slice(0, 500), provider, status, errorMessage)
        .run();

    return {
        success: status !== 'failed',
        status,
        provider,
        message_id: messageId,
        note: errorMessage || undefined,
    };
}

/**
 * Send a branded Mobile SMS OTP using TRAI DLT-registered Indian SMS providers:
 *   1. MSG91 (env.MSG91_AUTH_KEY + env.MSG91_TEMPLATE_ID + env.MSG91_SENDER_ID)
 *   2. Fast2SMS (env.FAST2SMS_API_KEY)
 * Fails closed honestly with status='unconfigured' in D1 notifications_log when secrets are unset.
 */
export async function sendSmsOtp(
    env,
    { phone, otp, purpose = 'verification', brandName = "DT Brand's" }
) {
    const digits = String(phone || '').replace(/\D+/g, '');
    const phone10 = digits.length >= 10 ? digits.slice(-10) : '';
    if (!phone10) {
        return { success: false, status: 'invalid_phone', message: 'Valid 10-digit Indian mobile number required.' };
    }
    const mobileIntl = `91${phone10}`;
    const msg91Db = await resolveIntegrationConfig(env, ['msg91_sms', 'sms']);
    const fast2Db = await resolveIntegrationConfig(env, ['fast2sms', 'sms']);
    const senderId = String(
        env?.MSG91_SENDER_ID || msg91Db.sender_id || env?.FAST2SMS_SENDER_ID || fast2Db.sender_id || 'DTBRND'
    )
        .trim()
        .slice(0, 6);
    let provider = 'sms_unconfigured';
    let status = 'unconfigured';
    let errorMessage = '';
    let messageId = '';

    const msg91Key = String(env?.MSG91_AUTH_KEY || msg91Db.auth_key || msg91Db.api_key || '').trim();
    const msg91Tpl = String(env?.MSG91_TEMPLATE_ID || msg91Db.template_id || '').trim();
    const fast2Key = String(env?.FAST2SMS_API_KEY || fast2Db.api_key || '').trim();

    if (msg91Key && msg91Tpl) {
        provider = 'msg91_dlt';
        try {
            const resp = await fetch('https://control.msg91.com/api/v5/otp', {
                method: 'POST',
                headers: {
                    authkey: msg91Key,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    template_id: msg91Tpl,
                    mobile: mobileIntl,
                    otp: String(otp),
                    sender: senderId,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && String(data.type || '').toLowerCase() !== 'error') {
                status = 'sent';
                messageId = String(data.request_id || data.message || '');
            } else {
                status = 'failed';
                errorMessage = String(data.message || `MSG91 HTTP ${resp.status}`);
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else if (fast2Key) {
        provider = 'fast2sms';
        try {
            const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
                method: 'POST',
                headers: {
                    authorization: fast2Key,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    route: 'otp',
                    variables_values: String(otp),
                    numbers: phone10,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data.return === true) {
                status = 'sent';
                messageId = String(data.request_id || '');
            } else {
                status = 'failed';
                errorMessage = String((Array.isArray(data.message) ? data.message[0] : data.message) || `Fast2SMS HTTP ${resp.status}`);
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else {
        errorMessage =
            'Set MSG91_AUTH_KEY + MSG91_TEMPLATE_ID (TRAI DLT branded sender) or FAST2SMS_API_KEY secret in Cloudflare Workers.';
    }

    // Never log the plaintext OTP into notifications_log
    const maskedLog = `Branded SMS OTP (${purpose}) dispatched via ${senderId}.`;
    await env.DB.prepare(
        `INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message)
         VALUES ('sms', ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(`+${mobileIntl}`, `otp_${purpose}`, `${brandName} OTP`, maskedLog, provider, status, errorMessage)
        .run()
        .catch(() => null);

    return {
        success: status === 'sent',
        status,
        provider,
        sender_id: senderId,
        message_id: messageId,
        note: errorMessage || undefined,
    };
}

/**
 * Send Email Marketing campaign via Resend API (`env.RESEND_API_KEY`),
 * keeping Cloudflare Email Service (`send_email` binding) strictly reserved for transactional email.
 */
export async function sendMarketingEmailCampaign(
    env,
    { recipients = [], subject, html, text = '', from = '', campaignName = 'DT Brand Campaign' }
) {
    const resendDb =
        !env?.RESEND_API_KEY || !env?.EMAIL_FROM ? await resolveIntegrationConfig(env, ['resend_email', 'email']) : {};
    const cleanFrom = String(from || env?.EMAIL_FROM || resendDb.from_email || '').trim();
    const resendKey = String(env?.RESEND_API_KEY || resendDb.api_key || '').trim();
    const validEmails = [...new Set(recipients.map((e) => String(e || '').trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))];

    if (validEmails.length === 0) {
        return { success: false, status: 'empty_audience', sent: 0, failed: 0, message: 'No valid recipient emails found.' };
    }
    if (!resendKey || !cleanFrom) {
        return {
            success: false,
            status: 'unconfigured',
            provider: 'resend_marketing',
            recipients_count: validEmails.length,
            sent: 0,
            failed: 0,
            message:
                'Configure RESEND_API_KEY secret and EMAIL_FROM var in Cloudflare Workers for bulk email marketing (Cloudflare send_email binding is transactional-only).',
        };
    }

    let sent = 0;
    let failed = 0;
    const footerHtml = `<hr style="border:none;border-top:1px solid #e5dec9;margin:24px 0;"><p style="font-size:11px;color:#6e624d;text-align:center;">DT Brand's &amp; Jai Hanuman Tex, Surat • To stop receiving promotional emails, reply with UNSUBSCRIBE.</p>`;
    const fullHtml = `${html}${footerHtml}`;
    const fullText = `${text || String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n\n--\nDT Brand's & Jai Hanuman Tex, Surat. Reply UNSUBSCRIBE to opt out.`;

    for (const email of validEmails.slice(0, 100)) {
        let status = 'failed';
        let messageId = '';
        let errMsg = '';
        try {
            const resp = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${resendKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    from: `DT Brand's <${cleanFrom}>`,
                    to: [email],
                    subject,
                    html: fullHtml,
                    text: fullText,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                status = 'sent';
                messageId = String(data.id || '');
                sent++;
            } else {
                errMsg = String(data.message || `HTTP ${resp.status}`);
                failed++;
            }
        } catch (err) {
            errMsg = err instanceof Error ? err.message : String(err);
            failed++;
        }

        await env.DB.prepare(
            `INSERT INTO email_outbox (to_email, from_email, subject, html_body, text_body, event_type, order_number, provider, status, provider_message_id, error_message)
             VALUES (?, ?, ?, ?, ?, 'marketing_campaign', ?, 'resend_marketing', ?, ?, ?)`
        )
            .bind(email, cleanFrom, subject, fullHtml, fullText, campaignName, status, messageId, errMsg)
            .run()
            .catch(() => null);
    }

    return {
        success: sent > 0 && failed === 0,
        partial: sent > 0 && failed > 0,
        status: sent > 0 ? (failed > 0 ? 'partial' : 'sent') : 'failed',
        provider: 'resend_marketing',
        campaign_name: campaignName,
        recipients_count: Math.min(validEmails.length, 100),
        sent,
        failed,
        message: `Email marketing campaign "${campaignName}" processed: ${sent} sent, ${failed} failed.`,
    };
}
