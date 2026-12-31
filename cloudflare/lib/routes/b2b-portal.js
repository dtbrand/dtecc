/**
 * DT Brand's API Domain Module: B2B Portals (Wholesale, Reseller, Retailer)
 * Owns: /api/wholesale.php, /api/reseller.php, /api/retailer.php
 */

import {
    buildLiveCatalogTaxonomy,
    checkRateLimit,
    computeB2bDashboardSummary,
    csvCell,
    enrichB2bOrders,
    ensureB2bAndLinkSchema,
    ensurePersonalLinkForUser,
    getTicketsForCustomer,
    getWalletForCustomer,
    hashPassword,
    jsonResponse,
    logAudit,
    normalizePhone10,
    normalizeProduct,
    pushNotification,
    readRequestBody,
    resolveRegisteredNotificationRecipient,
    resolveVariantPrice,
    submitWalletRequest,
    verifyPassword,
} from '../utils.js';
import { sendTransactionalEmail } from '../storage.js';

function parseResaleMeta(notes, totalAmount) {
    const dtCost = Math.round(Number(totalAmount || 0) * 100) / 100;
    const noteText = String(notes || '');
    const sellMatch = noteText.match(/(?:Resale\s+Sell|Sell)\s*:\s*(?:₹|Rs\.?\s*)?([0-9]+(?:\.[0-9]+)?)/i);
    const marginMatch = noteText.match(/Est\.?\s*Margin\s*:\s*(?:₹|Rs\.?\s*)?(-?[0-9]+(?:\.[0-9]+)?)/i);
    const parsedSell = sellMatch ? Number(sellMatch[1]) : 0;
    const parsedMargin = marginMatch ? Number(marginMatch[1]) : null;
    let sellPrice = 0;
    if (Number.isFinite(parsedSell) && parsedSell > 0) {
        sellPrice = Math.round(parsedSell * 100) / 100;
    } else if (parsedMargin !== null && Number.isFinite(parsedMargin)) {
        const implied = Math.round((dtCost + parsedMargin) * 100) / 100;
        if (implied > 0) sellPrice = implied;
    }
    const hasSell = sellPrice > 0;
    const profit = hasSell ? Math.round((sellPrice - dtCost) * 100) / 100 : 0;
    return { dtCost, sellPrice, profit, hasSell };
}

function reconcileResellerCrmWithOrders(crmRows, orders, resellerUser, _commRate) {
    const ownerPhone10 = normalizePhone10(resellerUser?.phone || '');
    const ownerNameNorm = String(resellerUser?.name || '').trim().toLowerCase();

    const customers = (Array.isArray(crmRows) ? crmRows : []).map((c) => {
        let parsed = null;
        try {
            parsed = JSON.parse(c.notes || '{}');
        } catch {
            parsed = null;
        }
        return {
            ...c,
            id: Number(c.id),
            notes: Array.isArray(parsed?.notes) ? parsed.notes : [],
            followups: Array.isArray(parsed?.followups) ? parsed.followups : [],
            tags: Array.isArray(parsed?.tags) ? parsed.tags : ['Regular'],
            totalOrders: 0,
            totalPurchase: 0,
            totalProfit: 0,
            lastOrder: '',
            lastProductId: 0,
            lastOrderNumber: '',
            matched_order_numbers: [],
            purchased_products: [],
            _prodMap: new Map(),
        };
    });

    const byPhone10 = new Map();
    const byNameNorm = new Map();
    for (const c of customers) {
        const p10 = normalizePhone10(c.whatsapp || c.mobile || c.phone || '');
        if (p10.length === 10 && !byPhone10.has(p10)) byPhone10.set(p10, c);
        const nm = String(c.name || '').trim().toLowerCase();
        if (nm && !byNameNorm.has(nm)) byNameNorm.set(nm, c);
    }

    const orderStats = {
        total_orders: 0,
        customer_orders_count: 0,
        self_orders_count: 0,
        unmatched_customer_orders_count: 0,
    };

    const parseOrderMargin = (o) => {
        const meta = parseResaleMeta(o.notes, o.total_amount);
        return meta.hasSell ? Math.round(meta.profit) : 0;
    };

    for (const o of Array.isArray(orders) ? orders : []) {
        const stLow = String(o.fulfillment_status || o.status || '').toLowerCase();
        const isCancelled = stLow.includes('cancel') || stLow.includes('return') || stLow.includes('refund');
        const shipPhone10 = normalizePhone10(o.shipping_phone || o.customer_phone || '');
        const shipNameNorm = String(o.shipping_name || o.customer_name || '').trim().toLowerCase();
        const matchesOwnerExactly =
            ownerPhone10.length === 10 &&
            shipPhone10 === ownerPhone10 &&
            (!ownerNameNorm || !shipNameNorm || shipNameNorm === ownerNameNorm);
        const isDropship = Boolean(o.is_reseller_dropship) && !matchesOwnerExactly;
        const meta = parseResaleMeta(o.notes, o.total_amount);

        o.order_scope = isDropship ? 'customer' : 'self';
        o.dt_cost = meta.dtCost;
        o.customer_selling_price = isDropship && meta.hasSell ? meta.sellPrice : 0;
        o.has_custom_sell_price = isDropship && meta.hasSell;
        o.estimated_margin = isDropship && meta.hasSell ? meta.profit : 0;
        o.crm_customer_id = 0;
        o.crm_customer_name = '';

        if (!isCancelled) orderStats.total_orders++;
        if (!isDropship) {
            if (!isCancelled) orderStats.self_orders_count++;
            continue;
        }
        if (!isCancelled) orderStats.customer_orders_count++;

        let matched = null;
        if (shipPhone10.length === 10 && shipPhone10 !== ownerPhone10 && byPhone10.has(shipPhone10)) {
            matched = byPhone10.get(shipPhone10);
        } else if (shipNameNorm && shipNameNorm !== ownerNameNorm && byNameNorm.has(shipNameNorm)) {
            matched = byNameNorm.get(shipNameNorm);
        }
        if (!matched) {
            if (!isCancelled) orderStats.unmatched_customer_orders_count++;
            continue;
        }

        o.crm_customer_id = matched.id;
        o.crm_customer_name = String(matched.name || '');

        if (isCancelled) continue;

        const ordAmt = Number(o.total_amount || o.total || 0);
        const ordProfit = parseOrderMargin(o);
        const ordDateRaw = String(o.created_at || o.date || '').split(' ')[0];
        const ordNum = String(o.order_number || o.id || '');
        matched.totalOrders += 1;
        matched.totalPurchase = Math.round((matched.totalPurchase + ordAmt) * 100) / 100;
        matched.totalProfit = Math.round((matched.totalProfit + ordProfit) * 100) / 100;
        if (ordNum) matched.matched_order_numbers.push(ordNum);
        if (!matched.lastOrder || (ordDateRaw && ordDateRaw > matched.lastOrder)) {
            matched.lastOrder = ordDateRaw;
            matched.lastOrderNumber = ordNum;
        }
        for (const it of Array.isArray(o.items) ? o.items : []) {
            const pid = Number(it.product_id || 0);
            const title = String(it.product_title || it.title || it.name || 'Saree').trim();
            const color = String(it.variant_color || it.color || '').trim();
            const size = String(it.variant_size || it.size || '').trim();
            const sku = String(it.sku || '').trim();
            const varPhoto = String(it.variant_image || it.image || it.primary_image || '').trim();
            const key = `${pid > 0 ? pid : title.toLowerCase()}::${color.toLowerCase()}::${size.toLowerCase()}`;
            if (!matched.lastProductId && pid > 0) matched.lastProductId = pid;
            const prev = matched._prodMap.get(key) || {
                product_id: pid,
                title,
                color,
                size,
                sku,
                image: varPhoto,
                qty: 0,
                total_spend: 0,
                last_date: ordDateRaw,
            };
            if (!prev.image && varPhoto) prev.image = varPhoto;
            prev.qty += Math.max(1, Number(it.quantity || it.qty || 1));
            prev.total_spend = Math.round((prev.total_spend + Number(it.total_price || it.amount || 0)) * 100) / 100;
            if (ordDateRaw && (!prev.last_date || ordDateRaw > prev.last_date)) prev.last_date = ordDateRaw;
            matched._prodMap.set(key, prev);
        }
    }

    for (const c of customers) {
        c.purchased_products = Array.from(c._prodMap.values()).sort((a, b) => b.qty - a.qty);
        delete c._prodMap;
    }

    return { crmCustomers: customers, orderStats };
}

