/**
 * DT Brand's API Domain Module: Search, Pricing & Reviews
 * Owns: /api/search.php, /api/pricing.php, /api/reviews.php
 */

import {
    bumpCatalogCacheVersion,
    checkRateLimit,
    jsonResponse,
    logAudit,
    normalizeProduct,
    readRequestBody,
    requireAdminPermission,
    toBase64Url,
} from '../utils.js';
import { deleteCloudObject, storeCloudObject } from '../storage.js';
import {
    analyzeReviewModeration,
    generateAiReviewReply,
    generateBuyerReviewSuggestion,
    queuePostDeliveryReviewInvites,
    summarizeApprovedReviews,
} from '../review-ai.js';

const REVIEW_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const REVIEW_VIDEO_MAX_BYTES = 25 * 1024 * 1024;

function parseSafeMediaList(raw) {
    let arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === 'string' && raw.trim()) {
        try {
            const p = JSON.parse(raw);
            if (Array.isArray(p)) arr = p;
        } catch {
            arr = [];
        }
    }
    return arr
        .map((u) => String(u || '').trim())
        .filter((u) => /^\/media\/(?:reviews%2F|reviews\/)[A-Za-z0-9._%-]+$/i.test(u) && !u.includes('..'))
        .slice(0, 6);
}

function sniffReviewMedia(bytes, declaredMime = '', filename = '') {
    if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;
    const hex4 = Array.from(bytes.slice(0, 4))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return { mediaType: 'image', contentType: 'image/jpeg', ext: 'jpg', maxBytes: REVIEW_PHOTO_MAX_BYTES };
    }
    // PNG: 89 50 4E 47
    if (hex4 === '89504e47') {
        return { mediaType: 'image', contentType: 'image/png', ext: 'png', maxBytes: REVIEW_PHOTO_MAX_BYTES };
    }
    // WebP: RIFF....WEBP
    if (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
    ) {
        return { mediaType: 'image', contentType: 'image/webp', ext: 'webp', maxBytes: REVIEW_PHOTO_MAX_BYTES };
    }
    // WebM: 1A 45 DF A3
    if (hex4 === '1a45dfa3') {
        return { mediaType: 'video', contentType: 'video/webm', ext: 'webm', maxBytes: REVIEW_VIDEO_MAX_BYTES };
    }
    // MP4 / MOV (ISO BMFF): "ftyp" at offset 4..8
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
        const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
        const isMov = brand === 'qt  ' || /\.mov$/i.test(filename) || declaredMime === 'video/quicktime';
        return {
            mediaType: 'video',
            contentType: isMov ? 'video/quicktime' : 'video/mp4',
            ext: isMov ? 'mov' : 'mp4',
            maxBytes: REVIEW_VIDEO_MAX_BYTES,
        };
    }
    return null;
}

