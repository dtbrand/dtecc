/**
 * DT Brand's API Domain Module: Storefront Cart, Wishlist, Coupons & Stock Alerts
 * Owns: /api/coupons.php, /api/cart.php, /api/wishlist.php, /api/stock_alerts.php
 */

import {
    computeOrderPricing,
    jsonResponse,
    logAudit,
    normalizeProduct,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';

export async function handleStorefrontCartRoutes(request, url, env, session, path, deps) {
    const {
        requireAdmin,
        verifyAdminCsrf,
        evaluateCoupon,
        validateAndPriceCartOrOrderItems,
        FREE_SHIPPING_THRESHOLD,
        STANDARD_SHIPPING_RATE,
    } = deps;
    if (path === '/api/coupons.php' || path === '/api/coupons') {
        const body = await readRequestBody(request);
        const action = String(
            body.action || url.searchParams.get('action') || (url.searchParams.has('code') ? 'validate' : 'get_all')
        ).trim();
        if (action === 'validate') {
            const code = String(body.code || url.searchParams.get('code') || '');
            const subtotal = Number(body.subtotal ?? url.searchParams.get('subtotal') ?? 0);
            const channel = String(body.channel || url.searchParams.get('channel') || 'all');
            const r = await evaluateCoupon(env, code, subtotal, channel);
            return jsonResponse({
                success: r.valid,
                code: r.code || code,
                discount: r.discount,
                discount_type: r.discount_type || 'percentage',
                discount_value: r.discount_value || 0,
                title: r.title || '',
                message: r.message,
            });
        }
        const deny = requireAdmin(session, 'manage coupons');
        if (deny) return deny;
        if (action === 'create' || action === 'create_coupon') {
            const code = String(body.code || '')
                .trim()
                .toUpperCase();
            if (!code) return jsonResponse({ success: false, message: 'Coupon code is required.' }, 400);
            const dup = await env.DB.prepare('SELECT id FROM coupons WHERE UPPER(code) = ? LIMIT 1').bind(code).first();
            if (dup) {
                return jsonResponse({ success: false, message: `Coupon "${code}" already exists.` }, 400);
            }
            const startsAt = String(body.starts_at || '').trim() || null;
            const expiresAt = String(body.expires_at || '').trim() || null;
            const ins = await env.DB.prepare(
                'INSERT INTO coupons (code, title, discount_type, discount_value, min_order_value, max_discount, usage_limit, channel, status, starts_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    code,
                    String(body.title || code),
                    String(body.discount_type || 'percentage'),
                    Number(body.discount_value || 10),
                    Number(body.min_order_value || 0),
                    Number(body.max_discount || 0),
                    Number(body.usage_limit || 0),
                    String(body.channel || 'all'),
                    String(body.status || 'active'),
                    startsAt,
                    expiresAt
                )
                .run();
            return jsonResponse(
                {
                    success: true,
                    id: Number(ins.meta?.last_row_id || 0),
                    code,
                    message: `Coupon "${code}" created in D1.`,
                },
                201
            );
        }
        if (action === 'extend' && body.id) {
            const cid = Number(body.id);
            const days = Math.max(1, Number(body.days || 30));
            const addLimit = Math.max(0, Number(body.add_limit || 500));
            const future = new Date(Date.now() + days * 86400000).toISOString().slice(0, 19).replace('T', ' ');
            await env.DB.prepare(
                "UPDATE coupons SET status = 'active', usage_limit = COALESCE(usage_limit, 0) + ?, expires_at = ? WHERE id = ?"
            )
                .bind(addLimit, future, cid)
                .run();
            return jsonResponse({
                success: true,
                id: cid,
                expires_at: future,
                message: `Coupon reactivated for ${days} days with +${addLimit} quota.`,
            });
        }
        if (action === 'toggle' && body.id) {
            await env.DB.prepare('UPDATE coupons SET status = ? WHERE id = ?')
                .bind(String(body.status || 'inactive'), Number(body.id))
                .run();
            return jsonResponse({ success: true, id: Number(body.id), message: 'Coupon status updated.' });
        }
        if (action === 'update' && body.id) {
            const cid = Number(body.id);
            const cur = await env.DB.prepare('SELECT * FROM coupons WHERE id = ? LIMIT 1').bind(cid).first();
            if (!cur) return jsonResponse({ success: false, message: 'Coupon not found.' }, 404);
            const nextCode = body.code != null ? String(body.code).trim().toUpperCase() : String(cur.code || '');
            const nextTitle = body.title != null ? String(body.title).trim() : String(cur.title || nextCode);
            const nextType = body.discount_type != null ? String(body.discount_type).trim().toLowerCase() : String(cur.discount_type || 'percentage');
            const nextVal = body.discount_value != null ? Math.max(0, Number(body.discount_value)) : Number(cur.discount_value || 0);
            const nextMin = body.min_order_value != null ? Math.max(0, Number(body.min_order_value)) : Number(cur.min_order_value || 0);
            const nextMaxDisc = body.max_discount != null ? Math.max(0, Number(body.max_discount)) : (cur.max_discount ?? null);
            const nextLimit = body.usage_limit != null ? Math.max(0, Number(body.usage_limit)) : (cur.usage_limit ?? null);
            const nextStarts = body.starts_at !== undefined ? (body.starts_at ? String(body.starts_at).trim() : null) : (cur.starts_at ?? null);
            const nextExpires = body.expires_at !== undefined ? (body.expires_at ? String(body.expires_at).trim() : null) : (cur.expires_at ?? null);
            const nextChannel = body.channel != null ? String(body.channel).trim().toLowerCase() : String(cur.channel || 'all');
            const nextStatus = body.status != null ? String(body.status).trim().toLowerCase() : String(cur.status || 'active');
            await env.DB.prepare(
                'UPDATE coupons SET code = ?, title = ?, discount_type = ?, discount_value = ?, min_order_value = ?, max_discount = ?, usage_limit = ?, starts_at = ?, expires_at = ?, channel = ?, status = ? WHERE id = ?'
            )
                .bind(nextCode, nextTitle, nextType, nextVal, nextMin, nextMaxDisc, nextLimit, nextStarts, nextExpires, nextChannel, nextStatus, cid)
                .run();
            await logAudit(env, session.admin.email, 'coupon_update', 'coupon', cid, `Updated ${nextCode} (${nextStatus})`, request);
            return jsonResponse({ success: true, id: cid, code: nextCode, status: nextStatus, message: 'Coupon updated cleanly.' });
        }
        if ((action === 'delete' || action === 'delete_coupon') && body.id) {
            await env.DB.prepare('DELETE FROM coupons WHERE id = ?').bind(Number(body.id)).run();
            await logAudit(
                env,
                session.admin.email,
                'coupon_delete',
                'coupon',
                Number(body.id),
                'Deleted coupon',
                request
            );
            return jsonResponse({ success: true, id: Number(body.id), message: 'Coupon deleted.' });
        }
        if (action === 'usage' || action === 'usages') {
            const usages = await env.DB.prepare('SELECT * FROM coupon_usages ORDER BY id DESC LIMIT 200').all();
            const list = usages.results || [];
            const totalDiscount = list.reduce((s, r) => s + Number(r.discount_amount || 0), 0);
            return jsonResponse({
                success: true,
                usages: list,
                usage: list,
                total_redemptions: list.length,
                total_savings: Math.round(totalDiscount * 100) / 100,
            });
        }
        if (action === 'audit') {
            let list = [];
            try {
                const cal = await env.DB.prepare('SELECT * FROM coupon_audit_logs ORDER BY id DESC LIMIT 100').all();
                list = cal.results || [];
            } catch {
                list = [];
            }
            if (list.length === 0) {
                const logs = await env.DB.prepare(
                    "SELECT id, entity_id AS coupon_code, action, actor, ip_address, details, created_at FROM audit_logs WHERE entity_type = 'coupon' OR LOWER(action) LIKE '%coupon%' ORDER BY id DESC LIMIT 100"
                )
                    .all()
                    .catch(() => ({ results: [] }));
                list = logs.results || [];
            }
            return jsonResponse({ success: true, logs: list, audit: list });
        }
        const all = await env.DB.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
        return jsonResponse({ success: true, coupons: all.results || [] });
    }

    if (path === '/api/cart.php' || path === '/api/cart' || path === '/api/cart/index.php') {
        const body = await readRequestBody(request);
        const action = String(
            body.action || url.searchParams.get('action') || (request.method === 'GET' ? 'view' : 'recalculate')
        )
            .trim()
            .toLowerCase();
        const writeActions = new Set(['sync', 'save', 'add', 'update', 'remove', 'clear', 'merge']);
        if (writeActions.has(action)) {
            if (request.method !== 'POST') {
                return jsonResponse({ success: false, message: 'POST method required for cart modifications.' }, 405);
            }
            if (session.user || session.isAdmin || request.headers.get('x-csrf-token') || body.csrf_token) {
                const csrfErr = await verifyAdminCsrf(request, url, env, session);
                if (csrfErr) return csrfErr;
            }
        }

        const ownerIsUser = Boolean(session.user && session.user.id);
        const loadStoredCart = async () => {
            const q = ownerIsUser
                ? env.DB.prepare(
                      'SELECT product_id, variant_id, color, size, lot_type, quantity FROM cart_items WHERE customer_id = ? ORDER BY id ASC'
                  ).bind(Number(session.user.id))
                : env.DB.prepare(
                      'SELECT product_id, variant_id, color, size, lot_type, quantity FROM cart_items WHERE (customer_id IS NULL OR customer_id = 0) AND session_id = ? ORDER BY id ASC'
                  ).bind(session.sid);
            const res = await q.all();
            return (res.results || []).map((r) => ({
                id: Number(r.product_id),
                product_id: Number(r.product_id),
                variant_id: r.variant_id ? Number(r.variant_id) : null,
                color: String(r.color || ''),
                size: String(r.size || ''),
                lot_type: String(r.lot_type || 'single'),
                qty: Math.max(1, Number(r.quantity || 1)),
            }));
        };
        const normalizeCartRows = (rawList) => {
            const merged = new Map();
            for (const it of rawList || []) {
                if (!it || typeof it !== 'object') continue;
                const pid = Number(it.product_id || it.id || 0);
                if (pid <= 0) continue;
                const vid = it.variant_id ? Number(it.variant_id) : null;
                const color = String(it.color || '')
                    .trim()
                    .slice(0, 50);
                const size = String(it.size || '')
                    .trim()
                    .slice(0, 50);
                const lotRaw = String(it.lot_type || it.selling_type || it.product_type || 'single')
                    .trim()
                    .toLowerCase();
                const lotType = lotRaw === 'full_set' || lotRaw === 'set' ? 'full_set' : 'single';
                const qty = Math.max(1, Number(it.qty || it.quantity || 1));
                const key =
                    lotType === 'full_set'
                        ? `${pid}|0|full_set`
                        : `${pid}|${vid || 0}|${color.toLowerCase()}|${size.toLowerCase()}|${lotType}`;
                if (merged.has(key)) {
                    merged.get(key).quantity += qty;
                } else {
                    merged.set(key, {
                        product_id: pid,
                        variant_id: vid,
                        color,
                        size,
                        lot_type: lotType,
                        quantity: qty,
                    });
                }
            }
            return [...merged.values()];
        };
        const saveStoredCart = async (rawList) => {
            const rows = normalizeCartRows(rawList);
            if (ownerIsUser) {
                await env.DB.prepare('DELETE FROM cart_items WHERE customer_id = ?')
                    .bind(Number(session.user.id))
                    .run();
            } else {
                await env.DB.prepare(
                    'DELETE FROM cart_items WHERE (customer_id IS NULL OR customer_id = 0) AND session_id = ?'
                )
                    .bind(session.sid)
                    .run();
            }
            const cidVal = ownerIsUser ? Number(session.user.id) : null;
            if (rows.length > 0) {
                const insertSql =
                    'INSERT INTO cart_items (customer_id, session_id, product_id, variant_id, color, size, lot_type, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
                const stmts = rows.map((r) =>
                    env.DB.prepare(insertSql).bind(
                        cidVal,
                        session.sid,
                        r.product_id,
                        r.variant_id,
                        r.color,
                        r.size,
                        r.lot_type,
                        r.quantity
                    )
                );
                if (typeof env.DB.batch === 'function') {
                    await env.DB.batch(stmts);
                } else {
                    for (const s of stmts) {
                        await s.run();
                    }
                }
            }
            return rows.map((r) => ({ ...r, id: r.product_id, qty: r.quantity }));
        };

        let items = [];
        if (action === 'view') {
            items = await loadStoredCart();
        } else if (action === 'clear') {
            items = await saveStoredCart([]);
        } else if (action === 'add' || action === 'update') {
            const single =
                body.item && typeof body.item === 'object'
                    ? body.item
                    : {
                          product_id: Number(body.product_id || body.id || 0),
                          variant_id: body.variant_id ? Number(body.variant_id) : null,
                          color: String(body.color || ''),
                          size: String(body.size || ''),
                          lot_type: String(body.lot_type || 'single'),
                          qty: Number(body.qty ?? body.quantity ?? 1),
                      };
            const existing = await loadStoredCart();
            const pid = Number(single.product_id || single.id || 0);
            if (pid > 0) {
                const vid = single.variant_id ? Number(single.variant_id) : null;
                const cLow = String(single.color || '')
                    .trim()
                    .toLowerCase();
                const sLow = String(single.size || '')
                    .trim()
                    .toLowerCase();
                const lRaw = String(single.lot_type || single.selling_type || 'single')
                    .trim()
                    .toLowerCase();
                const lLow = lRaw === 'full_set' || lRaw === 'set' ? 'full_set' : 'single';
                const qtyVal = Math.max(0, Number(single.qty ?? single.quantity ?? 1));
                const hasExpectedQty =
                    action === 'update' && body.expected_qty !== undefined && body.expected_qty !== null && body.expected_qty !== '';
                if (hasExpectedQty) {
                    const expectedQty = Math.max(0, Number(body.expected_qty));
                    const curMatch = existing.find((row) => {
                        if (Number(row.product_id) !== pid) return false;
                        const rowLot = String(row.lot_type || 'single').toLowerCase();
                        return lLow === 'full_set' || rowLot === 'full_set'
                            ? lLow === rowLot
                            : vid && row.variant_id
                              ? Number(row.variant_id) === vid
                              : Number(row.variant_id || 0) === Number(vid || 0) &&
                                String(row.color || '').toLowerCase() === cLow &&
                                String(row.size || '').toLowerCase() === sLow &&
                                rowLot === lLow;
                    });
                    const currentQty = curMatch ? Number(curMatch.qty || 0) : 0;
                    if (currentQty !== expectedQty) {
                        return jsonResponse(
                            {
                                success: false,
                                conflict: true,
                                message: 'Cart item changed on another device. Please review before updating.',
                                product_id: pid,
                                expected_qty: expectedQty,
                                current_qty: currentQty,
                            },
                            409
                        );
                    }
                }
                let matched = false;
                const nextList = [];
                for (const row of existing) {
                    const sameProd = Number(row.product_id) === pid;
                    const rowLot = String(row.lot_type || 'single').toLowerCase();
                    const sameVar =
                        lLow === 'full_set' || rowLot === 'full_set'
                            ? lLow === rowLot
                            : vid && row.variant_id
                              ? Number(row.variant_id) === vid
                              : Number(row.variant_id || 0) === Number(vid || 0) &&
                                String(row.color || '').toLowerCase() === cLow &&
                                String(row.size || '').toLowerCase() === sLow &&
                                rowLot === lLow;
                    if (sameProd && sameVar) {
                        matched = true;
                        if (qtyVal > 0 || action === 'add') {
                            nextList.push({
                                ...row,
                                qty: action === 'add' ? Number(row.qty) + Math.max(1, qtyVal) : Math.max(1, qtyVal),
                            });
                        }
                    } else {
                        nextList.push(row);
                    }
                }
                if (!matched && qtyVal > 0) nextList.push({ ...single, qty: qtyVal });
                items = await saveStoredCart(nextList);
            } else {
                items = existing;
            }
        } else if (action === 'remove') {
            const pid = Number(body.product_id || body.id || 0);
            const vid = body.variant_id ? Number(body.variant_id) : null;
            const cTarget = String(body.color || '')
                .trim()
                .toLowerCase();
            const sTarget = String(body.size || '')
                .trim()
                .toLowerCase();
            const lotTargetRaw = String(body.lot_type || '')
                .trim()
                .toLowerCase();
            const lotTarget = lotTargetRaw === 'full_set' || lotTargetRaw === 'set' ? 'full_set' : lotTargetRaw;
            const existing = await loadStoredCart();
            const filtered = existing.filter((row) => {
                if (Number(row.product_id) !== pid) return true;
                const rowLot = String(row.lot_type || 'single').toLowerCase();
                if (lotTarget === 'full_set') {
                    return rowLot !== 'full_set';
                }
                if (lotTarget && rowLot !== lotTarget) return true;
                if (vid !== null && Number(row.variant_id || 0) !== vid) return true;
                if (cTarget && String(row.color || '').toLowerCase() !== cTarget) return true;
                if (sTarget && String(row.size || '').toLowerCase() !== sTarget) return true;
                return false;
            });
            items = await saveStoredCart(filtered);
        } else if (action === 'merge') {
            const incoming = Array.isArray(body.items) ? body.items : Array.isArray(body.cart) ? body.cart : [];
            const guestRes = ownerIsUser
                ? await env.DB.prepare(
                      'SELECT product_id, variant_id, color, size, lot_type, quantity AS qty FROM cart_items WHERE (customer_id IS NULL OR customer_id = 0) AND session_id = ?'
                  )
                      .bind(session.sid)
                      .all()
                : { results: [] };
            const existing = await loadStoredCart();
            items = await saveStoredCart([...existing, ...(guestRes.results || []), ...incoming]);
            if (ownerIsUser) {
                await env.DB.prepare(
                    'DELETE FROM cart_items WHERE (customer_id IS NULL OR customer_id = 0) AND session_id = ?'
                )
                    .bind(session.sid)
                    .run()
                    .catch(() => null);
            }
        } else if (action === 'sync' || action === 'save') {
            const incoming = Array.isArray(body.items) ? body.items : Array.isArray(body.cart) ? body.cart : [];
            items = await saveStoredCart(incoming);
        } else if (action === 'summary' || action === 'recalculate' || action === 'validate' || action === 'quote') {
            const incoming = Array.isArray(body.items) ? body.items : Array.isArray(body.cart) ? body.cart : [];
            items = incoming.length ? incoming : await loadStoredCart();
        } else {
            return jsonResponse({ success: false, message: `Unsupported cart action: ${action}` }, 400);
        }

        const couponCode = String(body.coupon || body.coupon_code || '').trim();
        if (items.length === 0) {
            return jsonResponse({
                success: true,
                user_type: session.userRole,
                item_count: 0,
                total_qty: 0,
                items: [],
                cart: [],
                subtotal: 0,
                discount: 0,
                shipping: 0,
                grand_total: 0,
                free_shipping: false,
                free_shipping_threshold: FREE_SHIPPING_THRESHOLD,
                shipping_rate: STANDARD_SHIPPING_RATE,
                warnings: [],
            });
        }
        // Wave 66: Auto-normalize Guest cart items when synced/merged into a Wholesaler account (snaps qty to valid MCQ & converts to assorted lot).
        // NOTE: orders.php remains strictly enforcing MCQ without auto-adjusting!
        if (
            (action === 'sync' || action === 'save' || action === 'merge') &&
            session.userRole === 'wholesale' &&
            items.length > 0
        ) {
            const pIds = [...new Set(items.map((x) => Number(x.product_id || x.id)).filter((n) => n > 0))];
            if (pIds.length > 0) {
                const ph = pIds.map(() => '?').join(',');
                const [pRes, vRes] = await Promise.all([
                    env.DB.prepare(`SELECT id, selling_type, moq_single FROM products WHERE id IN (${ph})`)
                        .bind(...pIds)
                        .all(),
                    env.DB.prepare(`SELECT product_id, color_name, size_name, mcq_ratio, status FROM product_variants WHERE product_id IN (${ph})`)
                        .bind(...pIds)
                        .all()
                        .catch(() => ({ results: [] })),
                ]);
                const pById = new Map((pRes.results || []).map((r) => [Number(r.id), r]));
                const vByPid = new Map();
                for (const vr of vRes.results || []) {
                    if (String(vr.status || 'active').toLowerCase().trim() !== 'active') continue;
                    const pid = Number(vr.product_id || 0);
                    if (!vByPid.has(pid)) vByPid.set(pid, []);
                    vByPid.get(pid).push(vr);
                }
                const normForWs = items.map((it) => {
                    const pid = Number(it.product_id || it.id || 0);
                    const pMeta = pById.get(pid);
                    if (!pMeta || String(pMeta.selling_type || 'single_piece') === 'full_set') return it;
                    const aVars = vByPid.get(pid) || [];
                    const liveMcq =
                        aVars.length > 0
                            ? aVars.reduce((s, v) => s + Math.max(1, Number(v.mcq_ratio || 1)), 0)
                            : Math.max(1, Number(pMeta.moq_single || 1));
                    const curQty = Math.max(1, Number(it.qty || it.quantity || 1));
                    const targetQty =
                        curQty < liveMcq || curQty % liveMcq !== 0
                            ? Math.max(liveMcq, Math.ceil(curQty / liveMcq) * liveMcq)
                            : curQty;
                    const uCols = [...new Set(aVars.map((v) => String(v.color_name || '').trim()).filter(Boolean))];
                    const uSzs = [...new Set(aVars.map((v) => String(v.size_name || '').trim()).filter(Boolean))];
                    const needsAssort = Boolean(it.variant_id) || !/^All (?:Configured )?Color/i.test(String(it.color || ''));
                    return {
                        ...it,
                        variant_id: needsAssort ? null : it.variant_id,
                        color: needsAssort ? (uCols.length ? `All Colors (${uCols.length})` : 'All Colors') : it.color,
                        size: needsAssort ? (uSzs.length ? `All Sizes (${uSzs.length})` : '') : it.size,
                        qty: targetQty,
                        quantity: targetQty,
                    };
                });
                items = await saveStoredCart(normForWs);
            }
        }
        const auditRes = await validateAndPriceCartOrOrderItems(env, items, session);
        if (auditRes.forbidden) {
            return jsonResponse(
                {
                    success: false,
                    code: 'B2B_WHOLESALE_ONLY',
                    message:
                        auditRes.errors[0] ||
                        'Full Set products are exclusively available to verified Retailer and Wholesaler trade accounts.',
                },
                403
            );
        }
        const validated = auditRes.validItems;
        const warnings = [...auditRes.warnings];
        const subtotal = auditRes.subtotal;
        const totalQty = auditRes.totalQty;
        let discount = 0;
        let couponInfo = null;
        if (couponCode) {
            couponInfo = await evaluateCoupon(env, couponCode, subtotal, session.userRole);
            if (couponInfo.valid) discount = couponInfo.discount;
            else warnings.push(couponInfo.message);
        }
        const cartState = String(body.state || url.searchParams.get('state') || '').trim();
        const cartPayMethod = String(body.payment_method || url.searchParams.get('payment_method') || '').trim();
        const pricing = await computeOrderPricing(env, {
            items: validated,
            subtotal,
            couponDiscount: discount,
            walletDiscount: 0,
            channel: session.userRole,
            state: cartState,
            paymentMethod: cartPayMethod,
        });
        const freeShip = pricing.free_shipping;
        const shipping = pricing.shipping_fee;
        const grandTotal = pricing.total_amount;
        if (auditRes.errors.length > 0) {
            return jsonResponse(
                {
                    success: false,
                    message: auditRes.errors.join(' '),
                    errors: auditRes.errors,
                    warnings,
                    user_type: session.userRole,
                    item_count: validated.length,
                    total_qty: totalQty,
                    items: validated,
                    cart: validated,
                    pricing,
                    subtotal: pricing.subtotal,
                    discount: pricing.coupon_discount,
                    wallet_discount: pricing.wallet_discount,
                    taxable_amount: pricing.taxable_amount,
                    gst_rate: pricing.gst_rate,
                    gst_mode: pricing.gst_mode,
                    gst_amount: pricing.gst_amount,
                    cgst_amount: pricing.cgst_amount,
                    sgst_amount: pricing.sgst_amount,
                    igst_amount: pricing.igst_amount,
                    shipping,
                    shipping_fee: pricing.shipping_fee,
                    cod_fee: pricing.cod_fee,
                    other_charges: pricing.other_charges,
                    grand_total: grandTotal,
                    total_amount: grandTotal,
                    free_shipping: freeShip,
                    free_shipping_threshold: pricing.free_shipping_threshold,
                    shipping_rate: pricing.shipping_rate,
                },
                400
            );
        }
        return jsonResponse({
            success: true,
            user_type: session.userRole,
            item_count: validated.length,
            total_qty: totalQty,
            items: validated,
            cart: validated,
            pricing,
            subtotal: pricing.subtotal,
            discount: pricing.coupon_discount,
            wallet_discount: pricing.wallet_discount,
            taxable_amount: pricing.taxable_amount,
            gst_rate: pricing.gst_rate,
            gst_mode: pricing.gst_mode,
            gst_amount: pricing.gst_amount,
            cgst_amount: pricing.cgst_amount,
            sgst_amount: pricing.sgst_amount,
            igst_amount: pricing.igst_amount,
            shipping,
            shipping_fee: pricing.shipping_fee,
            cod_fee: pricing.cod_fee,
            other_charges: pricing.other_charges,
            grand_total: grandTotal,
            total_amount: grandTotal,
            coupon_info: couponInfo,
            free_shipping: freeShip,
            free_shipping_threshold: pricing.free_shipping_threshold,
            shipping_rate: pricing.shipping_rate,
            warnings,
        });
    }

    if (path === '/api/wishlist.php' || path === '/api/wishlist' || path === '/api/wishlist/index.php') {
        const body = await readRequestBody(request);
        const action = String(body.action || url.searchParams.get('action') || 'view').trim();
        if (request.method === 'GET' && ['add', 'remove', 'toggle', 'clear'].includes(action)) {
            return jsonResponse(
                { success: false, error: 'method_not_allowed', message: 'POST method required for wishlist updates.' },
                405
            );
        }
        const productId = Number(body.product_id || url.searchParams.get('product_id') || 0);
        const requestedCust = Number(body.customer_id || url.searchParams.get('customer_id') || 0);
        if (requestedCust > 0 && (!session.user || session.user.id !== requestedCust)) {
            return jsonResponse({ success: false, error: 'Access denied.' }, 403);
        }
        const col = session.user ? 'customer_id' : 'session_id';
        const val = session.user ? session.user.id : session.sid;
        const wlRole = String(session.storefrontRole || session.userRole || 'guest').toLowerCase();
        const allowFullSetWl = Boolean(session.isAdmin || wlRole === 'retailer' || wlRole === 'wholesale' || wlRole === 'wholesaler');
        let status = 'view';
        if ((action === 'toggle' || action === 'add') && productId > 0 && !allowFullSetWl) {
            const pChk = await env.DB.prepare('SELECT selling_type FROM products WHERE id = ? LIMIT 1')
                .bind(productId)
                .first()
                .catch(() => null);
            if (pChk && String(pChk.selling_type || '').toLowerCase() === 'full_set') {
                return jsonResponse(
                    { success: false, message: 'Full Set trade items are restricted to verified Retailers & Wholesalers.' },
                    403
                );
            }
        }
        if (action === 'toggle' && productId > 0) {
            const ex = await env.DB.prepare(`SELECT id FROM wishlist_items WHERE ${col} = ? AND product_id = ? LIMIT 1`)
                .bind(val, productId)
                .first();
            if (ex) {
                await env.DB.prepare('DELETE FROM wishlist_items WHERE id = ?').bind(ex.id).run();
                status = 'removed';
            } else {
                await env.DB.prepare(
                    'INSERT INTO wishlist_items (session_id, customer_id, product_id) VALUES (?, ?, ?)'
                )
                    .bind(session.sid, session.user?.id || null, productId)
                    .run();
                status = 'added';
            }
        } else if (action === 'add' && productId > 0) {
            const ex = await env.DB.prepare(`SELECT id FROM wishlist_items WHERE ${col} = ? AND product_id = ? LIMIT 1`)
                .bind(val, productId)
                .first();
            if (!ex)
                await env.DB.prepare(
                    'INSERT INTO wishlist_items (session_id, customer_id, product_id) VALUES (?, ?, ?)'
                )
                    .bind(session.sid, session.user?.id || null, productId)
                    .run();
            status = 'added';
        } else if (action === 'remove' && productId > 0) {
            await env.DB.prepare(`DELETE FROM wishlist_items WHERE ${col} = ? AND product_id = ?`)
                .bind(val, productId)
                .run();
            status = 'removed';
        } else if (action === 'clear') {
            await env.DB.prepare(`DELETE FROM wishlist_items WHERE ${col} = ?`).bind(val).run();
            status = 'cleared';
        }
        const rows = await env.DB.prepare(
            `SELECT p.* FROM wishlist_items w JOIN products p ON p.id = w.product_id WHERE w.${col} = ? ORDER BY w.id DESC`
        )
            .bind(val)
            .all();
        const items = (rows.results || []).map((r) => normalizeProduct(r, session.userRole));
        return jsonResponse({ success: true, status, count: items.length, items });
    }

    if (path === '/api/stock_alerts.php' || path === '/api/stock_alerts') {
        const body = await readRequestBody(request);
        const action = String(
            body.action || url.searchParams.get('action') || (request.method === 'GET' ? 'list' : 'subscribe')
        ).trim();
        if (action === 'list') {
            if (!session.admin && !session.user) {
                return jsonResponse({ success: false, message: 'Sign in to view your stock alerts.' }, 401);
            }
            const rows = session.admin
                ? (await env.DB.prepare('SELECT * FROM stock_alerts ORDER BY id DESC LIMIT 100').all()).results || []
                : (
                      await env.DB.prepare(
                          'SELECT * FROM stock_alerts WHERE customer_id = ? ORDER BY id DESC LIMIT 100'
                      )
                          .bind(session.user.id)
                          .all()
                  ).results || [];
            return jsonResponse({ success: true, alerts: rows, count: rows.length });
        }
        if (action === 'subscribe' && request.method === 'POST') {
            const productId = Number(body.product_id || 0);
            if (productId <= 0) return jsonResponse({ success: false, message: 'Invalid product ID.' }, 400);
            const pRow = await env.DB.prepare('SELECT id, sku, selling_type FROM products WHERE id = ? LIMIT 1')
                .bind(productId)
                .first();
            if (!pRow) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            if (['guest', 'customer', 'reseller'].includes(session.userRole) && pRow.selling_type === 'full_set') {
                return jsonResponse({ success: false, message: 'Trade access required for Full Set items.' }, 403);
            }
            const email = String(body.email || session.user?.email || '').trim();
            const phoneRaw = String(body.phone || session.user?.phone || '').replace(/\D+/g, '');
            const phone = phoneRaw.length >= 10 ? phoneRaw.slice(-10) : '';
            if (!email && !phone) {
                return jsonResponse(
                    { success: false, message: 'Enter an email address or 10-digit WhatsApp/mobile number.' },
                    422
                );
            }
            const ins = await env.DB.prepare(
                "INSERT INTO stock_alerts (customer_id, product_id, variant_id, sku, contact_email, contact_phone, user_role, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')"
            )
                .bind(
                    session.user?.id || null,
                    productId,
                    body.variant_id ? Number(body.variant_id) : null,
                    pRow.sku || '',
                    email,
                    phone,
                    session.userRole
                )
                .run();
            return jsonResponse({
                success: true,
                alert_id: Number(ins.meta?.last_row_id || 0),
                message: 'Restock alert saved.',
            });
        }
        if ((action === 'mark_notified' || action === 'delete') && request.method === 'POST') {
            const deny = requireAdmin(session, 'manage stock alerts');
            if (deny) return deny;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const permDeny = await requireAdminPermission(env, session, 'products', 'edit', 'manage stock alerts');
            if (permDeny) return permDeny;
            const alertId = Number(body.id || body.alert_id || 0);
            if (alertId <= 0) return jsonResponse({ success: false, message: 'Valid alert id required.' }, 400);
            if (action === 'mark_notified') {
                const upd = await env.DB.prepare(
                    "UPDATE stock_alerts SET status = 'notified', notified_at = CURRENT_TIMESTAMP WHERE id = ?"
                )
                    .bind(alertId)
                    .run();
                if (Number(upd.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Stock alert not found.' }, 404);
                }
                await logAudit(env, session.admin.email, 'stock_alert_notified', 'stock_alert', alertId, 'Marked stock alert notified', request);
                return jsonResponse({ success: true, id: alertId, status: 'notified', message: 'Stock alert marked notified.' });
            }
            const del = await env.DB.prepare('DELETE FROM stock_alerts WHERE id = ?').bind(alertId).run();
            if (Number(del.meta?.changes || 0) < 1) {
                return jsonResponse({ success: false, message: 'Stock alert not found.' }, 404);
            }
            await logAudit(env, session.admin.email, 'stock_alert_delete', 'stock_alert', alertId, 'Deleted stock alert', request);
            return jsonResponse({ success: true, id: alertId, deleted: true, message: 'Stock alert deleted.' });
        }
        return jsonResponse({ success: false, message: 'Unsupported stock alert action.' }, 400);
    }
    return null;
}
