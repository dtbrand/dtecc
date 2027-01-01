/**
 * WhatsApp Smart CRM Team Inbox, Consent, Meta Catalog & Webhook Engine (U8 / WA-01..WA-12).
 * Extracted from phase2-handlers.js into routes/ to match the modular Workers router topology.
 */

import {
    applyBrandText,
    getBrandIdentity,
    jsonResponse,
    normalizePhone10,
} from '../utils.js';
import { buildInvoicePdfBytes } from '../invoice-pdf.js';
import {
    detectIndianLangFromText,
    isAiKillSwitchActive,
    resolveProviderKeyFromEnvOrRow,
    runStorefrontHelp,
} from '../phase2-handlers.js';

function nowSql() {
    return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function randomHex(byteLen = 8) {
    const arr = new Uint8Array(byteLen);
    crypto.getRandomValues(arr);
    return Array.from(arr)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function normalizeWaPhoneFull(raw) {
    const d = String(raw || '').replace(/\D+/g, '');
    return d.length === 10 ? `91${d}` : d;
}

export async function getOptedOutPhonesSet(env) {
    const out = new Set();
    if (!env?.DB) return out;
    const rows =
        (
            await env.DB.prepare("SELECT phone FROM wa_conversations WHERE LOWER(opt_in_status) = 'opted_out'")
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    for (const r of rows) {
        const p = normalizeWaPhoneFull(r.phone || '');
        if (p) out.add(p);
    }
    return out;
}

export async function upsertWaConversation(env, rawPhone, hints = {}) {
    const phone = normalizeWaPhoneFull(rawPhone);
    if (phone.length < 10) throw new Error('Valid 10+ digit WhatsApp phone number is required.');
    const existing = await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    const last10 = normalizePhone10(phone);
    const cust = await env.DB.prepare(
        'SELECT id, name, type, status FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
    )
        .bind(phone, `%${last10}`)
        .first()
        .catch(() => null);
    const now = nowSql();
    const hintName = String(hints.contact_name || '').trim();
    const contactName = hintName || String(cust?.name || 'WhatsApp Contact');
    const custId = cust?.id ? Number(cust.id) : null;
    let role = String(cust?.type || hints.channel_role || 'retail')
        .trim()
        .toLowerCase();
    if (!['retail', 'customer', 'reseller', 'retailer', 'wholesale'].includes(role)) role = 'retail';
    if (cust && String(cust.status || '').toLowerCase() !== 'active') role = 'retail';

    if (existing) {
        const updName =
            existing.contact_name === 'WhatsApp Contact' && contactName !== 'WhatsApp Contact'
                ? contactName
                : existing.contact_name;
        const updCid = existing.customer_id || custId;
        await env.DB.prepare(
            'UPDATE wa_conversations SET customer_id = ?, contact_name = ?, channel_role = ?, updated_at = ? WHERE id = ?'
        )
            .bind(updCid, updName, role, now, Number(existing.id))
            .run();
        return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    }

    const optIn = ['opted_in', 'opted_out', 'unknown'].includes(String(hints.opt_in_status || 'unknown'))
        ? String(hints.opt_in_status || 'unknown')
        : 'unknown';
    await env.DB.prepare(
        "INSERT INTO wa_conversations (phone, customer_id, contact_name, channel_role, status, bot_enabled, opt_in_status, opt_in_source, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', 1, ?, ?, '[]', ?, ?)"
    )
        .bind(phone, custId, contactName, role, optIn, String(hints.opt_in_source || ''), now, now)
        .run();
    return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
}

export async function resolveWhatsAppCloudConfig(env) {
    let cfg = {};
    try {
        const row = await env.DB.prepare(
            "SELECT config_json FROM integrations WHERE integration_key IN ('whatsapp_cloud', 'whatsapp') ORDER BY CASE WHEN integration_key = 'whatsapp_cloud' THEN 0 ELSE 1 END LIMIT 1"
        ).first();
        if (row?.config_json) cfg = JSON.parse(row.config_json) || {};
    } catch {
        cfg = {};
    }
    const cleanVal = (v) => {
        const s = String(v || '').trim();
        if (!s || s.includes('••••') || s.toLowerCase().includes('replace')) return '';
        return s;
    };
    const accessToken = cleanVal(cfg.access_token || env.WA_ACCESS_TOKEN || env.WHATSAPP_ACCESS_TOKEN);
    const phoneNumberId = cleanVal(
        cfg.phone_number_id || env.WA_PHONE_NUMBER_ID || env.WHATSAPP_PHONE_NUMBER_ID || env.WHATSAPP_PHONE_ID
    );
    const wabaId = cleanVal(cfg.waba_id || env.WA_WABA_ID || env.WHATSAPP_WABA_ID);
    const appSecret = cleanVal(cfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET);
    const verifyToken = cleanVal(cfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || env.WA_VERIFY_TOKEN);
    const rawVer = cleanVal(cfg.api_version || env.WA_API_VERSION || 'v21.0');
    const verMatch = rawVer.match(/^v(\d{2})\.(\d+)$/);
    const verNum = verMatch ? Number(verMatch[1]) : 0;
    const apiVersion = verMatch && verNum >= 17 && verNum <= 24 ? rawVer : 'v21.0';
    let catalogId = cleanVal(cfg.catalog_id || env.WA_CATALOG_ID || env.WHATSAPP_CATALOG_ID);
    if (!catalogId && env?.DB) {
        const sRow = await env.DB.prepare(
            "SELECT value_text, value FROM settings WHERE key_name = 'whatsapp_catalog_id' LIMIT 1"
        )
            .first()
            .catch(() => null);
        catalogId = cleanVal(sRow?.value_text || sRow?.value || '');
    }
    return {
        accessToken,
        phoneNumberId,
        wabaId,
        appSecret,
        verifyToken,
        apiVersion,
        catalogId,
        configured: Boolean(accessToken && phoneNumberId),
    };
}

export async function sendMetaWhatsAppMessage(env, opts = {}) {
    const cfg = await resolveWhatsAppCloudConfig(env);
    const waBrand = await getBrandIdentity(env);
    const digits = String(opts.to || '').replace(/\D+/g, '');
    const normTo = digits.length === 10 ? `91${digits}` : digits;
    if (normTo.length < 10 || normTo.length > 15) {
        return {
            ok: false,
            configured: cfg.configured,
            provider: cfg.configured ? 'whatsapp_cloud' : 'manual_wa_me',
            status: 'failed',
            messageId: '',
            error: 'Invalid recipient WhatsApp number.',
            httpStatus: 400,
        };
    }
    if (!cfg.configured) {
        return {
            ok: false,
            configured: false,
            provider: 'manual_wa_me',
            status: 'queued',
            messageId: `wam_${randomHex(8)}`,
            error: 'Meta WhatsApp Cloud API access_token or phone_number_id is not configured.',
            httpStatus: 422,
        };
    }
    const tplName = String(opts.templateName || '').trim();
    const mediaType = String(opts.mediaType || '').trim().toLowerCase();
    const mediaUrl = String(opts.mediaUrl || '').trim();
    const mediaId = String(opts.mediaId || '').trim();
    const mediaCaption = applyBrandText(String(opts.text || opts.caption || '').trim(), waBrand.name).slice(0, 1024);
    const mediaFilename = String(opts.mediaFilename || '').trim().slice(0, 120);
    let payload;
    if (tplName) {
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: 'template',
            template: {
                name: tplName,
                language: { code: String(opts.templateLang || 'en_US').trim() || 'en_US' },
                ...(Array.isArray(opts.templateParams) && opts.templateParams.length > 0
                    ? {
                          components: [
                              {
                                  type: 'body',
                                  parameters: opts.templateParams.map((p) => ({
                                      type: 'text',
                                      text: String(p ?? '').slice(0, 1024),
                                  })),
                              },
                          ],
                      }
                    : {}),
            },
        };
    } else if (opts.interactive && typeof opts.interactive === 'object') {
        payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normTo,
            type: 'interactive',
            interactive: opts.interactive,
        };
    } else if (['image', 'video', 'audio', 'document'].includes(mediaType) && (mediaId || mediaUrl)) {
        const mediaObj = mediaId ? { id: mediaId } : { link: mediaUrl };
        if (mediaCaption && mediaType !== 'audio') mediaObj.caption = mediaCaption;
        if (mediaFilename && mediaType === 'document') mediaObj.filename = mediaFilename;
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: mediaType,
            [mediaType]: mediaObj,
        };
    } else {
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: 'text',
            text: { body: String(opts.text || '').trim().slice(0, 4096), preview_url: Boolean(opts.previewUrl) },
        };
    }

    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${cfg.accessToken}`,
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(10000),
            }
        );
        const decoded = await resp.json().catch(() => ({}));
        if (resp.ok && decoded?.messages?.[0]?.id) {
            return {
                ok: true,
                configured: true,
                provider: 'whatsapp_cloud',
                status: 'sent',
                messageId: String(decoded.messages[0].id),
                error: '',
                httpStatus: resp.status,
            };
        }
        const errObj = decoded?.error || {};
        const errCode = errObj.code ? `[#${errObj.code}${errObj.error_subcode ? '/' + errObj.error_subcode : ''}] ` : '';
        const errDetail = errObj.error_data?.details ? ` — ${String(errObj.error_data.details)}` : '';
        const errUserMsg = errObj.error_user_msg ? ` (${String(errObj.error_user_msg)})` : '';
        const traceId = errObj.fbtrace_id ? ` [trace:${String(errObj.fbtrace_id).slice(0, 10)}]` : '';
        return {
            ok: false,
            configured: true,
            provider: 'whatsapp_cloud',
            status: 'failed',
            messageId: `wam_${randomHex(6)}`,
            error: `${errCode}${String(errObj.message || `Meta Graph HTTP ${resp.status}`)}${errUserMsg}${errDetail}${traceId}`.slice(0, 320),
            errorCode: Number(errObj.code || 0),
            httpStatus: resp.status,
        };
    } catch (err) {
        return {
            ok: false,
            configured: true,
            provider: 'whatsapp_cloud',
            status: 'failed',
            messageId: `wam_${randomHex(6)}`,
            error: String(err?.message || 'Meta Cloud API request failed').slice(0, 240),
            httpStatus: 502,
        };
    }
}

