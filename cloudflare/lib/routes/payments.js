/**
 * DT Brand's API Domain Module: Payments, Razorpay/UPI & Inbound Webhooks
 * Owns: /api/payments/*.php, /api/payment/*.php, /api/webhooks/*.php
 */

import {
    getBrandIdentity,
    jsonResponse,
    logAudit,
    pushNotification,
    readRequestBody,
    requireAdminPermission,
    resolveRegisteredNotificationRecipient,
    syncResellerMarginWalletCredits,
    timingSafeEqualStr,
    verifyHmacBase64,
    verifyHmacHex,
    verifyToken,
} from '../utils.js';
import { changeUpi, isDirectUpi, mayIssueUpiIntent, ownsPayment, paymentStatus, upiQueue } from '../direct-upi.js';
import { resolveIntegrationConfig, sendTransactionalEmail } from '../storage.js';
import {
    handleWhatsAppWebhookEvents,
    resolveWhatsAppCloudConfig,
} from '../phase2-handlers.js';

export async function handlePaymentRoutes(request, url, env, session, path, deps, ctx) {
    const { requireAdmin } = deps;
    return handlePaymentsAndWebhooks(request, url, env, session, path, ctx);

async function handlePaymentsAndWebhooks(request, url, env, session, path, ctx) {
    if (path.startsWith('/api/webhooks/') || path.includes('_webhook.php')) {
        const provider = path.split('/').pop().replace('_webhook.php', '').replace('.php', '').toLowerCase();

        if (provider === 'whatsapp' && (request.method === 'GET' || request.method === 'HEAD')) {
            const mode = (url.searchParams.get('hub.mode') || url.searchParams.get('hub_mode') || '').trim();
            const token = (
                url.searchParams.get('hub.verify_token') ||
                url.searchParams.get('hub_verify_token') ||
                ''
            ).trim();
            const challenge = url.searchParams.get('hub.challenge') || url.searchParams.get('hub_challenge') || '';
            const waCfg = await resolveWhatsAppCloudConfig(env);
            const expectedToken = String(waCfg.verifyToken || '').trim();
            const matched = Boolean(mode === 'subscribe' && expectedToken && timingSafeEqualStr(token, expectedToken));
            const ua = String(request.headers.get('user-agent') || '').slice(0, 120);
            try {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, ?, ?, ?)'
                )
                    .bind(
                        'whatsapp',
                        `verify.${request.method.toLowerCase()}`,
                        matched ? 200 : 403,
                        matched ? 1 : 0,
                        JSON.stringify({
                            mode,
                            has_token: Boolean(token),
                            expected_set: Boolean(expectedToken),
                            token_len: token.length,
                            expected_len: expectedToken.length,
                            has_challenge: Boolean(challenge),
                            ua,
                        })
                    )
                    .run();
            } catch {
                // Non-fatal diagnostic log
            }
            if (matched) {
                return new Response(request.method === 'HEAD' ? null : challenge, {
                    status: 200,
                    headers: {
                        'content-type': 'text/plain',
                        'cache-control': 'no-store',
                    },
                });
            }
            return jsonResponse({ success: false, message: 'WhatsApp webhook verification failed.' }, 403);
        }

        const rawText = await request.text();
        let body = {};
        try {
            body = rawText ? JSON.parse(rawText) : {};
        } catch {
            body = {};
        }
        const eventType = String(body.event || body.type || 'webhook');

        if (provider === 'notifications' || provider === 'resend' || provider === 'email' || provider === 'sms') {
            const notifSecret = String(
                env.NOTIFICATION_WEBHOOK_SECRET ||
                    env.RESEND_WEBHOOK_SECRET ||
                    env.SMS_WEBHOOK_SECRET ||
                    env.EMAIL_WEBHOOK_SECRET ||
                    ''
            ).trim();
            if (!notifSecret) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 503, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run()
                    .catch(() => null);
                return jsonResponse(
                    {
                        success: false,
                        verified: false,
                        error: 'webhook_secret_not_configured',
                        message: 'Configure NOTIFICATION_WEBHOOK_SECRET (or RESEND_WEBHOOK_SECRET / SMS_WEBHOOK_SECRET).',
                    },
                    503
                );
            }
            const hdrSig = String(
                request.headers.get('x-notification-signature') ||
                    request.headers.get('x-webhook-signature') ||
                    request.headers.get('svix-signature') ||
                    ''
            ).trim();
            const hdrToken = String(
                request.headers.get('x-webhook-secret') ||
                    String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
            ).trim();
            const hmacOk = hdrSig ? await verifyHmacHex(rawText, notifSecret, hdrSig.replace(/^sha256=/i, '')) : false;
            const tokOk = Boolean(hdrToken && timingSafeEqualStr(hdrToken, notifSecret));
            if (!hmacOk && !tokOk) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 401, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run()
                    .catch(() => null);
                return jsonResponse(
                    {
                        success: false,
                        verified: false,
                        error: 'invalid_signature',
                        message: 'Invalid notification webhook signature or secret.',
                    },
                    401
                );
            }
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 200, 1, ?)'
            )
                .bind(provider, eventType, rawText.slice(0, 4000))
                .run()
                .catch(() => null);

            const nowTs = new Date().toISOString().slice(0, 19).replace('T', ' ');
            const dlrData = body.data && typeof body.data === 'object' ? body.data : body;
            const provMsgId = String(
                dlrData.email_id || dlrData.message_id || dlrData.request_id || dlrData.id || ''
            ).trim();
            const rawStatus = String(body.type || dlrData.status || body.status || body.event || '')
                .trim()
                .toLowerCase();
            let mappedStatus = '';
            if (/bounc|reject|undeliver/.test(rawStatus)) mappedStatus = 'bounced';
            else if (/complain|spam|unsub/.test(rawStatus)) mappedStatus = 'suppressed';
            else if (/fail|error/.test(rawStatus)) mappedStatus = 'failed';
            else if (/open|read/.test(rawStatus)) mappedStatus = 'read';
            else if (/deliver/.test(rawStatus)) mappedStatus = 'delivered';
            else if (/sent|accept/.test(rawStatus)) mappedStatus = 'sent';

            const errDetail = String(dlrData.reason || dlrData.desc || dlrData.error || dlrData.bounce?.message || '').slice(0, 300);
            let updatedLogs = 0;
            if (provMsgId && mappedStatus) {
                const u1 = await env.DB.prepare(
                    `UPDATE notifications_log
                     SET status = ?,
                         delivered_at = CASE WHEN ? IN ('delivered','read') THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
                         read_at = CASE WHEN ? = 'read' THEN COALESCE(read_at, ?) ELSE read_at END,
                         error_message = CASE WHEN ? != '' THEN ? ELSE error_message END
                     WHERE provider_message_id = ? OR template_key = ?`
                )
                    .bind(mappedStatus, mappedStatus, nowTs, mappedStatus, nowTs, errDetail, errDetail, provMsgId, provMsgId)
                    .run()
                    .catch(() => ({ meta: { changes: 0 } }));
                updatedLogs = Number(u1.meta?.changes || 0);
                await env.DB.prepare(
                    'UPDATE email_outbox SET status = ?, error_message = CASE WHEN ? != \'\' THEN ? ELSE error_message END WHERE provider_message_id = ?'
                )
                    .bind(mappedStatus, errDetail, errDetail, provMsgId)
                    .run()
                    .catch(() => null);
            }
            // Auto-suppress emails on complaint or hard bounce so future campaigns respect hygiene
            const targetEmails = Array.isArray(dlrData.to) ? dlrData.to : dlrData.email ? [dlrData.email] : [];
            if ((mappedStatus === 'suppressed' || mappedStatus === 'bounced') && targetEmails.length > 0) {
                for (const em of targetEmails.slice(0, 10)) {
                    const cleanEm = String(em || '').trim().toLowerCase();
                    if (!cleanEm.includes('@')) continue;
                    await env.DB.prepare('UPDATE customers SET email_opt_out = 1 WHERE LOWER(email) = ?')
                        .bind(cleanEm)
                        .run()
                        .catch(() => null);
                }
            }
            return jsonResponse({
                success: true,
                verified: true,
                provider,
                event_type: eventType,
                provider_message_id: provMsgId,
                mapped_status: mappedStatus || 'ignored',
                updated_logs: updatedLogs,
            });
        }

        if (provider === 'razorpay') {
            const sig = request.headers.get('x-razorpay-signature') || '';
            const settingSecret = await env.DB.prepare(
                "SELECT value FROM settings WHERE key_name = 'razorpay_webhook_secret' LIMIT 1"
            )
                .first()
                .catch(() => null);
            const rzpDb = await resolveIntegrationConfig(env, ['razorpay']);
            const secret = env.RAZORPAY_WEBHOOK_SECRET || rzpDb.webhook_secret || settingSecret?.value || '';
            if (!secret) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 503, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run();
                return jsonResponse(
                    {
                        success: false,
                        verified: false,
                        error: 'webhook_secret_not_configured',
                        message: 'Razorpay webhook secret is not configured.',
                    },
                    503
                );
            }
            const ok = sig ? await verifyHmacHex(rawText, secret, sig) : false;
            if (!ok) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 401, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run();
                return jsonResponse(
                    {
                        success: false,
                        verified: false,
                        error: 'invalid_signature',
                        message: 'Invalid or missing X-Razorpay-Signature header.',
                    },
                    401
                );
            }
            const eventId =
                request.headers.get('x-razorpay-event-id') ||
                String(body.id || body.event_id || '') ||
                `rzp_${eventType}_${body?.payload?.payment?.entity?.id || rawText.length}`;
            const replayRow = await env.DB.prepare(
                'SELECT id FROM webhook_logs WHERE provider = ? AND event_id = ? AND verified = 1 LIMIT 1'
            )
                .bind(provider, eventId)
                .first()
                .catch(() => null);
            if (replayRow) {
                return jsonResponse({ success: true, verified: true, note: 'REPLAY_IGNORED', event_id: eventId });
            }
            const payEntity = body?.payload?.payment?.entity || {};
            const orderRef = String(payEntity?.notes?.order_number || payEntity?.receipt || '')
                .trim()
                .toUpperCase();
            const paidRupees = Number(payEntity?.amount || 0) / 100;
            if (orderRef && (eventType === 'payment.captured' || eventType === 'order.paid')) {
                const ord = await env.DB.prepare(
                    'SELECT id, customer_id, total_amount FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
                )
                    .bind(orderRef)
                    .first();
                if (ord && paidRupees > 0 && payEntity.currency === 'INR' && payEntity.status === 'captured'
                    && Number(payEntity.amount) === Math.round(Number(ord.total_amount) * 100)) {
                    const up = await env.DB.prepare(
                        "UPDATE orders SET payment_status = 'paid', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id) WHERE id = ? AND payment_method='razorpay' AND payment_status='pending'"
                    )
                        .bind(String(payEntity.id || ''), ord.id)
                        .run();
                    if (Number(up.meta?.changes || 0) > 0 && ord.customer_id) {
                        await pushNotification(env, {
                            customer_id: Number(ord.customer_id),
                            type: 'payment',
                            title: `Payment Received — #${orderRef}`,
                            message: `₹${paidRupees.toLocaleString('en-IN')} confirmed via Razorpay.`,
                            link: `/track.php?order=${encodeURIComponent(orderRef)}`,
                        }).catch(() => null);
                    }
                }
            } else if (orderRef && eventType === 'payment.failed') {
                await env.DB.prepare(
                    "UPDATE orders SET payment_status = 'failed' WHERE UPPER(order_number) = ? AND payment_method='razorpay' AND payment_status='pending'"
                )
                    .bind(orderRef)
                    .run()
                    .catch(() => null);
            }
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, event_id, status_code, verified, payload_json) VALUES (?, ?, ?, 200, 1, ?)'
            )
                .bind(provider, eventType, eventId, rawText.slice(0, 4000))
                .run();
            return jsonResponse({ success: true, verified: true, provider, event: eventType, event_id: eventId });
        }

        if (provider === 'cashfree') {
            const sig = request.headers.get('x-webhook-signature') || '';
            const ts = request.headers.get('x-webhook-timestamp') || '';
            const cfDb = await resolveIntegrationConfig(env, ['cashfree']);
            const secret = env.CASHFREE_WEBHOOK_SECRET || cfDb.webhook_secret || cfDb.secret_key || cfDb.api_secret || '';
            if (!secret) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 503, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run();
                return jsonResponse({ success: false, verified: false, error: 'webhook_secret_not_configured' }, 503);
            }
            const ok = sig && ts && (await verifyHmacBase64(`${ts}${rawText}`, secret, sig));
            if (!ok) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 401, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run();
                return jsonResponse(
                    {
                        success: false,
                        verified: false,
                        error: 'invalid_signature',
                        message: 'Invalid Cashfree signature.',
                    },
                    401
                );
            }
            const cfEventId = String(
                request.headers.get('x-webhook-id') ||
                    body?.data?.payment?.cf_payment_id ||
                    body?.id ||
                    `cf_${eventType}_${ts}_${rawText.length}`
            ).trim();
            const replayRow = await env.DB.prepare(
                'SELECT id FROM webhook_logs WHERE provider = ? AND event_id = ? AND verified = 1 LIMIT 1'
            )
                .bind(provider, cfEventId)
                .first()
                .catch(() => null);
            if (replayRow) {
                return jsonResponse({ success: true, verified: true, note: 'REPLAY_IGNORED', provider, event_id: cfEventId });
            }
            const cfOrderId = String(body?.data?.order?.order_id || '').trim();
            const cfPaymentId = String(body?.data?.payment?.cf_payment_id || '').trim();
            const cfPayStatus = String(body?.data?.payment?.payment_status || eventType || '').toUpperCase();
            if (cfOrderId && ['SUCCESS', 'PAYMENT_SUCCESS_WEBHOOK', 'ORDER_PAID'].includes(cfPayStatus)) {
                const orderRef = cfOrderId.replace(/_\d{10,}$/, '').toUpperCase();
                const cfCurrency = String(body?.data?.payment?.payment_currency || '').toUpperCase();
                const cfAmount = Number(body?.data?.payment?.payment_amount || 0);
                const ordRow = await env.DB.prepare(
                    "SELECT id, customer_id, total_amount FROM orders WHERE UPPER(order_number) = ? AND payment_method='cashfree' LIMIT 1"
                )
                    .bind(orderRef)
                    .first();
                if (
                    ordRow &&
                    cfCurrency === 'INR' &&
                    Math.round(cfAmount * 100) === Math.round(Number(ordRow.total_amount || 0) * 100)
                ) {
                    const up = await env.DB.prepare(
                        "UPDATE orders SET payment_status = 'paid', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id) WHERE id = ? AND payment_status='pending'"
                    )
                        .bind(cfPaymentId, ordRow.id)
                        .run();
                    if (Number(up.meta?.changes || 0) > 0 && ordRow.customer_id) {
                        await pushNotification(env, {
                            customer_id: Number(ordRow.customer_id),
                            type: 'payment',
                            title: `Payment Received — #${orderRef}`,
                            message: `₹${cfAmount.toLocaleString('en-IN')} confirmed via Cashfree.`,
                            link: `/track.php?order=${encodeURIComponent(orderRef)}`,
                        }).catch(() => null);
                    }
                }
            } else if (cfOrderId && ['FAILED', 'PAYMENT_FAILED_WEBHOOK', 'USER_DROPPED'].includes(cfPayStatus)) {
                const orderRef = cfOrderId.replace(/_\d{10,}$/, '').toUpperCase();
                await env.DB.prepare(
                    "UPDATE orders SET payment_status = 'failed' WHERE UPPER(order_number) = ? AND payment_method='cashfree' AND payment_status='pending'"
                )
                    .bind(orderRef)
                    .run()
                    .catch(() => null);
            }
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, event_id, status_code, verified, payload_json) VALUES (?, ?, ?, 200, 1, ?)'
            )
                .bind(provider, eventType, cfEventId, rawText.slice(0, 4000))
                .run();
            return jsonResponse({ success: true, verified: true, provider, event: eventType, event_id: cfEventId });
        }

        // Fail closed on any unknown webhook provider so no unauthenticated route can mutate shipments or fake verified=1
        const isLogisticsProvider = ['delhivery', 'bluedart', 'tci'].includes(provider);
        if (provider !== 'whatsapp' && !isLogisticsProvider) {
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 404, 0, ?)'
            )
                .bind(provider || 'unknown', eventType, rawText.slice(0, 2000))
                .run()
                .catch(() => null);
            return jsonResponse(
                { success: false, verified: false, error: 'unknown_webhook_provider', message: `Unsupported webhook provider: ${provider}` },
                404
            );
        }

        // Logistics & Meta WhatsApp webhooks (fail closed when secret unset)
        const sig256 = (request.headers.get('x-hub-signature-256') || '').replace(/^sha256=/i, '');
        if (provider === 'whatsapp') {
            const waCfg = await resolveWhatsAppCloudConfig(env);
            const waSecret = waCfg.appSecret;
            if (!waSecret) {
                return jsonResponse({ success: false, verified: false, error: 'webhook_secret_not_configured' }, 503);
            }
            const ok = sig256 ? await verifyHmacHex(rawText, waSecret, sig256) : false;
            if (!ok) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 401, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 4000))
                    .run();
                return jsonResponse({ success: false, verified: false, error: 'invalid_signature' }, 401);
            }
        }
        if (isLogisticsProvider) {
            let dbLogSecret = '';
            try {
                const lr = await env.DB.prepare('SELECT config_json FROM integrations WHERE integration_key = ? LIMIT 1')
                    .bind(provider)
                    .first();
                const lc = lr?.config_json ? JSON.parse(lr.config_json) : {};
                const cand = String(lc.webhook_secret || '').trim();
                if (cand && !cand.includes('••••')) dbLogSecret = cand;
            } catch {
                dbLogSecret = '';
            }
            const logSecret = env.LOGISTICS_WEBHOOK_SECRET || dbLogSecret || '';
            if (!logSecret) {
                return jsonResponse({ success: false, verified: false, error: 'webhook_secret_not_configured' }, 503);
            }
            const tokenHdr = String(
                request.headers.get('x-webhook-token') ||
                    (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
            ).trim();
            if (!tokenHdr || !timingSafeEqualStr(tokenHdr, logSecret)) {
                await env.DB.prepare(
                    'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 401, 0, ?)'
                )
                    .bind(provider, eventType, rawText.slice(0, 2000))
                    .run()
                    .catch(() => null);
                return jsonResponse({ success: false, verified: false, error: 'invalid_webhook_token' }, 401);
            }
            const awb = String(body.awb || body.awb_number || body.waybill || '').trim();
            const shipStatus = String(body.status || body.current_status || '').trim();
            if (awb && shipStatus) {
                await env.DB.prepare('UPDATE shipments SET status = ? WHERE awb_number = ?').bind(shipStatus, awb).run();
                const stLow = shipStatus.toLowerCase();
                let mappedFulfillment = '';
                if (/deliver/.test(stLow)) mappedFulfillment = 'delivered';
                else if (/out[\s_-]*for[\s_-]*delivery|ofd/.test(stLow)) mappedFulfillment = 'out_for_delivery';
                else if (/rto|return/.test(stLow)) mappedFulfillment = 'returned';
                else if (/in[\s_-]*transit|dispatch|shipped|picked/.test(stLow)) mappedFulfillment = 'shipped';
                if (mappedFulfillment) {
                    const shipOrd = await env.DB.prepare(
                        'SELECT order_number FROM shipments WHERE awb_number = ? LIMIT 1'
                    )
                        .bind(awb)
                        .first()
                        .catch(() => null);
                    const ordRef = String(shipOrd?.order_number || body.order_number || '').trim();
                    if (ordRef) {
                        const ordRow = await env.DB.prepare(
                            'SELECT id, customer_id, order_number, fulfillment_status FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
                        )
                            .bind(ordRef)
                            .first()
                            .catch(() => null);
                        if (ordRow) {
                            const curSt = String(ordRow.fulfillment_status || '').toLowerCase();
                            if (curSt !== 'cancelled' && curSt !== 'refunded') {
                                await env.DB.prepare(
                                    'UPDATE orders SET fulfillment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
                                )
                                    .bind(mappedFulfillment, ordRow.id)
                                    .run()
                                    .catch(() => null);
                                if (ordRow.customer_id) {
                                    await pushNotification(env, {
                                        customer_id: Number(ordRow.customer_id),
                                        type: 'order',
                                        title: `Order #${ordRow.order_number} ${mappedFulfillment.replace(/_/g, ' ').toUpperCase()}`,
                                        message: `${provider.toUpperCase()} AWB ${awb}: ${shipStatus}`,
                                        link: `/track.php?order=${encodeURIComponent(String(ordRow.order_number))}`,
                                    }).catch(() => null);
                                    if (mappedFulfillment === 'delivered' || mappedFulfillment === 'returned') {
                                        await syncResellerMarginWalletCredits(env, Number(ordRow.customer_id)).catch(() => null);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        let waStats = {};
        if (provider === 'whatsapp') {
            if (ctx && typeof ctx.waitUntil === 'function') {
                // Return 200 OK in <80ms so Meta NEVER retries while carousel/AI replies are sending!
                const bgTask = (async () => {
                    let waErr = '';
                    try {
                        await handleWhatsAppWebhookEvents(env, body);
                    } catch (err) {
                        waErr = String(err?.message || err || 'unknown_wa_error').slice(0, 300);
                        console.error('[WA Webhook BG Error]', waErr);
                    }
                    const logPayload = waErr
                        ? JSON.stringify({ error: waErr, event: eventType, sample: rawText.slice(0, 1200) })
                        : rawText.slice(0, 4000);
                    await env.DB.prepare(
                        'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, ?, 1, ?)'
                    )
                        .bind(provider, eventType, waErr ? 500 : 200, logPayload)
                        .run()
                        .catch(() => null);
                })();
                ctx.waitUntil(bgTask);
                return jsonResponse({ success: true, provider, received: true, queued_async: true });
            }
            try {
                waStats = (await handleWhatsAppWebhookEvents(env, body)) || {};
            } catch (err) {
                const waErr = String(err?.message || err || 'unknown_wa_error').slice(0, 300);
                console.error('[WA Webhook Error]', waErr);
                waStats = { automation_error: waErr };
            }
        }
        await env.DB.prepare(
            'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 200, 1, ?)'
        )
            .bind(provider, eventType, rawText.slice(0, 4000))
            .run();
        return jsonResponse({ success: true, provider, received: true, ...waStats });
    }

    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || '').trim();

    if (path === '/api/payments/upi_status.php') return paymentStatus(request, url, env, session);
    if (path === '/api/payments/upi_verify.php') return changeUpi(request, env, session, body, 'approve');
    if (path === '/api/payments.php' && action === 'upi_queue' && request.method === 'GET') {
        return upiQueue(url, env, session);
    }

    const maskGwSecrets = (cfg) => {
        if (!cfg || typeof cfg !== 'object') return {};
        const out = { ...cfg };
        for (const sk of ['key_secret', 'webhook_secret', 'secret_key', 'salt_key', 'client_secret', 'api_secret']) {
            if (typeof out[sk] === 'string' && out[sk].trim() !== '') {
                const raw = out[sk].trim();
                out[`${sk}_configured`] = true;
                out[sk] = raw.startsWith('••••') ? raw : `••••••••${raw.length > 4 ? raw.slice(-4) : '****'}`;
            }
        }
        return out;
    };

    if (path === '/api/payment/config.php' || (path === '/api/payments.php' && request.method === 'GET' && !action)) {
        const isAdminReq =
            session.isAdmin && (url.searchParams.get('admin') === '1' || url.searchParams.get('all') === '1');
        const gws = await env.DB.prepare(
            isAdminReq
                ? 'SELECT gateway_key, name, description, is_active, is_test_mode, is_recommended, config_json, sort_order FROM payment_gateways ORDER BY sort_order ASC'
                : 'SELECT gateway_key, name, description, is_active, is_test_mode, is_recommended, sort_order FROM payment_gateways WHERE is_active = 1 ORDER BY sort_order ASC'
        ).all();
        const upiSetting = await env.DB.prepare("SELECT value FROM settings WHERE key_name = 'upi_id' LIMIT 1").first();
        const rows = (gws.results || []).map((g) => {
            let parsedCfg = {};
            try {
                parsedCfg = JSON.parse(g.config_json || '{}') || {};
            } catch {
                parsedCfg = {};
            }
            const out = {
                gateway_key: g.gateway_key === 'upi_direct' && isAdminReq ? 'direct_upi' : g.gateway_key,
                raw_gateway_key: g.gateway_key,
                name: g.name,
                description: g.description,
                is_active: Number(g.is_active || 0),
                is_test_mode: Number(g.is_test_mode || 0),
                is_recommended: Number(g.is_recommended || 0),
                sort_order: Number(g.sort_order || 0),
            };
            if (isAdminReq) out.config = maskGwSecrets(parsedCfg);
            return out;
        });
        return jsonResponse({
            success: true,
            upi_vpa: upiSetting?.value || '917046363528@okaxis',
            mcc: '5691',
            gateways: rows,
        });
    }

    if (path === '/api/payment/create_order.php' || action === 'create_order') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        if (!session.user && !session.isAdmin) {
            return jsonResponse({ success: false, message: 'Please sign in to initiate payment.' }, 401);
        }
        const gateway = String(body.gateway || 'direct_upi')
            .trim()
            .toLowerCase();
        if (!isDirectUpi(gateway) && gateway !== 'razorpay') {
            return jsonResponse({ success: false, message: 'Unsupported online payment method.' }, 400);
        }
        const dbGwKey = isDirectUpi(gateway) ? 'upi_direct' : gateway;
        if (['razorpay', 'upi_direct', 'cod', 'whatsapp'].includes(dbGwKey)) {
            const gwActiveRow = await env.DB.prepare(
                'SELECT is_active FROM payment_gateways WHERE gateway_key IN (?, ?) ORDER BY is_active DESC LIMIT 1'
            )
                .bind(dbGwKey, dbGwKey === 'upi_direct' ? 'direct_upi' : gateway)
                .first()
                .catch(() => null);
            if (Number(gwActiveRow?.is_active || 0) !== 1) {
                return jsonResponse(
                    { success: false, message: 'Selected payment method is currently disabled. Please choose an active option.' },
                    403
                );
            }
        }
        const orderNumber = String(body.order_number || '').trim().toUpperCase();
        if (!orderNumber) {
            return jsonResponse({ success: false, message: 'order_number is required.' }, 400);
        }
        const existingOrder = await env.DB.prepare(
            'SELECT id, order_number, customer_id, session_id, total_amount, payment_status, customer_name, customer_phone, payment_method, utr_reference, order_state, cancelled_at, fulfillment_status, expires_at, refunded_amount FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
        )
            .bind(orderNumber)
            .first()
            .catch(() => null);
        if (!existingOrder) {
            return jsonResponse({ success: false, message: 'Order not found.' }, 404);
        }
        if (!session.isAdmin && !ownsPayment(session,existingOrder)) {
            return jsonResponse({ success: false, message: 'Order unavailable for this account.' }, 403);
        }
        if (existingOrder.payment_status !== 'pending' || existingOrder.cancelled_at || existingOrder.refunded_amount > 0 ||
            [existingOrder.order_state, existingOrder.fulfillment_status].some(s => ['cancelled','canceled','expired','returned'].includes(s)) ||
            (existingOrder.expires_at && Date.parse(existingOrder.expires_at) <= Date.now()) ||
            existingOrder.utr_reference || (isDirectUpi(gateway) ? !isDirectUpi(existingOrder.payment_method)
                : existingOrder.payment_method !== 'razorpay')) {
            return jsonResponse({ success: false, message: 'Check this order before making a payment. Do not pay again.' }, 409);
        }
        const amount = Number(existingOrder.total_amount || 0);
        if (amount <= 0) return jsonResponse({ success: false, message: 'Valid order amount required.' }, 400);

        if (gateway === 'razorpay') {
            const rzpRow = await env.DB.prepare(
                "SELECT config_json FROM payment_gateways WHERE gateway_key = 'razorpay' LIMIT 1"
            )
                .first()
                .catch(() => null);
            let rzpCfg = {};
            try {
                rzpCfg = JSON.parse(rzpRow?.config_json || '{}') || {};
            } catch {
                rzpCfg = {};
            }
            const keyId = String(env.RAZORPAY_KEY_ID || rzpCfg.key_id || '').trim();
            const keySecret = String(env.RAZORPAY_KEY_SECRET || rzpCfg.key_secret || '').trim();
            if (!keyId || !keySecret) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'Razorpay API credentials are not configured yet. Please choose Instant UPI or Cash on Delivery.',
                    },
                    400
                );
            }
            const amountPaise = Math.round(amount * 100);
            const authToken = btoa(`${keyId}:${keySecret}`);
            const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${authToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    amount: amountPaise,
                    currency: 'INR',
                    receipt: orderNumber,
                    payment_capture: 1,
                    notes: { order_number: orderNumber, store: (await getBrandIdentity(env)).name },
                }),
                signal: AbortSignal.timeout(10000),
            }).catch((e) => ({ ok: false, status: 502, _err: String(e?.message || e) }));
            if (rzpRes._err) {
                return jsonResponse(
                    {
                        success: false,
                        error: `Razorpay gateway timeout or unreachable: ${rzpRes._err}`,
                    },
                    502
                );
            }
            const rzpData = await rzpRes.json().catch(() => ({}));
            if (!rzpRes.ok || !rzpData.id) {
                return jsonResponse(
                    {
                        success: false,
                        error: rzpData?.error?.description || 'Failed to initialize Razorpay order.',
                    },
                    400
                );
            }
            await env.DB.prepare(
                'INSERT INTO payment_transactions (order_id, order_number, customer_name, customer_phone, gateway, payment_method, amount, status, gateway_order_id, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    existingOrder.id,
                    existingOrder.order_number,
                    existingOrder.customer_name || '',
                    existingOrder.customer_phone || '',
                    'razorpay',
                    'online',
                    amount,
                    'pending',
                    rzpData.id,
                    request.headers.get('cf-connecting-ip') || ''
                )
                .run();
            return jsonResponse({
                success: true,
                gateway: 'razorpay',
                gateway_order_id: rzpData.id,
                key_id: keyId,
                amount_paise: rzpData.amount || amountPaise,
                currency: rzpData.currency || 'INR',
                order_number: existingOrder.order_number,
            });
        }

        if (!(await mayIssueUpiIntent(env.DB, orderNumber))) {
            return jsonResponse({ success: false, message: 'Check the existing payment with support. Do not pay again.' }, 409);
        }
        const [upiGateRow, upiSetting] = await Promise.all([
            env.DB.prepare(
                "SELECT config_json FROM payment_gateways WHERE gateway_key IN ('direct_upi', 'upi_direct') LIMIT 1"
            )
                .first()
                .catch(() => null),
            env.DB.prepare("SELECT value FROM settings WHERE key_name = 'upi_id' LIMIT 1")
                .first()
                .catch(() => null),
        ]);
        let upiCfg = {};
        try {
            upiCfg = JSON.parse(upiGateRow?.config_json || '{}') || {};
        } catch {
            upiCfg = {};
        }
        const upiVpa = String(upiCfg.upi_vpa || upiSetting?.value || '').trim();
        if (!/^[\w.-]+@[\w.-]+$/.test(upiVpa)) {
            return jsonResponse({ success: false, message: 'UPI payee is not configured. Contact the store.' }, 503);
        }
        const payeeBrand = await getBrandIdentity(env);
        const payeeName = String(upiCfg.upi_name || payeeBrand.name).trim();
        const mcc = String(upiCfg.mcc || '5691').trim();
        const note = `Order ${orderNumber}`;
        const qs = new URLSearchParams({
            pa: upiVpa,
            pn: payeeName,
            mc: mcc,
            tr: orderNumber,
            tn: note,
            am: amount.toFixed(2),
            cu: 'INR',
        }).toString().replaceAll('+', '%20');
        const upiUri = `upi://pay?${qs}`;
        const appLinks = {
            generic: upiUri,
            gpay: `gpay://upi/pay?${qs}`,
            phonepe: `phonepe://pay?${qs}`,
            paytm: `paytmmp://pay?${qs}`,
            cred: `cred://upi/pay?${qs}`,
            bhim: `bhim://pay?${qs}`,
        };

        return jsonResponse({
            success: true,
            gateway: 'direct_upi',
            order_number: orderNumber,
            amount,
            currency: 'INR',
            upi_url: upiUri,
            verification: 'merchant_review',
            data: {
                order_number: orderNumber,
                amount,
                amount_fmt: `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                upi_vpa: upiVpa,
                payee_name: payeeName,
                upi_uri: upiUri,
                qr_data: upiUri,
                app_links: appLinks,
            },
        });
    }

    if (path === '/api/payment/verify.php') {
        const gateway = String(body.gateway || 'razorpay')
            .trim()
            .toLowerCase();
        const orderNumber = String(body.order_number || '')
            .trim()
            .toUpperCase();

        if (isDirectUpi(gateway)) {
            const result = await changeUpi(request, env, session, body, 'submit');
            if (body.review_version === 2 || !result.ok) return result;
            // The legacy JS clears the cart on any response except success:false.
            // Record the reference even for an already-open tab, while withholding payment success.
            const legacy = await result.json();
            if (legacy.verified) return jsonResponse(legacy);
            return jsonResponse({ ...legacy, success: false, accepted: true,
                message: 'UTR saved for review. Track this order in My Orders. Do not pay again.' }, 202);
        }

        const rzpOrder = String(body.razorpay_order_id || '').trim();
        const rzpPayment = String(body.razorpay_payment_id || '').trim();
        const rzpSig = String(body.razorpay_signature || '').trim();
        const rzpDb = await resolveIntegrationConfig(env, ['razorpay']);
        const rzpSecret = String(env.RAZORPAY_KEY_SECRET || rzpDb.api_secret || rzpDb.key_secret || '').trim();
        if (!rzpSecret) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Razorpay API secret not configured in Admin → Integrations → Payment or Worker secrets.',
                },
                503
            );
        }
        if (!orderNumber || !rzpOrder || !rzpPayment || !rzpSig) {
            return jsonResponse({ success: false, message: 'Incomplete Razorpay verification payload.' }, 400);
        }
        const ordRow = await env.DB.prepare(
            "SELECT id, customer_id, customer_phone, total_amount, payment_status FROM orders WHERE UPPER(order_number) = ? AND payment_method='razorpay' LIMIT 1"
        )
            .bind(orderNumber)
            .first();
        if (!ordRow) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
        if (!session.isAdmin && !ownsPayment(session, ordRow)) {
            return jsonResponse({ success: false, message: 'Forbidden: order belongs to another account.' }, 403);
        }
        const txBind = await env.DB.prepare(
            "SELECT id, amount FROM payment_transactions WHERE UPPER(order_number) = ? AND gateway = 'razorpay' AND gateway_order_id = ? ORDER BY id DESC LIMIT 1"
        )
            .bind(orderNumber, rzpOrder)
            .first();
        if (!txBind || Math.round(Number(txBind.amount) * 100) !== Math.round(Number(ordRow.total_amount) * 100)) {
            return jsonResponse(
                { success: false, message: 'Razorpay order ID or amount does not match this order.' },
                400
            );
        }
        const ok = await verifyHmacHex(`${rzpOrder}|${rzpPayment}`, rzpSecret, rzpSig);
        if (!ok) return jsonResponse({ success: false, message: 'Invalid payment signature.' }, 400);
        await env.DB.prepare(
            "UPDATE orders SET payment_status = 'paid', gateway_payment_id = ? WHERE id = ? AND payment_method='razorpay' AND payment_status='pending' AND total_amount=?"
        )
            .bind(rzpPayment, ordRow.id, ordRow.total_amount)
            .run();
        const paidOrder = await env.DB.prepare("SELECT id FROM orders WHERE id=? AND payment_method='razorpay' AND payment_status='paid' AND gateway_payment_id=?")
            .bind(ordRow.id, rzpPayment).first();
        if (!paidOrder) return jsonResponse({ success: false, verified: false, message: 'Check the payment status before proceeding.' }, 409);
        await env.DB.prepare("UPDATE payment_transactions SET status = 'captured', gateway_payment_id = ? WHERE id = ?")
            .bind(rzpPayment, txBind.id)
            .run()
            .catch(() => null);
        await env.DB.prepare(
            "UPDATE stock_reservations SET status = 'consumed', consumed_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status = 'held'"
        )
            .bind(ordRow.id)
            .run()
            .catch(() => null);
        return jsonResponse({ success: true, verified: true, order_number: orderNumber, payment_status: 'paid' });
    }

    if (path === '/api/payment/admin_save.php' || path === '/api/payment/test_webhook.php') {
        const deny = requireAdmin(session, 'manage payment gateways');
        if (deny) return deny;
        const permDeny = await requireAdminPermission(
            env,
            session,
            'integrations',
            'edit',
            'manage payment gateway settings'
        );
        if (permDeny) return permDeny;
        if (path === '/api/payment/admin_save.php' && body.gateway_key) {
            const rawKey = String(body.gateway_key).trim();
            const candidates =
                rawKey === 'direct_upi' || rawKey === 'upi_direct' ? ['direct_upi', 'upi_direct'] : [rawKey];
            let targetKey = rawKey;
            const existing = await env.DB.prepare(
                `SELECT gateway_key, config_json FROM payment_gateways WHERE gateway_key IN (${candidates.map(() => '?').join(',')}) LIMIT 1`
            )
                .bind(...candidates)
                .first();
            if (existing?.gateway_key) targetKey = existing.gateway_key;
            let prevCfg = {};
            try {
                prevCfg = JSON.parse(existing?.config_json || '{}') || {};
            } catch {
                prevCfg = {};
            }
            const cfgObj = body.config && typeof body.config === 'object' ? { ...body.config } : {};
            for (const sk of [
                'key_secret',
                'webhook_secret',
                'secret_key',
                'salt_key',
                'client_secret',
                'api_secret',
            ]) {
                if (typeof cfgObj[sk] === 'string') {
                    const vStr = cfgObj[sk].trim();
                    if ((vStr.startsWith('••••') || vStr.startsWith('****')) && prevCfg[sk]) {
                        cfgObj[sk] = prevCfg[sk];
                    }
                }
            }
            const cfgJson = JSON.stringify(cfgObj);
            const isActive = Number(body.is_active) === 1 || body.is_active === true ? 1 : 0;
            const isTest = Number(body.is_test_mode) === 1 || body.is_test_mode === true ? 1 : 0;
            const isRec = Number(body.is_recommended) === 1 || body.is_recommended === true ? 1 : 0;
            await env.DB.prepare(
                `INSERT INTO payment_gateways (gateway_key, name, description, is_active, is_test_mode, is_recommended, config_json, sort_order)
                 VALUES (?, ?, '', ?, ?, ?, ?, 1)
                 ON CONFLICT(gateway_key) DO UPDATE SET is_active = excluded.is_active, is_test_mode = excluded.is_test_mode, is_recommended = excluded.is_recommended, config_json = excluded.config_json`
            )
                .bind(targetKey, targetKey.replace(/_/g, ' ').toUpperCase(), isActive, isTest, isRec, cfgJson)
                .run();
            if ((rawKey === 'direct_upi' || rawKey === 'upi_direct') && cfgObj.upi_vpa) {
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text, category) VALUES ('upi_id', ?, ?, 'payment') ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(String(cfgObj.upi_vpa).trim(), String(cfgObj.upi_vpa).trim())
                    .run();
            }
            await logAudit(
                env,
                session.admin.email,
                'gateway_update',
                'payment_gateway',
                targetKey,
                `is_active=${Boolean(isActive)}, is_test_mode=${Boolean(isTest)}`,
                request
            );
            return jsonResponse({
                success: true,
                gateway_key: targetKey,
                config: maskGwSecrets(cfgObj),
                message: 'Gateway settings saved in D1.',
            });
        }
        const envName = String(env.ENVIRONMENT || env.APP_ENV || 'production')
            .trim()
            .toLowerCase();
        const simAllowed =
            ['local', 'development', 'dev', 'testing'].includes(envName) ||
            ['1', 'true', 'yes'].includes(String(env.ALLOW_WEBHOOK_SIMULATION || '').toLowerCase());
        if (!simAllowed) {
            return jsonResponse(
                {
                    success: false,
                    error: 'simulation_disabled_in_production',
                    message: 'Webhook simulation is disabled in production.',
                },
                403
            );
        }
        const gwName = String(body.gateway || 'direct_upi').toUpperCase();
        const testOrd = `DT-TEST-${Date.now().toString().slice(-6)}`;
        const testTxn = `TXN-${Date.now().toString().slice(-8)}`;
        const hasSecret = Boolean(env.RAZORPAY_WEBHOOK_SECRET || env.CASHFREE_WEBHOOK_SECRET);
        return jsonResponse({
            success: true,
            order_number: testOrd,
            transaction_id: testTxn,
            webhook_secret_configured: hasSecret,
            message: `Non-production webhook simulation verified for ${gwName}.`,
        });
    }

    const deny = requireAdmin(session, 'view payment ledger');
    if (deny) return deny;

    if (request.method === 'POST' && ['approve_utr','reject_utr','reject'].includes(action)) {
        const permDeny = await requireAdminPermission(env, session, 'payments', 'refund', 'verify or reject UPI payments');
        if (permDeny) return permDeny;
        return changeUpi(request, env, session, body, action === 'approve_utr' ? 'approve' : 'reject');
    }

    if (request.method === 'POST' && action === 'reconcile') {
        const permDeny = await requireAdminPermission(env, session, 'payments', 'refund', 'reconcile payments');
        if (permDeny) return permDeny;
        const direct = await env.DB.prepare(
            "SELECT id FROM payment_transactions WHERE (order_number=? OR id=?) AND lower(gateway) IN ('direct_upi','upi_direct','upi') LIMIT 1"
        ).bind(String(body.order_number || '').trim().toUpperCase(), Number(body.tx_id || body.id || 0)).first();
        if (direct) return jsonResponse({ success:false, message:'Use Pending UTR Verification to match the bank credit.' },409);
    }

    if (request.method === 'POST' && (action === 'refund' || action === 'issue_refund' || action === 'reconcile')) {
        if (action === 'refund' || action === 'issue_refund') {
            const permDeny = await requireAdminPermission(env, session, 'payments', 'refund', 'issue refunds');
            if (permDeny) return permDeny;
        }
        const txId = Number(body.tx_id || body.id || 0);
        const orderNumber = String(body.order_number || '')
            .trim()
            .toUpperCase();
        const nextStatus = action === 'reconcile' ? 'captured' : 'refunded';
        const reqAmount = Math.max(0, Number(body.amount || 0));
        const method = String(body.method || body.gateway || 'Bank Transfer').trim();
        const utrRef = String(
            body.refund_reference || body.utr_ref || `REF-${orderNumber || txId || 'TX'}-${txId || 'MANUAL'}`
        ).trim();

        if (nextStatus === 'refunded') {
            if (!orderNumber) {
                return jsonResponse({ success: false, message: 'order_number is required for refund.' }, 400);
            }
            const existingRef = await env.DB.prepare('SELECT * FROM payment_refunds WHERE refund_reference = ? LIMIT 1')
                .bind(utrRef)
                .first()
                .catch(() => null);
            if (existingRef) {
                return jsonResponse({
                    success: true,
                    idempotent: true,
                    status: 'refunded',
                    utr: utrRef,
                    order_number: orderNumber,
                    amount: Number(existingRef.amount || 0),
                    message: 'Idempotent replay returned existing refund record.',
                });
            }
            const ordInfo = await env.DB.prepare(
                'SELECT id, customer_name, customer_phone, total_amount, payment_status, COALESCE(refunded_amount, 0) AS refunded_amount FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
            )
                .bind(orderNumber)
                .first();
            if (!ordInfo) {
                return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            }
            const paySt = String(ordInfo.payment_status || 'pending').toLowerCase();
            if (!['paid', 'partially_refunded', 'refunded'].includes(paySt)) {
                return jsonResponse(
                    {
                        success: false,
                        conflict: true,
                        message: 'Cannot refund an order that has not been paid/captured.',
                    },
                    409
                );
            }
            const capPaise = Math.round(Number(ordInfo.total_amount || 0) * 100);
            const alreadyPaise = Math.round(Number(ordInfo.refunded_amount || 0) * 100);
            const remainingPaise = Math.max(0, capPaise - alreadyPaise);
            const refundAmt = reqAmount > 0 ? reqAmount : Math.round(remainingPaise) / 100;
            const refPaise = Math.round(refundAmt * 100);
            if (refPaise <= 0) {
                return jsonResponse({ success: false, message: 'Refund amount must be positive.' }, 400);
            }
            if (refPaise > remainingPaise) {
                return jsonResponse(
                    {
                        success: false,
                        conflict: true,
                        message: `Refund amount (₹${refundAmt.toFixed(2)}) exceeds remaining refundable cap (₹${(remainingPaise / 100).toFixed(2)}).`,
                    },
                    409
                );
            }
            const newRefunded = Math.round(alreadyPaise + refPaise) / 100;
            const newPayStatus = alreadyPaise + refPaise >= capPaise ? 'refunded' : 'partially_refunded';
            let effectiveRef = utrRef;
            let gatewayDispatched = false;
            let effectiveGw = method.toLowerCase();
            // Live Razorpay refund dispatch when configured and backed by a real captured pay_* ID
            if (body.dispatch_gateway !== false) {
                const rzpTx = await env.DB.prepare(
                    "SELECT gateway, gateway_payment_id FROM payment_transactions WHERE UPPER(order_number) = ? AND LOWER(gateway) = 'razorpay' AND status IN ('captured','paid','partially_refunded') AND gateway_payment_id LIKE 'pay_%' ORDER BY id DESC LIMIT 1"
                )
                    .bind(orderNumber)
                    .first()
                    .catch(() => null);
                if (rzpTx && rzpTx.gateway_payment_id && !String(rzpTx.gateway_payment_id).includes('fixture')) {
                    const rzpDb = await resolveIntegrationConfig(env, ['razorpay']);
                    const keyId = String(env.RAZORPAY_KEY_ID || rzpDb.key_id || '').trim();
                    const keySecret = String(env.RAZORPAY_KEY_SECRET || rzpDb.key_secret || rzpDb.api_secret || '').trim();
                    if (keyId && keySecret) {
                        const rResp = await fetch(
                            `https://api.razorpay.com/v1/payments/${encodeURIComponent(String(rzpTx.gateway_payment_id))}/refund`,
                            {
                                method: 'POST',
                                headers: {
                                    Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
                                    'Content-Type': 'application/json',
                                    Accept: 'application/json',
                                },
                                body: JSON.stringify({
                                    amount: refPaise,
                                    notes: {
                                        order_number: orderNumber,
                                        reason: String(body.reason || 'Admin refund').slice(0, 180),
                                    },
                                }),
                                signal: AbortSignal.timeout(10000),
                            }
                        ).catch((e) => ({ ok: false, status: 502, _err: String(e?.message || e) }));
                        if (!rResp.ok) {
                            const rErr = rResp._err
                                ? rResp._err
                                : String((await rResp.json().catch(() => ({})))?.error?.description || `HTTP ${rResp.status}`);
                            return jsonResponse(
                                {
                                    success: false,
                                    gateway_dispatched: false,
                                    message: `Razorpay refund failed: ${rErr}`,
                                },
                                502
                            );
                        }
                        const rJson = await rResp.json().catch(() => ({}));
                        effectiveRef = String(rJson?.id || utrRef);
                        effectiveGw = 'razorpay';
                        gatewayDispatched = true;
                    }
                }
                // Live Cashfree refund dispatch when Razorpay did not handle it and backed by a captured Cashfree order
                if (!gatewayDispatched) {
                    const cfTx = await env.DB.prepare(
                        "SELECT gateway, gateway_order_id, gateway_payment_id FROM payment_transactions WHERE UPPER(order_number) = ? AND LOWER(gateway) = 'cashfree' AND status IN ('captured','paid','partially_refunded') ORDER BY id DESC LIMIT 1"
                    )
                        .bind(orderNumber)
                        .first()
                        .catch(() => null);
                    if (cfTx && !String(cfTx.gateway_order_id || cfTx.gateway_payment_id || '').includes('fixture')) {
                        const cfDb = await resolveIntegrationConfig(env, ['cashfree']);
                        const cfAppId = String(env.CASHFREE_APP_ID || cfDb.app_id || cfDb.api_key || '').trim();
                        const cfSecret = String(
                            env.CASHFREE_SECRET_KEY || cfDb.secret_key || cfDb.api_secret || ''
                        ).trim();
                        if (cfAppId && cfSecret) {
                            const cfMode =
                                String(cfDb.mode || env.CASHFREE_ENV || 'live')
                                    .trim()
                                    .toLowerCase() === 'sandbox'
                                    ? 'sandbox'
                                    : 'live';
                            const cfBase =
                                cfMode === 'sandbox' ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg';
                            const cfOrdId = String(cfTx.gateway_order_id || orderNumber);
                            const cfResp = await fetch(
                                `${cfBase}/orders/${encodeURIComponent(cfOrdId)}/refunds`,
                                {
                                    method: 'POST',
                                    headers: {
                                        'x-client-id': cfAppId,
                                        'x-client-secret': cfSecret,
                                        'x-api-version': '2023-08-01',
                                        'Content-Type': 'application/json',
                                        Accept: 'application/json',
                                    },
                                    body: JSON.stringify({
                                        refund_amount: Number(refundAmt.toFixed(2)),
                                        refund_id: utrRef.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || `rf_${Date.now()}`,
                                        refund_note: String(body.reason || 'Admin refund').slice(0, 180),
                                    }),
                                    signal: AbortSignal.timeout(10000),
                                }
                            ).catch((e) => ({ ok: false, status: 502, _err: String(e?.message || e) }));
                            if (!cfResp.ok) {
                                const cfErr = cfResp._err
                                    ? cfResp._err
                                    : String((await cfResp.json().catch(() => ({})))?.message || `HTTP ${cfResp.status}`);
                                return jsonResponse(
                                    {
                                        success: false,
                                        gateway_dispatched: false,
                                        message: `Cashfree refund failed: ${cfErr}`,
                                    },
                                    502
                                );
                            }
                            const cfJson = await cfResp.json().catch(() => ({}));
                            effectiveRef = String(cfJson?.cf_refund_id || cfJson?.refund_id || utrRef);
                            effectiveGw = 'cashfree';
                            gatewayDispatched = true;
                        }
                    }
                }
            }
            await env.DB.prepare(
                'INSERT INTO payment_refunds (order_id, order_number, refund_reference, gateway, amount, amount_paise, status, reason, initiated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    ordInfo.id,
                    orderNumber,
                    effectiveRef,
                    effectiveGw,
                    refundAmt,
                    refPaise,
                    'completed',
                    String(body.reason || 'Admin refund'),
                    session.admin.email
                )
                .run();
            await env.DB.prepare('UPDATE orders SET refunded_amount = ?, payment_status = ? WHERE id = ?')
                .bind(newRefunded, newPayStatus, ordInfo.id)
                .run();
            await env.DB.prepare(
                "UPDATE payment_transactions SET status = ? WHERE UPPER(order_number) = ? AND status IN ('captured', 'paid')"
            )
                .bind(newPayStatus === 'refunded' ? 'refunded' : 'partially_refunded', orderNumber)
                .run()
                .catch(() => null);
            await logAudit(
                env,
                session.admin.email,
                `payment_${action}`,
                'payment',
                orderNumber,
                `Refunded ₹${refundAmt.toFixed(2)} (${effectiveRef}${gatewayDispatched ? ' · Razorpay API' : ' · Manual ledger'})`,
                request
            );
            return jsonResponse({
                success: true,
                status: newPayStatus,
                payment_status: newPayStatus,
                refunded_amount: newRefunded,
                remaining_refundable: Math.round(Math.max(0, capPaise - (alreadyPaise + refPaise))) / 100,
                utr: effectiveRef,
                gateway_dispatched: gatewayDispatched,
                order_number: orderNumber,
                message: gatewayDispatched
                    ? `${effectiveGw.toUpperCase()} refund ₹${refundAmt.toFixed(2)} issued (${effectiveRef}).`
                    : `Refund ₹${refundAmt.toFixed(2)} recorded (${newPayStatus}).`,
            });
        }

        const gwFilter = String(body.gateway || '').trim().toLowerCase();
        if (txId > 0) {
            await env.DB.prepare('UPDATE payment_transactions SET status = ? WHERE id = ?')
                .bind(nextStatus, txId)
                .run();
        } else if (orderNumber) {
            if (gwFilter) {
                await env.DB.prepare(
                    "UPDATE payment_transactions SET status = 'captured' WHERE UPPER(order_number) = ? AND LOWER(gateway) = ? AND status IN ('pending', 'authorized', 'awaiting_verification')"
                )
                    .bind(orderNumber, gwFilter)
                    .run();
            } else {
                await env.DB.prepare(
                    "UPDATE payment_transactions SET status = 'captured' WHERE UPPER(order_number) = ? AND status IN ('pending', 'authorized', 'awaiting_verification')"
                )
                    .bind(orderNumber)
                    .run();
            }
        }
        if (orderNumber) {
            await env.DB.prepare(
                "UPDATE orders SET payment_status = 'paid' WHERE UPPER(order_number) = ? AND LOWER(COALESCE(payment_status, 'pending')) IN ('pending', 'authorized', 'awaiting_verification')"
            )
                .bind(orderNumber)
                .run();
        }
        await logAudit(
            env,
            session.admin.email,
            `payment_${action}`,
            'payment',
            orderNumber || txId,
            `Marked ${nextStatus} (${utrRef})`,
            request
        );
        return jsonResponse({
            success: true,
            status: nextStatus,
            utr: utrRef,
            order_number: orderNumber,
            message: `Transaction updated to ${nextStatus}.`,
        });
    }

    if (request.method === 'POST' && (action === 'toggle_gateway' || action === 'save_gateway')) {
        const permDeny = await requireAdminPermission(
            env,
            session,
            'integrations',
            'edit',
            'update payment gateway settings'
        );
        if (permDeny) return permDeny;
        const gKey = String(body.gateway_key || body.gateway || '').trim();
        if (!gKey) return jsonResponse({ success: false, message: 'gateway_key required.' }, 400);
        const dbKey = gKey === 'direct_upi' ? 'upi_direct' : gKey;
        const isActive = body.is_active !== undefined ? (Number(body.is_active) ? 1 : 0) : 1;
        const isTest = body.is_test_mode !== undefined ? (Number(body.is_test_mode) ? 1 : 0) : 0;
        let nextCfgJson = null;
        if (body.config && typeof body.config === 'object') {
            const existingGw = await env.DB.prepare('SELECT config_json FROM payment_gateways WHERE gateway_key = ? LIMIT 1')
                .bind(dbKey)
                .first()
                .catch(() => null);
            let prevCfg = {};
            try {
                prevCfg = JSON.parse(existingGw?.config_json || '{}') || {};
            } catch {
                prevCfg = {};
            }
            const merged = { ...prevCfg, ...body.config };
            for (const sk of ['key_secret', 'webhook_secret', 'secret_key', 'salt_key', 'client_secret', 'api_secret']) {
                if (typeof merged[sk] === 'string') {
                    const vStr = merged[sk].trim();
                    if ((vStr.startsWith('••••') || vStr.startsWith('****')) && prevCfg[sk]) {
                        merged[sk] = prevCfg[sk];
                    }
                }
            }
            nextCfgJson = JSON.stringify(merged);
        }
        await env.DB.prepare(
            'UPDATE payment_gateways SET is_active = ?, is_test_mode = ?, config_json = COALESCE(?, config_json) WHERE gateway_key = ?'
        )
            .bind(isActive, isTest, nextCfgJson, dbKey)
            .run();
        await logAudit(
            env,
            session.admin?.email || 'admin',
            `gateway_${action}`,
            'payment_gateway',
            dbKey,
            `is_active=${isActive}, is_test_mode=${isTest}`,
            request
        );
        return jsonResponse({
            success: true,
            gateway_key: gKey,
            is_active: isActive,
            message: 'Gateway configuration updated in D1.',
        });
    }

    if (request.method === 'GET' && action === 'webhook_logs') {
        const wlRes = await env.DB.prepare(
            'SELECT id, provider, event_type, event_id, status_code, verified, payload_json, created_at FROM webhook_logs ORDER BY id DESC LIMIT 200'
        )
            .all()
            .catch(() => ({ results: [] }));
        return jsonResponse({
            success: true,
            logs: wlRes.results || [],
            count: (wlRes.results || []).length,
        });
    }

    if (request.method === 'GET' && action === 'wallet_requests') {
        const wStatus = String(url.searchParams.get('status') || 'all').trim().toLowerCase();
        const selectCols = `wt.*, c.name AS customer_name, c.phone AS customer_phone, c.type AS customer_type, c.email AS customer_email,
            c.bank_account_holder, c.bank_name, c.bank_account_number, c.bank_ifsc, c.bank_branch, c.bank_upi_id, c.bank_account_type, c.bank_kyc_status, c.bank_kyc_verified_at,
            w.balance AS wallet_balance, w.pending_payout`;
        const sql =
            wStatus && wStatus !== 'all'
                ? `SELECT ${selectCols} FROM wallet_transactions wt LEFT JOIN customers c ON c.id = wt.customer_id LEFT JOIN wallets w ON w.customer_id = wt.customer_id WHERE LOWER(wt.status) = ? ORDER BY wt.id DESC LIMIT 200`
                : `SELECT ${selectCols} FROM wallet_transactions wt LEFT JOIN customers c ON c.id = wt.customer_id LEFT JOIN wallets w ON w.customer_id = wt.customer_id ORDER BY wt.id DESC LIMIT 200`;
        const wRes = (
            wStatus && wStatus !== 'all'
                ? await env.DB.prepare(sql).bind(wStatus).all()
                : await env.DB.prepare(sql).all()
        ).catch(() => ({ results: [] }));
        const rows = (wRes.results || []).map((r) => {
            const rawAcct = String(r.bank_account_number || '').replace(/\D+/g, '');
            const last4 = rawAcct.length >= 4 ? rawAcct.slice(-4) : '';
            const masked = rawAcct.length >= 4 ? `${'•'.repeat(Math.max(4, rawAcct.length - 4))}${last4}` : '';
            const { bank_account_number: _omitAcct, ...rest } = r;
            return {
                ...rest,
                bank_account_masked: masked,
                bank_account_last4: last4,
                wallet_withdrawable: Math.max(0, Math.round((Number(r.wallet_balance || 0) - Number(r.pending_payout || 0)) * 100) / 100),
            };
        });
        return jsonResponse({
            success: true,
            requests: rows,
            count: rows.length,
            pending_count: rows.filter((r) => String(r.status || '').toLowerCase() === 'pending').length,
        });
    }

    if (request.method === 'POST' && (action === 'wallet_approve' || action === 'wallet_reject')) {
        const permDeny = await requireAdminPermission(
            env,
            session,
            'payments',
            'refund',
            'approve or reject wallet payouts'
        );
        if (permDeny) return permDeny;
        const txId = Number(body.id || body.transaction_id || 0);
        const note = String(body.reference_note || body.utr || body.reason || body.note || '').trim().slice(0, 200);
        if (txId <= 0) return jsonResponse({ success: false, message: 'Valid wallet transaction ID required.' }, 400);
        const txRow = await env.DB.prepare('SELECT * FROM wallet_transactions WHERE id = ? LIMIT 1')
            .bind(txId)
            .first()
            .catch(() => null);
        if (!txRow) return jsonResponse({ success: false, message: 'Wallet transaction not found.' }, 404);
        if (String(txRow.status || '').toLowerCase() !== 'pending') {
            return jsonResponse(
                { success: false, conflict: true, message: `Wallet request is already ${txRow.status}.` },
                409
            );
        }
        const cid = Number(txRow.customer_id || 0);
        const amt = Math.round(Number(txRow.amount || 0) * 100) / 100;
        if (!Number.isFinite(amt) || amt <= 0) {
            return jsonResponse({ success: false, message: 'Invalid wallet transaction amount.' }, 400);
        }
        const txKind = String(txRow.transaction_type || txRow.type || '').toLowerCase();
        const isPayout = txKind === 'payout' || txKind === 'withdraw';
        const isCredit = txKind === 'credit' || txKind === 'topup';
        if (!isPayout && !isCredit) {
            return jsonResponse({ success: false, message: `Unsupported wallet transaction type '${txKind}' for manual approval.` }, 400);
        }

        await env.DB.prepare(
            'INSERT OR IGNORE INTO wallets (customer_id, balance, pending_payout, lifetime_earned) VALUES (?, 0, 0, 0)'
        )
            .bind(cid)
            .run();

        let nextStatus = action === 'wallet_reject' ? 'rejected' : 'completed';
        if (typeof env.DB.batch === 'function') {
            const stmts = [
                env.DB.prepare("UPDATE wallet_transactions SET status = 'processing' WHERE id = ? AND LOWER(status) = 'pending'").bind(txId),
            ];
            if (action === 'wallet_reject') {
                if (isPayout) {
                    stmts.push(
                        env.DB.prepare(
                            'UPDATE wallets SET pending_payout = MAX(0, ROUND(pending_payout - ?, 2)), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND changes() = 1'
                        ).bind(amt, cid)
                    );
                }
                stmts.push(
                    env.DB.prepare(
                        "UPDATE wallet_transactions SET status = 'rejected', balance_after = COALESCE((SELECT MAX(0, ROUND(balance - pending_payout, 2)) FROM wallets WHERE customer_id = ?), 0), reference_note = COALESCE(NULLIF(?, ''), reference_note) WHERE id = ? AND status = 'processing'"
                    ).bind(cid, note, txId)
                );
            } else if (isPayout) {
                stmts.push(
                    env.DB.prepare(
                        'UPDATE wallets SET balance = ROUND(balance - ?, 2), pending_payout = MAX(0, ROUND(pending_payout - ?, 2)), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND balance >= ? AND changes() = 1'
                    ).bind(amt, amt, cid, amt)
                );
                stmts.push(
                    env.DB.prepare(
                        "UPDATE wallet_transactions SET status = CASE WHEN changes() = 1 THEN 'completed' ELSE 'pending' END, balance_after = COALESCE((SELECT MAX(0, ROUND(balance - pending_payout, 2)) FROM wallets WHERE customer_id = ?), 0), reference_note = CASE WHEN changes() = 1 THEN COALESCE(NULLIF(?, ''), reference_note) ELSE reference_note END WHERE id = ? AND status = 'processing'"
                    ).bind(cid, note, txId)
                );
            } else {
                stmts.push(
                    env.DB.prepare(
                        'UPDATE wallets SET balance = ROUND(balance + ?, 2), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND changes() = 1'
                    ).bind(amt, cid)
                );
                stmts.push(
                    env.DB.prepare(
                        "UPDATE wallet_transactions SET status = 'completed', balance_after = COALESCE((SELECT MAX(0, ROUND(balance - pending_payout, 2)) FROM wallets WHERE customer_id = ?), 0), reference_note = COALESCE(NULLIF(?, ''), reference_note) WHERE id = ? AND status = 'processing'"
                    ).bind(cid, note, txId)
                );
            }
            const batchOut = await env.DB.batch(stmts);
            if (Number(batchOut?.[0]?.meta?.changes || 0) !== 1) {
                return jsonResponse({ success: false, conflict: true, message: 'Wallet request already being processed.' }, 409);
            }
            if (action === 'wallet_approve' && isPayout && Number(batchOut?.[1]?.meta?.changes || 0) !== 1) {
                return jsonResponse({ success: false, conflict: true, message: 'Insufficient wallet balance to settle payout.' }, 409);
            }
        } else {
            const claim = await env.DB.prepare(
                "UPDATE wallet_transactions SET status = 'processing' WHERE id = ? AND LOWER(status) = 'pending'"
            )
                .bind(txId)
                .run();
            if (Number(claim.meta?.changes || 0) !== 1) {
                return jsonResponse({ success: false, conflict: true, message: 'Wallet request already being processed.' }, 409);
            }
            if (action === 'wallet_reject') {
                if (isPayout) {
                    await env.DB.prepare(
                        'UPDATE wallets SET pending_payout = MAX(0, ROUND(pending_payout - ?, 2)), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                    )
                        .bind(amt, cid)
                        .run();
                }
            } else if (isPayout) {
                const dec = await env.DB.prepare(
                    'UPDATE wallets SET balance = ROUND(balance - ?, 2), pending_payout = MAX(0, ROUND(pending_payout - ?, 2)), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ? AND balance >= ?'
                )
                    .bind(amt, amt, cid, amt)
                    .run();
                if (Number(dec.meta?.changes || 0) !== 1) {
                    await env.DB.prepare("UPDATE wallet_transactions SET status = 'pending' WHERE id = ?").bind(txId).run();
                    return jsonResponse({ success: false, conflict: true, message: 'Insufficient wallet balance to settle payout.' }, 409);
                }
            } else {
                await env.DB.prepare(
                    'UPDATE wallets SET balance = ROUND(balance + ?, 2), updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                )
                    .bind(amt, cid)
                    .run();
            }
            const wTmp = await env.DB.prepare('SELECT balance, pending_payout FROM wallets WHERE customer_id = ? LIMIT 1').bind(cid).first();
            const availTmp = Math.max(0, Math.round((Number(wTmp?.balance || 0) - Number(wTmp?.pending_payout || 0)) * 100) / 100);
            await env.DB.prepare(
                'UPDATE wallet_transactions SET status = ?, balance_after = ?, reference_note = COALESCE(NULLIF(?, \'\'), reference_note) WHERE id = ?'
            )
                .bind(nextStatus, availTmp, note, txId)
                .run();
        }

        const wAfter = await env.DB.prepare('SELECT balance, pending_payout FROM wallets WHERE customer_id = ? LIMIT 1')
            .bind(cid)
            .first();
        const balAfter = Number(wAfter?.balance || 0);
        const pendAfter = Number(wAfter?.pending_payout || 0);
        await logAudit(
            env,
            session.admin.email,
            action,
            'wallet',
            txId,
            `${action === 'wallet_approve' ? 'Approved' : 'Rejected'} ${txKind} ₹${amt.toFixed(2)} for customer #${cid}${note ? ` (${note})` : ''}`,
            request
        );

        // Partner notifications (in-app bell, registered-profile email, signed outbound webhook)
        const ownerRecip = await resolveRegisteredNotificationRecipient(env, {
            customerId: cid,
            category: 'transactional',
        }).catch(() => null);
        const refLabel = String(txRow.reference || `TX-${txId}`);
        const isApprove = action === 'wallet_approve';
        const notifTitle = isApprove
            ? `${isPayout ? 'Payout Approved' : 'Wallet Credited'} ₹${amt.toLocaleString('en-IN')}`
            : `${isPayout ? 'Payout Rejected' : 'Top-Up Rejected'} ₹${amt.toLocaleString('en-IN')}`;
        const notifMsg = isApprove
            ? `Ref #${refLabel} settled${note ? ` · ${note}` : ''}.`
            : `Ref #${refLabel} rejected & funds released${note ? ` · ${note}` : ''}.`;
        await pushNotification(env, {
            customer_id: cid,
            type: 'wallet',
            title: notifTitle,
            message: notifMsg,
            link: '/reseller.php',
        }).catch(() => null);
        if (ownerRecip?.email) {
            await sendTransactionalEmail(env, {
                to: ownerRecip.email,
                subject: `${notifTitle} — ${refLabel}`,
                html: `<p>Namaste ${String(ownerRecip.name || 'Partner').replace(/</g, '&lt;')},</p><p>${notifMsg.replace(/</g, '&lt;')}</p>`,
                eventType: isApprove ? 'wallet_payout_approved' : 'wallet_payout_rejected',
                customerId: cid,
                recipientSource: ownerRecip.recipient_source,
            }).catch(() => null);
        }
        const whUrl = String(env.WALLET_WEBHOOK_URL || '').trim();
        const whSec = String(env.WALLET_WEBHOOK_SECRET || env.NOTIFICATION_WEBHOOK_SECRET || '').trim();
        if (whUrl && /^https:\/\//i.test(whUrl) && whSec) {
            try {
                const whPayload = JSON.stringify({
                    event: isApprove ? 'wallet.payout_approved' : 'wallet.payout_rejected',
                    reference: refLabel,
                    tx_id: txId,
                    customer_id: cid,
                    amount: amt,
                    status: nextStatus,
                    note,
                    timestamp: new Date().toISOString(),
                });
                const enc = new TextEncoder();
                const key = await crypto.subtle.importKey('raw', enc.encode(whSec), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
                const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(whPayload));
                const sigHex = Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
                await fetch(whUrl, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', 'x-dt-signature': sigHex },
                    body: whPayload,
                    signal: AbortSignal.timeout(6000),
                }).catch(() => null);
            } catch {
                // Non-blocking outbound webhook
            }
        }

        return jsonResponse({
            success: true,
            id: txId,
            status: nextStatus,
            balance: balAfter,
            pending_payout: pendAfter,
            message: isApprove
                ? `Wallet ${txKind} ₹${amt.toFixed(2)} approved and settled.`
                : `Wallet ${txKind} request rejected.`,
        });
    }

    if (request.method === 'GET' && action === 'refunds') {
        const refRes = await env.DB.prepare(
            'SELECT id, order_id, order_number, refund_reference, gateway, amount, amount_paise, status, reason, initiated_by, created_at FROM payment_refunds ORDER BY id DESC LIMIT 200'
        )
            .all()
            .catch(() => ({ results: [] }));
        const refunds = refRes.results || [];
        const totalRefunded =
            Math.round(refunds.reduce((s, r) => s + Number(r.amount || 0), 0) * 100) / 100;
        return jsonResponse({
            success: true,
            refunds,
            count: refunds.length,
            total_refunded: totalRefunded,
        });
    }

    const qStatus = String(url.searchParams.get('status') || 'all')
        .trim()
        .toLowerCase();
    const qGateway = String(url.searchParams.get('gateway') || 'all')
        .trim()
        .toLowerCase();
    const qSearch = String(url.searchParams.get('search') || '')
        .trim()
        .toLowerCase();
    const [txRes, ordPayRes] = await Promise.all([
        env.DB.prepare('SELECT * FROM payment_transactions ORDER BY id DESC LIMIT 200').all(),
        env.DB.prepare(
            'SELECT id, order_number, customer_name, customer_phone, payment_method, payment_status, fulfillment_status, total_amount, utr_reference, created_at FROM orders ORDER BY id DESC LIMIT 200'
        ).all(),
    ]);
    let txList = txRes.results || [];
    if (qStatus && qStatus !== 'all') {
        txList = txList.filter((t) => String(t.status || '').toLowerCase() === qStatus);
    }
    if (qGateway && qGateway !== 'all') {
        txList = txList.filter((t) => `${t.gateway || ''} ${t.payment_method || ''}`.toLowerCase().includes(qGateway));
    }
    if (qSearch) {
        txList = txList.filter((t) =>
            `${t.order_number || ''} ${t.customer_name || ''} ${t.utr_reference || ''} ${t.gateway || ''}`
                .toLowerCase()
                .includes(qSearch)
        );
    }
    return jsonResponse({
        success: true,
        transactions: txList,
        orders: ordPayRes.results || [],
    });
}
}
