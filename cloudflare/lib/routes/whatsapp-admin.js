/**
 * Admin WhatsApp CRM Studio Route Handler (/api/whatsapp.php, /api/whatsapp/audience.php).
 * Extracted from routes/admin-reports.js to keep route modules compact and maintainable.
 */

import { getBrandIdentity, jsonResponse, readRequestBody, verifyToken } from '../utils.js';
import { buildInvoicePdfBytes } from '../invoice-pdf.js';
import {
    getOptedOutPhonesSet,
    handleWhatsAppInboxAction,
    proxyMetaWhatsAppMedia,
    resolveWhatsAppCloudConfig,
    sendCategoryProductsInteractive,
    sendInteractiveCategoryCatalog,
    sendMetaWhatsAppMessage,
    syncMetaCatalogId,
    uploadMetaWhatsAppMedia,
} from './whatsapp.js';

export async function handleWhatsAppAdminRoute(request, url, env, session, path, { requireAdmin } = {}) {
        const deny = requireAdmin(session, 'access WhatsApp CRM studio');
        if (deny) return deny;

        const filterBySegment = (rows, rawSeg) => {
            const seg = String(rawSeg || 'all')
                .trim()
                .toLowerCase();
            if (!seg || seg === 'all') return rows;
            return rows.filter((c) => {
                const t = String(c.type || '').toLowerCase();
                if (seg === 'wholesale' || seg === 'wholesalers') return t === 'wholesale' || t === 'wholesaler';
                if (seg === 'reseller' || seg === 'resellers') return t === 'reseller';
                if (seg === 'retail' || seg === 'retailers' || seg === 'retailer')
                    return t === 'retail' || t === 'retailer' || t === 'customer';
                return t === seg;
            });
        };

        if (path === '/api/whatsapp/audience.php') {
            const typeFilter = String(url.searchParams.get('type') || 'all')
                .trim()
                .toLowerCase();
            const cust = await env.DB.prepare(
                "SELECT id, name, phone, type, city, state, status FROM customers WHERE status = 'active' AND TRIM(COALESCE(phone, '')) != '' ORDER BY id DESC LIMIT 200"
            ).all();
            const list = filterBySegment(cust.results || [], typeFilter);
            return jsonResponse({
                success: true,
                type: typeFilter,
                count: list.length,
                customers: list,
                audience: list,
            });
        }

        const action = String(url.searchParams.get('action') || '')
            .trim()
            .toLowerCase();
        if (request.method === 'GET' && action === 'media') {
            return proxyMetaWhatsAppMedia(
                env,
                url.searchParams.get('media_id') || '',
                url.searchParams.get('download') === '1',
                url.searchParams.get('filename') || ''
            );
        }
        if (request.method === 'GET' && action === 'catalog_status') {
            const waCfgCat = await resolveWhatsAppCloudConfig(env);
            const prodStat = (await env.DB.prepare(
                "SELECT COUNT(*) AS p_cnt, COUNT(DISTINCT COALESCE(NULLIF(TRIM(category_name),''),'Silk Sarees')) AS c_cnt FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft'"
            )
                .first()
                .catch(() => null)) || { p_cnt: 0, c_cnt: 0 };
            return jsonResponse({
                success: true,
                catalog_id: waCfgCat.catalogId || '',
                native_sliding_ready: Boolean(waCfgCat.catalogId),
                feed_xml_url: `${url.origin}/api/whatsapp/catalog-feed.xml`,
                feed_csv_url: `${url.origin}/api/whatsapp/catalog-feed.csv`,
                active_products: Number(prodStat.p_cnt || 0),
                categories_count: Number(prodStat.c_cnt || 0),
                waba_id: waCfgCat.wabaId || '',
                meta_configured: waCfgCat.configured,
            });
        }
        if (request.method === 'GET' && action === 'order_invoice_pdf') {
            const ordNo = String(url.searchParams.get('order_number') || '').trim();
            if (!ordNo) {
                return jsonResponse({ success: false, message: 'order_number is required.' }, 400);
            }
            const order = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1')
                .bind(ordNo)
                .first();
            if (!order) {
                return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            }
            const items =
                (
                    await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
                        .bind(Number(order.id))
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
            const brandInfo = await getBrandIdentity(env);
            const pdfBytes = buildInvoicePdfBytes(order, items, {
                brandName: brandInfo.name || brandInfo.legal_name,
                sellerAddress: brandInfo.address,
                sellerPhone: brandInfo.phone,
                sellerEmail: brandInfo.email || '',
                sellerState: brandInfo.state,
                sellerGstin: brandInfo.gstin,
                portalHost: url.host || 'dt.dt-brands.workers.dev',
            });
            const safeFn = `Invoice-${String(order.order_number || order.id).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
            return new Response(pdfBytes, {
                status: 200,
                headers: {
                    'content-type': 'application/pdf',
                    'content-disposition': `${url.searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="${safeFn}"`,
                    'cache-control': 'private, no-store',
                    'x-content-type-options': 'nosniff',
                },
            });
        }
        const waCfg = await resolveWhatsAppCloudConfig(env);
        const metaConfigured = waCfg.configured;

        if (action === 'test_ping') {
            const t0 = Date.now();
            await env.DB.prepare('SELECT 1 AS ok').first();
            if (!waCfg.configured) {
                return jsonResponse({
                    success: false,
                    latency_ms: Math.max(4, Date.now() - t0),
                    d1_connected: true,
                    meta_configured: false,
                    webhook_signed_ready: Boolean(waCfg.appSecret),
                    verify_token_ready: Boolean(waCfg.verifyToken),
                    api_version: waCfg.apiVersion,
                    status: 'unconfigured',
                    message: 'Save Access Token and Phone Number ID in Admin → Integrations → Messaging first.',
                });
            }
            try {
                const probeRes = await fetch(
                    `https://graph.facebook.com/${waCfg.apiVersion}/${encodeURIComponent(waCfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
                    {
                        method: 'GET',
                        headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                        signal: AbortSignal.timeout(8000),
                    }
                );
                const probeJson = await probeRes.json().catch(() => ({}));
                const latencyMs = Math.max(4, Date.now() - t0);
                if (!probeRes.ok) {
                    return jsonResponse({
                        success: false,
                        latency_ms: latencyMs,
                        d1_connected: true,
                        meta_configured: true,
                        webhook_signed_ready: Boolean(waCfg.appSecret),
                        verify_token_ready: Boolean(waCfg.verifyToken),
                        api_version: waCfg.apiVersion,
                        status: 'error',
                        message: String(probeJson?.error?.message || `Meta Graph HTTP ${probeRes.status}`),
                    }, probeRes.status >= 400 && probeRes.status < 500 ? probeRes.status : 502);
                }
                return jsonResponse({
                    success: true,
                    latency_ms: latencyMs,
                    d1_connected: true,
                    meta_configured: true,
                    verified_name: String(probeJson.verified_name || ''),
                    display_phone_number: String(probeJson.display_phone_number || ''),
                    quality_rating: String(probeJson.quality_rating || ''),
                    webhook_signed_ready: Boolean(waCfg.appSecret),
                    verify_token_ready: Boolean(waCfg.verifyToken),
                    api_version: waCfg.apiVersion,
                    status: 'connected',
                    message: `Meta Cloud API connected (${probeJson.verified_name || waCfg.phoneNumberId} · ${probeJson.quality_rating || 'OK'}) in ${latencyMs}ms.`,
                });
            } catch (err) {
                return jsonResponse({
                    success: false,
                    latency_ms: Math.max(4, Date.now() - t0),
                    d1_connected: true,
                    meta_configured: true,
                    status: 'error',
                    message: `Meta Graph probe failed: ${String(err?.message || 'timeout')}`,
                }, 502);
            }
        }

        const normalizeWaTemplate = (t) => ({
            ...t,
            meta_template_id: t.meta_template_id || t.subject || t.template_key || 'HSM-V1',
        });
        const normalizeNotifLog = (l) => ({
            ...l,
            recipient_name: l.recipient_name || l.subject || 'Trade Buyer',
            message: l.message || l.content || l.subject || '',
            provider_msg_id: l.provider_msg_id || l.template_key || `wamid.${l.id || 1}`,
            sent_at: l.sent_at || l.created_at || '',
        });

        if (action === 'studio') {
            const t0 = Date.now();
            let [custRes, campsRes, tplRes, logsRes] = await Promise.all([
                env.DB.prepare(
                    "SELECT id, name, phone, type, status, city, state, COALESCE(credit_limit, 0) AS credit_limit, COALESCE(lifetime_spend, 0) AS lifetime_spend, created_at FROM customers WHERE TRIM(COALESCE(phone, '')) != '' ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END ASC, id DESC LIMIT 200"
                ).all(),
                env.DB.prepare('SELECT * FROM whatsapp_campaigns ORDER BY id DESC LIMIT 30').all(),
                env.DB.prepare(
                    "SELECT * FROM notification_templates WHERE LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' ORDER BY id ASC LIMIT 50"
                ).all(),
                env.DB.prepare(
                    "SELECT * FROM notifications_log WHERE LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' ORDER BY id DESC LIMIT 30"
                ).all(),
            ]);
            if (!(tplRes?.results || []).length) {
                const defaultWaTemplates = [
                    [
                        'dt_order_placed_wa',
                        'utility',
                        'Order Confirmation WhatsApp HSM',
                        'dt_order_placed_v1',
                        "Namaste {{customer_name}}! Your order #{{order_no}} for {{item_count}} handloom items (Total: ₹{{amount}}) has been placed successfully with DT Brand's. Our master weavers are packaging your order.",
                    ],
                    [
                        'dt_dispatch_tracking_wa',
                        'utility',
                        'Order Dispatch Tracking WhatsApp',
                        'dt_dispatch_tracking_v2',
                        'Great news {{customer_name}}! Your parcel for order #{{order_no}} is on its way via {{courier}} (AWB: {{tracking_no}}). Track your shipment: {{tracking_url}}',
                    ],
                    [
                        'dt_b2b_wholesale_quote_wa',
                        'marketing',
                        'B2B Wholesale Quotation PDF',
                        'dt_b2b_wholesale_quote',
                        "Hello {{merchant_name}}, your wholesale lot quotation for {{bale_qty}} sarees is ready from DT Brand's Surat depot. View & approve quote: {{tracking_url}}",
                    ],
                ];
                for (const [tKey, tCat, tTitle, tMeta, tContent] of defaultWaTemplates) {
                    await env.DB.prepare(
                        "INSERT OR IGNORE INTO notification_templates (template_key, channel, category, title, subject, content, status) VALUES (?, 'whatsapp', ?, ?, ?, ?, 'active')"
                    )
                        .bind(tKey, tCat, tTitle, tMeta, tContent)
                        .run()
                        .catch(() => null);
                }
                tplRes = await env.DB.prepare(
                    "SELECT * FROM notification_templates WHERE LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' ORDER BY id ASC LIMIT 50"
                ).all();
            }
            const latencyMs = Math.max(4, Date.now() - t0);
            const allLeads = custRes?.results || [];
            const allCamps = campsRes?.results || [];
            const allTpls = (tplRes?.results || []).map(normalizeWaTemplate);
            const allLogs = (logsRes?.results || []).map(normalizeNotifLog);
            const wholesaleCnt = allLeads.filter((c) =>
                ['wholesale', 'wholesaler'].includes(String(c.type || '').toLowerCase())
            ).length;
            const resellerCnt = allLeads.filter((c) => String(c.type || '').toLowerCase() === 'reseller').length;
            const retailerCnt = allLeads.filter((c) => String(c.type || '').toLowerCase() === 'retailer').length;
            const retailCnt = allLeads.filter((c) =>
                ['retail', 'customer'].includes(String(c.type || '').toLowerCase())
            ).length;
            const pendingCnt = allLeads.filter((c) => String(c.status || '').toLowerCase() === 'pending').length;
            const activeCnt = allLeads.filter((c) => String(c.status || '').toLowerCase() === 'active').length;

            return jsonResponse({
                success: true,
                counts: {
                    total_contacts: allLeads.length,
                    active_contacts: activeCnt,
                    pending_contacts: pendingCnt,
                    wholesale: wholesaleCnt,
                    reseller: resellerCnt,
                    retailer: retailerCnt,
                    retail: retailCnt + retailerCnt,
                    campaigns_count: allCamps.length,
                    templates_count: allTpls.length,
                    logs_count: allLogs.length,
                },
                leads: allLeads,
                campaigns: allCamps,
                templates: allTpls,
                logs: allLogs,
                gateway: {
                    operational: metaConfigured,
                    meta_configured: metaConfigured,
                    webhook_signed_ready: Boolean(waCfg.appSecret),
                    verify_token_ready: Boolean(waCfg.verifyToken),
                    waba_id: waCfg.wabaId || '',
                    api_version: waCfg.apiVersion,
                    mode: metaConfigured
                        ? `Meta Cloud API ${waCfg.apiVersion}`
                        : 'D1 Queue + Manual wa.me (Cloud API Unconfigured)',
                    official_number: '+91 70463 63528',
                    latency_ms: latencyMs,
                },
            });
        }

        if (request.method === 'POST') {
            const cType = String(request.headers.get('content-type') || '').toLowerCase();
            if (action === 'inbox_send_media' || cType.includes('multipart/form-data')) {
                let form;
                try {
                    form = await request.formData();
                } catch {
                    return jsonResponse({ success: false, message: 'Invalid multipart media upload.' }, 400);
                }
                const formAct = String(form.get('action') || action || 'inbox_send_media')
                    .trim()
                    .toLowerCase();
                if (formAct !== 'inbox_send_media') {
                    return jsonResponse({ success: false, message: 'Unsupported multipart action.' }, 400);
                }
                const convId = Number(form.get('conversation_id') || 0);
                const caption = String(form.get('caption') || form.get('message') || '').trim();
                const fileObj = form.get('file');
                const serviceOverride = String(form.get('service_override') || '') === '1';
                if (convId <= 0) {
                    return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
                }
                if (!fileObj || typeof fileObj.arrayBuffer !== 'function' || !fileObj.size) {
                    return jsonResponse({ success: false, message: 'Please choose a photo, video, audio, or file.' }, 400);
                }
                const rawMime = String(fileObj.type || '').toLowerCase();
                const rawName = String(fileObj.name || 'attachment').slice(0, 120);
                const sendAsDoc = String(form.get('send_as_document') || '') === '1';
                let mediaType = 'document';
                if (!sendAsDoc) {
                    if (rawMime.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(rawName)) {
                        mediaType = 'image';
                    } else if (rawMime.startsWith('video/') || /\.(mp4|3gp|mov|webm)$/i.test(rawName)) {
                        mediaType = 'video';
                    } else if (rawMime.startsWith('audio/') || /\.(mp3|ogg|opus|m4a|aac|amr|wav)$/i.test(rawName)) {
                        mediaType = 'audio';
                    }
                }
                const metaMaxBytes =
                    mediaType === 'image' ? 5 * 1024 * 1024 : mediaType === 'document' ? 100 * 1024 * 1024 : 16 * 1024 * 1024;
                if (fileObj.size > metaMaxBytes) {
                    const mb = (fileObj.size / 1048576).toFixed(1);
                    const capMb = Math.round(metaMaxBytes / 1048576);
                    return jsonResponse(
                        {
                            success: false,
                            error: 'meta_media_too_large',
                            message:
                                mediaType === 'video'
                                    ? `Video is ${mb} MB (Meta WhatsApp inline video cap is 16 MB). Click "Send as Document (≤100 MB)" to send it right now!`
                                    : `File is ${mb} MB — Meta WhatsApp ${mediaType} limit is ${capMb} MB.`,
                        },
                        413
                    );
                }
                const overrideMime = sendAsDoc && (rawMime.startsWith('video/') || rawMime.startsWith('audio/'))
                    ? 'application/octet-stream'
                    : '';
                const upRes = await uploadMetaWhatsAppMedia(env, fileObj, overrideMime);
                if (!upRes.ok) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'meta_media_upload_failed',
                            message: upRes.error || 'Could not upload media to Meta WhatsApp Cloud API.',
                        },
                        upRes.httpStatus >= 400 && upRes.httpStatus < 500 ? upRes.httpStatus : 502
                    );
                }
                const inboxRes = await handleWhatsAppInboxAction(
                    env,
                    session,
                    {
                        conversation_id: convId,
                        message: caption,
                        media_type: mediaType,
                        media_id: upRes.mediaId,
                        media_mime: upRes.mime || rawMime,
                        media_filename: upRes.filename || rawName,
                        service_override: serviceOverride,
                    },
                    'inbox_reply',
                    metaConfigured
                );
                if (inboxRes) return inboxRes;
            }
            const body = await readRequestBody(request);
            const postAct = String(body.action || '')
                .trim()
                .toLowerCase();

            if (postAct === 'sync_templates') {
                const waCfg = await resolveWhatsAppCloudConfig(env);
                if (!waCfg.configured || !waCfg.wabaId) {
                    return jsonResponse(
                        {
                            success: false,
                            message: 'Save Access Token, Phone Number ID & WABA ID in Admin → Integrations → Messaging first.',
                        },
                        422
                    );
                }
                try {
                    const tResp = await fetch(
                        `https://graph.facebook.com/${waCfg.apiVersion}/${encodeURIComponent(waCfg.wabaId)}/message_templates?limit=100`,
                        {
                            method: 'GET',
                            headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                            signal: AbortSignal.timeout(10000),
                        }
                    );
                    const tj = await tResp.json().catch(() => ({}));
                    if (!tResp.ok || !Array.isArray(tj?.data)) {
                        return jsonResponse(
                            {
                                success: false,
                                message: String(tj?.error?.message || `Meta Graph HTTP ${tResp.status}`),
                            },
                            tResp.status >= 400 && tResp.status < 500 ? tResp.status : 502
                        );
                    }
                    let synced = 0;
                    const syncedTemplates = [];
                    for (const tpl of tj.data) {
                        const tName = String(tpl.name || '').trim();
                        if (!tName) continue;
                        const tCat = String(tpl.category || 'MARKETING').toLowerCase();
                        const tLang = String(tpl.language || 'en_US');
                        const tStatus = String(tpl.status || 'APPROVED').toLowerCase();
                        const bodyComp = Array.isArray(tpl.components)
                            ? tpl.components.find((c) => String(c.type || '').toUpperCase() === 'BODY')
                            : null;
                        const tBody = String(bodyComp?.text || '').trim() || tName;
                        const tKey = `meta_${tName.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 56)}`;
                        const tTitle = tName
                            .split(/[_\-]+/)
                            .filter(Boolean)
                            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                            .join(' ');
                        await env.DB.prepare(
                            `INSERT INTO notification_templates (template_key, channel, category, title, subject, content, status)
                             VALUES (?, 'whatsapp', ?, ?, ?, ?, ?)
                             ON CONFLICT(template_key) DO UPDATE SET
                                category = excluded.category,
                                title = excluded.title,
                                subject = excluded.subject,
                                content = excluded.content,
                                status = excluded.status`
                        )
                            .bind(tKey, tCat, tTitle || tName, tName, tBody, tStatus)
                            .run()
                            .catch(() => null);
                        syncedTemplates.push({
                            template_key: tKey,
                            name: tName,
                            category: tCat,
                            language: tLang,
                            status: tStatus,
                        });
                        synced++;
                    }
                    return jsonResponse({
                        success: true,
                        synced_count: synced,
                        templates: syncedTemplates,
                        message: `Synced ${synced} template(s) from Meta WhatsApp Business Account (${waCfg.wabaId}) into Templates Library.`,
                    });
                } catch (err) {
                    return jsonResponse(
                        { success: false, message: `Meta template sync failed: ${String(err?.message || 'timeout')}` },
                        502
                    );
                }
            }

            if (postAct === 'broadcast') {
                const audience = String(body.audience || 'all')
                    .trim()
                    .toLowerCase();
                const msgText = String(body.message || '').trim();
                const templateName = String(body.template_name || '').trim();
                const templateLang = String(body.template_lang || 'en_US').trim();
                if (!msgText && !templateName) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'Broadcast message or approved Meta template is required.',
                            message: 'Broadcast message or approved Meta template is required.',
                        },
                        400
                    );
                }
                const waCfg = await resolveWhatsAppCloudConfig(env);
                const activeCustRes = await env.DB.prepare(
                    "SELECT id, name, phone, type, COALESCE(marketing_opt_in, 1) AS marketing_opt_in, COALESCE(whatsapp_opt_out, 0) AS whatsapp_opt_out FROM customers WHERE status = 'active' AND TRIM(COALESCE(phone, '')) != ''"
                )
                    .all()
                    .catch(() =>
                        env.DB.prepare(
                            "SELECT id, name, phone, type FROM customers WHERE status = 'active' AND TRIM(COALESCE(phone, '')) != ''"
                        ).all()
                    );
                const matched = filterBySegment(activeCustRes?.results || [], audience);
                const rcptCount = matched.length;
                const optedOutSet = await getOptedOutPhonesSet(env);
                let excludedOptedOut = 0;
                let sentCount = 0;
                let failedCount = 0;
                let queuedCount = 0;
                const MAX_LIVE_BATCH = 40;
                const campTitle =
                    String(body.title || '').trim() ||
                    `Broadcast ${audience.toUpperCase()} (${new Date().toISOString().slice(0, 10)})`;
                const ins = await env.DB.prepare(
                    "INSERT INTO whatsapp_campaigns (title, segment, message, recipients_count, status) VALUES (?, ?, ?, ?, ?)"
                )
                    .bind(
                        campTitle,
                        audience,
                        templateName ? `[TEMPLATE:${templateName}] ${msgText}`.trim() : msgText,
                        rcptCount,
                        waCfg.configured ? 'sent' : 'queued'
                    )
                    .run();
                const campIdNum = Number(ins.meta?.last_row_id || 1);
                const campId = `WA-${campIdNum}`;
                const errors = [];
                for (const c of matched) {
                    const digits = String(c.phone || '').replace(/\D+/g, '');
                    const normP = digits.length === 10 ? `91${digits}` : digits;
                    if (!normP) continue;
                    if (
                        optedOutSet.has(normP) ||
                        (c.marketing_opt_in !== undefined && Number(c.marketing_opt_in) === 0) ||
                        Number(c.whatsapp_opt_out || 0) === 1
                    ) {
                        excludedOptedOut++;
                        continue;
                    }
                    let rowStatus = 'queued';
                    let rowProvider = waCfg.configured ? 'whatsapp_cloud' : 'manual_wa_me';
                    let refId = campId;
                    let rowError = '';
                    if (waCfg.configured && sentCount + failedCount < MAX_LIVE_BATCH) {
                        const personalized = msgText.replace(/\{\{\s*name\s*\}\}/gi, String(c.name || 'Customer'));
                        const sendRes = await sendMetaWhatsAppMessage(env, {
                            to: normP,
                            text: personalized,
                            templateName,
                            templateLang,
                            templateParams: templateName && Array.isArray(body.template_params) ? body.template_params : undefined,
                        });
                        rowStatus = sendRes.status;
                        rowProvider = sendRes.provider;
                        if (sendRes.messageId) refId = sendRes.messageId;
                        if (sendRes.ok) {
                            sentCount++;
                        } else {
                            failedCount++;
                            rowError = String(sendRes.error || 'Meta delivery failed');
                            if (errors.length < 5) errors.push({ phone: `+${normP}`, error: rowError });
                        }
                    } else {
                        queuedCount++;
                    }
                    await env.DB.prepare(
                        'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source, provider_message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, \'\', ?, ?, ?, ?)'
                    )
                        .bind(
                            'whatsapp',
                            `+${normP}`,
                            refId,
                            c.name || campTitle,
                            (msgText || `[Template: ${templateName}]`).slice(0, 240),
                            rowProvider,
                            rowStatus,
                            rowError.slice(0, 300),
                            Number(c.id || 0) || null,
                            'marketing_whatsapp',
                            'registered_profile',
                            refId !== campId ? refId : '',
                            rowStatus === 'sent' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null
                        )
                        .run()
                        .catch(() =>
                            env.DB.prepare(
                                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                            )
                                .bind(
                                    'whatsapp',
                                    `+${normP}`,
                                    refId,
                                    c.name || campTitle,
                                    (msgText || `[Template: ${templateName}]`).slice(0, 240),
                                    rowProvider,
                                    rowStatus,
                                    rowError.slice(0, 300)
                                )
                                .run()
                                .catch(() => null)
                        );
                }
                const finalCampStatus =
                    sentCount > 0 && failedCount === 0
                        ? 'sent'
                        : sentCount > 0 && failedCount > 0
                          ? 'partial'
                          : failedCount > 0
                            ? 'failed'
                            : 'queued';
                await env.DB.prepare('UPDATE whatsapp_campaigns SET status = ? WHERE id = ?')
                    .bind(finalCampStatus, campIdNum)
                    .run()
                    .catch(() => null);
                const outboxLogged = sentCount + failedCount + queuedCount;
                const firstErr = errors[0]?.error || '';
                return jsonResponse({
                    success: true,
                    campaign_id: campId,
                    campaign_status: finalCampStatus,
                    segment: audience,
                    provider: waCfg.configured ? 'whatsapp_cloud' : 'manual_wa_me',
                    recipients_count: rcptCount,
                    sent_count: sentCount,
                    failed_count: failedCount,
                    queued_count: queuedCount,
                    excluded_opted_out: excludedOptedOut,
                    outbox_logged: outboxLogged,
                    first_error: firstErr,
                    errors,
                    api_version_used: waCfg.apiVersion,
                    message: waCfg.configured
                        ? `Broadcast ${campId}: ${sentCount} sent live, ${failedCount} failed, ${queuedCount} queued, ${excludedOptedOut} opted-out skipped.${firstErr ? ' Reason: ' + firstErr : ''}`
                        : `Broadcast campaign ${campId} queued (${outboxLogged} opted-in queued, ${excludedOptedOut} opted-out skipped). Configure Meta Cloud API token for live dispatch.`,
                });
            }

            if (postAct === 'send_message' || postAct === 'send_test') {
                const rawPhone = String(body.phone || body.recipient || '').trim();
                const digits = rawPhone.replace(/[^0-9]/g, '');
                if (digits.length < 10) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'Valid 10-digit WhatsApp number is required.',
                            message: 'Valid 10-digit WhatsApp number is required.',
                        },
                        400
                    );
                }
                const normPhone = digits.length === 10 ? `91${digits}` : digits;
                const recipientName = String(body.name || body.recipient_name || 'Customer').trim();
                const msgText = String(body.message || body.content || '').trim();
                const templateName = String(body.template_name || '').trim();
                const templateLang = String(body.template_lang || 'en_US').trim();
                if (!msgText && !templateName) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'Message content or template_name is required.',
                            message: 'Message content or template_name is required.',
                        },
                        400
                    );
                }
                const optedOutSet = await getOptedOutPhonesSet(env);
                if (optedOutSet.has(normPhone)) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'recipient_opted_out',
                            message: 'Recipient has opted out of WhatsApp messages. Respecting opt-out compliance.',
                        },
                        409
                    );
                }
                const sendRes = await sendMetaWhatsAppMessage(env, {
                    to: normPhone,
                    text: msgText,
                    templateName,
                    templateLang,
                    templateParams: Array.isArray(body.template_params) ? body.template_params : undefined,
                });
                const wamid = sendRes.messageId || `wamid.${Date.now()}`;
                await env.DB.prepare(
                    'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        'whatsapp',
                        `+${normPhone}`,
                        wamid,
                        recipientName,
                        msgText || `[Template: ${templateName}]`,
                        sendRes.provider,
                        sendRes.status,
                        sendRes.ok ? '' : String(sendRes.error || '').slice(0, 300)
                    )
                    .run();
                if (sendRes.configured && !sendRes.ok) {
                    return jsonResponse(
                        {
                            success: false,
                            recipient: `+${normPhone}`,
                            provider: sendRes.provider,
                            status: 'failed',
                            message: `Meta WhatsApp failed: ${sendRes.error}`,
                        },
                        sendRes.httpStatus >= 400 && sendRes.httpStatus < 500 ? sendRes.httpStatus : 502
                    );
                }
                return jsonResponse({
                    success: true,
                    recipient: `+${normPhone}`,
                    recipient_name: recipientName,
                    provider: sendRes.provider,
                    message_id: wamid,
                    status: sendRes.status,
                    message: sendRes.ok
                        ? `WhatsApp message sent LIVE to +${normPhone} (${wamid})!`
                        : `WhatsApp message queued for +${normPhone} (${wamid}). Configure Meta Access Token & Phone Number ID for live send.`,
                });
            }

            if (postAct === 'update_lead_status') {
                const lid = Number(body.lead_id || body.id || 0);
                const newSt = String(body.status || 'active')
                    .trim()
                    .toLowerCase();
                if (!['active', 'pending', 'suspended', 'rejected'].includes(newSt)) {
                    return jsonResponse(
                        { success: false, error: 'Invalid lead status.', message: 'Invalid lead status.' },
                        400
                    );
                }
                if (lid <= 0) {
                    return jsonResponse(
                        { success: false, error: 'Valid lead ID is required.', message: 'Valid lead ID is required.' },
                        400
                    );
                }
                await env.DB.prepare('UPDATE customers SET status = ? WHERE id = ?').bind(newSt, lid).run();
                return jsonResponse({
                    success: true,
                    lead_id: lid,
                    status: newSt,
                    message: `Lead #${lid} updated to ${newSt}.`,
                });
            }

            if (postAct === 'save_template') {
                const key = String(body.template_key || '').trim();
                const title = String(body.title || '').trim();
                const content = String(body.content || '').trim();
                const category = String(body.category || 'utility')
                    .trim()
                    .toLowerCase();
                const metaRef = String(body.meta_template_id || '').trim();
                if (!key || !title || !content) {
                    return jsonResponse(
                        { success: false, message: 'template_key, title, and content are required.' },
                        400
                    );
                }
                await env.DB.prepare(
                    `INSERT INTO notification_templates (template_key, channel, category, title, subject, content, status)
                     VALUES (?, 'whatsapp', ?, ?, ?, ?, 'active')
                     ON CONFLICT(template_key) DO UPDATE SET category = excluded.category, title = excluded.title, subject = excluded.subject, content = excluded.content`
                )
                    .bind(key, category, title, metaRef || key, content)
                    .run();
                return jsonResponse({ success: true, message: 'WhatsApp template saved to D1.' });
            }

            if (postAct === 'delete_template') {
                const key = String(body.template_key || '').trim();
                if (!key) return jsonResponse({ success: false, message: 'template_key is required.' }, 400);
                await env.DB.prepare(
                    "DELETE FROM notification_templates WHERE template_key = ? AND LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp'"
                )
                    .bind(key)
                    .run();
                return jsonResponse({ success: true, message: `Template '${key}' deleted.` });
            }

            if (postAct === 'delete_campaign') {
                const cid = Number(body.campaign_id || body.id || 0);
                if (cid <= 0) return jsonResponse({ success: false, message: 'Valid campaign_id is required.' }, 400);
                await env.DB.prepare('DELETE FROM whatsapp_campaigns WHERE id = ?').bind(cid).run();
                return jsonResponse({ success: true, message: `Campaign WA-${cid} deleted.` });
            }

            if (postAct === 'retry_message') {
                const logId = Number(body.log_id || body.id || 0);
                if (logId <= 0) return jsonResponse({ success: false, message: 'Valid log_id is required.' }, 400);
                const row = await env.DB.prepare(
                    "SELECT * FROM notifications_log WHERE id = ? AND LOWER(COALESCE(channel, 'whatsapp')) = 'whatsapp' LIMIT 1"
                )
                    .bind(logId)
                    .first();
                if (!row) return jsonResponse({ success: false, message: 'Message log not found.' }, 404);
                const optedOutSet = await getOptedOutPhonesSet(env);
                const normTo = String(row.recipient || '').replace(/\D+/g, '');
                if (optedOutSet.has(normTo)) {
                    return jsonResponse({ success: false, message: 'Recipient opted out; retry blocked.' }, 409);
                }
                const sendRes = await sendMetaWhatsAppMessage(env, {
                    to: normTo,
                    text: String(row.content || '').trim(),
                    templateName: String(body.template_name || '').trim(),
                    templateLang: String(body.template_lang || 'en_US').trim(),
                    previewUrl: true,
                });
                const wamid = sendRes.messageId || row.template_key || `wamid.${Date.now()}`;
                await env.DB.prepare(
                    'UPDATE notifications_log SET status = ?, template_key = ?, provider = ?, error_message = ?, retry_count = COALESCE(retry_count, 0) + 1 WHERE id = ?'
                )
                    .bind(
                        sendRes.status,
                        wamid,
                        sendRes.provider,
                        sendRes.ok ? '' : String(sendRes.error || '').slice(0, 300),
                        logId
                    )
                    .run();
                return jsonResponse(
                    {
                        success: sendRes.ok,
                        status: sendRes.status,
                        message_id: wamid,
                        message: sendRes.ok
                            ? `Retried & sent live to +${normTo} (${wamid})!`
                            : `Retry failed: ${sendRes.error}`,
                    },
                    sendRes.ok ? 200 : 502
                );
            }

            if (postAct === 'sync_catalog_id') {
                const syncRes = await syncMetaCatalogId(env);
                return jsonResponse({ success: syncRes.ok, ...syncRes }, syncRes.ok ? 200 : syncRes.httpStatus || 422);
            }

            if (postAct === 'save_catalog_id') {
                const cid = String(body.catalog_id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text) VALUES ('whatsapp_catalog_id', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(cid, cid)
                    .run();
                return jsonResponse({
                    success: true,
                    catalog_id: cid,
                    message: cid
                        ? `Saved Meta Catalog ID (${cid}). Native sliding product carousels enabled!`
                        : 'Cleared Meta Catalog ID (using interactive category list + photo cards).',
                });
            }

            if (postAct === 'send_catalog') {
                const convId = Number(body.conversation_id || 0);
                if (convId <= 0) return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
                const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
                if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
                const catSlug = String(body.category || '').trim();
                const sendRes = catSlug
                    ? await sendCategoryProductsInteractive(env, conv, catSlug, conv.channel_role || 'retail', 'agent')
                    : await sendInteractiveCategoryCatalog(env, conv, { sender_type: 'agent', is_ai_generated: false });
                return jsonResponse(sendRes, sendRes.status_code || 200);
            }

            if (postAct.startsWith('inbox_')) {
                const inboxRes = await handleWhatsAppInboxAction(env, session, body, postAct, metaConfigured);
                if (inboxRes) return inboxRes;
            }
        }

        const getAct = String(url.searchParams.get('action') || '')
            .trim()
            .toLowerCase();
        if (getAct === 'inbox_list' || getAct === 'inbox_thread') {
            const qParams = Object.fromEntries(url.searchParams.entries());
            const inboxRes = await handleWhatsAppInboxAction(env, session, qParams, getAct, metaConfigured);
            if (inboxRes) return inboxRes;
        }

        const camps = await env.DB.prepare('SELECT * FROM whatsapp_campaigns ORDER BY id DESC LIMIT 50').all();
        return jsonResponse({ success: true, campaigns: camps.results || [] });
}