export async function proxyMetaWhatsAppMedia(env, mediaId, download = false, filename = '') {
    const cleanId = String(mediaId || '').trim();
    if (!cleanId || !/^[a-zA-Z0-9._\-]{4,120}$/.test(cleanId)) {
        return jsonResponse({ success: false, message: 'Invalid media_id.' }, 400);
    }
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured) {
        return jsonResponse({ success: false, message: 'Meta WhatsApp Cloud API is not configured.' }, 422);
    }
    try {
        const metaResp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cleanId)}`,
            {
                method: 'GET',
                headers: { Authorization: `Bearer ${cfg.accessToken}`, Accept: 'application/json' },
                signal: AbortSignal.timeout(9000),
            }
        );
        const mj = await metaResp.json().catch(() => ({}));
        if (!metaResp.ok || !mj?.url) {
            return jsonResponse(
                { success: false, message: String(mj?.error?.message || `Media lookup failed (${metaResp.status}).`) },
                metaResp.status >= 400 && metaResp.status < 500 ? metaResp.status : 502
            );
        }
        const dlResp = await fetch(String(mj.url), {
            method: 'GET',
            headers: { Authorization: `Bearer ${cfg.accessToken}` },
            signal: AbortSignal.timeout(15000),
        });
        if (!dlResp.ok) {
            return jsonResponse({ success: false, message: `Meta media download failed (${dlResp.status}).` }, 502);
        }
        const cType = String(dlResp.headers.get('content-type') || mj.mime_type || 'application/octet-stream');
        const headers = {
            'content-type': cType,
            'cache-control': 'private, max-age=300',
            'x-content-type-options': 'nosniff',
        };
        if (download) {
            const safeName =
                String(filename || `whatsapp-media-${cleanId}`)
                    .replace(/[\r\n"\\\/]+/g, '_')
                    .slice(0, 120) || 'attachment';
            headers['content-disposition'] = `attachment; filename="${safeName}"`;
        }
        return new Response(dlResp.body, {
            status: 200,
            headers,
        });
    } catch (err) {
        return jsonResponse({ success: false, message: `Media proxy error: ${String(err?.message || 'timeout')}` }, 502);
    }
}

export async function uploadMetaWhatsAppMedia(env, fileObj, overrideMime = '') {
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured) {
        return { ok: false, error: 'Meta WhatsApp Cloud API is not configured.', httpStatus: 422 };
    }
    if (!fileObj || typeof fileObj.arrayBuffer !== 'function') {
        return { ok: false, error: 'No media file attached.', httpStatus: 400 };
    }
    const origName = String(fileObj.name || 'attachment').slice(0, 120);
    let mime = String(overrideMime || fileObj.type || '').trim();
    if (!mime || mime === 'application/octet-stream') {
        const lower = origName.toLowerCase();
        if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
        else if (lower.endsWith('.png')) mime = 'image/png';
        else if (lower.endsWith('.webp')) mime = 'image/webp';
        else if (lower.endsWith('.mp4')) mime = 'video/mp4';
        else if (lower.endsWith('.3gp')) mime = 'video/3gpp';
        else if (lower.endsWith('.ogg') || lower.endsWith('.opus')) mime = 'audio/ogg';
        else if (lower.endsWith('.mp3')) mime = 'audio/mpeg';
        else if (lower.endsWith('.m4a')) mime = 'audio/mp4';
        else if (lower.endsWith('.aac')) mime = 'audio/aac';
        else if (lower.endsWith('.amr')) mime = 'audio/amr';
        else if (lower.endsWith('.pdf')) mime = 'application/pdf';
        else if (lower.endsWith('.doc')) mime = 'application/msword';
        else if (lower.endsWith('.docx')) mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        else if (lower.endsWith('.xls')) mime = 'application/vnd.ms-excel';
        else if (lower.endsWith('.xlsx')) mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        else if (lower.endsWith('.txt')) mime = 'text/plain';
        else mime = 'application/octet-stream';
    }
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', fileObj, origName);
    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
            {
                method: 'POST',
                headers: { Authorization: `Bearer ${cfg.accessToken}` },
                body: form,
                signal: AbortSignal.timeout(90000),
            }
        );
        const j = await resp.json().catch(() => ({}));
        if (resp.ok && j?.id) {
            return { ok: true, mediaId: String(j.id), mime, filename: String(fileObj.name || 'attachment') };
        }
        return {
            ok: false,
            error: String(j?.error?.message || `Meta media upload failed (${resp.status}).`),
            httpStatus: resp.status,
        };
    } catch (err) {
        return { ok: false, error: String(err?.message || 'Upload timeout'), httpStatus: 502 };
    }
}

async function sendInboxReplyD1(env, convId, bodyText, opts = {}) {
    const cleanBody = String(bodyText || '').trim();
    const mediaType = String(opts.media_type || '').trim().toLowerCase();
    const mediaUrl = String(opts.media_url || '').trim();
    const mediaId = String(opts.media_id || '').trim();
    const mediaMime = String(opts.media_mime || '').trim();
    const mediaFilename = String(opts.media_filename || '').trim();
    const hasMedia = Boolean(['image', 'video', 'audio', 'document'].includes(mediaType) && (mediaUrl || mediaId));
    const hasInteractive = Boolean(opts.interactive && typeof opts.interactive === 'object');
    if (!cleanBody && !hasMedia && !hasInteractive) {
        return { status_code: 400, success: false, message: 'Message text or media attachment is required.' };
    }
    const labelMap = { image: '📷 Photo', video: '🎥 Video', audio: '🎵 Audio', document: `📄 ${mediaFilename || 'Document'}` };
    const displayBody = cleanBody || labelMap[mediaType] || 'Attachment';
    const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
    if (!conv) return { status_code: 404, success: false, message: 'Conversation not found.' };
    const senderType = String(opts.sender_type || 'agent');
    if (senderType === 'bot' && (Number(conv.bot_enabled || 0) === 0 || conv.assigned_admin_id)) {
        return {
            status_code: 409,
            success: false,
            message: 'Conversation is locked to a human agent; bot reply prevented.',
        };
    }
    if (String(conv.opt_in_status || '').toLowerCase() === 'opted_out' && !opts.service_override) {
        return {
            status_code: 409,
            success: false,
            error: 'opted_out_suppressed',
            message:
                'Recipient opted out via STOP. Update opt-in status or confirm essential order service before messaging.',
        };
    }

    const sendRes = await sendMetaWhatsAppMessage(env, {
        to: conv.phone,
        text: cleanBody,
        mediaType: hasMedia ? mediaType : '',
        mediaUrl: hasMedia ? mediaUrl : '',
        mediaId: hasMedia ? mediaId : '',
        mediaFilename: hasMedia ? mediaFilename : '',
        templateName: String(opts.template_name || '').trim(),
        templateLang: String(opts.template_lang || 'en_US').trim(),
        templateParams: Array.isArray(opts.template_params) ? opts.template_params : undefined,
        interactive: opts.interactive || null,
        previewUrl: true,
    });
    const provider = sendRes.provider;
    const providerMsgId = sendRes.messageId || `wam_${randomHex(8)}`;
    const deliveryStatus = sendRes.status;
    const errMsg = sendRes.ok ? '' : String(sendRes.error || '');
    const storedMediaUrl = hasMedia ? (mediaId ? `/api/whatsapp.php?action=media&media_id=${encodeURIComponent(mediaId)}` : mediaUrl) : '';

    const now = nowSql();
    const insMsg = await env.DB.prepare(
        'INSERT INTO wa_messages (conversation_id, direction, sender_type, sender_id, body, media_url, media_mime, media_type, media_id, media_filename, provider, provider_msg_id, delivery_status, is_ai_generated, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            convId,
            'outbound',
            senderType,
            opts.sender_id || null,
            displayBody,
            storedMediaUrl,
            mediaMime,
            hasMedia ? mediaType : '',
            mediaId,
            mediaFilename,
            provider,
            providerMsgId,
            deliveryStatus,
            opts.is_ai_generated ? 1 : 0,
            errMsg,
            now
        )
        .run();
    const insertedId = Number(insMsg?.meta?.last_row_id || 0);
    const messageRow = {
        id: insertedId,
        conversation_id: convId,
        direction: 'outbound',
        sender_type: senderType,
        sender_id: opts.sender_id || null,
        body: displayBody,
        media_url: storedMediaUrl,
        media_mime: mediaMime,
        media_type: hasMedia ? mediaType : '',
        media_id: mediaId,
        media_filename: mediaFilename,
        provider,
        provider_msg_id: providerMsgId,
        delivery_status: deliveryStatus,
        is_ai_generated: opts.is_ai_generated ? 1 : 0,
        error_message: errMsg,
        created_at: now,
    };
    await env.DB.prepare(
        'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            'whatsapp',
            `+${conv.phone}`,
            providerMsgId,
            String(conv.contact_name || 'Inbox Reply').slice(0, 120),
            displayBody.slice(0, 240),
            provider,
            deliveryStatus,
            errMsg.slice(0, 300)
        )
        .run()
        .catch(() => null);
    await env.DB.prepare(
        'UPDATE wa_conversations SET unread_count = 0, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
    )
        .bind(displayBody.slice(0, 220), now, now, convId)
        .run();

    return {
        status_code: deliveryStatus === 'failed' ? 502 : 200,
        success: deliveryStatus !== 'failed',
        conversation_id: convId,
        provider,
        meta_configured: Boolean(sendRes.configured),
        provider_msg_id: providerMsgId,
        delivery_status: deliveryStatus,
        error_message: errMsg,
        message_row: messageRow,
        wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}&text=${encodeURIComponent(cleanBody)}`,
        message:
            deliveryStatus === 'sent'
                ? `Sent via Meta WhatsApp Cloud API (${providerMsgId}).`
                : deliveryStatus === 'failed'
                  ? `Meta delivery failed: ${errMsg}`
                  : 'Saved to thread & outbox (Meta Cloud API unconfigured — click wa.me link for manual send).',
    };
}

