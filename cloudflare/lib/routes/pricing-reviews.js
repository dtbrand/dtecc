/**
 * DT Brand's API Domain Module: Search, Pricing & Reviews
 * Owns: /api/search.php, /api/pricing.php, /api/reviews.php
 */

import {
    bumpCatalogCacheVersion,
    jsonResponse,
    logAudit,
    normalizeProduct,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';

export async function handlePricingReviewsRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    if (path === '/api/search.php' || path === '/api/search') {
        const rawQ = String(
            url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('search') || ''
        )
            .replace(/[\u0000-\u001f\u007f<>]/g, '')
            .trim()
            .slice(0, 80);
        const q = rawQ;
        const cat = String(url.searchParams.get('cat') || url.searchParams.get('category') || '')
            .replace(/[\u0000-\u001f\u007f<>]/g, '')
            .trim()
            .slice(0, 60);
        const lowerQ = q.toLowerCase();
        const catRows = await env.DB.prepare(
            "SELECT id, name, slug, image, products_count FROM categories WHERE status = 'active' ORDER BY display_order ASC"
        ).all();
        let categories = catRows.results || [];
        const trendingCats = categories
            .slice(0, 6)
            .map((c) => String(c.name || '').trim())
            .filter(Boolean);
        if (lowerQ.length >= 2)
            categories = categories.filter((c) => `${c.name} ${c.slug}`.toLowerCase().includes(lowerQ)).slice(0, 5);
        else categories = categories.slice(0, 6);

        const prodRows = await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC").all();
        let products = (prodRows.results || []).map((r) => normalizeProduct(r, session.userRole));
        if (cat && cat.toLowerCase() !== 'all') {
            const normCat = cat.toLowerCase().replace(/(sarees|lehengas|kurtis)$/g, (m) => m.slice(0, -1));
            products = products.filter((p) =>
                String(p.category_name || '')
                    .toLowerCase()
                    .includes(normCat)
            );
        }
        if (lowerQ.length >= 3) {
            const tokens = lowerQ
                .replace(/\b(sarees|lehengas|gowns|kurtis)\b/g, (m) => m.slice(0, -1))
                .split(/[\s,+-]+/)
                .filter((t) => t.length >= 2);
            const effTokens = tokens.length ? tokens : [lowerQ];
            products = products.filter((p) => {
                let corpus =
                    `${p.title} ${p.sku} ${p.category_name} ${p.subcategory} ${p.fabric} ${p.weave} ${p.description}`.toLowerCase();
                if (corpus.includes('varanasi') || corpus.includes('kadwa') || corpus.includes('katan'))
                    corpus += ' banarasi banaras';
                if (corpus.includes('kanjivaram') || corpus.includes('brocade')) corpus += ' kanchipuram zari silk';
                if (corpus.includes('paithani')) corpus += ' yeola silk maharashtra';
                return effTokens.some((t) => corpus.includes(t));
            });
        }
        // Format clean UI-ready product cards with strict role pricing already masked by normalizeProduct()
        const uiProducts = products.slice(0, 18).map((p) => {
            const price = Math.round(Number(p.effective_price || p.price || 0));
            const oldPrice = Math.round(Number(p.old_price || p.mrp || 0));
            const discPct =
                oldPrice > price && price > 0
                    ? Math.round(((oldPrice - price) / oldPrice) * 100)
                    : Number(p.discount || 0);
            const img = String(
                p.primary_image || p.image || (Array.isArray(p.images) && p.images[0]) || '/assets/images/no-image.svg'
            );
            return {
                id: p.id,
                title: p.title || p.name || 'Ethnic Attire',
                name: p.title || p.name || 'Ethnic Attire',
                sku: p.sku || '',
                category: p.category_name || p.category || '',
                fabric: p.fabric || '',
                image: img,
                url: '/product.php?id=' + Number(p.id || 0),
                price,
                old_price: oldPrice,
                discount_pct: discPct,
                badge: p.badge || '',
            };
        });
        const liveCatNames = [...new Set(products.map((p) => String(p.category_name || '').trim()).filter(Boolean))];
        const trending = (liveCatNames.length ? liveCatNames : trendingCats).slice(0, 6);
        // Only return matching categories that actually have live products when searching
        const activeCatSet = new Set(liveCatNames.map((n) => n.toLowerCase()));
        if (liveCatNames.length > 0 && !lowerQ) {
            categories = categories.filter((c) =>
                activeCatSet.has(
                    String(c.name || '')
                        .trim()
                        .toLowerCase()
                )
            );
        }
        const dataPayload = {
            total: products.length,
            categories,
            products: uiProducts,
            trending,
        };
        if (session.isAdmin && q.length >= 3) {
            const likeQ = `%${q}%`;
            const [ordRes, custRes] = await Promise.all([
                env.DB.prepare(
                    "SELECT id, order_number, customer_name, total_amount, fulfillment_status FROM orders WHERE (order_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 8"
                )
                    .bind(likeQ, likeQ, likeQ)
                    .all(),
                env.DB.prepare(
                    'SELECT id, name, phone, city, type, status FROM customers WHERE name LIKE ? OR phone LIKE ? OR city LIKE ? ORDER BY id DESC LIMIT 8'
                )
                    .bind(likeQ, likeQ, likeQ)
                    .all(),
            ]);
            return jsonResponse({
                success: true,
                query: q,
                total: products.length,
                categories,
                products: uiProducts,
                trending,
                orders: ordRes.results || [],
                customers: custRes.results || [],
                suggestions: uiProducts.slice(0, 6).map((p) => p.title),
                data: dataPayload,
            });
        }
        return jsonResponse({
            success: true,
            query: q,
            total: products.length,
            categories,
            products: uiProducts,
            trending,
            suggestions: uiProducts.slice(0, 6).map((p) => p.title),
            data: dataPayload,
        });
    }

    if (path === '/api/pricing.php') {
        if (!session.isAdmin) {
            return jsonResponse(
                {
                    success: false,
                    error: 'Forbidden: Price history and internal audit records are restricted to administrators only.',
                },
                403
            );
        }
        const body = await readRequestBody(request);
        const action = String(body.action || url.searchParams.get('action') || 'history')
            .trim()
            .toLowerCase();
        const PRICING_FIELD_META = {
            mrp: { role: 'all', type: 'single_piece' },
            price: { role: 'customer', type: 'single_piece' },
            sale_price: { role: 'customer', type: 'single_piece' },
            customer_price: { role: 'customer', type: 'single_piece' },
            customer_sale_price: { role: 'customer', type: 'single_piece' },
            retail_price: { role: 'retailer', type: 'single_piece' },
            retailer_price: { role: 'retailer', type: 'single_piece' },
            retailer_sale_price: { role: 'retailer', type: 'single_piece' },
            reseller_price: { role: 'reseller', type: 'single_piece' },
            reseller_sale_price: { role: 'reseller', type: 'single_piece' },
            wholesale_price: { role: 'wholesale', type: 'single_piece' },
            wholesale_sale_price: { role: 'wholesale', type: 'single_piece' },
            full_set_retailer_price: { role: 'retailer', type: 'full_set' },
            full_set_retailer_sale_price: { role: 'retailer', type: 'full_set' },
            full_set_wholesale_price: { role: 'wholesale', type: 'full_set' },
            full_set_wholesale_sale_price: { role: 'wholesale', type: 'full_set' },
        };

        if (action === 'record' || action === 'update_price') {
            if (request.method !== 'POST') {
                return jsonResponse({ success: false, error: 'POST method required for pricing updates.' }, 405);
            }
            const denyEdit = await requireAdminPermission(env, session, 'products', 'edit', 'update product pricing');
            if (denyEdit) return denyEdit;
            const pid = Number(body.product_id || 0);
            const fieldName = String(body.field_name || '').trim();
            if (pid <= 0 || !PRICING_FIELD_META[fieldName]) {
                return jsonResponse(
                    { success: false, error: 'Invalid product_id or unallowlisted price field_name.' },
                    400
                );
            }
            if (
                body.new_price === undefined ||
                body.new_price === null ||
                body.new_price === '' ||
                !Number.isFinite(Number(body.new_price))
            ) {
                return jsonResponse({ success: false, error: 'Valid numeric new_price is required.' }, 400);
            }
            const newPrice = Math.round(Number(body.new_price) * 100) / 100;
            if (newPrice < 0) {
                return jsonResponse(
                    { success: false, error: 'new_price must be a non-negative finite monetary value.' },
                    400
                );
            }
            const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(pid).first();
            if (!prod) {
                return jsonResponse({ success: false, error: 'Product not found.' }, 404);
            }
            if (!Object.prototype.hasOwnProperty.call(prod, fieldName)) {
                return jsonResponse(
                    { success: false, error: `Field '${fieldName}' is not present on products table.` },
                    400
                );
            }
            const oldRaw = prod[fieldName];
            const oldPrice = oldRaw !== null && oldRaw !== undefined && oldRaw !== '' ? Number(oldRaw) : null;
            if (oldPrice !== null && Math.abs(oldPrice - newPrice) < 0.001) {
                return jsonResponse({
                    success: true,
                    changed: false,
                    no_op: true,
                    product_id: pid,
                    field_name: fieldName,
                    old_price: oldPrice,
                    new_price: newPrice,
                    message: 'No price change detected.',
                });
            }
            const meta = PRICING_FIELD_META[fieldName];
            const cleanType = body.product_type
                ? ['full_set', 'fullset', 'set'].includes(String(body.product_type).toLowerCase())
                    ? 'full_set'
                    : 'single_piece'
                : meta.type;
            const cleanRole = body.role_tier ? String(body.role_tier).trim().toLowerCase() : meta.role;
            const changedBy = String(session.admin?.name || session.admin?.email || 'Admin').slice(0, 100);
            const changedById = Number(session.admin?.id || 0) || null;
            const reason = String(body.change_reason || body.reason || 'Authoritative admin price update').slice(
                0,
                255
            );
            await env.DB.batch([
                env.DB.prepare(
                    `UPDATE products SET "${fieldName}" = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`
                ).bind(newPrice, pid),
                env.DB.prepare(
                    "INSERT INTO product_price_history (product_id, product_type, role_tier, field_name, old_price, new_price, currency, changed_by, changed_by_id, change_reason) VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?)"
                ).bind(pid, cleanType, cleanRole, fieldName, oldPrice, newPrice, changedBy, changedById, reason),
            ]);
            await logAudit(
                env,
                session.admin.email,
                'price_change',
                'product',
                pid,
                `${fieldName}: ₹${oldPrice ?? '?'} -> ₹${newPrice} (${reason})`,
                request
            );
            bumpCatalogCacheVersion();
            return jsonResponse({
                success: true,
                changed: true,
                no_op: false,
                product_id: pid,
                field_name: fieldName,
                role_tier: cleanRole,
                product_type: cleanType,
                old_price: oldPrice,
                new_price: newPrice,
                message: 'Price updated and logged cleanly in audit ledger.',
            });
        }
        const denyView = await requireAdminPermission(
            env,
            session,
            'products',
            'view',
            'view price history and matrices'
        );
        if (denyView) return denyView;
        if (action === 'matrix' || action === 'tiers') {
            const [catRes, prodRes, coupRes] = await Promise.all([
                env.DB.prepare("SELECT * FROM categories WHERE status = 'active' ORDER BY display_order ASC").all(),
                env.DB.prepare('SELECT * FROM products ORDER BY id DESC').all(),
                env.DB.prepare("SELECT * FROM coupons WHERE status = 'active' ORDER BY id DESC").all(),
            ]);
            const cats = catRes.results || [];
            const prods = prodRes.results || [];
            const matrix = cats.map((cat) => {
                const cProds = prods.filter(
                    (p) =>
                        String(p.category_slug || p.category_name || '').toLowerCase() ===
                            String(cat.slug || cat.name || '').toLowerCase() ||
                        String(p.category_name || '').toLowerCase() === String(cat.name || '').toLowerCase()
                );
                const cnt = cProds.length;
                const avgMrp =
                    cnt > 0
                        ? Math.round(cProds.reduce((s, p) => s + Number(p.mrp || p.retail_price || 0), 0) / cnt)
                        : 0;
                const avgRetail =
                    cnt > 0 ? Math.round(cProds.reduce((s, p) => s + Number(p.retail_price || 0), 0) / cnt) : 0;
                const avgReseller =
                    cnt > 0 ? Math.round(cProds.reduce((s, p) => s + Number(p.reseller_price || 0), 0) / cnt) : 0;
                const avgWholesale =
                    cnt > 0 ? Math.round(cProds.reduce((s, p) => s + Number(p.wholesale_price || 0), 0) / cnt) : 0;
                const fsConfigured = cProds
                    .map((p) => {
                        const fw = Number(p.full_set_wholesale_price || 0);
                        if (fw > 0) return fw;
                        const fr = Number(p.full_set_retailer_price || 0);
                        return fr > 0 ? fr : 0;
                    })
                    .filter((v) => v > 0);
                const avgFullSet =
                    fsConfigured.length > 0
                        ? Math.round(fsConfigured.reduce((s, v) => s + v, 0) / fsConfigured.length)
                        : null;
                const marginPct =
                    avgRetail > 0 && avgWholesale > 0
                        ? Math.round(((avgRetail - avgWholesale) / avgRetail) * 1000) / 10
                        : 0;
                return {
                    category_id: Number(cat.id),
                    category: cat.name,
                    category_name: cat.name,
                    slug: cat.slug,
                    sku_count: cnt,
                    products_count: cnt,
                    avg_mrp: avgMrp,
                    avg_retail: avgRetail,
                    avg_reseller: avgReseller,
                    avg_wholesale: avgWholesale,
                    avg_full_set: avgFullSet,
                    full_set_configured_count: fsConfigured.length,
                    bulk_bale_price: null,
                    margin_pct: marginPct,
                };
            });
            return jsonResponse({
                success: true,
                matrix,
                bands: matrix,
                products: prods.map((p) => normalizeProduct(p, 'wholesale')),
                coupons: coupRes.results || [],
                active_coupons: coupRes.results || [],
            });
        }
        if (action === 'summary') {
            const agg = await env.DB.prepare(
                "SELECT COUNT(*) AS total_adjustments, COUNT(DISTINCT product_id) AS products_impacted, SUM(CASE WHEN created_at >= datetime('now', '-30 days') THEN 1 ELSE 0 END) AS recent_30d_adjustments FROM product_price_history"
            )
                .first()
                .catch(() => null);
            return jsonResponse({
                success: true,
                stats: {
                    total_adjustments: Number(agg?.total_adjustments || 0),
                    recent_30d_adjustments: Number(agg?.recent_30d_adjustments || 0),
                    products_impacted: Number(agg?.products_impacted || 0),
                    role_tiers_tracked: 5,
                    currency: 'INR',
                },
            });
        }
        if (action === 'history' || action === 'product_history') {
            const pid = Number(url.searchParams.get('product_id') || 0);
            const rowsRes =
                pid > 0
                    ? await env.DB.prepare(
                          'SELECT h.*, p.title AS product_name, p.sku AS product_sku FROM product_price_history h LEFT JOIN products p ON p.id = h.product_id WHERE h.product_id = ? ORDER BY h.id DESC LIMIT 50'
                      )
                          .bind(pid)
                          .all()
                    : await env.DB.prepare(
                          'SELECT h.*, p.title AS product_name, p.sku AS product_sku FROM product_price_history h LEFT JOIN products p ON p.id = h.product_id ORDER BY h.id DESC LIMIT 50'
                      ).all();
            const items = rowsRes.results || [];
            return jsonResponse({
                success: true,
                product_id: pid > 0 ? pid : undefined,
                data: { items, total_items: items.length, current_page: 1, total_pages: 1 },
                history: items,
            });
        }
        const pid = Number(url.searchParams.get('product_id') || url.searchParams.get('id') || 0);
        const qty = Math.max(1, Number(url.searchParams.get('qty') || 1));
        const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(pid).first();
        if (!prod) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
        const n = normalizeProduct(prod, session.userRole);
        return jsonResponse({
            success: true,
            product_id: n.id,
            qty,
            unit_price: n.effective_price,
            total: n.effective_price * qty,
            currency: 'INR',
        });
    }

    if (path === '/api/reviews.php' || path === '/api/reviews') {
        if (request.method === 'GET') {
            const act = String(url.searchParams.get('action') || '').trim();
            if (act === 'inspect') {
                const deny = requireAdmin(session, 'inspect customer review');
                if (deny) return deny;
                const rid = Number(url.searchParams.get('id') || 0);
                const rev = await env.DB.prepare('SELECT * FROM reviews WHERE id = ? LIMIT 1').bind(rid).first();
                if (!rev) return jsonResponse({ success: false, message: 'Review not found.' }, 404);
                const prod = await env.DB.prepare('SELECT title, sku FROM products WHERE id = ? LIMIT 1')
                    .bind(Number(rev.product_id || 0))
                    .first();
                return jsonResponse({
                    success: true,
                    review: {
                        ...rev,
                        city: rev.city || 'India',
                        store_reply: rev.admin_reply || '',
                        product_title: prod?.title || '',
                        product_sku: prod?.sku || '',
                    },
                });
            }
            const pid = Number(url.searchParams.get('product_id') || 0);
            const reqStatus = String(url.searchParams.get('status') || '')
                .trim()
                .toLowerCase();
            const normFilterStatus = reqStatus === 'reported' ? 'flagged' : reqStatus;
            const isAdminReq = Boolean(session.isAdmin);
            let rows = null;
            if (isAdminReq && (!normFilterStatus || normFilterStatus === 'all')) {
                rows = await env.DB.prepare(
                    'SELECT r.*, p.title AS product_title, p.sku AS product_sku FROM reviews r LEFT JOIN products p ON p.id = r.product_id ORDER BY r.id DESC LIMIT 150'
                ).all();
            } else if (isAdminReq && ['pending', 'approved', 'rejected', 'flagged'].includes(normFilterStatus)) {
                rows = await env.DB.prepare(
                    "SELECT r.*, p.title AS product_title, p.sku AS product_sku FROM reviews r LEFT JOIN products p ON p.id = r.product_id WHERE LOWER(COALESCE(r.status, 'pending')) = ? ORDER BY r.id DESC LIMIT 150"
                )
                    .bind(normFilterStatus)
                    .all();
            } else if (pid > 0) {
                rows = await env.DB.prepare(
                    "SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 50"
                )
                    .bind(pid)
                    .all();
            } else {
                rows = await env.DB.prepare(
                    "SELECT * FROM reviews WHERE status = 'approved' ORDER BY id DESC LIMIT 50"
                ).all();
            }
            const enriched = (rows.results || []).map((r) => ({
                ...r,
                city: r.city || 'India',
                store_reply: r.admin_reply || '',
            }));
            let stats = null;
            if (isAdminReq) {
                const stRow = await env.DB.prepare(
                    "SELECT COUNT(*) AS total, SUM(CASE WHEN LOWER(status)='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN LOWER(status)='approved' THEN 1 ELSE 0 END) AS approved, SUM(CASE WHEN LOWER(status)='rejected' THEN 1 ELSE 0 END) AS rejected, SUM(CASE WHEN LOWER(status)='flagged' THEN 1 ELSE 0 END) AS flagged, SUM(CASE WHEN rating >= 5 THEN 1 ELSE 0 END) AS five_star, AVG(rating) AS avg_rating FROM reviews"
                )
                    .first()
                    .catch(() => null);
                stats = {
                    total: Number(stRow?.total || enriched.length || 0),
                    pending: Number(stRow?.pending || 0),
                    approved: Number(stRow?.approved || 0),
                    rejected: Number(stRow?.rejected || 0),
                    flagged: Number(stRow?.flagged || 0),
                    five_star: Number(stRow?.five_star || 0),
                    avg_rating: stRow?.avg_rating ? Math.round(Number(stRow.avg_rating) * 10) / 10 : 5.0,
                };
            }
            return jsonResponse({ success: true, count: enriched.length, stats, reviews: enriched });
        }
        const body = await readRequestBody(request);
        const revAct = String(body.action || '').trim();
        if (
            ['approve', 'unpublish', 'reject', 'flag', 'reply', 'update_status', 'moderate', 'delete'].includes(revAct)
        ) {
            const deny = requireAdmin(session, 'moderate reviews');
            if (deny) return deny;
            const rid = Number(body.id || body.review_id || 0);
            if (rid <= 0) return jsonResponse({ success: false, message: 'Review ID required.' }, 400);
            if (revAct === 'delete') {
                await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(rid).run();
                return jsonResponse({ success: true, id: rid, message: 'Review deleted.' });
            }
            if (revAct === 'reply') {
                const replyText = String(body.reply || '').trim();
                await env.DB.prepare('UPDATE reviews SET admin_reply = ? WHERE id = ?').bind(replyText, rid).run();
                return jsonResponse({ success: true, id: rid, reply: replyText, message: 'Store reply published.' });
            }
            const nextStatus =
                revAct === 'approve'
                    ? 'approved'
                    : revAct === 'unpublish'
                      ? 'pending'
                      : revAct === 'reject'
                        ? 'rejected'
                        : revAct === 'flag'
                          ? 'flagged'
                          : String(body.status || 'approved');
            const reason = String(body.reason || '').trim();
            await env.DB.prepare(
                "UPDATE reviews SET status = ?, rejection_reason = COALESCE(NULLIF(?, ''), rejection_reason) WHERE id = ?"
            )
                .bind(nextStatus, reason, rid)
                .run();
            return jsonResponse({
                success: true,
                id: rid,
                status: nextStatus,
                message: `Review marked ${nextStatus}.`,
            });
        }
        const productId = Number(body.product_id || 0);
        const text = String(body.review_text || body.comment || '').trim();
        if (productId <= 0 || !text)
            return jsonResponse({ success: false, message: 'Product ID and review text required.' }, 400);
        const createStatus =
            session.isAdmin && ['approved', 'pending', 'rejected'].includes(String(body.status || ''))
                ? String(body.status)
                : 'approved';
        const insRev = await env.DB.prepare(
            'INSERT INTO reviews (product_id, customer_name, rating, review_title, review_text, verified_buyer, status) VALUES (?, ?, ?, ?, ?, 1, ?)'
        )
            .bind(
                productId,
                String(body.customer_name || body.name || 'Verified Buyer'),
                Math.min(5, Math.max(1, Number(body.rating || 5))),
                String(body.review_title || ''),
                text,
                createStatus
            )
            .run();
        await env.DB.prepare('UPDATE products SET reviews_count = reviews_count + 1 WHERE id = ?')
            .bind(productId)
            .run();
        return jsonResponse({
            success: true,
            id: Number(insRev.meta?.last_row_id || 0),
            status: createStatus,
            message: 'Thank you! Review saved in D1.',
        });
    }
    return null;
}
