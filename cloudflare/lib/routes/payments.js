/**
 * DT Brand's API Domain Module: Payments, Razorpay/UPI & Inbound Webhooks
 * Owns: /api/payments/*.php, /api/payment/*.php, /api/webhooks/*.php
 */

import {
    getBrandIdentity,
    jsonResponse,
    logAudit,
    readRequestBody,
    verifyHmacBase64,
    verifyHmacHex,
    verifyToken,
} from '../utils.js';
import { resolveIntegrationConfig } from '../storage.js';
import {
    handleWhatsAppWebhookEvents,
    resolveWhatsAppCloudConfig,
} from '../phase2-handlers.js';

export async function handlePaymentRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    return handlePaymentsAndWebhooks(request, url, env, session, path);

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
            const matched = Boolean(mode === 'subscribe' && expectedToken && token === expectedToken);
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
                'SELECT id FROM webhook_logs WHERE provider = ? AND event_type = ? AND verified = 1 AND payload_json = ? LIMIT 1'
            )
                .bind(provider, eventType, rawText.slice(0, 4000))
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
                    'SELECT id, total_amount FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
                )
                    .bind(orderRef)
                    .first();
                if (ord && (paidRupees <= 0 || Math.abs(paidRupees - Number(ord.total_amount || 0)) <= 1.0)) {
                    await env.DB.prepare(
                        "UPDATE orders SET payment_status = 'paid', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id) WHERE id = ? AND LOWER(COALESCE(payment_status, 'pending')) NOT IN ('paid', 'refunded')"
                    )
                        .bind(String(payEntity.id || ''), ord.id)
                        .run();
                }
            }
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 200, 1, ?)'
            )
                .bind(provider, eventType, rawText.slice(0, 4000))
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
            const replayRow = await env.DB.prepare(
                'SELECT id FROM webhook_logs WHERE provider = ? AND event_type = ? AND verified = 1 AND payload_json = ? LIMIT 1'
            )
                .bind(provider, eventType, rawText.slice(0, 4000))
                .first()
                .catch(() => null);
            if (replayRow) {
                return jsonResponse({ success: true, verified: true, note: 'REPLAY_IGNORED', provider });
            }
            const cfOrderId = String(body?.data?.order?.order_id || '').trim();
            const cfPaymentId = String(body?.data?.payment?.cf_payment_id || '').trim();
            const cfPayStatus = String(body?.data?.payment?.payment_status || eventType || '').toUpperCase();
            if (cfOrderId && ['SUCCESS', 'PAYMENT_SUCCESS_WEBHOOK', 'ORDER_PAID'].includes(cfPayStatus)) {
                const orderRef = cfOrderId.replace(/_\d{10,}$/, '').toUpperCase();
                await env.DB.prepare(
                    "UPDATE orders SET payment_status = 'paid', gateway_payment_id = COALESCE(NULLIF(?, ''), gateway_payment_id) WHERE UPPER(order_number) = ? AND LOWER(COALESCE(payment_status, 'pending')) NOT IN ('paid', 'refunded')"
                )
                    .bind(cfPaymentId, orderRef)
                    .run();
            }
            await env.DB.prepare(
                'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 200, 1, ?)'
            )
                .bind(provider, eventType, rawText.slice(0, 4000))
                .run();
            return jsonResponse({ success: true, verified: true, provider, event: eventType });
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
        if (['delhivery', 'bluedart', 'tci'].includes(provider)) {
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
            const tokenHdr =
                request.headers.get('x-webhook-token') ||
                (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
            if (!tokenHdr || tokenHdr !== logSecret) {
                return jsonResponse({ success: false, verified: false, error: 'invalid_webhook_token' }, 401);
            }
        }

        const awb = String(body.awb || body.awb_number || body.waybill || '').trim();
        const shipStatus = String(body.status || body.current_status || '').trim();
        if (awb && shipStatus) {
            await env.DB.prepare('UPDATE shipments SET status = ? WHERE awb_number = ?').bind(shipStatus, awb).run();
        }
        let waStats = {};
        if (provider === 'whatsapp') {
            if (ctx && typeof ctx.waitUntil === 'function') {
                // Return 200 OK in <80ms so Meta NEVER retries while carousel/AI replies are sending!
                const bgTask = (async () => {
                    await handleWhatsAppWebhookEvents(env, body).catch(() => null);
                    await env.DB.prepare(
                        'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, 200, 1, ?)'
                    )
                        .bind(provider, eventType, rawText.slice(0, 4000))
                        .run()
                        .catch(() => null);
                })();
                ctx.waitUntil(bgTask);
                return jsonResponse({ success: true, provider, received: true, queued_async: true });
            }
            waStats = await handleWhatsAppWebhookEvents(env, body).catch(() => ({}));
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

    if (path === '/api/payments/upi_status.php') {
        const orderNumber = (url.searchParams.get('order_number') || '').trim().toUpperCase();
        if (!orderNumber) return jsonResponse({ success: false, message: 'order_number is required.' }, 400);
        const ord = await env.DB.prepare(
            'SELECT id, order_number, customer_id, customer_phone, payment_status, payment_gateway, gateway_payment_id, fulfillment_status, total_amount, utr_reference, updated_at FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
        )
            .bind(orderNumber)
            .first();
        if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);

        let isAuthorizedDetail = Boolean(session.isAdmin);
        if (!isAuthorizedDetail && session.user?.id && Number(ord.customer_id) === Number(session.user.id)) {
            isAuthorizedDetail = true;
        }
        const reqPhoneDigits = String(url.searchParams.get('phone') || '').replace(/\D+/g, '');
        const ordPhoneDigits = String(ord.customer_phone || '').replace(/\D+/g, '');
        if (
            !isAuthorizedDetail &&
            reqPhoneDigits.length >= 10 &&
            ordPhoneDigits.length >= 10 &&
            reqPhoneDigits.slice(-10) === ordPhoneDigits.slice(-10)
        ) {
            isAuthorizedDetail = true;
        }

        const resp = {
            success: true,
            order_number: ord.order_number,
            payment_status: String(ord.payment_status || 'pending').toLowerCase(),
            fulfillment_status: ord.fulfillment_status || 'unfulfilled',
            gateway: ord.payment_gateway || 'direct_upi',
            updated_at: ord.updated_at || '',
        };
        if (isAuthorizedDetail) {
            resp.amount = Number(ord.total_amount || 0);
            resp.utr_reference = ord.utr_reference || '';
            resp.reference = ord.gateway_payment_id || ord.utr_reference || '';
        }
        return jsonResponse(resp);
    }

    if (path === '/api/payments/upi_verify.php') {
        const deny = requireAdmin(session, 'verify UPI payment');
        if (deny) return deny;
        const orderNumber = String(body.order_number || '')
            .trim()
            .toUpperCase();
        const utr = String(body.utr_reference || body.utr || '').trim();
        if (!orderNumber || !/^\d{12}$/.test(utr)) {
            return jsonResponse(
                { success: false, message: 'Valid order_number and 12-digit numeric UTR required.' },
                400
            );
        }
        const ord = await env.DB.prepare(
            'SELECT id, total_amount, payment_status FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
        )
            .bind(orderNumber)
            .first();
        if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
        if (String(ord.payment_status || '').toLowerCase() === 'paid') {
            return jsonResponse({ success: true, already_paid: true, message: 'Order already marked as paid.' });
        }
        const dupUtr = await env.DB.prepare(
            "SELECT id FROM payment_transactions WHERE utr_reference = ? AND UPPER(order_number) != ? AND status IN ('captured', 'paid') LIMIT 1"
        )
            .bind(utr, orderNumber)
            .first();
        if (dupUtr) {
            return jsonResponse({ success: false, message: 'UTR already verified for another order.' }, 409);
        }
        await env.DB.prepare(
            "UPDATE orders SET utr_reference = ?, payment_status = 'paid', payment_gateway = 'direct_upi', gateway_payment_id = ? WHERE id = ? AND LOWER(COALESCE(payment_status, 'pending')) NOT IN ('paid', 'refunded')"
        )
            .bind(utr, utr, ord.id)
            .run();
        await env.DB.prepare(
            'INSERT INTO payment_transactions (order_id, order_number, gateway, payment_method, amount, status, utr_reference, gateway_payment_id, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                ord.id,
                orderNumber,
                'direct_upi',
                'upi',
                ord.total_amount,
                'captured',
                utr,
                utr,
                request.headers.get('cf-connecting-ip') || ''
            )
            .run();
        return jsonResponse({
            success: true,
            order_number: orderNumber,
            utr_reference: utr,
            status: 'paid',
            message: 'UPI UTR verified and order marked paid.',
        });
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
        const dbGwKey = gateway === 'direct_upi' ? 'upi_direct' : gateway;
        if (['razorpay', 'upi_direct', 'cod', 'whatsapp'].includes(dbGwKey)) {
            const gwActiveRow = await env.DB.prepare(
                'SELECT is_active FROM payment_gateways WHERE gateway_key IN (?, ?) ORDER BY is_active DESC LIMIT 1'
            )
                .bind(dbGwKey, gateway)
                .first()
                .catch(() => null);
            if (gwActiveRow && Number(gwActiveRow.is_active || 0) !== 1) {
                return jsonResponse(
                    { success: false, message: 'Selected payment method is currently disabled. Please choose an active option.' },
                    403
                );
            }
        }
        const orderNumber = String(body.order_number || '').trim();
        if (!orderNumber) {
            return jsonResponse({ success: false, message: 'order_number is required.' }, 400);
        }
        const existingOrder = await env.DB.prepare(
            'SELECT id, order_number, customer_id, total_amount, payment_status, customer_name, customer_phone FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
        )
            .bind(orderNumber)
            .first()
            .catch(() => null);
        if (!existingOrder) {
            return jsonResponse({ success: false, message: 'Order not found.' }, 404);
        }
        if (String(existingOrder.payment_status || '').toLowerCase() === 'paid') {
            return jsonResponse({ success: false, message: 'Order is already paid.' }, 409);
        }
        const ordCustId = Number(existingOrder.customer_id || 0);
        if (ordCustId > 0 && !session.isAdmin && Number(session.user?.id || 0) !== ordCustId) {
            return jsonResponse({ success: false, message: 'Forbidden: You do not own this order.' }, 403);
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
            });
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
        const upiVpa = String(upiCfg.upi_vpa || upiSetting?.value || '917046363528@okaxis').trim();
        const payeeBrand = await getBrandIdentity(env);
        const payeeName = String(upiCfg.upi_name || payeeBrand.name).trim();
        const mcc = String(upiCfg.mcc || '5691').trim();
        const custName = String(body.customer_name || existingOrder?.customer_name || '').trim();
        const note = `Order ${orderNumber}${custName ? ` - ${custName.slice(0, 15)}` : ''}`;
        const qs = new URLSearchParams({
            pa: upiVpa,
            pn: payeeName,
            mc: mcc,
            tr: orderNumber,
            tn: note,
            am: amount.toFixed(2),
            cu: 'INR',
        }).toString();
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

        if (gateway === 'direct_upi' || gateway === 'upi_direct') {
            const utr = String(body.utr_reference || body.utr || '')
                .trim()
                .toUpperCase();
            if (!orderNumber || !/^[A-Z0-9]{6,24}$/.test(utr)) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'Please provide a valid UPI UTR / Transaction Reference Number (6-24 alphanumeric characters).',
                    },
                    400
                );
            }
            const ord = await env.DB.prepare(
                'SELECT id, total_amount, payment_status, customer_name, customer_phone FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
            )
                .bind(orderNumber)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (String(ord.payment_status || '').toLowerCase() === 'paid') {
                return jsonResponse({ success: false, message: 'Order is already marked paid.' }, 409);
            }
            const dupUtr = await env.DB.prepare(
                "SELECT order_number FROM payment_transactions WHERE UPPER(utr_reference) = ? AND UPPER(order_number) != ? AND status IN ('captured', 'paid', 'authorized') LIMIT 1"
            )
                .bind(utr, orderNumber)
                .first();
            if (dupUtr) {
                return jsonResponse(
                    { success: false, message: 'This UTR reference is already used for another order.' },
                    409
                );
            }
            await env.DB.prepare(
                "UPDATE orders SET utr_reference = ?, payment_method = 'direct_upi', payment_status = 'pending' WHERE id = ? AND LOWER(COALESCE(payment_status, 'pending')) != 'paid'"
            )
                .bind(utr, ord.id)
                .run();
            const existingTx = await env.DB.prepare(
                'SELECT id FROM payment_transactions WHERE UPPER(order_number) = ? ORDER BY id DESC LIMIT 1'
            )
                .bind(orderNumber)
                .first()
                .catch(() => null);
            if (existingTx?.id) {
                await env.DB.prepare(
                    "UPDATE payment_transactions SET gateway = 'direct_upi', payment_method = 'upi', utr_reference = ?, status = 'authorized' WHERE id = ?"
                )
                    .bind(utr, existingTx.id)
                    .run();
            } else {
                await env.DB.prepare(
                    'INSERT INTO payment_transactions (order_id, order_number, customer_name, customer_phone, gateway, payment_method, amount, status, utr_reference, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        ord.id,
                        orderNumber,
                        ord.customer_name || '',
                        ord.customer_phone || '',
                        'direct_upi',
                        'upi',
                        ord.total_amount,
                        'authorized',
                        utr,
                        request.headers.get('cf-connecting-ip') || ''
                    )
                    .run();
            }
            return jsonResponse({
                success: true,
                verified: true,
                order_number: orderNumber,
                utr,
                message: 'UPI UTR reference recorded successfully. Order awaiting admin verification.',
            });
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
            'SELECT id, total_amount, payment_status FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
        )
            .bind(orderNumber)
            .first();
        if (!ordRow) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
        const txBind = await env.DB.prepare(
            "SELECT id, amount FROM payment_transactions WHERE UPPER(order_number) = ? AND gateway = 'razorpay' AND gateway_order_id = ? ORDER BY id DESC LIMIT 1"
        )
            .bind(orderNumber, rzpOrder)
            .first();
        if (!txBind || Math.abs(Number(txBind.amount || 0) - Number(ordRow.total_amount || 0)) > 1.0) {
            return jsonResponse(
                { success: false, message: 'Razorpay order ID or amount does not match this order.' },
                400
            );
        }
        const ok = await verifyHmacHex(`${rzpOrder}|${rzpPayment}`, rzpSecret, rzpSig);
        if (!ok) return jsonResponse({ success: false, message: 'Invalid payment signature.' }, 400);
        await env.DB.prepare(
            "UPDATE orders SET payment_status = 'paid', gateway_payment_id = ? WHERE id = ? AND LOWER(COALESCE(payment_status, 'pending')) NOT IN ('paid', 'refunded')"
        )
            .bind(rzpPayment, ordRow.id)
            .run();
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
        return jsonResponse({ success: true, verified: true, order_number: orderNumber });
    }

    if (path === '/api/payment/admin_save.php' || path === '/api/payment/test_webhook.php') {
        const deny = requireAdmin(session, 'manage payment gateways');
        if (deny) return deny;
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

    if (request.method === 'POST' && action === 'approve_utr') {
        const txId = Number(body.tx_id || body.transaction_id || body.id || 0);
        const orderNumber = String(body.order_number || '')
            .trim()
            .toUpperCase();
        const utrRef = String(body.utr_ref || body.utr_reference || '').trim();
        if (txId > 0) {
            await env.DB.prepare("UPDATE payment_transactions SET status = 'captured' WHERE id = ?").bind(txId).run();
        }
        if (orderNumber) {
            await env.DB.prepare(
                "UPDATE orders SET payment_status = 'paid', utr_reference = COALESCE(NULLIF(?, ''), utr_reference) WHERE UPPER(order_number) = ?"
            )
                .bind(utrRef, orderNumber)
                .run();
            await env.DB.prepare("UPDATE payment_transactions SET status = 'captured' WHERE UPPER(order_number) = ?")
                .bind(orderNumber)
                .run();
            await env.DB.prepare(
                "UPDATE stock_reservations SET status = 'consumed', consumed_at = CURRENT_TIMESTAMP WHERE UPPER(order_number) = ? AND status = 'held'"
            )
                .bind(orderNumber)
                .run()
                .catch(() => null);
        }
        await logAudit(
            env,
            session.admin.email,
            'payment_approve_utr',
            'order',
            orderNumber || txId,
            `Approved UTR ${utrRef}`,
            request
        );
        return jsonResponse({
            success: true,
            order_number: orderNumber,
            message: 'Payment verified & marked Paid in D1.',
        });
    }

    if (request.method === 'POST' && (action === 'reject_utr' || action === 'reject')) {
        const txId = Number(body.tx_id || body.transaction_id || body.id || 0);
        const orderNumber = String(body.order_number || '')
            .trim()
            .toUpperCase();
        const reason = String(body.reason || 'UTR verification rejected by admin').trim();
        if (txId > 0) {
            await env.DB.prepare("UPDATE payment_transactions SET status = 'failed' WHERE id = ?").bind(txId).run();
        }
        if (orderNumber) {
            await env.DB.prepare("UPDATE orders SET payment_status = 'pending' WHERE UPPER(order_number) = ?")
                .bind(orderNumber)
                .run();
            await env.DB.prepare("UPDATE payment_transactions SET status = 'failed' WHERE UPPER(order_number) = ?")
                .bind(orderNumber)
                .run();
        }
        await logAudit(env, session.admin.email, 'payment_reject_utr', 'order', orderNumber || txId, reason, request);
        return jsonResponse({
            success: true,
            order_number: orderNumber,
            status: 'failed',
            message: 'UTR marked rejected/unverified in D1.',
        });
    }

    if (request.method === 'POST' && (action === 'refund' || action === 'issue_refund' || action === 'reconcile')) {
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
            await env.DB.prepare(
                'INSERT INTO payment_refunds (order_id, order_number, refund_reference, gateway, amount, amount_paise, status, reason, initiated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    ordInfo.id,
                    orderNumber,
                    utrRef,
                    method.toLowerCase(),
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
                `Refunded ₹${refundAmt.toFixed(2)} (${utrRef})`,
                request
            );
            return jsonResponse({
                success: true,
                status: newPayStatus,
                payment_status: newPayStatus,
                refunded_amount: newRefunded,
                remaining_refundable: Math.round(Math.max(0, capPaise - (alreadyPaise + refPaise))) / 100,
                utr: utrRef,
                order_number: orderNumber,
                message: `Refund ₹${refundAmt.toFixed(2)} recorded (${newPayStatus}).`,
            });
        }

        if (txId > 0) {
            await env.DB.prepare('UPDATE payment_transactions SET status = ? WHERE id = ?')
                .bind(nextStatus, txId)
                .run();
        }
        if (orderNumber) {
            await env.DB.prepare("UPDATE payment_transactions SET status = 'captured' WHERE UPPER(order_number) = ?")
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
        const gKey = String(body.gateway_key || body.gateway || '').trim();
        if (!gKey) return jsonResponse({ success: false, message: 'gateway_key required.' }, 400);
        const dbKey = gKey === 'direct_upi' ? 'upi_direct' : gKey;
        const isActive = body.is_active !== undefined ? (Number(body.is_active) ? 1 : 0) : 1;
        const isTest = body.is_test_mode !== undefined ? (Number(body.is_test_mode) ? 1 : 0) : 0;
        await env.DB.prepare(
            'UPDATE payment_gateways SET is_active = ?, is_test_mode = ?, config_json = COALESCE(?, config_json) WHERE gateway_key = ?'
        )
            .bind(isActive, isTest, body.config ? JSON.stringify(body.config) : null, dbKey)
            .run();
        return jsonResponse({
            success: true,
            gateway_key: gKey,
            is_active: isActive,
            message: 'Gateway configuration updated in D1.',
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
            'SELECT id, order_number, customer_name, customer_phone, payment_method, payment_status, total_amount, utr_reference, created_at FROM orders ORDER BY id DESC LIMIT 200'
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
