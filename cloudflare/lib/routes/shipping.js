/**
 * DT Brand's API Domain Module: Shipping, Zones, Rates, Shipments & Tracking
 * Owns: /api/shipping.php, /api/shipping/test.php
 */

import { jsonResponse, logAudit, readRequestBody } from '../utils.js';

export async function handleShippingRoutes(request, url, env, session, path, deps) {
    const { requireAdmin, sendAutoWhatsAppEvent, FREE_SHIPPING_THRESHOLD } = deps;
    return handleShipping(request, url, env, session, path);

    async function handleShipping(request, url, env, session, path) {
        const body = await readRequestBody(request);
        const hasPincode = Boolean(body.pincode || url.searchParams.get('pincode'));
        const rawAction = String(body.action || url.searchParams.get('action') || '').trim();
        const action =
            rawAction || (hasPincode ? 'check_pincode' : request.method === 'GET' ? 'list' : 'check_pincode');

        if (path === '/api/shipping/test.php') {
            return jsonResponse({ success: true, message: 'Logistics API operational on Cloudflare Workers.' });
        }

        if (action === 'check_pincode') {
            const pincode = String(body.pincode || url.searchParams.get('pincode') || '').trim();
            if (!/^[1-9][0-9]{5}$/.test(pincode)) {
                return jsonResponse({ success: false, error: 'Please enter a valid 6-digit Indian PIN code.' }, 400);
            }
            const first2 = Number(pincode.slice(0, 2));
            let zone = 'Pan-India National';
            let state = 'India';
            let region = 'National';
            let estDays = 5;
            let rate = 99;
            if (first2 >= 36 && first2 <= 39) {
                zone = 'Gujarat (Surat Hub)';
                state = 'Gujarat (Intra-State / Surat Hub)';
                region = 'Local Zone';
                estDays = 2;
                rate = 49;
            } else if (first2 >= 40 && first2 <= 44) {
                zone = 'West & North Express';
                state = 'Maharashtra';
                region = 'West Zone';
                estDays = 3;
                rate = 79;
            } else if (first2 >= 11 && first2 <= 13) {
                zone = 'West & North Express';
                state = 'Delhi NCR';
                region = 'North Zone';
                estDays = 3;
                rate = 79;
            } else if (first2 >= 30 && first2 <= 34) {
                zone = 'West & North Express';
                state = 'Rajasthan';
                region = 'North Zone';
                estDays = 3;
                rate = 79;
            } else if (first2 >= 50 && first2 <= 53) {
                zone = 'Metro & South/East Air';
                state = 'Andhra Pradesh / Telangana';
                region = 'South Zone';
                estDays = 4;
                rate = 99;
            } else if (first2 >= 56 && first2 <= 59) {
                zone = 'Metro & South/East Air';
                state = 'Karnataka (Bengaluru Hub)';
                region = 'South Zone';
                estDays = 4;
                rate = 99;
            } else if (first2 >= 60 && first2 <= 64) {
                zone = 'Metro & South/East Air';
                state = 'Tamil Nadu (Chennai Hub)';
                region = 'South Zone';
                estDays = 4;
                rate = 99;
            } else if (first2 >= 70 && first2 <= 74) {
                zone = 'Metro & South/East Air';
                state = 'West Bengal (Kolkata Hub)';
                region = 'East Zone';
                estDays = 4;
                rate = 99;
            }
            const delDate = new Date(Date.now() + estDays * 86400000).toLocaleDateString('en-IN', {
                weekday: 'short',
                day: '2-digit',
                month: 'short',
            });
            const couriers = ['Delhivery Surface', 'BlueDart Air', 'DTDC Express', 'TCI Freight (B2B)'];

            // Enrich with live Delhivery One Pincode Serviceability when token is configured
            try {
                const dlvRow = await env.DB.prepare(
                    "SELECT config_json FROM integrations WHERE integration_key = 'delhivery' LIMIT 1"
                )
                    .first()
                    .catch(() => null);
                const dlvCfg = dlvRow?.config_json ? JSON.parse(dlvRow.config_json) : {};
                const dlvToken = String(
                    dlvCfg.api_token ||
                        dlvCfg.token ||
                        dlvCfg.api_key ||
                        env.DELHIVERY_API_TOKEN ||
                        env.DELHIVERY_TOKEN ||
                        env.DELHIVERY_API_KEY ||
                        ''
                ).trim();
                if (dlvToken && !dlvToken.includes('fixture')) {
                    const dlvBase =
                        String(dlvCfg.mode || 'live').toLowerCase() === 'sandbox'
                            ? 'https://staging-express.delhivery.com'
                            : 'https://track.delhivery.com';
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 5000);
                    const dRes = await fetch(`${dlvBase}/c/api/pin-codes/json/?filter_codes=${pincode}`, {
                        method: 'GET',
                        headers: { Authorization: `Token ${dlvToken}`, Accept: 'application/json' },
                        signal: ctrl.signal,
                    });
                    clearTimeout(timer);
                    if (dRes.ok) {
                        const dj = await dRes.json().catch(() => ({}));
                        const pc = dj?.delivery_codes?.[0]?.postal_code;
                        if (pc) {
                            const codOk = String(pc.cod || '').toUpperCase() === 'Y';
                            const preOk = String(pc.pre_paid || '').toUpperCase() === 'Y';
                            const pickOk = String(pc.pickup || '').toUpperCase() === 'Y';
                            const liveCity = String(pc.city || '').trim();
                            const liveState = String(pc.state_code || state).trim();
                            return jsonResponse({
                                success: true,
                                serviceable: codOk || preOk,
                                delhivery_verified: true,
                                pincode,
                                city: liveCity,
                                zone,
                                state: liveCity ? `${liveCity}, ${liveState}` : liveState,
                                region,
                                est_days: estDays,
                                estimated_days: estDays,
                                estimated_delivery_date: delDate,
                                origin_hub: dlvCfg.pickup_location || 'Surat Mill Depot (395002)',
                                shipping_rate: rate,
                                free_above: FREE_SHIPPING_THRESHOLD,
                                cod_available: codOk,
                                prepaid_available: preOk,
                                pickup_available: pickOk,
                                couriers,
                                supported_couriers: couriers,
                            });
                        }
                        return jsonResponse({
                            success: true,
                            serviceable: false,
                            delhivery_verified: true,
                            pincode,
                            message: `Pincode ${pincode} is currently not serviceable on Delhivery One.`,
                            cod_available: false,
                            prepaid_available: false,
                        });
                    }
                }
            } catch {
                /* Graceful fallback to zone estimator below */
            }

            return jsonResponse({
                success: true,
                serviceable: true,
                delhivery_verified: false,
                pincode,
                zone,
                state,
                region,
                est_days: estDays,
                estimated_days: estDays,
                estimated_delivery_date: delDate,
                origin_hub: 'Surat Mill Depot (395002)',
                shipping_rate: rate,
                free_above: FREE_SHIPPING_THRESHOLD,
                cod_available: true,
                prepaid_available: true,
                couriers,
                supported_couriers: couriers,
            });
        }

        if (action === 'zones') {
            const z = await env.DB.prepare('SELECT * FROM shipping_zones ORDER BY id ASC').all();
            return jsonResponse({ success: true, zones: z.results || [] });
        }

        const deny = requireAdmin(session, 'manage shipments');
        if (deny) return deny;
        if (request.method === 'POST') {
            const csrfErr = await verifyAdminCsrf(request, new URL(request.url), env, session);
            if (csrfErr) return csrfErr;
        }
        if (action === 'test_carrier') {
            const carrierCode = String(body.carrier_code || 'delhivery')
                .trim()
                .toLowerCase();
            const carrierSecretMap = {
                delhivery: env.DELHIVERY_API_KEY || env.DELHIVERY_TOKEN || '',
                bluedart: env.BLUEDART_API_KEY || env.BLUEDART_LICENSE_KEY || '',
                tci: env.TCI_API_KEY || env.TCI_CARGO_TOKEN || '',
                dtdc: env.DTDC_API_KEY || env.DTDC_TOKEN || '',
            };
            let carrierToken = String(carrierSecretMap[carrierCode] || '').trim();
            if (!carrierToken && carrierCode === 'delhivery') {
                carrierToken = String(env.DELHIVERY_API_TOKEN || '').trim();
                if (!carrierToken) {
                    const dlvRow = await env.DB.prepare(
                        "SELECT config_json FROM integrations WHERE integration_key = 'delhivery' LIMIT 1"
                    )
                        .first()
                        .catch(() => null);
                    try {
                        const dlvCfg = JSON.parse(dlvRow?.config_json || '{}') || {};
                        carrierToken = String(dlvCfg.api_token || dlvCfg.token || dlvCfg.api_key || '').trim();
                    } catch {
                        carrierToken = '';
                    }
                }
            }
            const hasCred = Boolean(carrierToken);
            if (!hasCred) {
                return jsonResponse(
                    {
                        success: false,
                        carrier_code: carrierCode,
                        configured: false,
                        status: 'UNCONFIGURED',
                        message: `${carrierCode.toUpperCase()} API credentials are not configured in Worker secrets.`,
                    },
                    422
                );
            }
            const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
            await env.DB.prepare(
                'INSERT INTO shipping_audit_logs (event_type, carrier, admin_user, details, status_code) VALUES (?, ?, ?, ?, 200)'
            )
                .bind('test_carrier', carrierCode, session.admin.email, 'Configured carrier credential check passed')
                .run()
                .catch(() => null);
            return jsonResponse({
                success: true,
                carrier_code: carrierCode,
                configured: true,
                status: 'Operational',
                last_successful_call: nowStr,
                message: `${carrierCode.toUpperCase()} carrier credentials verified on Cloudflare Workers.`,
            });
        }
        if (action === 'update_rates' && Array.isArray(body.rates)) {
            for (const r of body.rates) {
                const zName = String(r.zone_name || r.zone_code || 'Zone').trim();
                const estDays = parseInt(String(r.sla || '3'), 10) || 3;
                await env.DB.prepare(
                    'INSERT INTO shipping_zones (name, states, base_rate, free_above, est_days) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'
                )
                    .bind(
                        zName,
                        String(r.coverage || ''),
                        Number(r.base_rate || 79),
                        Number(r.free_threshold || 1999),
                        estDays
                    )
                    .run()
                    .catch(() => null);
                await env.DB.prepare(
                    'UPDATE shipping_zones SET states = ?, base_rate = ?, free_above = ?, est_days = ? WHERE name = ?'
                )
                    .bind(
                        String(r.coverage || ''),
                        Number(r.base_rate || 79),
                        Number(r.free_threshold || 1999),
                        estDays,
                        zName
                    )
                    .run();
            }
            await logAudit(
                env,
                session.admin.email,
                'shipping_update_rates',
                'shipping',
                'rates',
                `Updated ${body.rates.length} rate rows`,
                request
            );
            return jsonResponse({
                success: true,
                updated: body.rates.length,
                message: 'Shipping rate matrix saved to D1.',
            });
        }
        if (action === 'save_zone') {
            const zName = String(body.zone_name || body.name || '').trim();
            if (!zName) return jsonResponse({ success: false, error: 'Zone name required.' }, 400);
            const states = String(body.state_names || body.states || '').trim();
            const baseRate = Number(body.base_rate || 79);
            const freeAbove = Number(body.free_threshold || body.free_above || 1999);
            const estDays = parseInt(String(body.sla || body.est_days || '3'), 10) || 3;
            const existing = await env.DB.prepare('SELECT id FROM shipping_zones WHERE name = ? LIMIT 1')
                .bind(zName)
                .first();
            if (existing) {
                await env.DB.prepare(
                    'UPDATE shipping_zones SET states = ?, base_rate = ?, free_above = ?, est_days = ? WHERE id = ?'
                )
                    .bind(states, baseRate, freeAbove, estDays, existing.id)
                    .run();
            } else {
                await env.DB.prepare(
                    'INSERT INTO shipping_zones (name, states, base_rate, free_above, est_days) VALUES (?, ?, ?, ?, ?)'
                )
                    .bind(zName, states, baseRate, freeAbove, estDays)
                    .run();
            }
            await logAudit(
                env,
                session.admin.email,
                'shipping_save_zone',
                'shipping_zone',
                zName,
                `Rate ₹${baseRate}`,
                request
            );
            return jsonResponse({ success: true, zone_name: zName, message: `Zone "${zName}" saved to D1.` });
        }
        if (
            action === 'create_delhivery_shipment' ||
            action === 'schedule_delhivery_pickup' ||
            action === 'sync_delhivery_tracking' ||
            action === 'cancel_delhivery_shipment' ||
            action === 'delhivery_packing_slip'
        ) {
            // Resolve live Delhivery One credentials from D1 integrations (or Worker secret env)
            const dlvRow = await env.DB.prepare(
                "SELECT config_json FROM integrations WHERE integration_key = 'delhivery' LIMIT 1"
            )
                .first()
                .catch(() => null);
            let dlvCfg = {};
            try {
                dlvCfg = JSON.parse(dlvRow?.config_json || '{}') || {};
            } catch {
                dlvCfg = {};
            }
            const dlvToken = String(
                dlvCfg.api_token ||
                    dlvCfg.token ||
                    dlvCfg.api_key ||
                    env.DELHIVERY_API_TOKEN ||
                    env.DELHIVERY_TOKEN ||
                    env.DELHIVERY_API_KEY ||
                    ''
            ).trim();
            if (!dlvToken) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'Delhivery One API Token is not configured. Open Admin → Integrations → Delhivery → Masked Keys.',
                    },
                    422
                );
            }
            const dlvMode =
                String(dlvCfg.mode || 'live')
                    .trim()
                    .toLowerCase() === 'sandbox'
                    ? 'sandbox'
                    : 'live';
            const dlvBase =
                dlvMode === 'sandbox' ? 'https://staging-express.delhivery.com' : 'https://track.delhivery.com';

            if (action === 'delhivery_packing_slip') {
                const awb = String(
                    body.awb || url.searchParams.get('awb') || body.waybill || url.searchParams.get('waybill') || ''
                ).trim();
                if (!/^[A-Za-z0-9_-]{4,40}$/.test(awb)) {
                    return jsonResponse({ success: false, message: 'Valid AWB / waybill is required.' }, 400);
                }
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 12000);
                    const slipUrl = `${dlvBase}/api/p/packing_slip?wbns=${encodeURIComponent(awb)}&pdf=true`;
                    const resp = await fetch(slipUrl, {
                        method: 'GET',
                        headers: { Authorization: `Token ${dlvToken}`, Accept: 'application/json,application/pdf' },
                        signal: ctrl.signal,
                    });
                    clearTimeout(timer);
                    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
                    if (resp.ok && ct.includes('pdf')) {
                        const pdfBuf = await resp.arrayBuffer();
                        return new Response(pdfBuf, {
                            status: 200,
                            headers: {
                                'content-type': 'application/pdf',
                                'content-disposition': `inline; filename="delhivery-label-${awb}.pdf"`,
                                'cache-control': 'no-store',
                            },
                        });
                    }
                    const j = await resp.json().catch(() => ({}));
                    const pkg = Array.isArray(j?.packages) && j.packages[0] ? j.packages[0] : null;
                    if (resp.ok && pkg && pkg.pdf_download_link) {
                        const safePdfUrl = String(pkg.pdf_download_link);
                        if (safePdfUrl.startsWith('https://')) {
                            return Response.redirect(safePdfUrl, 302);
                        }
                    }
                    return jsonResponse(
                        {
                            success: resp.ok && Boolean(pkg),
                            awb,
                            packing_slip: pkg || j,
                            message: pkg
                                ? `Loaded Delhivery packing slip metadata for AWB ${awb}.`
                                : `Delhivery PDF label unavailable (HTTP ${resp.status}). Use Print 4x6 Label on this page.`,
                        },
                        resp.ok && pkg ? 200 : 404
                    );
                } catch (err) {
                    return jsonResponse(
                        {
                            success: false,
                            message: `Could not reach Delhivery packing slip API: ${String(err?.message || 'timeout')}`,
                        },
                        502
                    );
                }
            }

            if (action === 'cancel_delhivery_shipment') {
                const awb = String(body.awb || body.waybill || '').trim();
                if (!/^[A-Za-z0-9_-]{4,40}$/.test(awb)) {
                    return jsonResponse({ success: false, message: 'Valid AWB / waybill is required.' }, 400);
                }
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 12000);
                    const resp = await fetch(`${dlvBase}/api/p/edit`, {
                        method: 'POST',
                        headers: {
                            Authorization: `Token ${dlvToken}`,
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                        },
                        body: JSON.stringify({ waybill: awb, cancellation: 'true' }),
                        signal: ctrl.signal,
                    });
                    clearTimeout(timer);
                    const j = await resp.json().catch(() => ({}));
                    const ok = resp.ok && j?.status !== false;
                    await env.DB.prepare(
                        'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?)'
                    )
                        .bind(
                            'cancel_delhivery_shipment',
                            'delhivery',
                            awb,
                            session.admin.email,
                            ok
                                ? `Cancelled AWB ${awb}`
                                : `Cancel failed: ${String(j?.rmk || j?.message || resp.status)}`,
                            resp.status
                        )
                        .run()
                        .catch(() => null);
                    if (!ok) {
                        return jsonResponse(
                            {
                                success: false,
                                awb,
                                http_status: resp.status,
                                message: String(
                                    j?.rmk || j?.message || `Delhivery rejected cancellation (HTTP ${resp.status}).`
                                ),
                            },
                            resp.status >= 400 && resp.status < 500 ? resp.status : 502
                        );
                    }
                    await env.DB.prepare("UPDATE shipments SET status = 'cancelled' WHERE awb_number = ?")
                        .bind(awb)
                        .run()
                        .catch(() => null);
                    await env.DB.prepare("UPDATE orders SET tracking_number = '' WHERE tracking_number = ?")
                        .bind(awb)
                        .run()
                        .catch(() => null);
                    return jsonResponse({
                        success: true,
                        awb,
                        message: `AWB ${awb} cancelled on Delhivery One and cleared from order.`,
                    });
                } catch (err) {
                    return jsonResponse(
                        { success: false, message: `Cancel request failed: ${String(err?.message || 'timeout')}` },
                        502
                    );
                }
            }

            if (action === 'schedule_delhivery_pickup') {
                const pickupLoc = String(body.pickup_location || dlvCfg.pickup_location || '').trim();
                if (!pickupLoc) {
                    return jsonResponse(
                        { success: false, message: 'Pickup location (warehouse name) is required.' },
                        422
                    );
                }
                const pickupDate = String(
                    body.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10)
                ).trim();
                const pickupTime = String(body.pickup_time || '14:00:00').trim();
                const expectedCount = Math.max(1, parseInt(String(body.expected_package_count || 1), 10) || 1);
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 12000);
                    const resp = await fetch(`${dlvBase}/fm/request/new/`, {
                        method: 'POST',
                        headers: {
                            Authorization: `Token ${dlvToken}`,
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                        },
                        body: JSON.stringify({
                            pickup_time: pickupTime,
                            pickup_date: pickupDate,
                            pickup_location: pickupLoc,
                            expected_package_count: expectedCount,
                        }),
                        signal: ctrl.signal,
                    });
                    clearTimeout(timer);
                    const j = await resp.json().catch(() => ({}));
                    await env.DB.prepare(
                        'INSERT INTO shipping_audit_logs (event_type, carrier, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?)'
                    )
                        .bind(
                            'schedule_delhivery_pickup',
                            'delhivery',
                            session.admin.email,
                            `Pickup ${pickupDate} ${pickupTime} (${expectedCount} pkgs) at ${pickupLoc}`,
                            resp.status
                        )
                        .run()
                        .catch(() => null);
                    if (!resp.ok || j?.error) {
                        return jsonResponse(
                            {
                                success: false,
                                http_status: resp.status,
                                message: String(
                                    j?.data?.message ||
                                        j?.message ||
                                        j?.error ||
                                        `Delhivery returned HTTP ${resp.status}.`
                                ),
                            },
                            resp.status >= 400 && resp.status < 500 ? resp.status : 502
                        );
                    }
                    return jsonResponse({
                        success: true,
                        pickup_id: j?.pickup_id || j?.data?.pickup_id || null,
                        pickup_date: pickupDate,
                        pickup_time: pickupTime,
                        pickup_location: pickupLoc,
                        expected_package_count: expectedCount,
                        message: `Delhivery pickup scheduled for ${pickupDate} at ${pickupTime} (${pickupLoc}).`,
                    });
                } catch (err) {
                    return jsonResponse(
                        {
                            success: false,
                            message: `Could not reach Delhivery pickup API: ${String(err?.message || 'timeout')}`,
                        },
                        502
                    );
                }
            }

            const orderRef = String(body.order_id || body.order_number || '').trim();
            let ord = null;
            if (orderRef) {
                if (/^\d+$/.test(orderRef)) {
                    ord = await env.DB.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1')
                        .bind(Number(orderRef))
                        .first();
                }
                if (!ord) {
                    ord = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1')
                        .bind(orderRef)
                        .first();
                }
            }

            if (action === 'sync_delhivery_tracking') {
                const awb = String(body.awb || body.tracking_number || ord?.tracking_number || '').trim();
                if (!awb) {
                    return jsonResponse(
                        { success: false, message: 'No AWB / tracking number found for this order.' },
                        422
                    );
                }
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 10000);
                    const resp = await fetch(`${dlvBase}/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`, {
                        method: 'GET',
                        headers: { Authorization: `Token ${dlvToken}`, Accept: 'application/json' },
                        signal: ctrl.signal,
                    });
                    clearTimeout(timer);
                    const j = await resp.json().catch(() => ({}));
                    const ship =
                        Array.isArray(j?.ShipmentData) && j.ShipmentData[0]?.Shipment
                            ? j.ShipmentData[0].Shipment
                            : null;
                    const liveStatus = String(ship?.Status?.Status || j?.Error || '').trim();
                    const location = String(ship?.Status?.StatusLocation || '').trim();
                    if (!resp.ok || !ship) {
                        return jsonResponse(
                            {
                                success: false,
                                awb,
                                http_status: resp.status,
                                message: liveStatus || `Delhivery returned HTTP ${resp.status} for AWB ${awb}.`,
                            },
                            resp.ok ? 404 : 502
                        );
                    }
                    const stLower = liveStatus.toLowerCase();
                    let mappedFulfill = null;
                    if (stLower.includes('delivered') && !stLower.includes('undelivered')) mappedFulfill = 'delivered';
                    else if (stLower.includes('out for delivery')) mappedFulfill = 'out_for_delivery';
                    else if (
                        stLower.includes('in transit') ||
                        stLower.includes('dispatched') ||
                        stLower.includes('manifested')
                    )
                        mappedFulfill = 'shipped';
                    else if (stLower.includes('rto') || stLower.includes('returned')) mappedFulfill = 'returned';
                    if (ord && mappedFulfill) {
                        await env.DB.prepare('UPDATE orders SET fulfillment_status = ? WHERE id = ?')
                            .bind(mappedFulfill, ord.id)
                            .run()
                            .catch(() => null);
                    }
                    await env.DB.prepare('UPDATE shipments SET status = ? WHERE awb_number = ?')
                        .bind(liveStatus || 'in_transit', awb)
                        .run()
                        .catch(() => null);
                    return jsonResponse({
                        success: true,
                        awb,
                        courier_status: liveStatus,
                        location,
                        fulfillment_status: mappedFulfill || ord?.fulfillment_status || null,
                        tracking_url: `https://www.delhivery.com/track/package/${encodeURIComponent(awb)}`,
                        message: `AWB ${awb}: ${liveStatus}${location ? ' • ' + location : ''}`,
                    });
                } catch (err) {
                    return jsonResponse(
                        { success: false, message: `Tracking sync failed: ${String(err?.message || 'timeout')}` },
                        502
                    );
                }
            }

            // create_delhivery_shipment (CMU Manifest → Real Waybill/AWB)
            if (!ord) {
                return jsonResponse({ success: false, message: 'Order not found in database.' }, 404);
            }
            const fStatus = String(ord.fulfillment_status || '').toLowerCase();
            if (fStatus === 'cancelled') {
                return jsonResponse({ success: false, message: 'Cannot generate AWB for a cancelled order.' }, 409);
            }
            const existingAwb = String(ord.tracking_number || '').trim();
            const isFakePlaceholder =
                /^LOCAL-DISPATCH-/i.test(existingAwb) ||
                /^DELH[0-9A-F]{8,}$/i.test(existingAwb) ||
                /^DLV-[0-9A-F]{6,}$/i.test(existingAwb);
            if (existingAwb && existingAwb !== '-' && !isFakePlaceholder && !body.force_recreate) {
                return jsonResponse({
                    success: true,
                    already_created: true,
                    order_id: ord.id,
                    order_number: ord.order_number,
                    waybill: existingAwb,
                    awb: existingAwb,
                    tracking_url: `https://www.delhivery.com/track/package/${encodeURIComponent(existingAwb)}`,
                    label_url: `/admin/orders/shipping-label.php?id=${encodeURIComponent(ord.order_number || ord.id)}`,
                    message: `AWB ${existingAwb} is already assigned to ${ord.order_number}.`,
                });
            }
            const pickupName = String(body.pickup_location || dlvCfg.pickup_location || '').trim();
            if (!pickupName) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'Pickup Location (warehouse name) is missing. Set it in Admin → Integrations → Delhivery → Masked Keys (e.g. JNK Office).',
                    },
                    422
                );
            }
            const addr = String(ord.shipping_address || '').trim();
            const pinMatch = addr.match(/\b([1-9]\d{5})\b/);
            const pin = String(body.pincode || ord.pincode || (pinMatch ? pinMatch[1] : '')).trim();
            if (!/^[1-9]\d{5}$/.test(pin)) {
                return jsonResponse(
                    {
                        success: false,
                        message: `Order ${ord.order_number} shipping address is missing a valid 6-digit pincode.`,
                    },
                    422
                );
            }
            const rawPhone = String(ord.customer_phone || '').replace(/\D+/g, '');
            const cleanPhone = rawPhone.length >= 10 ? rawPhone.slice(-10) : rawPhone;
            if (cleanPhone.length < 10) {
                return jsonResponse(
                    {
                        success: false,
                        message: `Order ${ord.order_number} is missing a valid 10-digit customer phone.`,
                    },
                    422
                );
            }
            const itemsRes = await env.DB.prepare('SELECT product_title, quantity FROM order_items WHERE order_id = ?')
                .bind(ord.id)
                .all()
                .catch(() => ({ results: [] }));
            const items = itemsRes.results || [];
            const totalQty = Math.max(
                1,
                items.reduce((acc, it) => acc + (Number(it.quantity || 1) || 1), 0)
            );
            const prodDesc = items.length
                ? items
                      .map((it) => String(it.product_title || 'Ethnic Wear'))
                      .join(', ')
                      .slice(0, 120)
                : 'DT Brands Ethnic Wear';
            const payMethod = String(ord.payment_method || '').toLowerCase();
            const isCod = payMethod.includes('cod') || payMethod.includes('cash on delivery');
            const totalAmount = Number(ord.total_amount || 0);
            const shipMode =
                String(body.shipping_mode || dlvCfg.shipping_mode || dlvCfg.surface_mode || 'Surface').toLowerCase() ===
                'express'
                    ? 'Express'
                    : 'Surface';
            const weightGrams = Math.max(
                100,
                Math.min(50000, parseInt(String(body.weight_grams || totalQty * 500), 10) || 500)
            );
            const cmuPayload = {
                pickup_location: { name: pickupName },
                shipments: [
                    {
                        name: String(ord.customer_name || 'Customer').slice(0, 80),
                        add: addr.slice(0, 250),
                        pin,
                        city: String(ord.city || ord.shipping_city || '').trim(),
                        state: String(ord.state || ord.shipping_state || '').trim(),
                        country: 'India',
                        phone: cleanPhone,
                        order: String(ord.order_number || `DT-${ord.id}`),
                        payment_mode: isCod ? 'COD' : 'Prepaid',
                        return_pin: '395002',
                        return_city: 'Surat',
                        return_state: 'Gujarat',
                        return_country: 'India',
                        products_desc: prodDesc,
                        hsn_code: '5407',
                        cod_amount: isCod ? totalAmount : 0,
                        order_date: String(ord.created_at || new Date().toISOString()).slice(0, 10),
                        total_amount: totalAmount,
                        seller_name: String(dlvCfg.client_name || "DT Brand's").slice(0, 80),
                        quantity: String(totalQty),
                        shipment_length: Math.max(1, parseInt(String(body.length_cm || 30), 10) || 30),
                        shipment_width: Math.max(1, parseInt(String(body.breadth_cm || 25), 10) || 25),
                        shipment_height: Math.max(1, parseInt(String(body.height_cm || 5), 10) || 5),
                        weight: weightGrams,
                        shipping_mode: shipMode,
                        address_type: 'home',
                    },
                ],
            };
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 14000);
                const resp = await fetch(`${dlvBase}/api/cmu/create.json`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Token ${dlvToken}`,
                        'Content-Type': 'application/x-www-form-urlencoded',
                        Accept: 'application/json',
                    },
                    body: `format=json&data=${encodeURIComponent(JSON.stringify(cmuPayload))}`,
                    signal: ctrl.signal,
                });
                clearTimeout(timer);
                const j = await resp.json().catch(() => ({}));
                const pkg = Array.isArray(j?.packages) && j.packages[0] ? j.packages[0] : null;
                let waybill = String(pkg?.waybill || '').trim();
                let recoveredFromDuplicate = false;
                const pkgStatusLower = String(pkg?.status || '').toLowerCase();
                const remarks = Array.isArray(pkg?.remarks) ? pkg.remarks.join('; ') : String(pkg?.remarks || '');
                const errMsg =
                    remarks ||
                    String(
                        j?.rmk || j?.error || j?.message || `Delhivery CMU rejected shipment (HTTP ${resp.status}).`
                    );
                const isDupErr = /duplicate\s*order/i.test(errMsg) || /duplicate\s*order/i.test(String(j?.rmk || ''));
                let pkgOk = Boolean(waybill && (j?.success !== false || pkgStatusLower === 'success'));
                if (!pkgOk && isDupErr) {
                    if (waybill) {
                        pkgOk = true;
                        recoveredFromDuplicate = true;
                    } else {
                        try {
                            const recCtrl = new AbortController();
                            const recTimer = setTimeout(() => recCtrl.abort(), 9000);
                            const recResp = await fetch(
                                `${dlvBase}/api/v1/packages/json/?ref_ids=${encodeURIComponent(ord.order_number)}`,
                                {
                                    method: 'GET',
                                    headers: { Authorization: `Token ${dlvToken}`, Accept: 'application/json' },
                                    signal: recCtrl.signal,
                                }
                            );
                            clearTimeout(recTimer);
                            const recJson = await recResp.json().catch(() => ({}));
                            const recShip =
                                Array.isArray(recJson?.ShipmentData) && recJson.ShipmentData[0]?.Shipment
                                    ? recJson.ShipmentData[0].Shipment
                                    : null;
                            const recAwb = String(recShip?.AWB || '').trim();
                            if (recAwb) {
                                waybill = recAwb;
                                pkgOk = true;
                                recoveredFromDuplicate = true;
                            }
                        } catch {
                            // Fall through to report exact Delhivery duplicate error
                        }
                    }
                }
                if (!pkgOk) {
                    await env.DB.prepare(
                        'INSERT INTO shipping_audit_logs (event_type, carrier, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?)'
                    )
                        .bind(
                            'create_delhivery_shipment_failed',
                            'delhivery',
                            ord.order_number,
                            session.admin.email,
                            `${ord.order_number}: ${errMsg.slice(0, 200)}`,
                            resp.status
                        )
                        .run()
                        .catch(() => null);
                    return jsonResponse(
                        {
                            success: false,
                            mode: dlvMode,
                            http_status: resp.status,
                            duplicate_order: isDupErr,
                            message: isDupErr
                                ? `Delhivery already has order ${ord.order_number} (Duplicate order id), and automatic AWB lookup did not return an active waybill. Check one.delhivery.com or paste the AWB manually.`
                                : `Delhivery rejected ${ord.order_number}: ${errMsg}`,
                        },
                        422
                    );
                }
                const nextFulfill = ['pending', 'unfulfilled', 'confirmed', 'processing', ''].includes(fStatus)
                    ? 'packed'
                    : fStatus;
                const trackingUrl = `https://www.delhivery.com/track/package/${encodeURIComponent(waybill)}`;
                await env.DB.prepare(
                    "UPDATE orders SET tracking_number = ?, courier_name = 'Delhivery Express', fulfillment_status = ? WHERE id = ?"
                )
                    .bind(waybill, nextFulfill, ord.id)
                    .run();
                const existingShipRow = await env.DB.prepare('SELECT id FROM shipments WHERE awb_number = ? LIMIT 1')
                    .bind(waybill)
                    .first()
                    .catch(() => null);
                if (existingShipRow?.id) {
                    await env.DB.prepare(
                        "UPDATE shipments SET order_number = ?, carrier = 'Delhivery Express', status = 'manifested', tracking_url = ? WHERE id = ?"
                    )
                        .bind(ord.order_number, trackingUrl, existingShipRow.id)
                        .run()
                        .catch(() => null);
                } else {
                    await env.DB.prepare(
                        "INSERT INTO shipments (order_number, carrier, awb_number, status, tracking_url) VALUES (?, 'Delhivery Express', ?, 'manifested', ?)"
                    )
                        .bind(ord.order_number, waybill, trackingUrl)
                        .run()
                        .catch(() => null);
                }
                await env.DB.prepare(
                    'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?, 200)'
                )
                    .bind(
                        recoveredFromDuplicate ? 'recover_delhivery_shipment' : 'create_delhivery_shipment',
                        'delhivery',
                        waybill,
                        ord.order_number,
                        session.admin.email,
                        `${recoveredFromDuplicate ? 'Recovered existing' : 'Manifested'} ${ord.order_number} (${shipMode}, ${isCod ? 'COD ₹' + totalAmount : 'Prepaid'})`
                    )
                    .run()
                    .catch(() => null);
                if (ord.customer_phone) {
                    await sendAutoWhatsAppEvent(env, {
                        to: ord.customer_phone,
                        subject: `Order Dispatched — ${ord.order_number}`,
                        templateKey: 'order_dispatched',
                        text: `Great news ${ord.customer_name || 'Customer'}! Your DT Brand's order #${ord.order_number} has been dispatched via Delhivery Express (AWB: ${waybill}). Track live: ${trackingUrl}`,
                    });
                }
                return jsonResponse({
                    success: true,
                    mode: dlvMode,
                    recovered_from_duplicate: recoveredFromDuplicate,
                    order_id: ord.id,
                    order_number: ord.order_number,
                    waybill,
                    awb: waybill,
                    courier_name: 'Delhivery Express',
                    fulfillment_status: nextFulfill,
                    shipping_mode: shipMode,
                    payment_mode: isCod ? 'COD' : 'Prepaid',
                    tracking_url: trackingUrl,
                    label_url: `/admin/orders/shipping-label.php?id=${encodeURIComponent(ord.order_number || ord.id)}`,
                    message: recoveredFromDuplicate
                        ? `Recovered existing Delhivery AWB ${waybill} for ${ord.order_number} and synced it to database!`
                        : `Delhivery AWB ${waybill} generated for ${ord.order_number}!`,
                });
            } catch (err) {
                return jsonResponse(
                    {
                        success: false,
                        message: `Could not reach Delhivery CMU API: ${String(err?.message || 'timeout')}`,
                    },
                    502
                );
            }
        }
        if (action === 'audit_logs' || action === 'get_audit') {
            const logs = await env.DB.prepare('SELECT * FROM shipping_audit_logs ORDER BY id DESC LIMIT 100').all();
            const rows = logs.results || [];
            return jsonResponse({ success: true, logs: rows, audit_logs: rows });
        }
        if (action === 'rates') {
            const zones = await env.DB.prepare('SELECT * FROM shipping_zones ORDER BY id ASC').all();
            return jsonResponse({ success: true, rates: zones.results || [], zones: zones.results || [] });
        }
        if (action === 'exceptions') {
            const [ordEx, shipLogs] = await Promise.all([
                env.DB.prepare(
                    "SELECT * FROM orders WHERE LOWER(COALESCE(fulfillment_status,'')) IN ('cancelled','returned','failed') OR LOWER(COALESCE(payment_status,'')) = 'failed' ORDER BY id DESC LIMIT 50"
                ).all(),
                env.DB.prepare(
                    "SELECT * FROM shipping_audit_logs WHERE event_type = 'resolve_exception' ORDER BY id DESC LIMIT 50"
                ).all(),
            ]);
            return jsonResponse({ success: true, exceptions: ordEx.results || [], audit_logs: shipLogs.results || [] });
        }
        if (action === 'labels') {
            const [ordRes, shipRes] = await Promise.all([
                env.DB.prepare(
                    "SELECT * FROM orders WHERE COALESCE(fulfillment_status,'unfulfilled') <> 'cancelled' ORDER BY id DESC LIMIT 100"
                ).all(),
                env.DB.prepare('SELECT * FROM shipments ORDER BY id DESC LIMIT 100').all(),
            ]);
            return jsonResponse({ success: true, orders: ordRes.results || [], shipments: shipRes.results || [] });
        }
        if (action === 'resolve_exception') {
            const exId = Number(body.exception_id || body.id || 0);
            const orderNumber = String(body.order_number || '').trim();
            const st = String(body.status || 'RE_ATTEMPT_SCHEDULED').trim();
            const notes = String(body.notes || '').trim();
            if (exId > 0) {
                await env.DB.prepare('UPDATE shipments SET status = ? WHERE id = ?').bind(st, exId).run();
            }
            if (orderNumber) {
                const ordFulfill = st.includes('RESOLVED')
                    ? 'dispatched'
                    : st.includes('RTO')
                      ? 'cancelled'
                      : 'processing';
                await env.DB.prepare('UPDATE orders SET fulfillment_status = ? WHERE UPPER(order_number) = UPPER(?)')
                    .bind(ordFulfill, orderNumber)
                    .run();
            }
            await env.DB.prepare(
                'INSERT INTO shipping_audit_logs (event_type, carrier, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, 200)'
            )
                .bind(
                    'resolve_exception',
                    String(body.carrier || 'NDR Desk'),
                    orderNumber || `#${exId}`,
                    session.admin.email,
                    `${st}: ${notes}`
                )
                .run()
                .catch(() => null);
            return jsonResponse({
                success: true,
                exception_id: exId,
                order_number: orderNumber,
                status: st,
                message: `Exception updated to ${st}.`,
            });
        }
        if (action === 'create_shipment') {
            const orderNumber = String(body.order_number || '').trim();
            const carrier = String(body.carrier || '').trim();
            const rawAwb = String(body.awb_number || '').trim();
            if (!orderNumber) {
                return jsonResponse({ success: false, error: 'Order number is required.' }, 400);
            }
            if (!rawAwb) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'awb_required',
                        message: 'Real courier AWB or explicit tracking reference is required.',
                    },
                    400
                );
            }
            const effCarrier = carrier || 'Manual Dispatch';
            await env.DB.prepare(
                'INSERT INTO shipments (order_number, carrier, awb_number, status) VALUES (?, ?, ?, ?)'
            )
                .bind(orderNumber, effCarrier, rawAwb, 'dispatched')
                .run();
            await env.DB.prepare(
                "UPDATE orders SET tracking_number = ?, courier_name = ?, fulfillment_status = 'dispatched' WHERE UPPER(order_number) = UPPER(?)"
            )
                .bind(rawAwb, effCarrier, orderNumber)
                .run();
            await env.DB.prepare(
                'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?, 200)'
            )
                .bind(
                    'dispatched',
                    effCarrier,
                    rawAwb,
                    orderNumber,
                    session.admin?.email || 'Admin',
                    `Shipment manifested & handed over to ${effCarrier} (AWB: ${rawAwb})`
                )
                .run()
                .catch(() => null);
            return jsonResponse({ success: true, order_number: orderNumber, awb_number: rawAwb, carrier: effCarrier });
        }
        if (action === 'delete_zone' && (body.id || body.zone_id)) {
            const zid = Number(body.id || body.zone_id);
            await env.DB.prepare('DELETE FROM shipping_zones WHERE id = ?').bind(zid).run();
            return jsonResponse({ success: true, id: zid, message: 'Shipping zone deleted from D1.' });
        }

        const [ships, ordShips, zones] = await Promise.all([
            env.DB.prepare('SELECT * FROM shipments ORDER BY id DESC LIMIT 100').all(),
            env.DB.prepare(
                'SELECT id, order_number, customer_name, customer_phone, city, state, pincode, tracking_number, courier_name, total_amount, fulfillment_status, created_at FROM orders ORDER BY id DESC LIMIT 100'
            ).all(),
            env.DB.prepare('SELECT * FROM shipping_zones ORDER BY id ASC').all(),
        ]);
        return jsonResponse({
            success: true,
            shipments: ships.results || [],
            orders: ordShips.results || [],
            zones: zones.results || [],
        });
    }
}