export async function handleB2bPortalRoutes(request, url, env, session, channel, deps) {
    const { requireAdmin, formatAuthUser, normalizeCustomerType } = deps;
    return handleB2bPortalApi(request, url, env, session, channel);

function checkB2bChannelRole(session, channel) {
    if (session.isAdmin) return { allowed: true, targetUserId: Number(session.user?.id || 0) };
    if (!session.user) return { allowed: false, status: 401, message: 'Authentication required. Please sign in.' };
    const t = normalizeCustomerType(session.user.type);
    const ok =
        (channel === 'wholesale' && t === 'wholesale') ||
        (channel === 'retailer' && t === 'retailer') ||
        (channel === 'reseller' && t === 'reseller');
    if (!ok) {
        return {
            allowed: false,
            status: 403,
            message: `Access restricted: your account (${t}) does not match the ${channel} B2B portal.`,
        };
    }
    return { allowed: true, targetUserId: Number(session.user.id) };
}

function authorizeB2bOrderView(action, rawOrderKey, ord, session, inputPhone) {
    if (session.isAdmin) return true;
    const uid = Number(session.user?.id || 0);
    if (uid > 0 && Number(ord.customer_id || 0) === uid) return true;
    const authPhone = normalizePhone10(session.user?.phone || '');
    const ordPhone = normalizePhone10(ord.customer_phone || '');
    if (uid > 0 && authPhone.length === 10 && ordPhone === authPhone) return true;
    if (action === 'track_order' && rawOrderKey && !/^\d+$/.test(rawOrderKey)) {
        const inDigits = normalizePhone10(inputPhone);
        if (inDigits.length === 10 && ordPhone === inDigits) return true;
    }
    return false;
}

async function handleB2bPortalApi(request, url, env, session, channel) {
    await ensureB2bAndLinkSchema(env);
    const body = request.method === 'GET' ? {} : await readRequestBody(request);
    const action = String(url.searchParams.get('action') || body.action || 'get_dashboard').trim();

    if (action === 'check_status' && channel === 'retailer') {
        if (!session.user && !session.isAdmin) {
            return jsonResponse({ success: false, message: 'Authentication required to check KYC status.' }, 401);
        }
        const rawPhone = normalizePhone10(body.phone || url.searchParams.get('phone') || '');
        const authPhone = normalizePhone10(session.user?.phone || '');
        const targetPhone = session.isAdmin ? rawPhone || authPhone : authPhone;
        if (!session.isAdmin && rawPhone && authPhone && rawPhone !== authPhone) {
            return jsonResponse({ success: false, message: 'Forbidden: you can only check your own KYC status.' }, 403);
        }
        if (!targetPhone) {
            return jsonResponse({ success: true, kyc_status: 'unverified', is_verified: false, tier: null });
        }
        const cust = await env.DB.prepare(
            'SELECT id, kyc_status, status, tier FROM customers WHERE phone = ? OR phone = ? OR phone = ? LIMIT 1'
        )
            .bind(targetPhone, `+91${targetPhone}`, `91${targetPhone}`)
            .first();
        return jsonResponse({
            success: true,
            kyc_status: cust?.kyc_status || 'unverified',
            is_verified: Boolean(cust && String(cust.kyc_status || '').toLowerCase() === 'verified'),
            tier: cust?.tier || null,
        });
    }

    if (action === 'calculate_lot' && channel === 'wholesale') {
        const wsAuth = checkB2bChannelRole(session, 'wholesale');
        if (!wsAuth.allowed) {
            return jsonResponse({ success: false, message: wsAuth.message }, wsAuth.status || 403);
        }
        const productId = Number(body.product_id || url.searchParams.get('product_id') || 0);
        const lotType = String(body.lot_type || url.searchParams.get('lot_type') || 'half_set');
        if (productId <= 0) return jsonResponse({ success: false, message: 'Product ID is required' }, 400);
        const row = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(productId).first();
        if (!row) return jsonResponse({ success: false, message: 'Product not found' }, 404);
        const prod = normalizeProduct(row, 'wholesale');
        const qtyMap = {
            single: Number(row.moq_single || 1),
            half_set: Number(row.moq_half_set || 4),
            full_set: Number(row.moq_full_set || 8),
            master_bale: Number(row.moq_master_bale || 24),
        };
        const pcs = Object.hasOwn(qtyMap, lotType) ? qtyMap[lotType] : 4;
        const unit =
            lotType === 'full_set' && Number(prod.full_set_wholesale_price || 0) > 0
                ? Number(prod.full_set_wholesale_price)
                : Number(prod.wholesale_price || prod.effective_price || 0);
        const total = Math.round(unit * pcs * 100) / 100;
        const gst = Math.round(total * 0.05 * 100) / 100;
        return jsonResponse({
            success: true,
            product_id: productId,
            lot_type: lotType,
            pieces: pcs,
            unit_rate: unit,
            subtotal: total,
            gst_amount: gst,
            grand_total: Math.round((total + gst) * 100) / 100,
        });
    }

    if ((action === 'calculate' || action === 'calculate_margin') && channel === 'reseller') {
        const rsAuth = checkB2bChannelRole(session, 'reseller');
        if (!rsAuth.allowed) {
            return jsonResponse({ success: false, message: rsAuth.message }, rsAuth.status || 403);
        }
        const productId = Number(body.product_id || url.searchParams.get('product_id') || 0);
        const rawMargin = Number(body.margin_percent ?? url.searchParams.get('margin_percent') ?? 15);
        const marginPct = Math.max(5, Math.min(50, Number.isFinite(rawMargin) ? rawMargin : 15));
        if (productId <= 0) return jsonResponse({ success: false, message: 'Product ID is required' }, 400);
        const row = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(productId).first();
        if (!row) return jsonResponse({ success: false, message: 'Product not found' }, 404);
        if (String(row.selling_type || 'single_piece') === 'full_set') {
            return jsonResponse(
                {
                    success: false,
                    message:
                        'Full Set products are exclusive to Wholesale & Retail trade channels. Resellers can only share single-piece catalog items.',
                },
                403
            );
        }
        const prod = normalizeProduct(row, 'reseller');
        const base = Number(prod.reseller_price || prod.retail_price || 0);
        const profit = Math.round(base * (marginPct / 100) * 100) / 100;
        const finalPrice = Math.round((base + profit) * 100) / 100;
        const pLink = session.user ? await ensurePersonalLinkForUser(env, session.user, url.origin) : null;
        const refQuery = pLink ? `&ref=${encodeURIComponent(pLink.code)}` : '';
        const shareUrl = `${url.origin}/product.php?id=${prod.id}${refQuery}`;
        const userName = session.user?.name || 'Reseller Partner';
        return jsonResponse({
            success: true,
            product: {
                id: prod.id,
                name: prod.title,
                reseller_base_price: base,
                margin_percent: marginPct,
                reseller_profit: profit,
                final_customer_price: finalPrice,
                smart_share_url: shareUrl,
                personal_link_url: pLink?.url || shareUrl,
                whatsapp_share_text: `*Exclusive Pure Silk Handloom Collection*\n\n*Product:* ${prod.title}\n*Fabric:* ${prod.fabric || 'Pure Silk'}\n*Special Boutique Price:* ₹${finalPrice.toLocaleString('en-IN')} / pc\n\nShop privately via: ${pLink?.url || shareUrl}\n— ${userName} (DT Brand's Verified Partner)`,
            },
        });
    }

    if (action === 'get_order_details' || action === 'track_order') {
        const orderKey = String(
            body.order_id ||
                body.id ||
                url.searchParams.get('id') ||
                url.searchParams.get('order_id') ||
                url.searchParams.get('order_number') ||
                ''
        ).trim();
        if (!orderKey) return jsonResponse({ success: false, error: 'Order ID or order number required' }, 400);
        // Authenticated get_order_details must match the portal role (unless admin)
        if (action === 'get_order_details' && !session.isAdmin) {
            const detailRoleGate = checkB2bChannelRole(session, channel);
            if (!detailRoleGate.allowed) {
                return jsonResponse(
                    { success: false, error: detailRoleGate.message, message: detailRoleGate.message },
                    detailRoleGate.status
                );
            }
        }
        // Rate-limit unauthenticated track_order to stop order/phone enumeration
        const isUnauthTrack = action === 'track_order' && !session.user && !session.isAdmin;
        if (isUnauthTrack) {
            const clientIp = request.headers.get('cf-connecting-ip') || 'unknown';
            const rl = await checkRateLimit(env, `track_ord:${clientIp}`, 20, 300).catch(() => ({
                limited: false,
                retryAfter: 0,
            }));
            if (rl && rl.limited) {
                return jsonResponse(
                    {
                        success: false,
                        rate_limited: true,
                        error: `Too many tracking attempts. Please wait ${rl.retryAfter || 60} seconds and try again.`,
                    },
                    429,
                    { 'retry-after': String(rl.retryAfter || 60) }
                );
            }
        }
        const ord = await env.DB.prepare('SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1')
            .bind(Number(orderKey) || -1, orderKey)
            .first();
        if (!ord) return jsonResponse({ success: false, error: 'Order not found' }, 404);
        const inputPhone = String(body.phone || url.searchParams.get('phone') || '').trim();
        if (!authorizeB2bOrderView(action, orderKey, ord, session, inputPhone)) {
            return jsonResponse(
                { success: false, error: 'Access denied. Order details are restricted to the verified owner.' },
                403
            );
        }
        const enriched = await enrichB2bOrders(env, [ord]);
        const enrichedOrd = enriched[0] || ord;
        // Minimize PII returned for unauthenticated order tracking lookups
        if (isUnauthTrack) {
            return jsonResponse({
                success: true,
                order: {
                    id: enrichedOrd.id,
                    order_number: enrichedOrd.order_number,
                    status: enrichedOrd.status,
                    fulfillment_status: enrichedOrd.fulfillment_status,
                    order_state: enrichedOrd.order_state,
                    payment_status: enrichedOrd.payment_status,
                    tracking_number: enrichedOrd.tracking_number || '',
                    courier_name: enrichedOrd.courier_name || '',
                    city: enrichedOrd.shipping_city || enrichedOrd.city || '',
                    state: enrichedOrd.shipping_state || enrichedOrd.state || '',
                    total_amount: enrichedOrd.total_amount,
                    created_at: enrichedOrd.created_at,
                    timeline: enrichedOrd.timeline || [],
                    items: (enrichedOrd.items || []).map((it) => ({
                        product_name: it.product_title || it.name || 'Handloom Silk Saree',
                        quantity: Number(it.quantity || it.qty || 1),
                        image: it.primary_image || it.image || '',
                    })),
                },
            });
        }
        return jsonResponse({
            success: true,
            order: {
                ...enrichedOrd,
                items: (enrichedOrd.items || []).map((it) => ({
                    ...it,
                    product_name: it.product_title || it.name || 'Handloom Silk Saree',
                    image: it.primary_image || it.image || '',
                })),
            },
        });
    }

    if (action === 'apply_kyc' && channel === 'retailer') {
        if (session.user && !session.isAdmin) {
            const kycRoleGate = checkB2bChannelRole(session, 'retailer');
            if (!kycRoleGate.allowed) {
                return jsonResponse(
                    { success: false, error: kycRoleGate.message, message: kycRoleGate.message },
                    kycRoleGate.status
                );
            }
        }
        const name = String(body.name || session.user?.name || '').trim();
        const shopName = String(body.shop_name || body.business_name || '').trim();
        const phone = normalizePhone10(body.phone || session.user?.phone || '');
        const email = String(body.email || session.user?.email || '')
            .trim()
            .toLowerCase();
        const gstin = String(body.gstin || '')
            .trim()
            .toUpperCase();
        if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
            return jsonResponse({ success: false, message: 'Please enter a valid 15-character GSTIN.' }, 400);
        }
        const pan = String(body.pan || '')
            .trim()
            .toUpperCase();
        if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
            return jsonResponse({ success: false, message: 'Please enter a valid 10-character PAN.' }, 400);
        }
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        if (!name || phone.length < 10) {
            return jsonResponse({ success: false, error: 'Customer name and valid 10-digit phone required' }, 400);
        }
        const existing = await env.DB.prepare(
            'SELECT id FROM customers WHERE phone = ? OR phone = ? OR phone = ? LIMIT 1'
        )
            .bind(phone, `+91${phone}`, `91${phone}`)
            .first();
        if (existing) {
            if (!session.isAdmin && Number(existing.id) !== Number(session.user?.id || 0)) {
                return jsonResponse(
                    { success: false, error: 'This phone is already registered. Please sign in to submit KYC.' },
                    401
                );
            }
            await env.DB.prepare(
                "UPDATE customers SET name = ?, business_name = COALESCE(NULLIF(?, ''), business_name), email = COALESCE(NULLIF(?, ''), email), gstin = COALESCE(NULLIF(?, ''), gstin), pan = COALESCE(NULLIF(?, ''), pan), city = COALESCE(NULLIF(?, ''), city), state = COALESCE(NULLIF(?, ''), state), kyc_status = 'pending' WHERE id = ?"
            )
                .bind(name, shopName, email, gstin, pan, city, state, existing.id)
                .run();
        } else {
            return jsonResponse(
                { success: false, error: 'Please create and sign in to your account before submitting KYC.' },
                401
            );
        }
        return jsonResponse({
            success: true,
            message: 'B2B Retailer KYC submitted for verification.',
            status: 'pending',
            phone,
        });
    }

    if (action === 'admin_list_tickets' || action === 'admin_reply_ticket' || action === 'admin_delete_ticket') {
        const deny = requireAdmin(session, 'manage support tickets');
        if (deny) return deny;
        await ensureB2bAndLinkSchema(env);
        if (action === 'admin_list_tickets') {
            const rows = await env.DB.prepare('SELECT * FROM support_tickets ORDER BY id DESC LIMIT 200').all();
            return jsonResponse({ success: true, tickets: rows.results || [] });
        }
        if (action === 'admin_reply_ticket') {
            const tid = Number(body.ticket_id || body.id || 0);
            const cid = Number(body.customer_id || 0);
            const replyText = String(body.admin_reply || body.reply || '').trim();
            const nextStatus = String(body.status || 'Resolved').trim() || 'Resolved';
            if (!replyText) return jsonResponse({ success: false, message: 'Reply text is required.' }, 400);
            if (tid > 0) {
                const upd = await env.DB.prepare(
                    'UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
                )
                    .bind(replyText, nextStatus, tid)
                    .run();
                if (Number(upd.meta?.changes || 0) === 0) {
                    return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
                }
            } else if (cid > 0 && body.allow_bulk === true) {
                await env.DB.prepare(
                    'UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                )
                    .bind(replyText, nextStatus, cid)
                    .run();
            } else {
                return jsonResponse({ success: false, message: 'ticket_id is required (or pass allow_bulk: true with customer_id).' }, 400);
            }
            const tickets = cid > 0 ? await getTicketsForCustomer(env, cid) : [];
            return jsonResponse({ success: true, message: 'Support ticket reply updated.', tickets });
        }
        if (action === 'admin_delete_ticket') {
            const tid = Number(body.ticket_id || body.id || 0);
            const cid = Number(body.customer_id || 0);
            if (tid > 0) {
                const del = await env.DB.prepare('DELETE FROM support_tickets WHERE id = ?').bind(tid).run();
                if (Number(del.meta?.changes || 0) === 0) {
                    return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
                }
            } else if (cid > 0 && body.allow_bulk === true) {
                await env.DB.prepare('DELETE FROM support_tickets WHERE customer_id = ?').bind(cid).run();
            } else if (!body.cleanup_orphans) {
                return jsonResponse({ success: false, message: 'ticket_id is required (or pass allow_bulk: true with customer_id).' }, 400);
            }
            if (body.cleanup_orphans) {
                await env.DB.prepare('DELETE FROM support_tickets WHERE customer_id NOT IN (SELECT id FROM customers)')
                    .run()
                    .catch(() => {});
            }
            return jsonResponse({ success: true, message: 'Support ticket deleted cleanly.' });
        }
    }

    const roleGate = checkB2bChannelRole(session, channel);
    if (!roleGate.allowed) {
        return jsonResponse({ success: false, error: roleGate.message, message: roleGate.message }, roleGate.status);
    }
    let userId = Number(roleGate.targetUserId || 0);
    if (session.isAdmin && (body.user_id || url.searchParams.get('user_id'))) {
        userId = Number(body.user_id || url.searchParams.get('user_id'));
    }

    if (action === 'get_dashboard') {
        const cust =
            userId > 0
                ? await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(userId).first()
                : null;
        const phone10 = normalizePhone10(cust?.phone || '');
        const [ordRes, addrRes, wallet, tickets, personalLink, taxonomy, prodRows, crmRes] = await Promise.all([
            userId > 0
                ? (phone10.length === 10
                      ? env.DB.prepare(
                            "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 250"
                        ).bind(userId, `%${phone10}`)
                      : env.DB.prepare(
                            "SELECT * FROM orders WHERE customer_id = ? AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 250"
                        ).bind(userId)
                  ).all()
                : Promise.resolve({ results: [] }),
            userId > 0
                ? env.DB.prepare('SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC')
                      .bind(userId)
                      .all()
                : Promise.resolve({ results: [] }),
            getWalletForCustomer(env, userId),
            getTicketsForCustomer(env, userId, channel),
            cust ? ensurePersonalLinkForUser(env, cust, url.origin) : Promise.resolve(null),
            buildLiveCatalogTaxonomy(env, { channel }),
            env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC")
                .all()
                .catch(() => ({ results: [] })),
            channel === 'reseller' && userId > 0
                ? env.DB.prepare(
                      'SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200'
                  )
                      .bind(userId)
                      .all()
                      .catch(() => ({ results: [] }))
                : Promise.resolve({ results: [] }),
        ]);
        const orders = await enrichB2bOrders(env, ordRes.results || []);
        const filteredRawProds = (prodRows.results || []).filter(
            (r) => !(channel === 'reseller' && String(r.selling_type || '').toLowerCase() === 'full_set')
        );
        const liveProducts = filteredRawProds.map((r) => normalizeProduct(r, channel));
        if (filteredRawProds.length > 0) {
            const rawByPid = new Map(filteredRawProds.map((r) => [Number(r.id), r]));
            const pIds = filteredRawProds.map((r) => Number(r.id)).filter((n) => n > 0);
            const varsByPid = new Map();
            for (let i = 0; i < pIds.length; i += 80) {
                const chunk = pIds.slice(i, i + 80);
                const ph = chunk.map(() => '?').join(',');
                const vRes = await env.DB.prepare(
                    `SELECT pv.*, pc.name AS joined_color_name, pc.hex_code AS joined_color_hex, ps.name AS joined_size_name
                     FROM product_variants pv
                     LEFT JOIN product_colors pc ON pc.id = pv.color_id
                     LEFT JOIN product_sizes ps ON ps.id = pv.size_id
                     WHERE pv.product_id IN (${ph})
                     ORDER BY pv.product_id ASC, pv.id ASC`
                )
                    .bind(...chunk)
                    .all()
                    .catch(() => ({ results: [] }));
                for (const v of vRes.results || []) {
                    const pid = Number(v.product_id || 0);
                    if (!varsByPid.has(pid)) varsByPid.set(pid, []);
                    varsByPid.get(pid).push(v);
                }
            }
            for (const prod of liveProducts) {
                const pid = Number(prod.id || 0);
                const rawP = rawByPid.get(pid) || prod;
                const colorHexMap = {};
                const variantColors = [];
                const variantSizes = [];
                const normalizedVariants = (varsByPid.get(pid) || []).map((v) => {
                    const cName = String(v.color_name || v.joined_color_name || '').trim();
                    const sName = String(v.size_name || v.joined_size_name || '').trim();
                    const cHex = String(v.color_hex || v.joined_color_hex || '').trim();
                    if (cName && cHex) colorHexMap[cName] = cHex;
                    if (cName && !variantColors.includes(cName)) variantColors.push(cName);
                    if (sName && !variantSizes.includes(sName)) variantSizes.push(sName);
                    const vPrice = resolveVariantPrice(v, rawP, channel);
                    return {
                        id: Number(v.id),
                        variant_id: Number(v.id),
                        product_id: pid,
                        color_id: v.color_id ? Number(v.color_id) : null,
                        color_name: cName,
                        color: cName,
                        color_hex: cHex,
                        size_id: v.size_id ? Number(v.size_id) : null,
                        size_name: sName,
                        size: sName,
                        sku: String(v.sku || prod.sku || '').trim(),
                        stock_qty: Math.max(0, Number(v.stock_qty || 0)),
                        mrp: Number(v.mrp || prod.mrp || 0),
                        price: Number(vPrice || prod.effective_price || 0),
                        mcq_ratio: Math.max(1, Number(v.mcq_ratio || 1)),
                        status: String(v.status || 'active').trim().toLowerCase(),
                        image: String(v.image || '').trim(),
                    };
                });
                prod.variants = normalizedVariants;
                if (Object.keys(colorHexMap).length > 0) prod.color_hex_map = colorHexMap;
                if (variantColors.length > 0) prod.colors = variantColors;
                if (variantSizes.length > 0) prod.sizes = variantSizes;
            }
        }
        const commRate = Number(cust?.commission_rate || 15) || 15;
        if (channel === 'reseller') {
            for (const o of orders) {
                o.channel = 'reseller';
                const rm = parseResaleMeta(o.notes, o.total_amount);
                o.dt_cost = rm.dtCost;
                o.customer_selling_price = rm.hasSell ? rm.sellPrice : 0;
                o.has_custom_sell_price = rm.hasSell;
                o.estimated_margin = rm.hasSell ? rm.profit : 0;
            }
        }
        const reconciledCrm =
            channel === 'reseller' && userId > 0
                ? reconcileResellerCrmWithOrders(crmRes.results || [], orders, cust, commRate)
                : { crmCustomers: [], orderStats: { total_orders: orders.length, customer_orders_count: 0, self_orders_count: orders.length, unmatched_customer_orders_count: 0 } };
        const crmCustomers = reconciledCrm.crmCustomers;
        const summary = computeB2bDashboardSummary(orders, cust, wallet, channel);
        return jsonResponse({
            success: true,
            channel,
            is_logged_in: Boolean(cust),
            user: cust ? formatAuthUser(cust) : null,
            kpis: summary.kpis,
            monthly: summary.monthly,
            orders,
            addresses: addrRes.results || [],
            wallet,
            tickets,
            personal_link: personalLink,
            crm_customers: crmCustomers,
            reseller_order_stats: reconciledCrm.orderStats,
            categories: taxonomy.categories,
            available_categories: taxonomy.available_categories,
            subcategories: taxonomy.subcategories,
            available_subcategories: taxonomy.available_subcategories,
            products: liveProducts,
        });
    }

    if (action === 'get_orders') {
        if (userId <= 0) return jsonResponse({ success: true, count: 0, orders: [] });
        const cust = await env.DB.prepare('SELECT phone, commission_rate FROM customers WHERE id = ? LIMIT 1')
            .bind(userId)
            .first();
        const phone10 = normalizePhone10(cust?.phone || '');
        const ordRes = await (
            phone10.length === 10
                ? env.DB.prepare(
                      "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 250"
                  ).bind(userId, `%${phone10}`)
                : env.DB.prepare(
                      "SELECT * FROM orders WHERE customer_id = ? AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 250"
                  ).bind(userId)
        ).all();
        const orders = await enrichB2bOrders(env, ordRes.results || []);
        const commRate = Number(cust?.commission_rate || 15) || 15;
        if (channel === 'reseller') {
            for (const o of orders) {
                o.channel = 'reseller';
                const rm = parseResaleMeta(o.notes, o.total_amount);
                o.dt_cost = rm.dtCost;
                o.customer_selling_price = rm.hasSell ? rm.sellPrice : 0;
                o.has_custom_sell_price = rm.hasSell;
                o.estimated_margin = rm.hasSell ? rm.profit : 0;
            }
        }
        return jsonResponse({ success: true, count: orders.length, orders });
    }

    if (action === 'get_profile') {
        const cust =
            userId > 0
                ? await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(userId).first()
                : null;
        const addrRes =
            userId > 0
                ? await env.DB.prepare(
                      'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
                  )
                      .bind(userId)
                      .all()
                : { results: [] };
        return jsonResponse({
            success: true,
            user: cust ? formatAuthUser(cust) : null,
            addresses: addrRes.results || [],
        });
    }

    if (action === 'update_profile') {
        if (userId <= 0)
            return jsonResponse(
                {
                    success: false,
                    error: 'Authenticated session required.',
                    message: 'Authenticated session required.',
                },
                401
            );
        const cur = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(userId).first();
        if (!cur)
            return jsonResponse({ success: false, error: 'Account not found.', message: 'Account not found.' }, 404);
        const name = String(body.name || cur.name || '').trim();
        const email = String(body.email ?? cur.email ?? '')
            .trim()
            .toLowerCase();
        const rawPhone = body.phone !== undefined ? String(body.phone || '').trim() : '';
        const normPhone = rawPhone ? normalizePhone10(rawPhone) : normalizePhone10(cur.phone || '');
        const phone = normPhone || cur.phone || '';
        const city = String(body.city ?? cur.city ?? '').trim();
        const state = String(body.state ?? cur.state ?? '').trim();
        if (!name)
            return jsonResponse(
                { success: false, error: 'Full name is required.', message: 'Full name is required.' },
                400
            );
        if (rawPhone && normPhone.length < 10) {
            return jsonResponse(
                {
                    success: false,
                    error: 'Please enter a valid 10-digit WhatsApp mobile number.',
                    message: 'Please enter a valid 10-digit WhatsApp mobile number.',
                },
                400
            );
        }
        if (phone && normPhone.length >= 10) {
            const dupPhone = await env.DB.prepare(
                "SELECT id FROM customers WHERE (phone = ? OR phone LIKE ?) AND phone != '' AND id != ? LIMIT 1"
            )
                .bind(normPhone, `%${normPhone}`, userId)
                .first();
            if (dupPhone) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'Mobile number already registered to another account.',
                        message: 'Mobile number already registered to another account.',
                    },
                    409
                );
            }
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'Please enter a valid email address.',
                    message: 'Please enter a valid email address.',
                },
                400
            );
        }
        if (email) {
            const dup = await env.DB.prepare(
                "SELECT id FROM customers WHERE LOWER(email) = ? AND email != '' AND id != ? LIMIT 1"
            )
                .bind(email, userId)
                .first();
            if (dup)
                return jsonResponse(
                    {
                        success: false,
                        error: 'Email already used by another account.',
                        message: 'Email already used by another account.',
                    },
                    409
                );
        }
        const curPw = String(body.current_password || '');
        const newPw = String(body.new_password || '');
        if (newPw) {
            if (newPw.length < 6)
                return jsonResponse(
                    {
                        success: false,
                        error: 'New password must be 6+ characters.',
                        message: 'New password must be 6+ characters.',
                    },
                    400
                );
            if (cur.password_hash && (!curPw || !(await verifyPassword(curPw, cur.password_hash)))) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'Current password is incorrect.',
                        message: 'Current password is incorrect.',
                    },
                    400
                );
            }
            await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?')
                .bind(await hashPassword(newPw), userId)
                .run();
        }
        await env.DB.prepare('UPDATE customers SET name = ?, phone = ?, email = ?, city = ?, state = ? WHERE id = ?')
            .bind(name, phone, email, city, state, userId)
            .run();
        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(userId).first();
        return jsonResponse({
            success: true,
            user: formatAuthUser(fresh || cur),
            message: 'Profile & WhatsApp details updated in live D1 database.',
        });
    }

    if (action === 'update_gst' || action === 'save_tax_profile') {
        if (userId <= 0) return jsonResponse({ success: false, error: 'Authenticated session required.' }, 401);
        const gstType = String(body.gst_type || 'gst').toLowerCase();
        const compName = String(body.company_name || body.business_name || '').trim();
        const gstin =
            gstType === 'gst'
                ? String(body.gstin || '')
                      .trim()
                      .toUpperCase()
                : '';
        if (gstType === 'gst' && (!gstin || !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin))) {
            return jsonResponse(
                { success: false, error: 'Valid 15-character GSTIN required (e.g. 24AAAAA0000A1Z5).' },
                400
            );
        }
        await env.DB.prepare(
            "UPDATE customers SET business_name = COALESCE(NULLIF(?, ''), business_name), gstin = ?, gst_verified = 0, kyc_status = CASE WHEN ? != '' THEN 'pending' ELSE kyc_status END WHERE id = ?"
        )
            .bind(compName, gstin, gstin, userId)
            .run();
        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(userId).first();
        return jsonResponse({
            success: true,
            user: formatAuthUser(fresh),
            message: gstin ? 'GST tax profile saved and queued for verification.' : 'Non-GST profile updated cleanly.',
        });
    }

    if (action === 'get_addresses') {
        const res =
            userId > 0
                ? await env.DB.prepare(
                      'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
                  )
                      .bind(userId)
                      .all()
                : { results: [] };
        return jsonResponse({ success: true, addresses: res.results || [] });
    }

    if (action === 'save_address') {
        if (userId <= 0) return jsonResponse({ success: false, error: 'Authenticated session required.' }, 401);
        const addrLine1 = String(body.address_line1 || body.address || '').trim();
        const addrLine2 = String(body.address_line2 || body.landmark || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const pincode = String(body.pincode || body.postal_code || '').trim();
        const recName = String(body.recipient_name || body.company_name || session.user?.name || '').trim();
        const phone = normalizePhone10(body.phone || session.user?.phone || '') || String(session.user?.phone || '');
        const rawType = String(body.address_type || (Number(body.is_billing) === 1 ? 'billing' : 'shipping'))
            .trim()
            .toLowerCase();
        const addrType = rawType === 'billing' ? 'billing' : rawType === 'warehouse' ? 'warehouse' : 'shipping';
        const editId = Number(body.id || body.address_id || 0);
        if (!addrLine1 || !city || !pincode) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Address line, city, and PIN code are required.',
                    error: 'Address line, city, and PIN code are required.',
                },
                400
            );
        }
        if (!/^[0-9]{6}$/.test(pincode)) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Please enter a valid 6-digit PIN code.',
                    error: 'Please enter a valid 6-digit PIN code.',
                },
                400
            );
        }
        const gstin = String(body.gstin || '')
            .trim()
            .toUpperCase();
        if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
            return jsonResponse({ success: false, message: 'Please enter a valid 15-character GSTIN.' }, 400);
        }
        const compName = String(body.company_name || '').trim();
        if (addrType === 'billing' && (compName || gstin)) {
            const curCust = await env.DB.prepare('SELECT gstin FROM customers WHERE id = ? LIMIT 1')
                .bind(userId)
                .first()
                .catch(() => null);
            const gstChanged = Boolean(gstin && gstin !== String(curCust?.gstin || '').trim().toUpperCase());
            if (gstChanged) {
                await env.DB.prepare(
                    "UPDATE customers SET business_name = COALESCE(NULLIF(?, ''), business_name), gstin = ?, gst_verified = 0, kyc_status = 'pending', city = ?, state = COALESCE(NULLIF(?, ''), state) WHERE id = ?"
                )
                    .bind(compName, gstin, city, state, userId)
                    .run();
            } else {
                await env.DB.prepare(
                    "UPDATE customers SET business_name = COALESCE(NULLIF(?, ''), business_name), city = ?, state = COALESCE(NULLIF(?, ''), state) WHERE id = ?"
                )
                    .bind(compName, city, state, userId)
                    .run();
            }
        }
        if (editId > 0) {
            const ownAddr = await env.DB.prepare('SELECT id FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1')
                .bind(editId, userId)
                .first();
            if (!ownAddr) {
                return jsonResponse({ success: false, message: 'Address not found.' }, 404);
            }
        }
        const cntRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ?')
            .bind(userId)
            .first();
        const makeDef =
            Number(body.is_default) === 1 ||
            body.is_default === true ||
            Number(body.is_default_shipping) === 1 ||
            body.is_default_shipping === true ||
            Number(cntRow?.c || 0) === 0
                ? 1
                : 0;
        if (makeDef === 1 && addrType !== 'billing') {
            await env.DB.prepare(
                "UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(userId)
                .run();
        }
        if (editId > 0) {
            await env.DB.prepare(
                'UPDATE addresses SET recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ?, address_type = ?, is_default = ? WHERE id = ? AND customer_id = ?'
            )
                .bind(
                    recName,
                    phone,
                    addrLine1,
                    addrLine2,
                    city,
                    state || 'Gujarat',
                    pincode,
                    addrType,
                    makeDef,
                    editId,
                    userId
                )
                .run();
        } else {
            await env.DB.prepare(
                'INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    userId,
                    recName,
                    phone,
                    addrLine1,
                    addrLine2,
                    city,
                    state || 'Gujarat',
                    pincode,
                    addrType,
                    makeDef
                )
                .run();
        }
        const listRes = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(userId)
            .all();
        return jsonResponse({
            success: true,
            addresses: listRes.results || [],
            message: 'Address saved to live D1 database.',
        });
    }

    if (action === 'set_default_shipping' || action === 'set_default_address') {
        const addressId = Number(body.address_id || body.id || 0);
        if (userId <= 0 || addressId <= 0)
            return jsonResponse({ success: false, message: 'Valid address ID required.' }, 400);
        const ownAddr = await env.DB.prepare('SELECT id FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1')
            .bind(addressId, userId)
            .first();
        if (!ownAddr) return jsonResponse({ success: false, message: 'Address not found.' }, 404);
        await env.DB.prepare("UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'")
            .bind(userId)
            .run();
        await env.DB.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?')
            .bind(addressId, userId)
            .run();
        const listRes = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(userId)
            .all();
        return jsonResponse({
            success: true,
            addresses: listRes.results || [],
            message: 'Default shipping destination updated!',
        });
    }

    if (action === 'delete_address' || action === 'delete') {
        const addressId = Number(body.address_id || body.id || 0);
        if (userId <= 0 || addressId <= 0)
            return jsonResponse({ success: false, message: 'Valid address ID required.' }, 400);
        const row = await env.DB.prepare(
            'SELECT id, address_type FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1'
        )
            .bind(addressId, userId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Address not found.' }, 404);
        if (String(row.address_type || '').toLowerCase() !== 'billing') {
            const cntRes = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(userId)
                .first();
            if (Number(cntRes?.c || 0) <= 1) {
                return jsonResponse({ success: false, message: 'At least one delivery address is required.' }, 400);
            }
        }
        await env.DB.prepare('DELETE FROM addresses WHERE id = ? AND customer_id = ?').bind(addressId, userId).run();
        if (String(row.address_type || '').toLowerCase() !== 'billing') {
            const defCheck = await env.DB.prepare(
                "SELECT id FROM addresses WHERE customer_id = ? AND address_type != 'billing' AND is_default = 1 LIMIT 1"
            )
                .bind(userId)
                .first();
            if (!defCheck) {
                await env.DB.prepare(
                    "UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE customer_id = ? AND address_type != 'billing' ORDER BY id DESC LIMIT 1)"
                )
                    .bind(userId)
                    .run()
                    .catch(() => {});
            }
        }
        const listRes = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(userId)
            .all();
        return jsonResponse({
            success: true,
            addresses: listRes.results || [],
            message: 'Address removed from Address Book.',
        });
    }

    if (action === 'get_wallet') {
        return jsonResponse({ success: true, wallet: await getWalletForCustomer(env, userId) });
    }

    if (action === 'get_bank_kyc') {
        if (userId <= 0) {
            return jsonResponse({ success: false, message: 'Authentication required to view Bank KYC.' }, 401);
        }
        const row = await env.DB.prepare(
            'SELECT id, name, business_name, pan, gstin, bank_account_holder, bank_name, bank_account_number, bank_ifsc, bank_branch, bank_upi_id, bank_account_type, bank_kyc_status, bank_kyc_note, bank_kyc_submitted_at, bank_kyc_verified_at FROM customers WHERE id = ? LIMIT 1'
        )
            .bind(userId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Partner account not found.' }, 404);
        const rawAcct = String(row.bank_account_number || '').replace(/\D+/g, '');
        const last4 = rawAcct.length >= 4 ? rawAcct.slice(-4) : '';
        const maskedAcct = rawAcct.length >= 4 ? `${'•'.repeat(Math.max(4, rawAcct.length - 4))}${last4}` : '';
        return jsonResponse({
            success: true,
            bank_kyc: {
                has_bank: Boolean(rawAcct && row.bank_ifsc),
                bank_account_holder: String(row.bank_account_holder || row.business_name || row.name || ''),
                bank_name: String(row.bank_name || ''),
                account_masked: maskedAcct,
                account_last4: last4,
                bank_ifsc: String(row.bank_ifsc || ''),
                bank_branch: String(row.bank_branch || ''),
                bank_upi_id: String(row.bank_upi_id || ''),
                bank_account_type: String(row.bank_account_type || 'savings').toLowerCase() === 'current' ? 'current' : 'savings',
                pan: String(row.pan || ''),
                gstin: String(row.gstin || ''),
                bank_kyc_status: String(row.bank_kyc_status || 'not_submitted').toLowerCase(),
                bank_kyc_note: String(row.bank_kyc_note || ''),
                bank_kyc_submitted_at: row.bank_kyc_submitted_at || null,
                bank_kyc_verified_at: row.bank_kyc_verified_at || null,
            },
        });
    }

    if (action === 'save_bank_kyc') {
        if (userId <= 0) {
            return jsonResponse({ success: false, message: 'Authentication required to update Bank KYC.' }, 401);
        }
        const existing = await env.DB.prepare(
            'SELECT id, bank_account_number, pan FROM customers WHERE id = ? LIMIT 1'
        )
            .bind(userId)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Partner account not found.' }, 404);

        const holder = String(body.bank_account_holder || body.account_holder || '').trim().slice(0, 120);
        const bankName = String(body.bank_name || '').trim().slice(0, 100);
        const acctRaw = String(body.bank_account_number || body.account_number || '').replace(/\s+/g, '');
        const acctConfirm = String(body.confirm_account_number || '').replace(/\s+/g, '');
        const ifsc = String(body.bank_ifsc || body.ifsc || '').trim().toUpperCase();
        const branch = String(body.bank_branch || body.branch || '').trim().slice(0, 100);
        const upi = String(body.bank_upi_id || body.upi_id || '').trim().slice(0, 80);
        const acctType = String(body.bank_account_type || 'savings').trim().toLowerCase() === 'current' ? 'current' : 'savings';
        const pan = String(body.pan || existing.pan || '').trim().toUpperCase();

        if (holder.length < 2) {
            return jsonResponse({ success: false, message: 'Please enter valid Account Holder Name.' }, 400);
        }
        if (bankName.length < 2) {
            return jsonResponse({ success: false, message: 'Please enter valid Bank Name.' }, 400);
        }
        let finalAcct = String(existing.bank_account_number || '').replace(/\D+/g, '');
        if (acctRaw) {
            if (!/^\d{9,18}$/.test(acctRaw)) {
                return jsonResponse({ success: false, message: 'Account Number must be 9 to 18 digits.' }, 400);
            }
            if (acctConfirm && acctConfirm !== acctRaw) {
                return jsonResponse({ success: false, message: 'Account Number and Confirm Account Number do not match.' }, 400);
            }
            finalAcct = acctRaw;
        }
        if (!/^\d{9,18}$/.test(finalAcct)) {
            return jsonResponse({ success: false, message: 'Valid 9–18 digit Bank Account Number is required.' }, 400);
        }
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
            return jsonResponse({ success: false, message: 'Please enter a valid 11-character Indian IFSC Code (e.g. HDFC0001234).' }, 400);
        }
        if (upi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(upi)) {
            return jsonResponse({ success: false, message: 'Please enter a valid UPI ID (e.g. name@okaxis).' }, 400);
        }
        if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
            return jsonResponse({ success: false, message: 'Please enter a valid 10-character PAN number.' }, 400);
        }

        const nowTs = new Date().toISOString().slice(0, 19).replace('T', ' ');
        // Auto-verify immediately once all strict server-side format validations pass (no admin approval wait required).
        // Client-supplied bank_kyc_status is always ignored.
        const autoNote = 'Auto-verified on save after format validation.';
        await env.DB.prepare(
            `UPDATE customers
             SET bank_account_holder = ?, bank_name = ?, bank_account_number = ?, bank_ifsc = ?,
                 bank_branch = ?, bank_upi_id = ?, bank_account_type = ?, pan = ?,
                 bank_kyc_status = 'verified', bank_kyc_note = ?,
                 bank_kyc_submitted_at = ?, bank_kyc_verified_at = ?
             WHERE id = ?`
        )
            .bind(holder, bankName, finalAcct, ifsc, branch, upi, acctType, pan, autoNote, nowTs, nowTs, userId)
            .run();

        const last4 = finalAcct.slice(-4);
        return jsonResponse({
            success: true,
            bank_kyc: {
                has_bank: true,
                bank_account_holder: holder,
                bank_name: bankName,
                account_masked: `${'•'.repeat(Math.max(4, finalAcct.length - 4))}${last4}`,
                account_last4: last4,
                bank_ifsc: ifsc,
                bank_branch: branch,
                bank_upi_id: upi,
                bank_account_type: acctType,
                pan,
                bank_kyc_status: 'verified',
                bank_kyc_note: autoNote,
                bank_kyc_submitted_at: nowTs,
                bank_kyc_verified_at: nowTs,
            },
            message: 'Bank KYC saved & auto-verified instantly!',
        });
    }

    if (action === 'wallet_topup_request' || action === 'wallet_withdraw_request') {
        if (userId <= 0)
            return jsonResponse({ success: false, error: 'Wallet requires an active partner account.' }, 401);
        const amount = Math.round(Number(body.amount || 0) * 100) / 100;
        const kind = action === 'wallet_withdraw_request' ? 'withdraw' : 'topup';
        if (!Number.isFinite(amount) || amount <= 0) {
            return jsonResponse({ success: false, error: 'invalid_amount', message: 'Please enter a valid positive amount.' }, 400);
        }
        if (kind === 'withdraw' && (amount < 10 || amount > 500000)) {
            return jsonResponse(
                { success: false, error: 'invalid_amount', message: 'Withdrawal amount must be between ₹10 and ₹5,00,000.' },
                400
            );
        }
        const payoutMode = String(body.payout_mode || body.mode || 'bank').trim().toLowerCase() === 'upi' ? 'upi' : 'bank';
        const clientReqId = String(body.client_request_id || body.idempotency_key || '').trim().slice(0, 64);
        let destSummary = '';

        if (kind === 'withdraw') {
            const bkRow = await env.DB.prepare(
                'SELECT bank_account_holder, bank_name, bank_account_number, bank_ifsc, bank_upi_id, bank_kyc_status FROM customers WHERE id = ? LIMIT 1'
            )
                .bind(userId)
                .first();
            if (!bkRow) {
                return jsonResponse({ success: false, message: 'Partner account not found.' }, 404);
            }
            const bkStatus = String(bkRow.bank_kyc_status || 'not_submitted').toLowerCase();
            if (bkStatus !== 'verified') {
                return jsonResponse(
                    {
                        success: false,
                        error: 'bank_kyc_required',
                        message: 'Please complete & save your Bank KYC details before requesting a withdrawal.',
                    },
                    422
                );
            }
            const rawAcct = String(bkRow.bank_account_number || '').replace(/\D+/g, '');
            const ifsc = String(bkRow.bank_ifsc || '').trim().toUpperCase();
            const upi = String(bkRow.bank_upi_id || '').trim();
            if (payoutMode === 'upi') {
                if (!upi || !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(upi)) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'bank_kyc_required',
                            message: 'Please save a valid UPI ID in Wallet → Bank KYC before requesting a UPI payout.',
                        },
                        422
                    );
                }
                destSummary = `UPI ${upi}`;
            } else {
                if (!/^\d{9,18}$/.test(rawAcct) || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'bank_kyc_required',
                            message: 'Please save your valid 9–18 digit Bank Account & IFSC in Wallet → Bank KYC before withdrawing.',
                        },
                        422
                    );
                }
                destSummary = `${String(bkRow.bank_name || 'Bank').trim()} ••••${rawAcct.slice(-4)} · ${ifsc}`;
            }
        }

        const extRef = String(body.reference || body.utr || body.transaction_id || '').trim();
        const userNote = String(body.note || '').trim().slice(0, 120);
        const baseNote =
            kind === 'topup'
                ? userNote || `${channel.toUpperCase()} wallet top-up via ${String(body.channel || 'UPI/RTGS').toUpperCase()}`
                : `${channel.toUpperCase()} payout → ${destSummary}${userNote ? ` | ${userNote}` : ''}`;
        const note = extRef && !baseNote.includes(extRef) ? `${baseNote} (${extRef})` : baseNote;
        const wRes = await submitWalletRequest(env, userId, kind, amount, note, clientReqId);
        if (!wRes.success) return jsonResponse({ ...wRes, message: wRes.error }, 400);

        // Live in-app bell, audit log, registered-profile email alert & optional signed payout webhook
        if (kind === 'withdraw' && !wRes.duplicate) {
            const refCode = String(wRes.reference || '');
            await pushNotification(env, {
                customer_id: userId,
                type: 'wallet',
                title: `Payout Request ₹${amount.toLocaleString('en-IN')}`,
                message: `Ref #${refCode} locked for ${destSummary}.`,
                link: `/${channel}.php`,
            }).catch(() => null);
            await logAudit(
                env,
                session.user?.email || session.user?.phone || `customer:${userId}`,
                'wallet_withdraw_request',
                'wallet',
                refCode || String(userId),
                `₹${amount} -> ${destSummary}`,
                request
            ).catch(() => null);

            const ownerRecip = await resolveRegisteredNotificationRecipient(env, {
                customerId: userId,
                session,
                category: 'transactional',
            }).catch(() => null);
            if (ownerRecip?.email) {
                await sendTransactionalEmail(env, {
                    to: ownerRecip.email,
                    subject: `Wallet Payout Request ₹${amount.toLocaleString('en-IN')} — ${refCode}`,
                    html: `<p>Namaste ${String(ownerRecip.name || 'Partner').replace(/</g, '&lt;')},</p><p>Your payout withdrawal request of <strong>₹${amount.toLocaleString('en-IN')}</strong> (Ref: <strong>${refCode}</strong>) to <strong>${destSummary.replace(/</g, '&lt;')}</strong> has been received and locked from your wallet balance.</p>`,
                    eventType: 'wallet_withdraw_request',
                    customerId: userId,
                    recipientSource: ownerRecip.recipient_source,
                }).catch(() => null);
            }

            const whUrl = String(env.WALLET_WEBHOOK_URL || '').trim();
            const whSec = String(env.WALLET_WEBHOOK_SECRET || env.NOTIFICATION_WEBHOOK_SECRET || '').trim();
            if (whUrl && /^https:\/\//i.test(whUrl) && whSec) {
                try {
                    const whPayload = JSON.stringify({
                        event: 'wallet.withdraw_requested',
                        reference: refCode,
                        channel,
                        customer_id: userId,
                        amount,
                        payout_mode: payoutMode,
                        destination_masked: destSummary,
                        timestamp: new Date().toISOString(),
                    });
                    const enc = new TextEncoder();
                    const key = await crypto.subtle.importKey('raw', enc.encode(whSec), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
                    const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(whPayload));
                    const whHeaders = {
                        'content-type': 'application/json',
                        'x-dt-signature': Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, '0')).join(''),
                    };
                    await fetch(whUrl, { method: 'POST', headers: whHeaders, body: whPayload, signal: AbortSignal.timeout(6000) }).catch(() => null);
                } catch {
                    // Non-blocking outbound webhook
                }
            }
        }

        return jsonResponse({
            success: true,
            reference: wRes.reference || '',
            duplicate: Boolean(wRes.duplicate),
            destination: destSummary || undefined,
            wallet: wRes.wallet,
            message:
                kind === 'topup'
                    ? `Wallet top-up request ₹${amount.toLocaleString('en-IN')} recorded for verification.`
                    : wRes.duplicate
                      ? `Payout request already submitted (Ref: ${wRes.reference}).`
                      : `Payout request ₹${amount.toLocaleString('en-IN')} submitted (${destSummary}) · Ref ${wRes.reference}`,
        });
    }

    if (action === 'get_rfqs' && channel === 'wholesale') {
        const sql = session.isAdmin
            ? 'SELECT * FROM quotations ORDER BY id DESC LIMIT 100'
            : 'SELECT * FROM quotations WHERE customer_id = ? ORDER BY id DESC LIMIT 50';
        const res = session.isAdmin ? await env.DB.prepare(sql).all() : await env.DB.prepare(sql).bind(userId).all();
        return jsonResponse({ success: true, quotations: res.results || [] });
    }

    if (action === 'submit_rfq' && channel === 'wholesale') {
        const rawItems = Array.isArray(body.items)
            ? body.items
            : Number(body.product_id || 0) > 0
              ? [
                    {
                        product_id: Number(body.product_id),
                        lot_type: String(body.lot_type || 'full_set'),
                        lots: Math.max(1, Number(body.lots || body.qty || 1)),
                    },
                ]
              : [];
        if (rawItems.length === 0) {
            return jsonResponse(
                { success: false, message: 'At least one SKU / lot is required for an RFQ quote.' },
                400
            );
        }
        let totalPieces = 0;
        let estSubtotal = 0;
        const notesList = [];
        const rfqPids = Array.from(new Set(rawItems.map((it) => Number(it.product_id || 0)).filter((n) => n > 0)));
        if (!rfqPids.length) return jsonResponse({ success: false, message: 'Valid product_id required.' }, 400);
        const ph = rfqPids.map(() => '?').join(',');
        const batchRes = await env.DB.prepare(`SELECT * FROM products WHERE id IN (${ph})`)
            .bind(...rfqPids)
            .all();
        const prodMap = new Map((batchRes.results || []).map((r) => [Number(r.id), r]));
        for (const it of rawItems) {
            const pid = Number(it.product_id || 0);
            const lt = String(it.lot_type || 'full_set');
            const rawLots = Number(it.lots ?? 1);
            const lots = Math.max(1, Math.min(500, Number.isFinite(rawLots) ? Math.floor(rawLots) : 1));
            const row = prodMap.get(pid);
            if (!row) return jsonResponse({ success: false, message: 'Product not found' }, 404);
            const prod = normalizeProduct(row, 'wholesale');
            const qtyMap = {
                single: Number(row.moq_single || 1),
                half_set: Number(row.moq_half_set || 4),
                full_set: Number(row.moq_full_set || 8),
                master_bale: Number(row.moq_master_bale || 24),
            };
            const pcs = Math.max(1, Object.hasOwn(qtyMap, lt) ? qtyMap[lt] : 4) * lots;
            const unit =
                lt === 'full_set' && Number(prod.full_set_wholesale_price || 0) > 0
                    ? Number(prod.full_set_wholesale_price)
                    : Number(prod.wholesale_price || prod.effective_price || 0);
            if (unit <= 0) return jsonResponse({ success: false, message: 'Product lacks wholesale rate' }, 400);
            totalPieces += pcs;
            estSubtotal += Math.round(unit * pcs * 100) / 100;
            notesList.push(`${prod.title} (${lt} x${lots} = ${pcs} pcs)`);
        }
        const gstAmt = Math.round(estSubtotal * 0.05 * 100) / 100;
        const grandTotal = Math.round((estSubtotal + gstAmt) * 100) / 100;
        const quoteNo = `DT-RFQ-${Date.now().toString(36).toUpperCase()}`;
        const notes = notesList.join('; ') + (body.notes ? ` | ${String(body.notes).trim()}` : '');
        const ins = await env.DB.prepare(
            'INSERT INTO quotations (quote_number, customer_id, company_name, contact_person, phone, email, gst_number, total_pieces, estimated_total, discount_offered, final_quoted_amount, delivery_location, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)'
        )
            .bind(
                quoteNo,
                userId > 0 ? userId : null,
                String(body.company_name || session.user?.business_name || session.user?.name || 'Wholesale Partner'),
                String(body.contact_person || session.user?.name || 'Partner'),
                String(body.phone || session.user?.phone || ''),
                String(body.email || session.user?.email || ''),
                String(body.gst_number || session.user?.gstin || ''),
                totalPieces,
                Math.round(estSubtotal * 100) / 100,
                grandTotal,
                String(body.delivery_location || session.user?.city || 'India'),
                'pending',
                notes
            )
            .run();
        await Promise.allSettled([
            pushNotification(env, {
                type: 'rfq',
                title: `New Wholesale RFQ #${quoteNo}`,
                message: `${String(body.company_name || session.user?.business_name || session.user?.name || 'Wholesale Partner')} requested ${totalPieces} pcs (~₹${grandTotal.toLocaleString('en-IN')})`,
                link: '/admin/orders/rfq.php',
            }),
            logAudit(
                env,
                session.user?.email || session.user?.phone || `customer:${session.user?.id || 0}`,
                'wholesale_rfq_submitted',
                'quotation',
                Number(ins.meta?.last_row_id || 0),
                JSON.stringify({
                    quote_number: quoteNo,
                    total_pieces: totalPieces,
                    estimated_total: Math.round(estSubtotal * 100) / 100,
                    final_quoted_amount: grandTotal,
                }),
                request
            ),
        ]);
        return jsonResponse({
            success: true,
            quotation: {
                id: Number(ins.meta?.last_row_id || 0),
                quote_number: quoteNo,
                total_pieces: totalPieces,
                estimated_total: Math.round(estSubtotal * 100) / 100,
                gst_amount: gstAmt,
                final_quoted_amount: grandTotal,
                status: 'pending',
                notes,
            },
        });
    }

    if (action === 'get_tickets') {
        return jsonResponse({ success: true, tickets: await getTicketsForCustomer(env, userId, channel) });
    }

    if (action === 'create_ticket' || action === 'credit_limit_boost') {
        if (userId <= 0) return jsonResponse({ success: false, error: 'Authenticated partner session required.' }, 401);
        const isBoost = action === 'credit_limit_boost';
        const orderNumber = String(body.order_id || body.order_number || (isBoost ? 'CREDIT-BOOST' : 'General')).trim();
        const category = String(body.category || (isBoost ? 'Credit Limit Boost' : 'General Query')).trim();
        const message = String(
            body.message || (isBoost ? `Partner requested B2B credit limit review/boost on ${channel} portal.` : '')
        ).trim();
        if (!message) return jsonResponse({ success: false, message: 'Ticket message is required.' }, 400);
        const tempCode = `TCK-TMP-${Date.now().toString(36).toUpperCase()}`;
        const ins = await env.DB.prepare(
            "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, 'In Progress')"
        )
            .bind(tempCode, userId, channel, orderNumber, category, message)
            .run();
        const tid = Number(ins.meta?.last_row_id || 0);
        const code = `TCK-${1000 + tid}`;
        await env.DB.prepare('UPDATE support_tickets SET ticket_code = ? WHERE id = ?').bind(code, tid).run();
        const partnerName = String(session.user?.name || session.user?.business_name || `${channel} Partner`).trim();
        await env.DB.prepare(
            "INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, 'customer', ?, ?, ?, 0, 'received')"
        )
            .bind(tid, userId, partnerName, message)
            .run()
            .catch(() => {});
        await logAudit(
            env,
            session.user?.email || session.user?.phone || 'partner',
            action,
            'support_ticket',
            tid,
            message,
            request
        );
        await pushNotification(env, {
            type: 'support',
            title: isBoost ? `Credit Boost Request #${code}` : `New ${channel.toUpperCase()} Ticket #${code}`,
            message: `${partnerName} (${orderNumber || 'General'} • ${category}): ${message.slice(0, 140)}`,
            link: '/admin/customers/support.php',
        });
        const tickets = await getTicketsForCustomer(env, userId, channel);
        return jsonResponse(
            {
                success: true,
                ticket: tickets.find((t) => t.db_id === tid) ||
                    tickets[0] || { id: code, orderId: orderNumber, category, message, status: 'In Progress' },
                tickets,
                message: isBoost
                    ? `Credit limit boost ticket #${code} logged for finance review!`
                    : `Support ticket #${code} created cleanly!`,
            },
            201
        );
    }

    if (action === 'reply_ticket' || action === 'resolve_ticket') {
        if (userId <= 0) return jsonResponse({ success: false, error: 'Authenticated partner session required.' }, 401);
        const rawTid = Number(body.db_id || body.ticket_db_id || 0);
        const rawCode = String(body.ticket_id || body.ticket_code || body.id || '').trim();
        const tkt =
            rawTid > 0
                ? await env.DB.prepare(
                      'SELECT * FROM support_tickets WHERE id = ? AND customer_id = ? AND channel = ? AND deleted_at IS NULL LIMIT 1'
                  )
                      .bind(rawTid, userId, channel)
                      .first()
                : await env.DB.prepare(
                      'SELECT * FROM support_tickets WHERE (ticket_code = ? OR id = ?) AND customer_id = ? AND channel = ? AND deleted_at IS NULL LIMIT 1'
                  )
                      .bind(rawCode, Number(rawCode) || 0, userId, channel)
                      .first();
        if (!tkt) {
            return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        }
        const tid = Number(tkt.id);
        if (action === 'resolve_ticket') {
            await env.DB.prepare(
                "UPDATE support_tickets SET status = 'Resolved', version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
            )
                .bind(tid)
                .run();
            await logAudit(
                env,
                session.user?.email || session.user?.phone || 'partner',
                'resolve_ticket',
                'support_ticket',
                tid,
                `Partner marked ${tkt.ticket_code} Resolved`,
                request
            );
            const tickets = await getTicketsForCustomer(env, userId, channel);
            return jsonResponse({
                success: true,
                tickets,
                ticket: tickets.find((t) => t.db_id === tid) || null,
                message: `Ticket #${tkt.ticket_code} marked as Resolved.`,
            });
        }
        const replyMsg = String(body.message || body.reply || '').trim();
        if (!replyMsg) {
            return jsonResponse({ success: false, message: 'Reply message is required.' }, 400);
        }
        const partnerName = String(session.user?.name || session.user?.business_name || `${channel} Partner`).trim();
        await env.DB.batch([
            env.DB.prepare(
                "INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, 'customer', ?, ?, ?, 0, 'received')"
            ).bind(tid, userId, partnerName, replyMsg),
            env.DB.prepare(
                "UPDATE support_tickets SET status = 'In Progress', version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
            ).bind(tid),
        ]);
        await logAudit(
            env,
            session.user?.email || session.user?.phone || 'partner',
            'reply_ticket',
            'support_ticket',
            tid,
            replyMsg,
            request
        );
        await pushNotification(env, {
            type: 'support',
            title: `Partner Replied on #${tkt.ticket_code}`,
            message: `${partnerName}: ${replyMsg.slice(0, 150)}`,
            link: '/admin/customers/support.php',
        });
        const tickets = await getTicketsForCustomer(env, userId, channel);
        return jsonResponse({
            success: true,
            tickets,
            ticket: tickets.find((t) => t.db_id === tid) || null,
            message: `Reply sent on Ticket #${tkt.ticket_code}!`,
        });
    }

    if (action === 'get_crm_customers' && channel === 'reseller') {
        if (userId <= 0) {
            return jsonResponse({ success: true, customers: [], order_stats: { total_orders: 0, customer_orders_count: 0, self_orders_count: 0, unmatched_customer_orders_count: 0 } });
        }
        const [crmRes, ownerRow, ordRes] = await Promise.all([
            env.DB.prepare(
                'SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200'
            )
                .bind(userId)
                .all(),
            env.DB.prepare('SELECT id, name, phone, commission_rate FROM customers WHERE id = ? LIMIT 1')
                .bind(userId)
                .first(),
            env.DB.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 250')
                .bind(userId)
                .all(),
        ]);
        const enrichedOrders = await enrichB2bOrders(env, ordRes.results || []);
        const commRate = Number(ownerRow?.commission_rate || 0) || 0;
        const { crmCustomers, orderStats } = reconcileResellerCrmWithOrders(
            crmRes.results || [],
            enrichedOrders,
            ownerRow || null,
            commRate
        );
        return jsonResponse({ success: true, customers: crmCustomers, order_stats: orderStats });
    }

    if (action === 'save_crm_customer' && channel === 'reseller') {
        if (userId <= 0)
            return jsonResponse({ success: false, error: 'Authenticated reseller session required.' }, 401);
        const custId = Number(body.id || 0);
        const cName = String(body.name || '').trim();
        const cPhone = String(body.whatsapp || body.phone || body.mobile || '').trim();
        const cPhone10 = normalizePhone10(cPhone);
        const cEmail = String(body.email || '').trim();
        const cPin = String(body.pincode || '').trim();
        if (!cName || cName.length < 2 || cPhone10.length !== 10)
            return jsonResponse({ success: false, error: 'Customer name and valid 10-digit mobile number required.' }, 400);
        if (cPin && !/^\d{6}$/.test(cPin))
            return jsonResponse({ success: false, error: 'Pincode must be exactly 6 digits.' }, 400);
        if (cEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail))
            return jsonResponse({ success: false, error: 'Please enter a valid email address.' }, 400);
        const dupRow = await env.DB.prepare(
            'SELECT id, name FROM reseller_customers WHERE reseller_id = ? AND phone LIKE ? AND id != ? LIMIT 1'
        )
            .bind(userId, `%${cPhone10}`, custId > 0 ? custId : -1)
            .first()
            .catch(() => null);
        if (dupRow) {
            return jsonResponse(
                { success: false, error: `Mobile ${cPhone10} already exists for ${dupRow.name}.` },
                409
            );
        }
        const metaJson = JSON.stringify({
            tags: Array.isArray(body.tags) ? body.tags : ['Regular'],
            notes: Array.isArray(body.notes) ? body.notes : [],
            followups: Array.isArray(body.followups) ? body.followups : [],
            totalOrders: Math.max(0, Math.floor(Number(body.totalOrders || 0) || 0)),
            totalPurchase: Math.max(0, Number(body.totalPurchase || 0) || 0),
            totalProfit: Math.max(0, Number(body.totalProfit || 0) || 0),
            lastOrder: String(body.lastOrder || '').slice(0, 32),
            lastProductId: Math.max(0, Math.floor(Number(body.lastProductId || 0) || 0)),
            lastOrderNumber: String(body.lastOrderNumber || '').slice(0, 64),
        });
        if (custId > 0) {
            const upd = await env.DB.prepare(
                'UPDATE reseller_customers SET name = ?, phone = ?, email = ?, city = ?, state = ?, pincode = ?, address = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND reseller_id = ?'
            )
                .bind(
                    cName,
                    cPhone,
                    String(body.email || ''),
                    String(body.city || ''),
                    String(body.state || ''),
                    String(body.pincode || ''),
                    String(body.address || ''),
                    metaJson,
                    custId,
                    userId
                )
                .run();
            if (Number(upd.meta?.changes || 0) === 0) {
                return jsonResponse({ success: false, error: 'CRM customer not found.' }, 404);
            }
            return jsonResponse({ success: true, id: custId, message: 'CRM customer updated cleanly in D1.' });
        }
        const ins = await env.DB.prepare(
            'INSERT INTO reseller_customers (reseller_id, name, phone, email, city, state, pincode, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                userId,
                cName,
                cPhone,
                String(body.email || ''),
                String(body.city || ''),
                String(body.state || ''),
                String(body.pincode || ''),
                String(body.address || ''),
                metaJson
            )
            .run();
        return jsonResponse(
            { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'CRM customer saved in D1.' },
            201
        );
    }

    if (action === 'update_resale_price' && channel === 'reseller') {
        if (userId <= 0) {
            return jsonResponse({ success: false, message: 'Authenticated reseller session required.' }, 401);
        }
        const orderNumber = String(body.order_number || '').trim().toUpperCase();
        const rawPrice = Number(body.selling_price);
        if (!orderNumber || !Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 10000000) {
            return jsonResponse({ success: false, message: 'Enter a valid customer selling price (₹0 – ₹1,00,00,000).' }, 400);
        }
        const ord = await env.DB.prepare(
            'SELECT id, order_number, customer_id, total_amount, notes, fulfillment_status, order_state FROM orders WHERE UPPER(order_number) = ? AND customer_id = ? LIMIT 1'
        )
            .bind(orderNumber, userId)
            .first();
        if (!ord) {
            return jsonResponse({ success: false, message: 'Order not found for your reseller account.' }, 404);
        }
        const stCheck = `${ord.fulfillment_status || ''} ${ord.order_state || ''}`.toLowerCase();
        if (stCheck.includes('cancel') || stCheck.includes('return') || stCheck.includes('refund')) {
            return jsonResponse({ success: false, message: 'Cannot update selling price on a cancelled or returned order.' }, 409);
        }
        // Lock customer selling price once dispatched/delivered so margin wallet credits cannot be altered retroactively
        if (
            stCheck.includes('deliver') ||
            stCheck.includes('complet') ||
            stCheck.includes('shipped') ||
            stCheck.includes('dispatch') ||
            stCheck.includes('out_for_delivery')
        ) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Selling price is locked after dispatch/delivery to protect wallet margin settlements.',
                },
                409
            );
        }
        const dtCost = Math.round(Number(ord.total_amount || 0) * 100) / 100;
        const sellPrice = Math.round(rawPrice * 100) / 100;
        const realProfit = sellPrice > 0 ? Math.round((sellPrice - dtCost) * 100) / 100 : 0;
        const marginPct = sellPrice > 0 ? ((realProfit / sellPrice) * 100).toFixed(1) + '%' : '0.0%';

        // Update resale metadata cleanly inside orders.notes without losing user notes
        let baseNote = String(ord.notes || '')
            .replace(/\s*\|\s*Resale\s+Sell\s*:\s*[^|]*/gi, '')
            .replace(/,\s*Sell\s*:\s*(?:₹|Rs\.?\s*)?[0-9]+(?:\.[0-9]+)?/gi, '')
            .replace(/,\s*Est\.?\s*Margin\s*:\s*(?:₹|Rs\.?\s*)?-?[0-9]+(?:\.[0-9]+)?/gi, '')
            .replace(/\s*Resale\s+Sell\s*:\s*[^|]*/gi, '')
            .trim();
        const tag = sellPrice > 0 ? `Resale Sell: ₹${sellPrice}, Est. Margin: ₹${realProfit}` : '';
        const nextNotes = baseNote ? (tag ? `${baseNote} | ${tag}` : baseNote) : tag;

        await env.DB.prepare('UPDATE orders SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND customer_id = ?')
            .bind(nextNotes, ord.id, userId)
            .run();
        await logAudit(
            env,
            `reseller:${userId}`,
            'reseller_update_resale_price',
            'order',
            ord.order_number,
            `DT Cost INR ${dtCost.toFixed(2)} | Customer Sell INR ${sellPrice.toFixed(2)} | Profit INR ${realProfit.toFixed(2)}`,
            request
        ).catch(() => null);

        return jsonResponse({
            success: true,
            order_number: ord.order_number,
            dt_cost: dtCost,
            customer_selling_price: sellPrice,
            has_custom_sell_price: sellPrice > 0,
            profit: realProfit,
            estimated_margin: realProfit,
            margin_pct: marginPct,
            notes: nextNotes,
            message: sellPrice > 0 ? 'Customer selling price & real profit saved to D1.' : 'Selling price cleared.',
        });
    }

    if (action === 'delete_crm_customer' && channel === 'reseller') {
        const custId = Number(body.id || 0);
        if (userId <= 0 || custId <= 0)
            return jsonResponse({ success: false, error: 'Valid CRM customer ID required.' }, 400);
        const del = await env.DB.prepare('DELETE FROM reseller_customers WHERE id = ? AND reseller_id = ?')
            .bind(custId, userId)
            .run();
        if (Number(del.meta?.changes || 0) === 0) {
            return jsonResponse({ success: false, error: 'CRM contact not found.' }, 404);
        }
        return jsonResponse({ success: true, message: 'CRM contact deleted.' });
    }

    if (action === 'export_catalog') {
        const format = String(body.format || url.searchParams.get('format') || 'json').toLowerCase();
        const sql =
            channel === 'reseller'
                ? "SELECT * FROM products WHERE status != 'draft' AND COALESCE(selling_type, 'single_piece') != 'full_set' ORDER BY id DESC"
                : "SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC";
        const prods = (await env.DB.prepare(sql).all()).results || [];
        const catalog = prods.map((r) => {
            const p = normalizeProduct(r, channel);
            return {
                id: p.id,
                sku: p.sku,
                name: p.title,
                category: p.category,
                fabric: p.fabric,
                price: p.effective_price,
                stock_qty: p.stock_qty,
            };
        });
        if (format === 'csv') {
            const lines = ['\uFEFFID,SKU,Product Name,Category,Fabric,Trade Price (INR),Stock Qty'];
            for (const row of catalog) {
                lines.push(
                    [row.id, row.sku, row.name, row.category, row.fabric, row.price, row.stock_qty]
                        .map((v) => csvCell(v))
                        .join(',')
                );
            }
            return new Response(lines.join('\r\n'), {
                status: 200,
                headers: {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': `attachment; filename="DT_Brands_${channel}_Catalog.csv"`,
                },
            });
        }
        return jsonResponse({ success: true, channel, total_products: catalog.length, catalog });
    }

    if (request.method === 'GET') {
        const sql =
            channel === 'reseller'
                ? "SELECT * FROM products WHERE status != 'draft' AND COALESCE(selling_type, 'single_piece') != 'full_set' ORDER BY id DESC"
                : "SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC";
        const prods = (await env.DB.prepare(sql).all()).results || [];
        return jsonResponse({
            success: true,
            channel,
            is_logged_in: session.user !== null,
            products: prods.map((r) => normalizeProduct(r, channel)),
            user: session.user,
        });
    }

    return jsonResponse({ success: false, message: `Unsupported ${channel} action: ${action}` }, 400);
}
}