export async function handleWhatsAppInboxAction(env, session, body, action, metaConfigured) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse({ success: false, error: 'unauthorized', message: 'Admin authentication required.' }, 401);
    }
    const adminId = Number(session.admin.id);
    const adminName = String(session.admin.name || session.admin.email || '').trim();
    if (!adminName) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: 'Authenticated admin identity missing.' },
            401
        );
    }
    if (action === 'inbox_list') {
        const status = String(body.status || 'all')
            .trim()
            .toLowerCase();
        const q = String(body.q || '')
            .trim()
            .toLowerCase();
        const clauses = [];
        const binds = [];
        if (['open', 'assigned', 'closed'].includes(status)) {
            clauses.push('LOWER(status) = ?');
            binds.push(status);
        } else if (status === 'unread') {
            clauses.push('unread_count > 0');
        }
        if (q) {
            clauses.push(
                "(LOWER(COALESCE(contact_name,'')) LIKE ? OR phone LIKE ? OR LOWER(COALESCE(last_message_preview,'')) LIKE ?)"
            );
            binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const list =
            (
                await env.DB.prepare(
                    `SELECT * FROM wa_conversations ${whereSql} ORDER BY COALESCE(last_message_at, updated_at) DESC, id DESC LIMIT 100`
                )
                    .bind(...binds)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const counts = (await env.DB.prepare(
            "SELECT COUNT(*) AS total, SUM(CASE WHEN LOWER(status)='open' THEN 1 ELSE 0 END) AS open_cnt, SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_cnt, SUM(CASE WHEN LOWER(opt_in_status)='opted_out' THEN 1 ELSE 0 END) AS optout_cnt FROM wa_conversations"
        )
            .first()
            .catch(() => null)) || { total: 0, open_cnt: 0, unread_cnt: 0, optout_cnt: 0 };
        const inboundRow = (await env.DB.prepare(
            "SELECT COUNT(*) AS c FROM wa_messages WHERE direction = 'inbound'"
        )
            .first()
            .catch(() => null)) || { c: 0 };
        const aiProvRow = await env.DB.prepare(
            'SELECT provider_key, model_id, is_enabled, api_key_env_var, config_json, last_status, last_error, last_checked_at FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC LIMIT 1'
        )
            .first()
            .catch(() => null);
        const aiKeyPresent = aiProvRow ? Boolean(resolveProviderKeyFromEnvOrRow(env, aiProvRow)) : false;
        return jsonResponse({
            success: true,
            meta_configured: metaConfigured,
            inbound_count: Number(inboundRow.c || 0),
            ai_status: aiProvRow
                ? {
                      configured: aiKeyPresent,
                      provider_key: String(aiProvRow.provider_key || ''),
                      model_id: String(aiProvRow.model_id || ''),
                      last_status: String(aiProvRow.last_status || (aiKeyPresent ? 'unknown' : 'no_key')),
                      last_error: String(aiProvRow.last_error || '').slice(0, 180),
                      last_checked_at: String(aiProvRow.last_checked_at || ''),
                  }
                : {
                      configured: false,
                      provider_key: '',
                      model_id: '',
                      last_status: 'no_provider',
                      last_error: 'No AI provider enabled in Admin → AI Command Center.',
                      last_checked_at: '',
                  },
            conversations: list,
            counts: {
                total: Number(counts.total || 0),
                open: Number(counts.open_cnt || 0),
                unread: Number(counts.unread_cnt || 0),
                opted_out: Number(counts.optout_cnt || 0),
            },
        });
    }

    if (action === 'inbox_thread') {
        const convId = Number(body.conversation_id || 0);
        const sinceId = Math.max(0, Number(body.since_id || 0));
        if (convId <= 0) return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const messages = sinceId > 0
            ? (
                await env.DB.prepare('SELECT * FROM wa_messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC LIMIT 100')
                    .bind(convId, sinceId)
                    .all()
            ).results || []
            : (
                await env.DB.prepare('SELECT * FROM wa_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200')
                    .bind(convId)
                    .all()
            ).results || [];
        const statuses = sinceId > 0
            ? (
                await env.DB.prepare('SELECT id, delivery_status, error_message FROM wa_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 40')
                    .bind(convId)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || []
            : [];
        const inboundRow = (await env.DB.prepare(
            "SELECT COUNT(*) AS c FROM wa_messages WHERE direction = 'inbound'"
        )
            .first()
            .catch(() => null)) || { c: 0 };
        let ordersCount = 0;
        if (sinceId === 0 && conv.customer_id) {
            const o = await env.DB.prepare('SELECT COUNT(*) AS c FROM orders WHERE customer_id = ?')
                .bind(Number(conv.customer_id))
                .first()
                .catch(() => ({ c: 0 }));
            ordersCount = Number(o?.c || 0);
        }
        const threadInboundCount = messages.filter((m) => m.direction === 'inbound').length;
        return jsonResponse({
            success: true,
            incremental: sinceId > 0,
            meta_configured: metaConfigured,
            inbound_count: Number(inboundRow.c || 0),
            thread_inbound_count: threadInboundCount,
            conversation: conv,
            messages,
            statuses,
            customer_orders_count: sinceId > 0 ? undefined : ordersCount,
            wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}`,
        });
    }

    if (action === 'inbox_start') {
        try {
            const conv = await upsertWaConversation(env, body.phone || '', {
                contact_name: body.contact_name || '',
                opt_in_status: body.opt_in_status || 'opted_in',
                opt_in_source: 'admin_manual_start',
            });
            return jsonResponse({ success: true, conversation: conv });
        } catch (err) {
            return jsonResponse({ success: false, message: err.message }, 400);
        }
    }

    if (action === 'inbox_reply') {
        const res = await sendInboxReplyD1(env, Number(body.conversation_id || 0), body.message || '', {
            sender_type: 'agent',
            sender_id: adminId,
            is_ai_generated: Boolean(body.is_ai_generated),
            service_override: Boolean(body.service_override),
            media_type: body.media_type || '',
            media_url: body.media_url || '',
            media_id: body.media_id || '',
            media_mime: body.media_mime || '',
            media_filename: body.media_filename || '',
            template_name: body.template_name || '',
            template_lang: body.template_lang || 'en_US',
            template_params: Array.isArray(body.template_params) ? body.template_params : undefined,
        });
        return jsonResponse(res, res.status_code || 200);
    }

    if (action === 'inbox_update') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const sets = ['updated_at = ?'];
        const vals = [nowSql()];
        if (['open', 'assigned', 'closed'].includes(String(body.status || ''))) {
            sets.push('status = ?');
            vals.push(String(body.status));
        }
        if (Object.prototype.hasOwnProperty.call(body, 'bot_enabled')) {
            const turnOn = Boolean(body.bot_enabled);
            sets.push('bot_enabled = ?');
            vals.push(turnOn ? 1 : 0);
            if (turnOn && !body.claim_human) {
                sets.push('assigned_admin_id = NULL', "assigned_admin_name = ''", "status = 'open'");
            }
        }
        if (body.claim_human) {
            sets.push('assigned_admin_id = ?', 'assigned_admin_name = ?', "status = 'assigned'", 'bot_enabled = 0');
            vals.push(adminId, adminName);
        } else if (body.release_to_bot) {
            sets.push('assigned_admin_id = NULL', "assigned_admin_name = ''", "status = 'open'", 'bot_enabled = 1');
        }
        if (['opted_in', 'opted_out', 'unknown'].includes(String(body.opt_in_status || ''))) {
            sets.push('opt_in_status = ?');
            vals.push(String(body.opt_in_status));
        }
        if (body.notes !== undefined) {
            sets.push('notes = ?');
            vals.push(String(body.notes));
        }
        if (body.mark_read) sets.push('unread_count = 0');
        vals.push(convId);
        await env.DB.prepare(`UPDATE wa_conversations SET ${sets.join(', ')} WHERE id = ?`)
            .bind(...vals)
            .run();
        const updated = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1')
            .bind(convId)
            .first();
        return jsonResponse({ success: true, conversation: updated });
    }

    if (action === 'inbox_ai_suggest') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const lastIn = await env.DB.prepare(
            "SELECT body FROM wa_messages WHERE conversation_id = ? AND direction = 'inbound' ORDER BY id DESC LIMIT 1"
        )
            .bind(convId)
            .first()
            .catch(() => null);
        const prompt = String(body.prompt || lastIn?.body || '').trim() || 'Provide catalogue and dispatch assistance';
        const aiRes = await runStorefrontHelp(env, prompt, {
            role: conv.channel_role || 'retail',
            customer_id: Number(conv.customer_id || 0),
            channel: 'whatsapp',
        });
        return jsonResponse({
            success: Boolean(aiRes.success),
            draft_reply: String(aiRes.reply || ''),
            tool_called: String(aiRes.tool_called || ''),
            llm_used: Boolean(aiRes.llm_used),
            provider: String(aiRes.provider || 'deterministic'),
        });
    }

    return null;
}

async function lookupVerifiedWaOrders(env, conv, limit = 10) {
    const cid = Number(conv?.customer_id || 0);
    const last10 = normalizePhone10(conv?.phone || '');
    const binds = [];
    const conds = [];
    if (cid > 0) {
        conds.push('customer_id = ?');
        binds.push(cid);
    }
    if (last10.length === 10) {
        conds.push("REPLACE(REPLACE(REPLACE(COALESCE(customer_phone,''),' ',''),'-',''),'+','') LIKE ?");
        binds.push(`%${last10}`);
    }
    if (!conds.length) return [];
    const rows =
        (
            await env.DB.prepare(
                `SELECT * FROM orders WHERE (${conds.join(' OR ')}) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT ?`
            )
                .bind(...binds, Math.max(1, Math.min(50, limit)))
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    return rows;
}

function resolvePublicMediaUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    if (/^https:\/\//i.test(u)) return u;
    if (u.startsWith('/')) return `https://dt.dt-brands.workers.dev${u}`;
    return '';
}

function pickProductPriceForRole(p, role) {
    const r = String(role || 'retail').toLowerCase();
    if (r === 'wholesale' && Number(p.wholesale_sale_price || p.wholesale_price || 0) > 0) {
        return Number(p.wholesale_sale_price || p.wholesale_price);
    }
    if (r === 'reseller' && Number(p.reseller_sale_price || p.reseller_price || 0) > 0) {
        return Number(p.reseller_sale_price || p.reseller_price);
    }
    if (r === 'retailer' && Number(p.retailer_sale_price || p.retail_price || 0) > 0) {
        return Number(p.retailer_sale_price || p.retail_price);
    }
    return Number(p.customer_sale_price || p.sale_price || p.customer_price || p.retail_price || 0);
}

function xmlEsc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function csvEsc(str) {
    const s = String(str ?? '').replace(/\r?\n/g, ' ').trim();
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
}

async function fetchPublicCatalogRows(env) {
    if (!env?.DB) return [];
    const rows =
        (
            await env.DB.prepare(
                "SELECT id, sku, title, description, category_name, subcategory, brand, fabric, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 500"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    return rows.map((p) => {
        const basePrice = Math.max(0, Number(p.customer_price || p.retail_price || 0));
        const salePrice = Math.max(0, Number(p.customer_sale_price || p.sale_price || 0));
        const hasSale = salePrice > 0 && salePrice < basePrice;
        return {
            id: String(p.sku || `DT-${p.id}`).trim(),
            productId: Number(p.id),
            title: String(p.title || 'DT Saree').trim().slice(0, 150),
            description: String(p.description || `${p.title || ''} — ${p.fabric || 'Pure Silk'} by DT Brand's, Surat.`).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 999),
            availability: Number(p.stock_qty || 0) > 0 ? 'in stock' : 'out of stock',
            condition: 'new',
            price: `${basePrice.toFixed(2)} INR`,
            sale_price: hasSale ? `${salePrice.toFixed(2)} INR` : '',
            link: `https://dt.dt-brands.workers.dev/product.php?id=${Number(p.id)}`,
            image_link: resolvePublicMediaUrl(p.primary_image) || 'https://dt.dt-brands.workers.dev/assets/images/logo.png',
            brand: String(p.brand || "DT Brand's").trim().slice(0, 70),
            product_type: String(p.category_name || 'Silk Sarees').trim().slice(0, 100),
            custom_label_0: String(p.category_name || 'Silk Sarees').trim().slice(0, 100),
        };
    });
}

export async function buildMetaCatalogFeedXml(env) {
    const xmlBrand = await getBrandIdentity(env);
    const items = await fetchPublicCatalogRows(env);
    const body = items
        .map(
            (it) => `    <item>
      <g:id>${xmlEsc(it.id)}</g:id>
      <g:title>${xmlEsc(it.title)}</g:title>
      <g:description>${xmlEsc(it.description)}</g:description>
      <g:link>${xmlEsc(it.link)}</g:link>
      <g:image_link>${xmlEsc(it.image_link)}</g:image_link>
      <g:brand>${xmlEsc(it.brand)}</g:brand>
      <g:condition>new</g:condition>
      <g:availability>${xmlEsc(it.availability)}</g:availability>
      <g:price>${xmlEsc(it.price)}</g:price>${it.sale_price ? `\n      <g:sale_price>${xmlEsc(it.sale_price)}</g:sale_price>` : ''}
      <g:product_type>${xmlEsc(it.product_type)}</g:product_type>
      <g:custom_label_0>${xmlEsc(it.custom_label_0)}</g:custom_label_0>
      <g:google_product_category>Apparel &amp; Accessories &gt; Clothing &gt; Traditional &amp; Ceremonial Clothing</g:google_product_category>
    </item>`
        )
        .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${xmlEsc(xmlBrand.name)} — WhatsApp Catalog Feed</title>
    <link>https://dt.dt-brands.workers.dev/shop</link>
    <description>Live WhatsApp &amp; Meta Commerce Manager product feed synced from ${xmlEsc(xmlBrand.name)} D1 catalog.</description>
${body}
  </channel>
</rss>`;
}

export async function buildMetaCatalogFeedCsv(env) {
    const xmlBrand = await getBrandIdentity(env);
    const items = await fetchPublicCatalogRows(env);
    const cols = ['id', 'title', 'description', 'availability', 'condition', 'price', 'sale_price', 'link', 'image_link', 'brand', 'product_type', 'custom_label_0'];
    const lines = [cols.join(',')];
    for (const it of items) {
        lines.push(cols.map((k) => csvEsc(it[k] || '')).join(','));
    }
    return lines.join('\n');
}

export async function syncMetaCatalogId(env) {
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured || !cfg.wabaId) {
        return { ok: false, message: 'Configure WhatsApp Access Token, Phone Number ID & WABA ID first.', httpStatus: 422 };
    }
    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.wabaId)}/product_catalogs`,
            {
                method: 'GET',
                headers: { Authorization: `Bearer ${cfg.accessToken}`, Accept: 'application/json' },
                signal: AbortSignal.timeout(9000),
            }
        );
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            return {
                ok: false,
                message: String(j?.error?.message || `Meta Graph HTTP ${resp.status}`),
                httpStatus: resp.status >= 400 && resp.status < 500 ? resp.status : 502,
            };
        }
        const catalogs = Array.isArray(j?.data) ? j.data : [];
        if (catalogs.length === 0) {
            return {
                ok: false,
                catalogs: [],
                message: 'No Meta Commerce Catalog is linked to this WABA yet. Link your catalog in Meta Commerce Manager using our Feed URL first.',
                httpStatus: 404,
            };
        }
        const firstId = String(catalogs[0].id || '').trim();
        if (firstId) {
            await env.DB.prepare(
                "INSERT INTO settings (key_name, value, value_text) VALUES ('whatsapp_catalog_id', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
            )
                .bind(firstId, firstId)
                .run()
                .catch(() => null);
        }
        return {
            ok: true,
            catalog_id: firstId,
            catalog_name: String(catalogs[0].name || 'WhatsApp Catalog'),
            catalogs: catalogs.map((c) => ({ id: String(c.id || ''), name: String(c.name || '') })),
            message: `Linked Meta Catalog "${catalogs[0].name || firstId}" (${firstId})! Native sliding product carousels are now active.`,
        };
    } catch (err) {
        return { ok: false, message: String(err?.message || 'Meta request failed'), httpStatus: 502 };
    }
}

export async function sendInteractiveCategoryCatalog(env, conv, opts = {}) {
    const role = String(conv?.channel_role || 'retail').toLowerCase();
    const isHiLatn = opts.lang === 'hi-latn';
    const catRows =
        (
            await env.DB.prepare(
                "SELECT COALESCE(NULLIF(TRIM(category_name),''), 'Silk Sarees') AS cat, COUNT(*) AS cnt, MIN(CASE WHEN COALESCE(customer_sale_price, sale_price, retail_price, 0) > 0 THEN COALESCE(customer_sale_price, sale_price, retail_price) END) AS min_p FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' GROUP BY cat ORDER BY cnt DESC LIMIT 10"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    if (catRows.length === 0) {
        return sendInboxReplyD1(
            env,
            Number(conv.id),
            'Explore our live collection online: https://dt.dt-brands.workers.dev/shop',
            { sender_type: opts.sender_type || 'bot', is_ai_generated: Boolean(opts.is_ai_generated) }
        );
    }
    const rows = catRows.slice(0, 10).map((c) => {
        const name = String(c.cat || 'Collection').trim();
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'all';
        const minP = Math.round(Number(c.min_p || 0));
        return {
            id: `cat:${slug}`,
            title: name.slice(0, 24),
            description: `${Number(c.cnt || 0)} item${Number(c.cnt || 0) === 1 ? '' : 's'}${minP > 0 ? ` • From ₹${minP.toLocaleString('en-IN')}` : ''}`.slice(0, 72),
        };
    });
    const interactive = {
        type: 'list',
        header: { type: 'text', text: "DT Brand\'s Live Catalog" },
        body: {
            text: isHiLatn
                ? `Namaste! Neeche button dabakar apni pasand ki category chuniye — photos, ${role.toUpperCase()} rates aur order buttons turant milenge.`
                : `Welcome! Tap below to browse categories — view live photos, ${role.toUpperCase()} rates, and shop directly on WhatsApp.`,
        },
        footer: { text: "DT Brand's, Surat" },
        action: {
            button: 'Browse Categories',
            sections: [
                {
                    title: 'Shop by Category',
                    rows,
                },
            ],
        },
    };
    const displayText =
        `🛍️ *DT Brand's Live Catalog* (${role.toUpperCase()})\n` +
        rows.map((r) => `• *${r.title}* — ${r.description}`).join('\n') +
        `\n\nTap *Browse Categories* below to slide through products!`;
    return sendInboxReplyD1(env, Number(conv.id), displayText, {
        sender_type: opts.sender_type || 'bot',
        is_ai_generated: Boolean(opts.is_ai_generated),
        interactive,
    });
}

async function sendProductCarouselMessage(env, conv, products, headerBodyText, role, senderType = 'bot') {
    // Dedupe by product id so the same saree never repeats inside a slider
    const seen = new Set();
    const uniqueProds = [];
    for (const p of products || []) {
        const pid = Number(p.id || 0);
        if (!pid || seen.has(pid)) continue;
        seen.add(pid);
        uniqueProds.push(p);
    }
    const cardCandidates = uniqueProds
        .map((p) => {
            const imgUrl = resolvePublicMediaUrl(p.primary_image);
            const pr = Number(p._price ?? pickProductPriceForRole(p, role));
            return { p, imgUrl, pr };
        })
        .filter((x) => Boolean(x.imgUrl))
        .slice(0, 10);

    // Tier 1: True Meta WhatsApp Cloud API Horizontal Swipe Carousel (2 to 10 cards, cta_url!)
    if (cardCandidates.length >= 2) {
        const cards = cardCandidates.map(({ p, imgUrl, pr }, idx) => ({
            card_index: idx,
            type: 'cta_url',
            header: {
                type: 'image',
                image: { link: imgUrl },
            },
            body: {
                text: `*${String(p.title || 'Saree').slice(0, 48)}*\n₹${pr.toLocaleString('en-IN')} (${String(role || 'retail').toUpperCase()}) • ${String(p.fabric || p.category_name || 'Silk').slice(0, 28)} • ${Number(p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'}`.slice(0, 160),
            },
            action: {
                name: 'cta_url',
                parameters: {
                    display_text: 'View & Order',
                    url: `https://dt.dt-brands.workers.dev/product.php?id=${Number(p.id)}`,
                },
            },
        }));
        const summaryLines = cardCandidates.map(
            ({ p, pr }) => `• *${p.title}* — ₹${pr.toLocaleString('en-IN')} (${Number(p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'})`
        );
        const displaySummary = `${headerBodyText}\n\n${summaryLines.join('\n')}`;
        const carRes = await sendInboxReplyD1(env, Number(conv.id), displaySummary, {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
            interactive: {
                type: 'carousel',
                body: { text: String(headerBodyText || 'Swipe left/right to explore our latest collection!').slice(0, 1024) },
                action: { cards },
            },
        });
        if (carRes.success) return carRes;
    }

    // Tier 2 (if only 1 image or carousel rejected by Meta): single crisp CTA card — NO stacked multi-photo spam!
    const first = cardCandidates[0];
    if (first) {
        const cap =
            `*${first.p.title}*\n` +
            `₹${first.pr.toLocaleString('en-IN')} (${String(role || 'retail').toUpperCase()}) • ${first.p.fabric || first.p.category_name || 'Silk'} • ${Number(first.p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'}`;
        return sendInboxReplyD1(env, Number(conv.id), `${cap}\nhttps://dt.dt-brands.workers.dev/product.php?id=${Number(first.p.id)}`, {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
            interactive: {
                type: 'cta_url',
                header: { type: 'image', image: { link: first.imgUrl } },
                body: { text: cap.slice(0, 1024) },
                footer: { text: "DT Brand's" },
                action: {
                    name: 'cta_url',
                    parameters: {
                        display_text: 'View & Order',
                        url: `https://dt.dt-brands.workers.dev/product.php?id=${Number(first.p.id)}`,
                    },
                },
            },
        });
    }

    const lines = uniqueProds.slice(0, 5).map(
        (p) =>
            `• *${p.title}* — ₹${Number(p._price ?? pickProductPriceForRole(p, role)).toLocaleString('en-IN')}\n  https://dt.dt-brands.workers.dev/product.php?id=${p.id}`
    );
    return sendInboxReplyD1(env, Number(conv.id), `${headerBodyText}\n\n${lines.join('\n\n')}`, {
        sender_type: senderType,
        is_ai_generated: senderType === 'bot',
    });
}

export async function sendCategoryProductsInteractive(env, conv, rawCatSlug, roleInput = '', senderType = 'bot') {
    const role = String(roleInput || conv?.channel_role || 'retail').toLowerCase();
    const catClean = String(rawCatSlug || '')
        .replace(/^cat:/i, '')
        .replace(/-/g, ' ')
        .trim()
        .toLowerCase();
    const allProds =
        (
            await env.DB.prepare(
                "SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 100"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const matched = catClean && catClean !== 'all'
        ? allProds.filter((p) => {
              const cName = String(p.category_name || '').toLowerCase();
              const norm = cName.replace(/[^a-z0-9]+/g, ' ').trim();
              return norm === catClean || norm.includes(catClean) || catClean.includes(norm);
          })
        : allProds;
    const picked = (matched.length ? matched : allProds).slice(0, 10);
    if (!picked.length) {
        return sendInboxReplyD1(env, Number(conv.id), 'Live catalogue: https://dt.dt-brands.workers.dev/shop', {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
        });
    }
    const catLabel = String(picked[0]?.category_name || catClean || 'Collection').trim();
    const cfg = await resolveWhatsAppCloudConfig(env);

    // 1. If Meta Commerce Catalog ID is connected, send NATIVE WhatsApp Sliding Multi-Product List!
    if (cfg.catalogId) {
        const productItems = picked.slice(0, 10).map((p) => ({
            product_retailer_id: String(p.sku || `DT-${p.id}`).trim(),
        }));
        const nativeRes = await sendInboxReplyD1(
            env,
            Number(conv.id),
            `✨ *${catLabel} (${picked.length} items)* — Tap any saree to view photos, details & add to WhatsApp cart!`,
            {
                sender_type: senderType,
                is_ai_generated: senderType === 'bot',
                interactive: {
                    type: 'product_list',
                    header: { type: 'text', text: catLabel.slice(0, 60) },
                    body: { text: `Explore our latest ${catLabel} from Surat depot. Tap any card to view & order!` },
                    footer: { text: "DT Brand's" },
                    action: {
                        catalog_id: cfg.catalogId,
                        sections: [
                            {
                                title: catLabel.slice(0, 24),
                                product_items: productItems,
                            },
                        ],
                    },
                },
            }
        );
        if (nativeRes.success) return nativeRes;
    }

    // 2. Works RIGHT NOW (zero Meta Commerce review required): TRUE HORIZONTAL SWIPE CAROUSEL!
    await sendProductCarouselMessage(
        env,
        conv,
        picked,
        `✨ *${catLabel}* — Swipe left/right to explore! Tap *View & Order* on any saree.`,
        role,
        senderType
    );
    return sendInboxReplyD1(
        env,
        Number(conv.id),
        `More in *${catLabel}* — pick an option below:`,
        {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
            interactive: {
                type: 'button',
                body: { text: `More in *${catLabel}* — pick an option below:` },
                footer: { text: "DT Brand's" },
                action: {
                    buttons: [
                        { type: 'reply', reply: { id: 'btn_catalog', title: 'Other Categories' } },
                        { type: 'reply', reply: { id: 'btn_track', title: 'Track Order' } },
                        { type: 'reply', reply: { id: 'btn_bill', title: 'Get PDF Bill' } },
                    ],
                },
            },
        }
    );
}

async function tryHandleWhatsAppSmartAction(env, conv, txt, detectedLang, interactiveId = '') {
    const lower = String(txt || '').toLowerCase().trim();
    const intId = String(interactiveId || '').trim().toLowerCase();
    const isHiLatn = detectedLang === 'hi-latn';
    const role = String(conv?.channel_role || 'retail').toLowerCase();

    // 0. Interactive list / button reply routing (tapping category or quick button!)
    if (intId.startsWith('cat:')) {
        await sendCategoryProductsInteractive(env, conv, intId, role, 'bot');
        return true;
    }
    if (
        intId === 'btn_catalog' ||
        /^(catalog|catalogue|catlog|categories|category|menu|shop|show\s*catalog|open\s*catalog|browse\s*catalog|catalog\s*bhejo|catalog\s*dikhao|kya\s*milta\s*hai|collection)$/i.test(
            lower
        )
    ) {
        await sendInteractiveCategoryCatalog(env, conv, { lang: detectedLang, sender_type: 'bot', is_ai_generated: true });
        return true;
    }
    // 0b. Instant greeting automation (0-token deterministic welcome + Browse Categories menu)
    if (/^(hi+|hey+|hello+|hlo+|namaste|namaskar|hola|good\s*(morning|afternoon|evening)|start|info|help)[!.?\s]*$/i.test(lower)) {
        await sendInteractiveCategoryCatalog(env, conv, { lang: detectedLang, sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    // 1. PDF BILL / INVOICE SEND (strictly phone/account verified!)
    if (
        intId === 'btn_bill' ||
        /\b(bill|invoice|pdf|receipt|gst\s*bill|pakka\s*bill|tax\s*invoice|bill\s*bhej|invoice\s*bhej)\b/i.test(lower)
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 20);
        const ordMatch = String(txt).match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
        const target = ordMatch
            ? orders.find((o) => String(o.order_number || '').toUpperCase() === ordMatch[0].toUpperCase())
            : orders[0];
        if (!target) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? 'Aapke is WhatsApp number par abhi koi order bill nahi mila. Order ID ya registered mobile number check karke bataiye, ya help ke liye +91 70463 63528 par message karein.'
                    : 'No order invoice was found for this WhatsApp number. Please confirm your *Order ID* or check the number used at checkout.',
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const items =
            (
                await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
                    .bind(Number(target.id))
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const invBrand = await getBrandIdentity(env);
        const pdfBytes = buildInvoicePdfBytes(target, items, {
            brandName: invBrand.name || invBrand.legal_name,
            sellerAddress: invBrand.address,
            sellerPhone: invBrand.phone,
            sellerEmail: invBrand.email || '',
            sellerState: invBrand.state,
            sellerGstin: invBrand.gstin,
        });
        const fileName = `Invoice-${String(target.order_number || target.id).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
        const pdfFile = new File([pdfBytes], fileName, { type: 'application/pdf' });
        const up = await uploadMetaWhatsAppMedia(env, pdfFile, 'application/pdf');
        const cap =
            `🧾 *Invoice — ${target.order_number}*\n` +
            `Amount: *₹${Number(target.total_amount || 0).toLocaleString('en-IN')}* | Payment: *${String(target.payment_status || 'pending').toUpperCase()}*\n` +
            `Status: *${target.fulfillment_status || 'processing'}*${target.tracking_number ? ` | AWB: \`${target.tracking_number}\`` : ''}`;
        if (up.ok && up.mediaId) {
            await sendInboxReplyD1(env, Number(conv.id), cap, {
                sender_type: 'bot',
                is_ai_generated: true,
                media_type: 'document',
                media_id: up.mediaId,
                media_mime: 'application/pdf',
                media_filename: fileName,
            });
        } else {
            const fallbackUrl = `/api/whatsapp.php?action=order_invoice_pdf&order_number=${encodeURIComponent(target.order_number)}`;
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                `${cap}\n\n_(Meta PDF upload pending: ${up.error || 'gateway busy'})_`,
                {
                    sender_type: 'bot',
                    is_ai_generated: true,
                    media_type: 'document',
                    media_url: fallbackUrl,
                    media_mime: 'application/pdf',
                    media_filename: fileName,
                }
            );
        }
        return true;
    }

    // 2. TOTAL PURCHASE / SPEND / ACCOUNT SUMMARY / REVENUE (strictly scoped to THIS sender!)
    if (
        /\b(total\s*purchase|purchase\s*amount|total\s*spend|total\s*amount|kitna\s*kharcha|kharcha|hisab|ledger|revenue|lifetime|summary|kitne\s*order|mera\s*total|my\s*total|my\s*spend|account\s*summary|mera\s*account)\b/i.test(
            lower
        )
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 50);
        const totalOrders = orders.length;
        const totalPurchase = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const paidAmt = orders
            .filter((o) => String(o.payment_status || '').toLowerCase() === 'paid')
            .reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const pendingAmt = Math.max(0, totalPurchase - paidAmt);
        const latest = orders[0];
        const revNote = /\brevenue\b/i.test(lower)
            ? isHiLatn
                ? '\n\n_(Note: Security ke liye store-wide revenue sirf Admin Dashboard me dikhta hai — upar aapka personal purchase summary hai.)_'
                : '\n\n_(Note: For security, store-wide revenue stays inside the Admin Dashboard; above is your verified personal purchase summary.)_'
            : '';
        const msg =
            totalOrders === 0
                ? isHiLatn
                    ? `Abhi aapke number (*+${conv.phone}*) par koi order nahi mila. Account tier: *${role.toUpperCase()}*.${revNote}`
                    : `No orders are linked to *+${conv.phone}* yet. Account tier: *${role.toUpperCase()}*.${revNote}`
                : (isHiLatn
                      ? `📊 *Aapka Verified Purchase Summary*\n`
                      : `📊 *Your Verified Purchase Summary*\n`) +
                  `• *Account:* ${conv.contact_name || '+' + conv.phone} (${role.toUpperCase()})\n` +
                  `• *Total Orders:* ${totalOrders}\n` +
                  `• *Total Purchase:* ₹${totalPurchase.toLocaleString('en-IN')}\n` +
                  `• *Paid:* ₹${paidAmt.toLocaleString('en-IN')} | *Pending:* ₹${pendingAmt.toLocaleString('en-IN')}\n` +
                  `• *Latest Order:* *${latest.order_number}* (${latest.fulfillment_status || 'processing'}${latest.tracking_number ? `, AWB: \`${latest.tracking_number}\`` : ''})\n\n` +
                  (isHiLatn
                      ? `💡 PDF bill ke liye *bill* likhein ya live tracking ke liye *track* likhein!`
                      : `💡 Reply *bill* for your PDF invoice or *track* for live courier status!`) +
                  revNote;
        await sendInboxReplyD1(env, Number(conv.id), msg, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    // 3. ORDER TRACKING / ORDER ID / AWB / DISPATCH
    if (
        intId === 'btn_track' ||
        /\b(dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+|track|tracking|awb|parcel|shipment|dispatch|kahan\s*pahuncha|mera\s*order|order\s*id|order\s*status|order\s*detail|order\s*kahan|orders)\b/i.test(
            lower
        )
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 10);
        const ordMatch = String(txt).match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
        if (orders.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? `Abhi *+${conv.phone}* par koi order nahi mila. Agar aapne dusre number se order kiya hai to us number se message karein ya team (+91 70463 63528) se contact karein.`
                    : `I couldn't find any orders linked to *+${conv.phone}*. If you ordered from another number, please message from that number or reach our team on +91 70463 63528.`,
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const matched = ordMatch
            ? orders.filter((o) => String(o.order_number || '').toUpperCase() === ordMatch[0].toUpperCase())
            : orders.slice(0, 3);
        if (ordMatch && matched.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? `Order *${ordMatch[0].toUpperCase()}* aapke number (+${conv.phone}) se match nahi hua. Security ke liye hum sirf registered number ke orders share karte hain.`
                    : `Order *${ordMatch[0].toUpperCase()}* does not match your WhatsApp number (+${conv.phone}). For security, we only share orders belonging to the registered mobile number.`,
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const lines = matched.map((o) => {
            const awb = String(o.tracking_number || '').trim();
            const trackUrl = awb ? `\n  Track: https://www.delhivery.com/track-v2/package/${encodeURIComponent(awb)}` : '';
            return `• *${o.order_number}* — ${String(o.fulfillment_status || 'processing').toUpperCase()}\n  ₹${Number(o.total_amount || 0).toLocaleString('en-IN')} | Payment: ${o.payment_status || 'pending'} | ${o.courier_name || 'Delhivery'}${awb ? `\n  AWB: \`${awb}\`` : ''}${trackUrl}`;
        });
        const reply =
            (isHiLatn ? `📦 *Aapke Orders (${matched.length}):*\n` : `📦 *Your Orders (${matched.length}):*\n`) +
            lines.join('\n\n') +
            (isHiLatn
                ? `\n\n🧾 PDF bill chahiye? Bas *bill* likhkar bhej dein!`
                : `\n\n🧾 Need your GST/order PDF bill? Just reply *bill*!`);
        await sendInboxReplyD1(env, Number(conv.id), reply, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    // 4. PRODUCT SEARCH + REAL PHOTOS SEND (role-scoped pricing!)
    if (
        /\b(saree|sarees|saari|kurti|kurtis|banarasi|kanjivaram|paithani|organza|georgette|cotton|silk|lehenga|dupatta|catalog|catalogue|collection|photo|photos|image|dikhao|dikha|new\s*arrival|best\s*seller|kya\s*milta|kya\s*bechte|price|rate|rates|under\s*\d+)\b/i.test(
            lower
        )
    ) {
        const budgetMatch = lower.match(/(?:under|below|less\s*than|ke\s*andar|tak|budget|max)\s*(?:rs\.?|₹|inr)?\s*(\d{3,6})/);
        const maxBudget = budgetMatch ? Number(budgetMatch[1]) : 0;
        const stopWords = new Set(['saree','sarees','saari','photo','photos','image','dikhao','dikha','please','plz','send','bhej','bhejo','mujhe','chahiye','price','rate','rates','under','below','budget','kya','milta','bechte','hai','new','arrival','best','seller','catalog','catalogue','collection','me','ka','ki','ke']);
        const tokens = lower
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w))
            .slice(0, 3);
        const clauses = ["LOWER(COALESCE(status,'active')) != 'draft'"];
        const binds = [];
        for (const tk of tokens) {
            clauses.push("(LOWER(title) LIKE ? OR LOWER(COALESCE(fabric,'')) LIKE ? OR LOWER(COALESCE(category_name,'')) LIKE ?)");
            binds.push(`%${tk}%`, `%${tk}%`, `%${tk}%`);
        }
        let prods =
            (
                await env.DB.prepare(
                    `SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE ${clauses.join(' AND ')} ORDER BY is_featured DESC, id DESC LIMIT 12`
                )
                    .bind(...binds)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        if (prods.length === 0 && tokens.length > 0) {
            prods =
                (
                    await env.DB.prepare(
                        "SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 6"
                    )
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
        }
        const priced = prods
            .map((p) => ({ ...p, _price: pickProductPriceForRole(p, role) }))
            .filter((p) => (maxBudget > 0 ? p._price <= maxBudget : true))
            .slice(0, 10);
        if (priced.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                maxBudget > 0
                    ? `Abhi ₹${maxBudget.toLocaleString('en-IN')} ke andar koi product match nahi hua. Live catalogue dekhein: https://dt.dt-brands.workers.dev/shop`
                    : 'Hamara live catalogue yahan dekhein: https://dt.dt-brands.workers.dev/shop',
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const intro = isHiLatn
            ? `✨ *Aapke liye live collection (${role.toUpperCase()} rate)* — left/right swipe karke dekhein:`
            : `✨ *Live Collection (${role.toUpperCase()} rates)* — swipe left/right to explore:`;
        await sendProductCarouselMessage(env, conv, priced, intro, role, 'bot');
        return true;
    }

    // 5. SUPPORT TICKET / RETURN / EXCHANGE / DAMAGE / COMPLAINT
    if (/\b(return|refund|exchange|damage|damaged|defect|defective|broken|complaint|wrong\s*item|issue|problem|galat|kharab|toota|badal)\b/i.test(lower)) {
        const cid = Number(conv.customer_id || 0);
        let ticketCode = '';
        if (cid > 0 && lower.length >= 10) {
            ticketCode = `DT-SUP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
            const orders = await lookupVerifiedWaOrders(env, conv, 1);
            await env.DB.prepare(
                "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'WhatsApp Support', ?, 'Open', ?, ?)"
            )
                .bind(
                    ticketCode,
                    cid,
                    role,
                    String(orders[0]?.order_number || ''),
                    String(txt).slice(0, 600),
                    nowSql(),
                    nowSql()
                )
                .run()
                .catch(() => {
                    ticketCode = '';
                });
        }
        const msg = ticketCode
            ? `🙏 *Support Ticket Created:* \`${ticketCode}\`\nHamari Surat team jald hi contact karegi. Unboxing photo/video yahi WhatsApp par bhej dein! Direct desk: +91 70463 63528`
            : isHiLatn
              ? '🙏 Return / Exchange / Issue ke liye apna *Order ID* aur *unboxing photo/video* yahi bhej dijiye — hamari Surat team (+91 70463 63528) turant help karegi!'
              : '🙏 For *return, exchange, or any issue*, please send your *Order ID* with an *unboxing photo/video* right here — our Surat team (+91 70463 63528) will assist right away!';
        await sendInboxReplyD1(env, Number(conv.id), msg, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    return false;
}

export async function handleWhatsAppWebhookEvents(env, eventData) {
    let messagesProcessed = 0;
    let statusesProcessed = 0;
    const rank = { queued: 1, sent: 2, delivered: 3, read: 4, failed: 99 };

    for (const entry of eventData?.entry || []) {
        for (const chg of entry?.changes || []) {
            const val = chg?.value || {};
            const namesByWa = {};
            for (const c of val.contacts || []) {
                if (c?.wa_id) namesByWa[String(c.wa_id)] = String(c.profile?.name || '');
            }
            for (const msg of val.messages || []) {
                const from = normalizeWaPhoneFull(msg.from || '');
                const pid = String(msg.id || '').trim();
                const mType = String(msg.type || 'text').toLowerCase();
                let mediaType = '';
                let mediaId = '';
                let mediaMime = '';
                let mediaFilename = '';
                let mediaUrl = '';
                const interactiveReplyId = String(
                    msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id || ''
                ).trim();
                let txt = String(
                    msg.text?.body ||
                        msg.button?.text ||
                        msg.interactive?.button_reply?.title ||
                        msg.interactive?.list_reply?.title ||
                        ''
                ).trim();
                if (mType === 'image' && msg.image?.id) {
                    mediaType = 'image';
                    mediaId = String(msg.image.id);
                    mediaMime = String(msg.image.mime_type || 'image/jpeg');
                    txt = String(msg.image.caption || '').trim() || '📷 Photo';
                } else if (mType === 'video' && msg.video?.id) {
                    mediaType = 'video';
                    mediaId = String(msg.video.id);
                    mediaMime = String(msg.video.mime_type || 'video/mp4');
                    txt = String(msg.video.caption || '').trim() || '🎥 Video';
                } else if ((mType === 'audio' || mType === 'voice') && (msg.audio?.id || msg.voice?.id)) {
                    const aud = msg.audio || msg.voice;
                    mediaType = 'audio';
                    mediaId = String(aud.id);
                    mediaMime = String(aud.mime_type || 'audio/ogg');
                    txt = aud.voice ? '🎤 Voice message' : '🎵 Audio';
                } else if (mType === 'document' && msg.document?.id) {
                    mediaType = 'document';
                    mediaId = String(msg.document.id);
                    mediaMime = String(msg.document.mime_type || 'application/pdf');
                    mediaFilename = String(msg.document.filename || 'document').slice(0, 120);
                    txt = String(msg.document.caption || '').trim() || `📄 ${mediaFilename}`;
                } else if (mType === 'sticker' && msg.sticker?.id) {
                    mediaType = 'image';
                    mediaId = String(msg.sticker.id);
                    mediaMime = String(msg.sticker.mime_type || 'image/webp');
                    txt = '🏷️ Sticker';
                } else if (mType === 'location' && msg.location) {
                    const lat = msg.location.latitude;
                    const lng = msg.location.longitude;
                    const lName = [msg.location.name, msg.location.address].filter(Boolean).join(', ');
                    mediaType = 'location';
                    mediaUrl = `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
                    txt = lName ? `📍 ${lName}` : `📍 Location (${lat}, ${lng})`;
                } else if (mType === 'contacts' && Array.isArray(msg.contacts) && msg.contacts[0]) {
                    const cn = msg.contacts[0];
                    const cPhone = cn.phones?.[0]?.phone || '';
                    txt = `👤 Contact: ${cn.name?.formatted_name || 'Shared Contact'}${cPhone ? ' (' + cPhone + ')' : ''}`;
                } else if (mType === 'reaction' && msg.reaction?.emoji) {
                    txt = `${msg.reaction.emoji} reacted to a message`;
                }
                if (mediaId) {
                    mediaUrl = `/api/whatsapp.php?action=media&media_id=${encodeURIComponent(mediaId)}`;
                }
                if (!from || !txt) continue;
                if (pid) {
                    const dup = await env.DB.prepare('SELECT id FROM wa_messages WHERE provider_msg_id = ? LIMIT 1')
                        .bind(pid)
                        .first()
                        .catch(() => null);
                    if (dup) continue;
                }
                const conv = await upsertWaConversation(env, from, {
                    contact_name: namesByWa[String(msg.from || '')] || '',
                    opt_in_status: 'opted_in',
                    opt_in_source: 'inbound_whatsapp',
                });
                const now = nowSql();
                const isStop = mType === 'text' && /^(stop|unsubscribe|opt[\s_-]?out|cancel messages)$/i.test(txt);
                // ATOMIC dedup via UNIQUE partial index on provider_msg_id:
                // Prevents duplicate replies even if Meta delivers identical webhooks concurrently!
                const insRes = await env.DB.prepare(
                    "INSERT OR IGNORE INTO wa_messages (conversation_id, direction, sender_type, body, media_url, media_mime, media_type, media_id, media_filename, provider, provider_msg_id, delivery_status, is_ai_generated, created_at) VALUES (?, 'inbound', 'customer', ?, ?, ?, ?, ?, ?, 'whatsapp_cloud', ?, 'received', 0, ?)"
                )
                    .bind(Number(conv.id), txt, mediaUrl, mediaMime, mediaType, mediaId, mediaFilename, pid, now)
                    .run();
                if (pid && Number(insRes?.meta?.changes || 0) === 0) {
                    continue;
                }
                if (isStop) {
                    await env.DB.prepare(
                        "UPDATE wa_conversations SET opt_in_status = 'opted_out', opt_in_source = 'inbound_stop_keyword', bot_enabled = 0, unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?"
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                } else {
                    await env.DB.prepare(
                        'UPDATE wa_conversations SET unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                    const botActive =
                        !mediaType &&
                        Number(conv.bot_enabled ?? 1) === 1 &&
                        !conv.assigned_admin_id &&
                        String(conv.status || 'open') !== 'closed';
                    if (botActive) {
                        const detectedLang = detectIndianLangFromText(txt);
                        // Wave 239: Always run deterministic interactive menus/commands (cat:*, hi, track, bill, saree)
                        // even if external LLM ai_kill_switch is paused.
                        const handledSmart = await tryHandleWhatsAppSmartAction(env, conv, txt, detectedLang, interactiveReplyId);
                        if (!handledSmart && !(await isAiKillSwitchActive(env))) {
                            const waHistRows =
                                (
                                    await env.DB.prepare(
                                        'SELECT direction, sender_type, body FROM wa_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 8'
                                    )
                                        .bind(Number(conv.id))
                                        .all()
                                        .catch(() => ({ results: [] }))
                                ).results || [];
                            const lastBotMsg = String(
                                waHistRows.find((h) => h.direction === 'outbound' && h.sender_type === 'bot')?.body || ''
                            ).trim();
                            const waHistText = waHistRows
                                .reverse()
                                .slice(0, -1)
                                .map((h) => `${h.direction === 'inbound' ? 'Customer' : h.sender_type === 'bot' ? 'Assistant' : 'Agent'}: ${String(h.body || '').slice(0, 180)}`)
                                .join('\n');
                            const aiRes = await runStorefrontHelp(env, txt, {
                                role: conv.channel_role || 'retail',
                                customer_id: Number(conv.customer_id || 0),
                                channel: 'whatsapp',
                                session_key: `wa:${Number(conv.id)}`,
                                language: detectedLang,
                                wa_history_text: waHistText,
                            });
                            let replyOut = String(aiRes?.reply || '').trim();
                            // Anti-repeat guard when LLM is unavailable: never send the exact same canned line twice in a row
                            if (!aiRes?.llm_used && replyOut && replyOut === lastBotMsg) {
                                const nm = String(conv.contact_name || '').split(/\s+/)[0] || '';
                                const hi = nm ? `${nm} ji` : 'ji';
                                replyOut =
                                    detectedLang === 'hi-latn'
                                        ? `Ji ${hi}, bataiye aapko kya chahiye? Seedha likh sakte hain: *track* (order status), *bill* (PDF invoice), *total* (purchase summary), ya *saree* (live photos & rates).`
                                        : `Sure ${hi}! Just reply with what you need: *track* (order status), *bill* (PDF invoice), *total* (purchase summary), or *saree* (live photos & rates).`;
                            }
                            if (replyOut) {
                                await sendInboxReplyD1(env, Number(conv.id), replyOut, {
                                    sender_type: 'bot',
                                    is_ai_generated: true,
                                });
                            }
                        }
                    }
                }
                messagesProcessed++;
            }

            for (const stObj of val.statuses || []) {
                const pid = String(stObj.id || '').trim();
                const next = String(stObj.status || '')
                    .trim()
                    .toLowerCase();
                if (!pid || !['queued', 'sent', 'delivered', 'read', 'failed'].includes(next)) continue;
                const row = await env.DB.prepare(
                    'SELECT id, delivery_status FROM wa_messages WHERE provider_msg_id = ? LIMIT 1'
                )
                    .bind(pid)
                    .first()
                    .catch(() => null);
                const errMsg = String(stObj.errors?.[0]?.title || stObj.errors?.[0]?.message || '');
                const errCode = stObj.errors?.[0]?.code ? `[#${stObj.errors[0].code}] ` : '';
                const fullErr = `${errCode}${errMsg}`.trim().slice(0, 300);
                const nowTs = new Date().toISOString().slice(0, 19).replace('T', ' ');
                const nlRow = await env.DB.prepare(
                    'SELECT id, status FROM notifications_log WHERE provider_message_id = ? OR template_key = ? LIMIT 1'
                )
                    .bind(pid, pid)
                    .first()
                    .catch(() => null);
                if (nlRow) {
                    const nlCur = String(nlRow.status || 'queued').toLowerCase();
                    const allowNl =
                        next === 'failed' ||
                        !(nlCur === 'read' && ['queued', 'sent', 'delivered'].includes(next)) &&
                            (rank[next] || 0) >= (rank[nlCur] || 0);
                    if (allowNl) {
                        await env.DB.prepare(
                            `UPDATE notifications_log
                             SET status = ?,
                                 provider_message_id = CASE WHEN COALESCE(provider_message_id,'') = '' THEN ? ELSE provider_message_id END,
                                 delivered_at = CASE WHEN ? IN ('delivered','read') THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
                                 read_at = CASE WHEN ? = 'read' THEN COALESCE(read_at, ?) ELSE read_at END,
                                 error_message = CASE WHEN ? != '' THEN ? ELSE error_message END
                             WHERE id = ?`
                        )
                            .bind(next, pid, next, nowTs, next, nowTs, fullErr, fullErr, Number(nlRow.id))
                            .run()
                            .catch(() => null);
                    }
                }
                if (!row) continue;
                const cur = String(row.delivery_status || 'queued').toLowerCase();
                if (cur === 'read' && ['queued', 'sent', 'delivered'].includes(next)) continue;
                if ((rank[next] || 0) < (rank[cur] || 0) && next !== 'failed') continue;
                await env.DB.prepare('UPDATE wa_messages SET delivery_status = ?, error_message = ? WHERE id = ?')
                    .bind(next, fullErr, Number(row.id))
                    .run();
                statusesProcessed++;
            }
        }
    }

    return { messages_processed: messagesProcessed, statuses_processed: statusesProcessed };
}