function decodeBase64Bytes(b64Str) {
    const clean = String(b64Str || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!clean) return new Uint8Array(0);
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function mediaUrlToKey(urlStr) {
    const s = String(urlStr || '').trim();
    if (!s.startsWith('/media/')) return '';
    try {
        const k = decodeURIComponent(s.slice('/media/'.length));
        return k.startsWith('reviews/') && !k.includes('..') ? k : '';
    } catch {
        return '';
    }
}

async function recalcProductRating(env, productId) {
    const pid = Number(productId || 0);
    if (pid <= 0) return;
    const agg = await env.DB.prepare(
        "SELECT COUNT(*) AS cnt, AVG(rating) AS avg_r FROM reviews WHERE product_id = ? AND LOWER(COALESCE(status, 'approved')) = 'approved'"
    )
        .bind(pid)
        .first()
        .catch(() => null);
    const cnt = Number(agg?.cnt || 0);
    const avg = cnt > 0 && agg?.avg_r != null ? Math.round(Number(agg.avg_r) * 10) / 10 : 0;
    await env.DB.prepare('UPDATE products SET reviews_count = ?, rating = ? WHERE id = ?')
        .bind(cnt, avg, pid)
        .run()
        .catch(() => {});
}

function enrichReviewRow(r, isAdminReq = false) {
    const photos = parseSafeMediaList(r.photos_json);
    const videos = parseSafeMediaList(r.videos_json);
    const row = {
        ...r,
        user_id: Number(r.user_id || 0),
        city: String(r.city || '').trim() || 'India',
        photos,
        videos,
        has_media: photos.length > 0 || videos.length > 0,
        store_reply: r.admin_reply || '',
    };
    if (!isAdminReq) {
        delete row.customer_email;
        delete row.customer_phone;
        delete row.rejection_reason;
    }
    return row;
}

export async function handlePricingReviewsRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    if (path === '/api/search.php' || path === '/api/search') {
        const rawQ = String(
            url.searchParams.get('q') ||
                url.searchParams.get('query') ||
                url.searchParams.get('search') ||
                ''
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
        const [catRows, prodRows] = await Promise.all([
            env.DB.prepare(
                "SELECT id, name, slug, image, products_count FROM categories WHERE status = 'active' ORDER BY display_order ASC"
            ).all(),
            env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC").all(),
        ]);
        let categories = catRows.results || [];
        const trendingCats = categories.slice(0, 6).map((c) => String(c.name || '').trim()).filter(Boolean);
        if (lowerQ.length >= 2)
            categories = categories.filter((c) => `${c.name} ${c.slug}`.toLowerCase().includes(lowerQ)).slice(0, 5);
        else categories = categories.slice(0, 6);

        let products = (prodRows.results || []).map((r) => normalizeProduct(r, session.userRole));
        // Match the verified role visibility of the catalogue and PDP. Query-string
        // role/channel hints must never expose Full Set search hits or suggestions.
        const verifiedRole = String(session.userRole || 'guest').trim().toLowerCase();
        const canSearchFullSet = Boolean(session.isAdmin) || ['retailer', 'wholesale', 'wholesaler'].includes(verifiedRole);
        if (!canSearchFullSet) {
            products = products.filter((p) => p.selling_type !== 'full_set');
        }
        if (cat && cat.toLowerCase() !== 'all') {
            const normCat = cat.toLowerCase().replace(/(sarees|lehengas|kurtis)$/g, (m) => m.slice(0, -1));
            products = products.filter((p) => String(p.category_name || '').toLowerCase().includes(normCat));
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
            const oldPrice = p.show_sale === true ? Math.round(Number(p.old_price || 0)) : 0;
            const discPct =
                p.show_sale === true && oldPrice > price && price > 0
                    ? Math.round(((oldPrice - price) / oldPrice) * 100)
                    : Number(p.discount || 0);
            const img = String(p.primary_image || p.image || (Array.isArray(p.images) && p.images[0]) || '/assets/images/no-image.svg');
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
                retail_price: price,
                ...(session.isAdmin ? { stock_qty: Number(p.stock_qty ?? p.stock ?? 0), stock: Number(p.stock_qty ?? p.stock ?? 0) } : {}),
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
            categories = categories.filter((c) => activeCatSet.has(String(c.name || '').trim().toLowerCase()));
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
                        ...enrichReviewRow(rev, true),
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
            const enriched = (rows.results || []).map((r) => enrichReviewRow(r, isAdminReq));
            let stats = null;
            let aiSummary = null;
            if (isAdminReq) {
                const stRow = await env.DB.prepare(
                    "SELECT COUNT(*) AS total, SUM(CASE WHEN LOWER(status)='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN LOWER(status)='approved' THEN 1 ELSE 0 END) AS approved, SUM(CASE WHEN LOWER(status)='rejected' THEN 1 ELSE 0 END) AS rejected, SUM(CASE WHEN LOWER(status)='flagged' THEN 1 ELSE 0 END) AS flagged, SUM(CASE WHEN rating >= 5 THEN 1 ELSE 0 END) AS five_star, AVG(rating) AS avg_rating FROM reviews"
                )
                    .first()
                    .catch(() => null);
                const totalCnt = Number(stRow?.total || enriched.length || 0);
                stats = {
                    all: totalCnt,
                    total: totalCnt,
                    pending: Number(stRow?.pending || 0),
                    approved: Number(stRow?.approved || 0),
                    rejected: Number(stRow?.rejected || 0),
                    flagged: Number(stRow?.flagged || 0),
                    five_star: Number(stRow?.five_star || 0),
                    avg_rating: stRow?.avg_rating ? Math.round(Number(stRow.avg_rating) * 10) / 10 : 0,
                };
            } else if (pid > 0) {
                const avgVal = enriched.length
                    ? Math.round(
                          (enriched.reduce((s, x) => s + Number(x.rating || 5), 0) / enriched.length) * 10
                      ) / 10
                    : 0;
                stats = {
                    total: enriched.length,
                    avg_rating: avgVal,
                };
                aiSummary = summarizeApprovedReviews(enriched);
            }
            return jsonResponse(
                { success: true, count: enriched.length, stats, ai_summary: aiSummary, reviews: enriched },
                200,
                !session.isAdmin && request.method === 'GET'
                    ? { 'cache-control': 'private, max-age=30, stale-while-revalidate=120' }
                    : {}
            );
        }

        const ct = String(request.headers.get('content-type') || '').toLowerCase();
        // Public customer photo/video upload for reviews (strict magic-byte + size guard, isolated reviews/ prefix)
        if (ct.includes('multipart/form-data')) {
            const fd = await request.formData();
            const fdAct = String(fd.get('action') || 'upload_media').trim().toLowerCase();
            if (fdAct === 'upload_media') {
                const file = fd.get('file');
                if (!file || typeof file.arrayBuffer !== 'function') {
                    return jsonResponse({ success: false, message: 'No photo or video file received.' }, 400);
                }
                const bytes = new Uint8Array(await file.arrayBuffer());
                if (bytes.length === 0) {
                    return jsonResponse({ success: false, message: 'Uploaded file is empty.' }, 400);
                }
                const sniffed = sniffReviewMedia(bytes, String(file.type || '').toLowerCase(), String(file.name || ''));
                if (!sniffed) {
                    return jsonResponse(
                        { success: false, message: 'Only JPG, PNG, WebP photos and MP4, WebM, MOV videos are allowed.' },
                        400
                    );
                }
                if (bytes.length > sniffed.maxBytes) {
                    return jsonResponse(
                        {
                            success: false,
                            message: `${sniffed.mediaType === 'video' ? 'Video' : 'Photo'} exceeds ${Math.round(sniffed.maxBytes / 1048576)}MB limit.`,
                        },
                        413
                    );
                }
                const rand = new Uint8Array(6);
                crypto.getRandomValues(rand);
                const fileKey = `reviews/rev_${Date.now()}_${toBase64Url(rand)}.${sniffed.ext}`;
                const actor = session.user?.email || session.admin?.email || 'customer_review';
                const stored = await storeCloudObject(env, {
                    fileKey,
                    filename: String(file.name || `review.${sniffed.ext}`).slice(0, 120),
                    bytes,
                    contentType: sniffed.contentType,
                    uploadedBy: actor,
                });
                return jsonResponse({
                    success: true,
                    url: stored.publicUrl || `/media/${encodeURIComponent(fileKey)}`,
                    key: fileKey,
                    media_type: sniffed.mediaType,
                    content_type: sniffed.contentType,
                    size_bytes: bytes.length,
                });
            }
        }

        const body = await readRequestBody(request);
        const revAct = String(body.action || '').trim().toLowerCase();
        if (revAct === 'upload_media') {
            let bytes;
            try {
                bytes = decodeBase64Bytes(body.data_url || body.base64 || '');
            } catch {
                return jsonResponse({ success: false, message: 'Invalid base64 upload data.' }, 400);
            }
            if (bytes.length === 0) {
                return jsonResponse({ success: false, message: 'Uploaded file is empty.' }, 400);
            }
            const sniffed = sniffReviewMedia(
                bytes,
                String(body.content_type || '').toLowerCase(),
                String(body.filename || '')
            );
            if (!sniffed) {
                return jsonResponse(
                    { success: false, message: 'Only JPG, PNG, WebP photos and MP4, WebM, MOV videos are allowed.' },
                    400
                );
            }
            if (bytes.length > sniffed.maxBytes) {
                return jsonResponse(
                    {
                        success: false,
                        message: `${sniffed.mediaType === 'video' ? 'Video' : 'Photo'} exceeds ${Math.round(sniffed.maxBytes / 1048576)}MB limit.`,
                    },
                    413
                );
            }
            const rand = new Uint8Array(6);
            crypto.getRandomValues(rand);
            const fileKey = `reviews/rev_${Date.now()}_${toBase64Url(rand)}.${sniffed.ext}`;
            const actor = session.user?.email || session.admin?.email || 'customer_review';
            const stored = await storeCloudObject(env, {
                fileKey,
                filename: String(body.filename || `review.${sniffed.ext}`).slice(0, 120),
                bytes,
                contentType: sniffed.contentType,
                uploadedBy: actor,
            });
            return jsonResponse({
                success: true,
                url: stored.publicUrl || `/media/${encodeURIComponent(fileKey)}`,
                key: fileKey,
                media_type: sniffed.mediaType,
                content_type: sniffed.contentType,
                size_bytes: bytes.length,
            });
        }
        // Wave 236: Real buyer AI Review Writing Assistant (rate-limited, editable draft only — never posts!)
        if (revAct === 'ai_review_helper') {
            const clientIp = String(request.headers.get('cf-connecting-ip') || 'anon').slice(0, 64);
            const rl = await checkRateLimit(env, `rev_ai_help:${clientIp}`, 20, 60);
            if (rl && rl.limited) {
                return jsonResponse(
                    { success: false, message: 'Too many suggestions right now. Please wait a minute.' },
                    429,
                    { 'retry-after': String(rl.retryAfter || 30) }
                );
            }
            const pid = Number(body.product_id || 0);
            const prod =
                pid > 0
                    ? await env.DB.prepare('SELECT title, fabric FROM products WHERE id = ? LIMIT 1')
                          .bind(pid)
                          .first()
                          .catch(() => null)
                    : null;
            const out = await generateBuyerReviewSuggestion(env, {
                productTitle: String(prod?.title || body.product_title || 'this product').slice(0, 80),
                fabric: String(prod?.fabric || body.fabric || '').slice(0, 40),
                rating: Number(body.rating || 5),
                topics: Array.isArray(body.topics) ? body.topics : [],
                language: String(body.language || 'hinglish'),
            });
            return jsonResponse({ success: true, ...out });
        }
        // Wave 234: Legitimate AI Review Automation endpoints (admin + CSRF guarded, zero fake reviews)
        if (['ai_moderate', 'ai_reply_draft', 'ai_queue_invites'].includes(revAct)) {
            const deny = requireAdmin(session, 'use AI review automation');
            if (deny) return deny;
            if (revAct === 'ai_moderate') {
                const autoFlag = Boolean(body.auto_flag);
                const rowsRes = await env.DB.prepare(
                    "SELECT id, product_id, user_id, customer_name, rating, review_title, review_text, verified_buyer, status FROM reviews ORDER BY id DESC LIMIT 150"
                )
                    .all()
                    .catch(() => ({ results: [] }));
                const seen = new Set();
                const report = [];
                let flaggedNow = 0;
                for (const row of rowsRes.results || []) {
                    const res = analyzeReviewModeration(row, seen);
                    report.push(res);
                    if (autoFlag && res.risk_score >= 60 && String(row.status || '').toLowerCase() !== 'flagged' && String(row.status || '').toLowerCase() !== 'rejected') {
                        await env.DB.prepare("UPDATE reviews SET status = 'flagged', rejection_reason = ? WHERE id = ?")
                            .bind(`AI spam filter: ${res.signals.join(', ')}`, res.id)
                            .run()
                            .catch(() => null);
                        await recalcProductRating(env, row.product_id);
                        flaggedNow += 1;
                    }
                }
                if (flaggedNow > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    scanned: report.length,
                    flagged_count: report.filter((x) => x.risk_score >= 60).length,
                    flagged_now: flaggedNow,
                    results: report,
                });
            }
            if (revAct === 'ai_reply_draft') {
                const rid = Number(body.id || body.review_id || 0);
                if (rid <= 0) return jsonResponse({ success: false, message: 'Review ID required.' }, 400);
                const rev = await env.DB.prepare(
                    'SELECT id, product_id, customer_name, rating, review_text FROM reviews WHERE id = ? LIMIT 1'
                )
                    .bind(rid)
                    .first();
                if (!rev) return jsonResponse({ success: false, message: 'Review not found.' }, 404);
                const prod = await env.DB.prepare('SELECT title FROM products WHERE id = ? LIMIT 1')
                    .bind(Number(rev.product_id || 0))
                    .first()
                    .catch(() => null);
                const out = await generateAiReviewReply(env, rev, prod?.title || '', {
                    language: String(body.language || 'hinglish'),
                });
                return jsonResponse({ success: true, id: rid, draft: out.draft, source: out.source });
            }
            if (revAct === 'ai_queue_invites') {
                const days = Number(body.days_after_delivery ?? 2);
                const res = await queuePostDeliveryReviewInvites(env, {
                    daysAfterDelivery: days,
                    limit: Math.min(40, Math.max(1, Number(body.limit || 20))),
                    originUrl: String(env.ORIGIN_URL || 'https://dt.dt-brands.workers.dev'),
                });
                return jsonResponse({ success: true, ...res });
            }
        }
        if (
            ['approve', 'unpublish', 'reject', 'flag', 'reply', 'update_status', 'moderate', 'delete'].includes(revAct)
        ) {
            const deny = requireAdmin(session, 'moderate reviews');
            if (deny) return deny;
            const rid = Number(body.id || body.review_id || 0);
            if (rid <= 0) return jsonResponse({ success: false, message: 'Review ID required.' }, 400);
            const existingRev = await env.DB.prepare('SELECT id, product_id, photos_json, videos_json FROM reviews WHERE id = ? LIMIT 1')
                .bind(rid)
                .first()
                .catch(() => null);
            if (!existingRev) return jsonResponse({ success: false, message: 'Review not found.' }, 404);
            if (revAct === 'delete') {
                await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(rid).run();
                // Clean up uploaded review photos & videos from cloud storage (reviews/ prefix only)
                const allMedia = [
                    ...parseSafeMediaList(existingRev.photos_json),
                    ...parseSafeMediaList(existingRev.videos_json),
                ];
                for (const mUrl of allMedia) {
                    const key = mediaUrlToKey(mUrl);
                    if (key) await deleteCloudObject(env, key).catch(() => {});
                }
                await recalcProductRating(env, existingRev.product_id);
                bumpCatalogCacheVersion();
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
                          : String(body.status || 'approved').toLowerCase();
            const reason = String(body.reason || '').trim();
            await env.DB.prepare(
                "UPDATE reviews SET status = ?, rejection_reason = COALESCE(NULLIF(?, ''), rejection_reason) WHERE id = ?"
            )
                .bind(nextStatus, reason, rid)
                .run();
            await recalcProductRating(env, existingRev.product_id);
            bumpCatalogCacheVersion();
            return jsonResponse({
                success: true,
                id: rid,
                status: nextStatus,
                message: `Review marked ${nextStatus}.`,
            });
        }
        const productId = Number(body.product_id || 0);
        const text = String(body.review_text || body.comment || '').trim().slice(0, 2000);
        if (productId <= 0 || !text)
            return jsonResponse({ success: false, message: 'Product ID and review text required.' }, 400);

        const sessUser = session.user || null;
        const userId = sessUser ? Number(sessUser.id || 0) : 0;
        const resolvedName = (
            (sessUser && String(sessUser.name || sessUser.full_name || '').trim()) ||
            String(body.customer_name || body.name || '').trim() ||
            'Verified Buyer'
        ).slice(0, 100);
        const resolvedEmail = (
            (sessUser && String(sessUser.email || '').trim()) ||
            String(body.customer_email || '').trim()
        ).slice(0, 120);
        const resolvedPhone = (
            (sessUser && String(sessUser.phone || '').trim()) ||
            String(body.customer_phone || '').trim()
        ).slice(0, 30);
        let resolvedCity = String(body.city || '').trim().slice(0, 80);
        if (!resolvedCity && sessUser) {
            resolvedCity = String(sessUser.city || '').trim();
            if (!resolvedCity && userId > 0) {
                const addrRow = await env.DB.prepare(
                    'SELECT city FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC LIMIT 1'
                )
                    .bind(userId)
                    .first()
                    .catch(() => null);
                resolvedCity = String(addrRow?.city || '').trim();
            }
        }
        const photosArr = parseSafeMediaList(body.photos || body.photos_json).slice(0, 5);
        const videosArr = parseSafeMediaList(body.videos || body.videos_json).slice(0, 2);

        const verifiedFlag =
            session.isAdmin && body.verified_buyer !== undefined
                ? Number(body.verified_buyer) === 1 || String(body.verified_buyer) === 'true'
                    ? 1
                    : 0
                : userId > 0 || session.isAdmin
                  ? 1
                  : 0;
        const ratingVal = Math.min(5, Math.max(1, Math.round(Number(body.rating || 5))));
        const safeTitle = String(body.review_title || body.title || '').trim().slice(0, 150);

        // Wave 234/237: Route high-risk spam submissions into 'pending' for AI moderation instead of publishing blindly
        const spamCheck = analyzeReviewModeration({
            user_id: userId,
            review_title: safeTitle,
            review_text: text,
            verified_buyer: verifiedFlag,
        });
        const createStatus =
            session.isAdmin && ['approved', 'pending', 'rejected'].includes(String(body.status || ''))
                ? String(body.status)
                : spamCheck.risk_score >= 45
                  ? 'pending'
                  : 'approved';
        const runReviewInsert = async () =>
            env.DB.prepare(
                'INSERT INTO reviews (product_id, user_id, customer_name, customer_email, customer_phone, city, rating, review_title, review_text, photos_json, videos_json, verified_buyer, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    productId,
                    userId,
                    resolvedName,
                    resolvedEmail,
                    resolvedPhone,
                    resolvedCity,
                    ratingVal,
                    safeTitle,
                    text,
                    JSON.stringify(photosArr),
                    JSON.stringify(videosArr),
                    verifiedFlag,
                    createStatus
                )
                .run();
        let insRev;
        try {
            insRev = await runReviewInsert();
        } catch (err) {
            const msg = String(err?.message || err || '');
            if (/no column named|no such column|no such table/i.test(msg)) {
                const heals = [
                    "CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, user_id INTEGER DEFAULT 0, customer_name TEXT NOT NULL, customer_email TEXT DEFAULT '', customer_phone TEXT DEFAULT '', city TEXT DEFAULT '', rating INTEGER NOT NULL DEFAULT 5, review_title TEXT DEFAULT '', review_text TEXT NOT NULL, photos_json TEXT DEFAULT '[]', videos_json TEXT DEFAULT '[]', admin_reply TEXT DEFAULT '', rejection_reason TEXT DEFAULT '', verified_buyer INTEGER DEFAULT 0, status TEXT DEFAULT 'approved', created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
                    "ALTER TABLE reviews ADD COLUMN user_id INTEGER DEFAULT 0",
                    "ALTER TABLE reviews ADD COLUMN customer_email TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN customer_phone TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN city TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN review_title TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN photos_json TEXT DEFAULT '[]'",
                    "ALTER TABLE reviews ADD COLUMN videos_json TEXT DEFAULT '[]'",
                    "ALTER TABLE reviews ADD COLUMN admin_reply TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN rejection_reason TEXT DEFAULT ''",
                    "ALTER TABLE reviews ADD COLUMN verified_buyer INTEGER DEFAULT 0",
                ];
                for (const ddl of heals) {
                    try {
                        await env.DB.prepare(ddl).run();
                    } catch {}
                }
                try {
                    insRev = await runReviewInsert();
                } catch (err2) {
                    return jsonResponse(
                        {
                            success: false,
                            message: 'Unable to save review right now. Please try again.',
                            detail: String(err2?.message || err2 || '').slice(0, 120),
                        },
                        500
                    );
                }
            } else {
                return jsonResponse(
                    {
                        success: false,
                        message: 'Unable to save review right now. Please try again.',
                        detail: msg.slice(0, 120),
                    },
                    500
                );
            }
        }
        await recalcProductRating(env, productId);
        bumpCatalogCacheVersion();
        const newRevId = Number(insRev?.meta?.last_row_id || 0);
        return jsonResponse({
            success: true,
            id: newRevId,
            status: createStatus,
            review: {
                id: newRevId,
                product_id: productId,
                user_id: userId,
                customer_name: resolvedName,
                city: resolvedCity || 'India',
                rating: ratingVal,
                review_title: safeTitle,
                review_text: text,
                photos: photosArr,
                videos: videosArr,
                has_media: photosArr.length > 0 || videosArr.length > 0,
                verified_buyer: verifiedFlag,
                status: createStatus,
            },
            message:
                createStatus === 'approved'
                    ? 'Thanks for sharing! Your review is live.'
                    : 'Thanks for sharing! Submitted for approval.',
        });
    }
    return null;
}
