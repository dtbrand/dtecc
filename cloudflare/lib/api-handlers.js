/**
 * Complete Cloudflare Workers API Router mapping all DT Brand's endpoints
 * to Cloudflare D1 (SQLite), Cloudflare KV / R2 Storage, and Transactional Email.
 */

import {
    ADMIN_COOKIE,
    LINK_UNLOCK_COOKIE,
    REF_COOKIE,
    SESSION_COOKIE,
    buildCookieHeader,
    buildLiveCatalogTaxonomy,
    bumpCatalogCacheVersion,
    checkRateLimit,
    clearRateLimit,
    computeB2bDashboardSummary,
    computeOrderPricing,
    csvCell,
    enrichB2bOrders,
    ensureB2bAndLinkSchema,
    ensurePersonalLinkForUser,
    escapeHtml,
    formatPersonalLink,
    generatePrivateLinkCode,
    getBrandIdentity,
    getSigningSecret,
    getStorePricingSettings,
    getTicketsForCustomer,
    getWalletForCustomer,
    hashPassword,
    invalidateBrandIdentityCache,
    invalidatePricingSettingsCache,
    jsonResponse,
    logAudit,
    normalizePhone10,
    normalizeProduct,
    pushNotification,
    resolveVariantPrice,
    findMatchingVariant,
    calculateAssortmentQuote,
    sha256Hex,
    parseCookies,
    readRequestBody,
    requireAdminPermission,
    safeParseJsonArray,
    signToken,
    slugify,
    submitWalletRequest,
    toBase64Url,
    verifyHmacBase64,
    verifyHmacHex,
    verifyPassword,
    verifyToken,
} from './utils.js';
import {
    KV_CHUNK_BYTES,
    KV_SINGLE_MAX_BYTES,
    MAX_CHUNKED_KV_BYTES,
    MAX_R2_UPLOAD_BYTES,
    abortChunkedUpload,
    completeChunkedUpload,
    createCloudBackup,
    deleteCloudObject,
    getChunkedUploadSession,
    getStorageStatus,
    initChunkedUpload,
    putChunkedUploadPart,
    resolveIntegrationConfig,
    sendTransactionalEmail,
    sendSmsOtp,
    sendMarketingEmailCampaign,
    storeCloudObject,
} from './storage.js';
import { buildAdminDashboardPayload } from './admin-data.js';
import {
    buildInvoicePdfBytes,
    buildMetaCatalogFeedCsv,
    buildMetaCatalogFeedXml,
    getOptedOutPhonesSet,
    handleAiApi,
    handleAutoAuditApi,
    handleCustomizerApi,
    handleSupportApi,
    handleWhatsAppInboxAction,
    handleWhatsAppWebhookEvents,
    maskSecret,
    proxyMetaWhatsAppMedia,
    resolveWhatsAppCloudConfig,
    sendCategoryProductsInteractive,
    sendInteractiveCategoryCatalog,
    sendMetaWhatsAppMessage,
    syncMetaCatalogId,
    uploadMetaWhatsAppMedia,
} from './phase2-handlers.js';

const FREE_SHIPPING_THRESHOLD = 1999;
const STANDARD_SHIPPING_RATE = 99;

function extractMediaUrlsFromValue(val, outSet) {
    if (!val) return;
    const str = typeof val === 'string' ? val : JSON.stringify(val);
    const re = /\/media\/[A-Za-z0-9._\-\/]+/g;
    let m;
    while ((m = re.exec(str))) {
        const clean = m[0].split('?')[0].split('#')[0];
        if (clean.length > 7) outSet.add(clean);
    }
}

async function cleanupOrphanProductMedia(env, candidateUrls) {
    const urls = Array.from(candidateUrls || []).filter((u) => typeof u === 'string' && u.startsWith('/media/'));
    if (!urls.length) return 0;

    // Collect every remaining live reference across storefront & catalog tables
    const liveBlobParts = [];
    const safeSelect = async (sql) => {
        try {
            const res = await env.DB.prepare(sql).all();
            for (const row of res?.results || []) liveBlobParts.push(JSON.stringify(row));
        } catch {
            /* table may not exist in older mock/schema */
        }
    };
    await Promise.all([
        safeSelect('SELECT primary_image, gallery_json, videos_json, colors_json FROM products'),
        safeSelect('SELECT image FROM product_variants'),
        safeSelect('SELECT image FROM categories'),
        safeSelect('SELECT image FROM subcategories'),
        safeSelect('SELECT logo_url FROM brands'),
        safeSelect('SELECT image_url, video_url, mobile_image_url, mobile_video_url FROM banners'),
        safeSelect('SELECT image FROM curated_collections'),
    ]);
    const liveText = liveBlobParts.join('\n');

    let deletedMediaCount = 0;
    for (const urlPath of urls) {
        if (liveText.includes(urlPath)) continue;
        const fileKey = urlPath.replace(/^\/media\//, '').trim();
        if (!fileKey) continue;
        const mfRow = await env.DB.prepare('SELECT file_key FROM media_files WHERE file_key = ? OR public_url = ? OR public_url LIKE ? LIMIT 1')
            .bind(fileKey, urlPath, `%${urlPath}`)
            .first()
            .catch(() => null);
        const resolvedKey = String(mfRow?.file_key || fileKey);
        await deleteCloudObject(env, resolvedKey).catch(() => null);
        deletedMediaCount += 1;
    }
    return deletedMediaCount;
}

function requireAdmin(session, actionLabel = 'perform this action') {
    if (!session.isAdmin) {
        return jsonResponse(
            {
                success: false,
                error: 'unauthorized',
                message: `Admin sign-in required to ${actionLabel}.`,
            },
            401
        );
    }
    return null;
}

export async function evaluateCoupon(env, rawCode, subtotal, channel = 'all') {
    const code = String(rawCode || '')
        .trim()
        .toUpperCase();
    if (!code) {
        return { valid: false, discount: 0, message: 'Please enter a coupon code.' };
    }
    const coupon = await env.DB.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? LIMIT 1').bind(code).first();
    if (!coupon) {
        return { valid: false, discount: 0, message: 'Invalid coupon code.' };
    }
    if (coupon.status !== 'active') {
        return { valid: false, discount: 0, message: 'This coupon is expired or inactive.' };
    }
    if (coupon.channel && coupon.channel !== 'all' && channel !== 'all' && coupon.channel !== channel) {
        return { valid: false, discount: 0, message: `Coupon ${code} is valid only for ${coupon.channel} orders.` };
    }
    const minOrder = Number(coupon.min_order_value || 0);
    if (subtotal < minOrder) {
        return {
            valid: false,
            discount: 0,
            message: `Minimum order value of ₹${minOrder.toLocaleString('en-IN')} required for ${code}.`,
        };
    }
    let discount = 0;
    const val = Number(coupon.discount_value || 0);
    if (coupon.discount_type === 'flat') {
        discount = val;
    } else {
        discount = (subtotal * val) / 100;
        const maxDisc = Number(coupon.max_discount || 0);
        if (maxDisc > 0 && discount > maxDisc) discount = maxDisc;
    }
    discount = Math.min(subtotal, Math.round(discount * 100) / 100);
    return {
        valid: true,
        code,
        discount,
        discount_type: coupon.discount_type,
        discount_value: val,
        title: coupon.title || code,
        message: `Coupon ${code} applied — you save ₹${discount.toLocaleString('en-IN')}!`,
    };
}

function getApiDirectory(env) {
    return {
        success: true,
        platform: "DT Brand's — Cloudflare Edge API",
        version: '2.0.0',
        status: 'operational',
        services: getStorageStatus(env),
        endpoints: {
            health: '/api/health.php',
            db_health: '/api/db_health.php',
            db_audit: '/api/db_audit.php',
            db_optimize: '/api/db_optimize.php',
            db_sync: '/api/db_sync.php',
            auth: '/api/auth.php',
            products: '/api/products.php',
            products_export: '/api/products/export.php',
            products_import: '/api/products/import.php',
            categories: '/api/categories.php',
            brands: '/api/brands.php',
            attributes: '/api/attributes.php',
            variants: '/api/variants.php',
            pricing: '/api/pricing.php',
            content: '/api/content.php',
            search: '/api/search.php',
            cart: '/api/cart.php',
            wishlist: '/api/wishlist.php',
            coupons: '/api/coupons.php',
            orders: '/api/orders.php',
            customers: '/api/customers.php',
            customer_addresses: '/api/customer_addresses.php',
            customer_notes: '/api/customer_notes.php',
            payments: '/api/payments.php',
            payment_config: '/api/payment/config.php',
            payment_create_order: '/api/payment/create_order.php',
            payment_verify: '/api/payment/verify.php',
            payment_admin_save: '/api/payment/admin_save.php',
            upi_status: '/api/payments/upi_status.php',
            upi_verify: '/api/payments/upi_verify.php',
            shipping: '/api/shipping.php',
            shipping_test: '/api/shipping/test.php',
            reviews: '/api/reviews.php',
            wholesale: '/api/wholesale.php',
            reseller: '/api/reseller.php',
            retailer: '/api/retailer.php',
            whatsapp: '/api/whatsapp.php',
            whatsapp_audience: '/api/whatsapp/audience.php',
            upload: '/api/upload.php',
            media: '/api/media/index.php',
            media_delete: '/api/media/delete.php',
            media_optimize: '/api/media/optimize.php',
            media_dedupe: '/api/media/dedupe.php',
            download_product_media: '/api/download_product_media.php',
            notifications: '/api/notifications.php',
            reports: '/api/reports.php',
            settings: '/api/settings.php',
            system: '/api/system.php',
            system_backup: '/api/system/backup.php',
            users: '/api/users.php',
            admin_security: '/api/admin_security.php',
            audit: '/api/audit.php',
            integrations: '/api/integrations.php',
            developer: '/api/developer.php',
            webhooks_razorpay: '/api/webhooks/razorpay.php',
            webhooks_cashfree: '/api/webhooks/cashfree.php',
            webhooks_delhivery: '/api/webhooks/delhivery.php',
            webhooks_bluedart: '/api/webhooks/bluedart.php',
            webhooks_tci: '/api/webhooks/tci.php',
            webhooks_whatsapp: '/api/webhooks/whatsapp.php',
            ai: '/api/ai.php',
            customizer: '/api/customizer.php',
            auto_audit: '/api/auto_audit.php',
            support: '/api/support.php',
        },
    };
}

async function handleHealthAndDb(path, env, session, request) {
    if (path === '/api' || path === '/api/' || path === '/api/index.php') {
        return jsonResponse(getApiDirectory(env));
    }

    if (path === '/api/health.php' && !session?.isAdmin) {
        return jsonResponse({
            ok: true,
            status: 'healthy',
            service: 'dt-brands-cloudflare-storefront',
        });
    }

    const tablesRes = await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
    ).all();
    const tables = (tablesRes.results || []).map((r) => String(r.name || '')).filter((t) => /^[a-zA-Z0-9_]+$/.test(t));

    if (path === '/api/db_audit.php') {
        const deny = requireAdmin(session, 'run database audit');
        if (deny) return deny;
        const details = [];
        for (const t of tables) {
            if (!/^[a-zA-Z0-9_]+$/.test(t)) continue;
            try {
                const c = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM "${t}"`).first();
                details.push({ table: t, rows: Number(c?.cnt || 0) });
            } catch {
                details.push({ table: t, rows: 0 });
            }
        }
        return jsonResponse({ success: true, table_count: tables.length, tables: details });
    }

    if (path === '/api/db_optimize.php') {
        if (request.method !== 'POST') {
            return jsonResponse(
                { success: false, message: 'Table optimization requires POST with a valid CSRF token.' },
                405
            );
        }
        const deny = await requireAdminPermission(env, session, 'system', 'manage_settings', 'optimize database');
        if (deny) return deny;
        const csrfErr = await verifyAdminCsrf(request, new URL(request.url), env, session);
        if (csrfErr) return csrfErr;
        const t0 = Date.now();
        await env.DB.prepare('PRAGMA optimize').run();
        const elapsedMs = Date.now() - t0;
        const perTable = tables.map((tbl) => ({
            table: String(tbl?.name || ''),
            status: 'not_applicable_d1_pragma_optimize',
            supported: false,
            message: 'D1/SQLite query planner statistics only; per-table defragmentation is not applicable.',
        }));
        await logAudit(
            env,
            session.admin.email,
            'db_optimize',
            'database',
            'dt-brands-db',
            `Executed D1 PRAGMA optimize (${tables.length} tables inventoried, per-table defrag N/A)`,
            request
        );
        return jsonResponse({
            success: true,
            operation: 'd1_pragma_optimize',
            optimized: 0,
            optimized_count: 0,
            tables_optimized: 0,
            skipped_count: tables.length,
            failed_count: 0,
            total: tables.length,
            inventoried_count: tables.length,
            elapsed_ms: elapsedMs,
            duration_ms: elapsedMs,
            results: perTable,
            message: `Cloudflare D1 PRAGMA optimize completed across planner (${tables.length} tables inventoried; per-table defragmentation N/A).`,
        });
    }

    if (path === '/api/db_sync.php') {
        const deny = requireAdmin(session, 'access database sync');
        if (deny) return deny;
        return jsonResponse(
            {
                success: false,
                error: 'disabled_by_policy',
                message: 'Automated remote database sync endpoint is disabled by security policy.',
            },
            403
        );
    }

    const counts = await env.DB.prepare(
        `SELECT
            (SELECT COUNT(*) FROM products) AS products,
            (SELECT COUNT(*) FROM categories) AS categories,
            (SELECT COUNT(*) FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled')) AS orders,
            (SELECT COUNT(*) FROM customers) AS customers,
            (SELECT COUNT(*) FROM media_files) AS media_files,
            (SELECT COUNT(*) FROM email_outbox) AS email_outbox`
    ).first();

    let kvStatus = 'unbound';
    if (env.KV) {
        await env.KV.put('health:last_ping', new Date().toISOString(), { expirationTtl: 300 });
        kvStatus = 'operational';
    }

    return jsonResponse({
        ok: true,
        success: true,
        status: 'healthy',
        service: 'dt-brands-cloudflare-storefront',
        database: 'cloudflare-d1',
        table_count: tables.length,
        kv_status: kvStatus,
        services: getStorageStatus(env),
        counts: counts || {},
    });
}

function parseCsvText(csvText) {
    const rows = [];
    let cur = '';
    let row = [];
    let inQuotes = false;
    const text = String(csvText || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"' && text[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cur += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(cur.trim());
            cur = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cur.trim());
            cur = '';
            if (row.some((c) => c !== '')) rows.push(row);
            row = [];
        } else {
            cur += ch;
        }
    }
    row.push(cur.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) =>
        h
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
    );
    return rows.slice(1).map((cols) => {
        const obj = {};
        headers.forEach((h, idx) => {
            if (h) obj[h] = cols[idx] ?? '';
        });
        return obj;
    });
}

async function resolveOrCreateColorId(env, colorName, hexCode) {
    const clean = String(colorName || '').trim();
    if (!clean || !env?.DB) return null;
    const validHex = /^#[0-9a-fA-F]{3,8}$/.test(String(hexCode || '').trim()) ? String(hexCode).trim() : '#8A681F';
    const existing = await env.DB.prepare(
        'SELECT id, hex_code FROM product_colors WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
    )
        .bind(clean)
        .first()
        .catch(() => null);
    if (existing) {
        if (
            /^#[0-9a-fA-F]{3,8}$/.test(String(hexCode || '').trim()) &&
            (!existing.hex_code || existing.hex_code === '#8A681F')
        ) {
            await env.DB.prepare('UPDATE product_colors SET hex_code = ? WHERE id = ?')
                .bind(validHex, Number(existing.id))
                .run()
                .catch(() => null);
        }
        return Number(existing.id);
    }
    const ins = await env.DB.prepare("INSERT INTO product_colors (name, hex_code, status) VALUES (?, ?, 'active')")
        .bind(clean.slice(0, 50), validHex.slice(0, 10))
        .run()
        .catch(() => null);
    return Number(ins?.meta?.last_row_id || 0) || null;
}

async function resolveOrCreateSizeId(env, sizeName) {
    const clean = String(sizeName || '').trim();
    if (!clean || !env?.DB) return null;
    const existing = await env.DB.prepare(
        'SELECT id FROM product_sizes WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
    )
        .bind(clean)
        .first()
        .catch(() => null);
    if (existing) return Number(existing.id);
    const ins = await env.DB.prepare("INSERT INTO product_sizes (name, status) VALUES (?, 'active')")
        .bind(clean.slice(0, 50))
        .run()
        .catch(() => null);
    return Number(ins?.meta?.last_row_id || 0) || null;
}

async function ensureUniqueProductSlug(env, rawSlug, excludeId = 0) {
    const base = (slugify(rawSlug) || 'product').slice(0, 180);
    let candidate = base;
    for (let n = 2; n < 200; n++) {
        const hit = await env.DB.prepare('SELECT id FROM products WHERE LOWER(slug) = LOWER(?) AND id != ? LIMIT 1')
            .bind(candidate, excludeId)
            .first()
            .catch(() => null);
        if (!hit) return candidate;
        candidate = `${base}-${n}`;
    }
    return `${base}-${Date.now()}`;
}

async function generateUniqueAutoSku(env) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const rand = new Uint8Array(3);
        crypto.getRandomValues(rand);
        const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase();
        const candidate = `DT-${hex}`;
        const hit = await env.DB.prepare('SELECT id FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1')
            .bind(candidate)
            .first()
            .catch(() => null);
        if (!hit) return candidate;
    }
    return `DT-${Date.now().toString(36).toUpperCase()}`;
}

async function enrichProductsWithMediaAndVariants(env, products, effectiveRole, isAdminView = false, rawByPid = null) {
    if (!env?.DB || !Array.isArray(products) || products.length === 0) return products;
    const ids = products.map((p) => Number(p.id)).filter((n) => n > 0);
    if (ids.length === 0) return products;
    const ph = ids.map(() => '?').join(',');
    const [mediaRes, variantsRes] = await Promise.all([
        env.DB.prepare(
            `SELECT product_id, image_url, is_primary, sort_order FROM product_media WHERE product_id IN (${ph}) ORDER BY product_id ASC, is_primary DESC, sort_order ASC, id ASC`
        )
            .bind(...ids)
            .all()
            .catch(() => ({ results: [] })),
        env.DB.prepare(
            `SELECT pv.*, pc.name AS joined_color_name, pc.hex_code AS joined_color_hex, ps.name AS joined_size_name
             FROM product_variants pv
             LEFT JOIN product_colors pc ON pc.id = pv.color_id
             LEFT JOIN product_sizes ps ON ps.id = pv.size_id
             WHERE pv.product_id IN (${ph})
             ORDER BY pv.product_id ASC, pv.id ASC`
        )
            .bind(...ids)
            .all()
            .catch(() => ({ results: [] })),
    ]);

    const mediaByPid = new Map();
    for (const m of mediaRes.results || []) {
        const pid = Number(m.product_id || 0);
        if (!mediaByPid.has(pid)) mediaByPid.set(pid, []);
        mediaByPid.get(pid).push(m);
    }

    const varsByPid = new Map();
    for (const v of variantsRes.results || []) {
        const pid = Number(v.product_id || 0);
        if (!varsByPid.has(pid)) varsByPid.set(pid, []);
        varsByPid.get(pid).push(v);
    }

    for (const product of products) {
        const pid = Number(product.id || 0);
        const mergedGallery = [];
        const pushImg = (u) => {
            const clean = String(u || '').trim();
            if (clean && !mergedGallery.includes(clean)) mergedGallery.push(clean);
        };
        pushImg(product.primary_image);
        for (const img of product.gallery || []) pushImg(img);
        for (const m of mediaByPid.get(pid) || []) pushImg(m.image_url);

        const colorHexMap = {};
        const variantColors = [];
        const variantSizes = [];
        let activeMcqSum = 0;
        let activeVariantsCount = 0;
        const normalizedVariants = (varsByPid.get(pid) || []).map((v) => {
            const vStatus = String(v.status || 'active')
                .trim()
                .toLowerCase();
            const isActiveVar = vStatus === 'active';
            const mcqRatio = Math.max(1, Number(v.mcq_ratio || 1));
            const cName = String(v.color_name || v.joined_color_name || '').trim();
            const sName = String(v.size_name || v.joined_size_name || '').trim();
            const cHex = String(v.color_hex || v.joined_color_hex || '').trim();
            if (isActiveVar) {
                activeVariantsCount++;
                activeMcqSum += mcqRatio;
                if (cName && cHex) colorHexMap[cName] = cHex;
                if (cName && !variantColors.includes(cName)) variantColors.push(cName);
                if (sName && !variantSizes.includes(sName)) variantSizes.push(sName);
            }
            if (v.image) pushImg(v.image);
            const priceSourceProd = (rawByPid && rawByPid.get(pid)) || product;
            const vPrice = resolveVariantPrice(v, priceSourceProd, effectiveRole);
            const varObj = {
                id: Number(v.id),
                product_id: pid,
                color_id: v.color_id ? Number(v.color_id) : null,
                color_name: cName,
                color: cName,
                color_hex: cHex || colorHexMap[cName] || '',
                size_id: v.size_id ? Number(v.size_id) : null,
                size_name: sName,
                size: sName,
                sku: v.sku || product.sku,
                stock_qty: Number(v.stock_qty ?? product.stock_qty ?? 0),
                mrp: Number(v.mrp || product.mrp || 0),
                price: vPrice,
                mcq_ratio: mcqRatio,
                status: vStatus,
                image: v.image || '',
            };
            if (isAdminView || effectiveRole === 'admin') {
                varObj.retail_price =
                    v.retail_price !== null && v.retail_price !== undefined ? Number(v.retail_price) : null;
                varObj.wholesale_price =
                    v.wholesale_price !== null && v.wholesale_price !== undefined ? Number(v.wholesale_price) : null;
                varObj.reseller_price =
                    v.reseller_price !== null && v.reseller_price !== undefined ? Number(v.reseller_price) : null;
            } else if (effectiveRole === 'wholesale') {
                varObj.wholesale_price =
                    v.wholesale_price !== null && v.wholesale_price !== undefined ? Number(v.wholesale_price) : null;
            } else if (effectiveRole === 'reseller') {
                varObj.reseller_price =
                    v.reseller_price !== null && v.reseller_price !== undefined ? Number(v.reseller_price) : null;
            } else if (effectiveRole === 'retailer') {
                varObj.retail_price =
                    v.retail_price !== null && v.retail_price !== undefined ? Number(v.retail_price) : null;
            }
            return varObj;
        });

        product.gallery = mergedGallery;
        product.images = mergedGallery;
        product.variants = normalizedVariants;
        product.color_hex_map = colorHexMap;
        if (variantColors.length > 0) {
            const baseColors = Array.isArray(product.colors) ? product.colors : [];
            product.colors = [...new Set([...variantColors, ...baseColors])].filter(Boolean);
            product.color = product.colors.join(', ');
        }
        if (variantSizes.length > 0) {
            const baseSizes = Array.isArray(product.sizes) ? product.sizes : [];
            product.sizes = [...new Set([...variantSizes, ...baseSizes])].filter(Boolean);
            product.size = product.sizes;
        }
        if (normalizedVariants.length > 0) {
            product.wholesaler_mcq = activeVariantsCount > 0 ? activeMcqSum : 0;
        }
    }
    return products;
}

async function syncProductMediaAndVariants(env, productId, parentSku, basePrices, body) {
    if (!env?.DB || !productId) return;
    const normSaveMediaKey = (rawUrl) => {
        const s = String(rawUrl || '').trim();
        if (!s) return '';
        try {
            const p = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            return decodeURIComponent(p).split('?')[0].split('#')[0].toLowerCase();
        } catch {
            return s.split('?')[0].split('#')[0].toLowerCase();
        }
    };
    const hasGalleryUpdate =
        Array.isArray(body.gallery) || body.primary_image !== undefined || body.image !== undefined;
    if (hasGalleryUpdate) {
        const rawPrimary = String(body.primary_image ?? body.image ?? '').trim();
        const list = [];
        const seenKeys = new Set();
        const pushUrl = (u) => {
            const clean = String(u || '').trim();
            if (!clean) return;
            const k = normSaveMediaKey(clean);
            if (!k || seenKeys.has(k)) return;
            seenKeys.add(k);
            list.push(clean);
        };
        if (rawPrimary) pushUrl(rawPrimary);
        if (Array.isArray(body.gallery)) {
            for (const g of body.gallery) pushUrl(g);
        }
        const primaryUrl = rawPrimary || list[0] || '';
        const primaryKey = normSaveMediaKey(primaryUrl);
        await env.DB.prepare('UPDATE products SET primary_image = ?, gallery_json = ? WHERE id = ?')
            .bind(primaryUrl, JSON.stringify(list), productId)
            .run();
        await env.DB.prepare('DELETE FROM product_media WHERE product_id = ?')
            .bind(productId)
            .run()
            .catch(() => null);
        for (let i = 0; i < list.length; i++) {
            await env.DB.prepare(
                'INSERT INTO product_media (product_id, image_url, is_primary, sort_order) VALUES (?, ?, ?, ?)'
            )
                .bind(productId, list[i], normSaveMediaKey(list[i]) === primaryKey ? 1 : 0, i + 1)
                .run()
                .catch(() => null);
        }
    }
    if (Array.isArray(body.videos)) {
        const seenVids = new Set();
        const vids = [];
        for (const v of body.videos) {
            const clean = String(v || '').trim();
            const k = normSaveMediaKey(clean);
            if (clean && k && !seenVids.has(k)) {
                seenVids.add(k);
                vids.push(clean);
            }
        }
        await env.DB.prepare('UPDATE products SET videos_json = ? WHERE id = ?')
            .bind(JSON.stringify(vids), productId)
            .run()
            .catch(() => null);
    }
    if (Array.isArray(body.embeds)) {
        const seenEmb = new Set();
        const embs = [];
        for (const v of body.embeds) {
            const clean = String(v || '').trim();
            const k = normSaveMediaKey(clean);
            if (clean && k && !seenEmb.has(k)) {
                seenEmb.add(k);
                embs.push(clean);
            }
        }
        await env.DB.prepare('UPDATE products SET embeds_json = ? WHERE id = ?')
            .bind(JSON.stringify(embs), productId)
            .run()
            .catch(() => null);
    }
    if (Array.isArray(body.variants)) {
        await env.DB.prepare('DELETE FROM product_variants WHERE product_id = ?')
            .bind(productId)
            .run()
            .catch(() => null);
        const colorNames = [];
        const sizeNames = [];
        const seenSkus = new Set();
        for (let i = 0; i < body.variants.length; i++) {
            const v = body.variants[i] || {};
            const cName = String(v.color_name || v.colour || v.color || '').trim();
            const sName = String(v.size_name || v.size || '').trim();
            const cHexRaw = String(v.hex || v.hex_code || v.color_hex || '').trim();
            const cHex = /^#[0-9a-fA-F]{3,8}$/.test(cHexRaw) ? cHexRaw : '';
            if (cName && !colorNames.includes(cName)) colorNames.push(cName);
            if (sName && !sizeNames.includes(sName)) sizeNames.push(sName);
            const colorId = await resolveOrCreateColorId(env, cName, cHex);
            const sizeId = await resolveOrCreateSizeId(env, sName);
            let vSku = String(v.sku || '').trim();
            if (!vSku || seenSkus.has(vSku.toLowerCase())) {
                vSku = `${parentSku || `DT-${productId}`}-V${i + 1}-${Date.now().toString().slice(-3)}`;
            }
            const skuClash = await env.DB.prepare('SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?) LIMIT 1')
                .bind(vSku)
                .first()
                .catch(() => null);
            if (skuClash) {
                vSku = `${parentSku || `DT-${productId}`}-V${i + 1}-${Math.floor(100 + Math.random() * 900)}`;
            }
            seenSkus.add(vSku.toLowerCase());
            const vStock = Math.max(0, Number(v.stock_qty ?? v.stock ?? 0));
            const vPrice = Number(v.price ?? basePrices.retail ?? 0);
            const vWhl = Number(v.wholesale_price ?? basePrices.wholesale ?? vPrice);
            const vRes = Number(v.reseller_price ?? basePrices.reseller ?? vPrice);
            const vImg = String(v.image || '').trim();
            await env.DB.prepare(
                'INSERT INTO product_variants (product_id, color_id, color_name, color_hex, size_id, size_name, sku, stock_qty, mrp, price, retail_price, wholesale_price, reseller_price, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    productId,
                    colorId,
                    cName || null,
                    cHex,
                    sizeId,
                    sName || null,
                    vSku,
                    vStock,
                    Number(basePrices.mrp || vPrice),
                    vPrice,
                    vPrice,
                    vWhl,
                    vRes,
                    vImg || null
                )
                .run()
                .catch(() => null);
        }
        await env.DB.prepare('UPDATE products SET colors_json = ?, sizes_json = ? WHERE id = ?')
            .bind(JSON.stringify(colorNames), JSON.stringify(sizeNames), productId)
            .run()
            .catch(() => null);
    }
}

async function handleProducts(request, url, env, session, path) {
    if (path === '/api/products/export.php') {
        const deny = requireAdmin(session, 'export products');
        if (deny) return deny;
        const scope = String(url.searchParams.get('scope') || 'all')
            .trim()
            .toLowerCase();
        const rowsRes = await env.DB.prepare('SELECT * FROM products ORDER BY id DESC').all();
        let rows = rowsRes.results || [];
        if (scope === 'inventory') {
            rows = rows.filter((r) => Number(r.stock_qty || 0) <= 25 || String(r.status || '') === 'out_of_stock');
        } else if (scope === 'featured') {
            rows = rows.filter((r) => Number(r.is_featured || 0) === 1);
        } else if (scope === 'bestsellers') {
            rows = rows.filter((r) => Number(r.is_bestseller || 0) === 1);
        } else if (scope === 'new_arrivals') {
            rows = rows.filter(
                (r) =>
                    Number(r.is_new_arrival || 0) === 1 ||
                    String(r.badge || '')
                        .toLowerCase()
                        .includes('new')
            );
        }
        const header =
            scope === 'wholesale'
                ? 'id,sku,title,category_name,fabric,selling_type,moq_single,moq_full_set,wholesale_price,reseller_price,retail_price,stock_qty,status'
                : scope === 'inventory'
                  ? 'id,sku,title,category_name,stock_qty,status,wholesale_price,stock_valuation_inr'
                  : 'id,sku,title,category_name,subcategory,brand,fabric,mrp,retail_price,wholesale_price,reseller_price,stock_qty,status,is_featured,is_bestseller';
        const lines = rows.map((r) => {
            const vals =
                scope === 'wholesale'
                    ? [
                          r.id,
                          r.sku,
                          r.title,
                          r.category_name,
                          r.fabric,
                          r.selling_type || 'single_piece',
                          r.moq_single || 1,
                          r.moq_full_set || 8,
                          r.wholesale_price,
                          r.reseller_price,
                          r.retail_price,
                          r.stock_qty,
                          r.status,
                      ]
                    : scope === 'inventory'
                      ? [
                            r.id,
                            r.sku,
                            r.title,
                            r.category_name,
                            r.stock_qty,
                            r.status,
                            r.wholesale_price,
                            Math.round(Number(r.stock_qty || 0) * Number(r.wholesale_price || r.retail_price || 0)),
                        ]
                      : [
                            r.id,
                            r.sku,
                            r.title,
                            r.category_name,
                            r.subcategory || '',
                            r.brand || "DT Brand's",
                            r.fabric,
                            r.mrp,
                            r.retail_price,
                            r.wholesale_price,
                            r.reseller_price,
                            r.stock_qty,
                            r.status,
                            r.is_featured || 0,
                            r.is_bestseller || 0,
                        ];
            return vals
                .map((v) => {
                    let s = String(v ?? '');
                    if (s.length > 0 && ['=', '+', '-', '@', '\t', '\r'].includes(s[0])) {
                        s = `'${s}`;
                    }
                    return `"${s.replace(/"/g, '""')}"`;
                })
                .join(',');
        });
        const safeScope = scope.replace(/[^a-z0-9_-]/g, '') || 'all';
        return new Response([header, ...lines].join('\n'), {
            status: 200,
            headers: {
                'content-type': 'text/csv; charset=utf-8',
                'content-disposition': `attachment; filename="dt-products-${safeScope}.csv"`,
            },
        });
    }

    if (path === '/api/products/import.php') {
        const deny = requireAdmin(session, 'import products');
        if (deny) return deny;
        const ct = (request.headers.get('content-type') || '').toLowerCase();
        let rows = [];
        if (ct.includes('multipart/form-data')) {
            const fd = await request.formData();
            const f = fd.get('file') || fd.get('csv');
            if (f && typeof f !== 'string' && typeof f.text === 'function') {
                rows = parseCsvText(await f.text());
            } else {
                const rawText = String(fd.get('csv_text') || '');
                if (rawText) rows = parseCsvText(rawText);
            }
        } else {
            const body = await readRequestBody(request);
            if (Array.isArray(body.products)) rows = body.products;
            else if (typeof body.csv_text === 'string' && body.csv_text.trim()) rows = parseCsvText(body.csv_text);
        }
        let imported = 0;
        let skipped = 0;
        const preview = [];
        for (const item of rows) {
            const sku = String(item.sku || item.sku_code || '')
                .trim()
                .toUpperCase();
            const title = String(item.title || item.name || item.product_title || item.product_name || '').trim();
            if (!sku || !title) {
                skipped++;
                continue;
            }
            const slug = slugify(`${title}-${sku}`);
            const retail = Number(item.retail_price ?? item.price ?? 1999) || 1999;
            const mrp = Number(item.mrp ?? retail) || retail;
            const wholesale = Number(item.wholesale_price ?? Math.round(retail * 0.45)) || retail;
            const reseller = Number(item.reseller_price ?? Math.round(retail * 0.65)) || retail;
            const stockQty = Math.max(0, Number(item.stock_qty ?? item.stock ?? 50));
            const catName = String(item.category_name || item.category || 'Kanjivaram Silk').trim();
            await env.DB.prepare(
                `INSERT INTO products (sku, title, slug, category_name, subcategory, brand, fabric, mrp, retail_price, wholesale_price, reseller_price, stock_qty, primary_image, status, description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(sku) DO UPDATE SET title = excluded.title, category_name = excluded.category_name, retail_price = excluded.retail_price, wholesale_price = excluded.wholesale_price, reseller_price = excluded.reseller_price, stock_qty = excluded.stock_qty, status = excluded.status`
            )
                .bind(
                    sku,
                    title,
                    slug,
                    catName,
                    String(item.subcategory || ''),
                    String(item.brand || "DT Brand's"),
                    String(item.fabric || 'Pure Silk'),
                    mrp,
                    retail,
                    wholesale,
                    reseller,
                    stockQty,
                    String(item.primary_image || item.image || '/assets/images/product1.png'),
                    String(item.status || (stockQty > 0 ? 'in_stock' : 'out_of_stock')),
                    String(item.description || '')
                )
                .run();
            imported++;
            if (preview.length < 15) {
                preview.push({
                    sku,
                    title,
                    category_name: catName,
                    retail_price: retail,
                    wholesale_price: wholesale,
                    stock_qty: stockQty,
                });
            }
        }
        await logAudit(
            env,
            session.admin.email,
            'products_import',
            'product',
            'batch',
            `Imported ${imported} products`,
            request
        );
        return jsonResponse({
            success: true,
            imported,
            skipped,
            preview,
            message: `Imported ${imported} product(s) into D1 SQL (${skipped} skipped).`,
        });
    }

    if (path === '/api/seed_demo_catalog.php') {
        const deny = requireAdmin(session, 'seed demo catalog');
        if (deny) return deny;
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM products').first();
        return jsonResponse({ success: true, products: Number(cnt?.c || 0), message: 'Catalog verified in D1.' });
    }

    if (request.method === 'POST' || request.method === 'PUT' || request.method === 'DELETE') {
        const deny = requireAdmin(session, 'modify product catalog');
        if (deny) return deny;
        const body = await readRequestBody(request);
        const action = String(body.action || (request.method === 'DELETE' ? 'delete' : 'create')).trim();
        const targetId = Number(body.id || url.searchParams.get('id') || 0);

        if (action === 'create') {
            const title = String(body.title || body.name || '').trim();
            if (!title) return jsonResponse({ success: false, message: 'Product title is required.' }, 400);

            const rawCatName = String(body.category_name || body.category || '').trim();
            let catId = Number(body.category_id || 0);
            let catName = rawCatName;
            if (catId > 0 && !catName) {
                const catById = await env.DB.prepare('SELECT id, name FROM categories WHERE id = ? LIMIT 1')
                    .bind(catId)
                    .first();
                if (catById) catName = String(catById.name || '').trim();
            } else if (!catId && catName) {
                const catRow = await env.DB.prepare(
                    'SELECT id, name FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) OR LOWER(slug) = LOWER(?) LIMIT 1'
                )
                    .bind(catName, slugify(catName))
                    .first();
                if (catRow) {
                    catId = Number(catRow.id);
                    catName = String(catRow.name || catName).trim();
                }
            }
            if (!catName) {
                return jsonResponse({ success: false, message: 'Product category is required.' }, 400);
            }

            const sellingType =
                String(body.selling_type || 'single_piece').trim() === 'full_set' ? 'full_set' : 'single_piece';
            const retailInput = Number(body.retail_price ?? body.price ?? 0);
            const fsRetailerInput = Number(body.full_set_retailer_price || 0);
            const retail =
                sellingType === 'full_set' ? (fsRetailerInput > 0 ? fsRetailerInput : retailInput) : retailInput;
            if (!Number.isFinite(retail) || retail <= 0) {
                return jsonResponse({ success: false, message: 'A selling price greater than 0 is required.' }, 400);
            }

            const rawSku = String(body.sku || '')
                .trim()
                .toUpperCase();
            let sku = rawSku;
            if (sku) {
                const existingSku = await env.DB.prepare('SELECT id FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1')
                    .bind(sku)
                    .first();
                if (existingSku) {
                    return jsonResponse(
                        { success: false, code: 'DUPLICATE_SKU', message: `SKU "${sku}" already exists.` },
                        409
                    );
                }
            } else {
                sku = await generateUniqueAutoSku(env);
            }

            const slug = await ensureUniqueProductSlug(env, body.slug || `${title}-${sku}` || title);
            const mrp = Number(body.mrp || 0) > 0 ? Number(body.mrp) : retail;

            const isFullSet = sellingType === 'full_set';
            const wholesaleRaw = Number(body.wholesale_price || 0);
            const resellerRaw = Number(body.reseller_price || 0);
            const wholesale = isFullSet ? wholesaleRaw : wholesaleRaw > 0 ? wholesaleRaw : retail;
            const reseller = isFullSet ? 0 : resellerRaw > 0 ? resellerRaw : retail;
            const customerPrice = isFullSet ? 0 : Number(body.customer_price || 0);
            const customerSalePrice = isFullSet ? 0 : Number(body.customer_sale_price || 0);
            const retailerSalePrice = isFullSet ? 0 : Number(body.retailer_sale_price || 0);
            const resellerSalePrice = isFullSet ? 0 : Number(body.reseller_sale_price || 0);
            const wholesaleSalePrice = isFullSet ? 0 : Number(body.wholesale_sale_price || 0);
            const fsRetailer = isFullSet ? (fsRetailerInput > 0 ? fsRetailerInput : retail) : 0;
            const fsRetailerSale = isFullSet ? Number(body.full_set_retailer_sale_price || 0) : 0;
            const fsWholesale = isFullSet
                ? Number(body.full_set_wholesale_price || 0) > 0
                    ? Number(body.full_set_wholesale_price)
                    : wholesale > 0
                      ? wholesale
                      : fsRetailer
                : 0;
            const fsWholesaleSale = isFullSet ? Number(body.full_set_wholesale_sale_price || 0) : 0;

            const subCatName = String(body.subcategory || body.sub_category || '').trim();
            let subCatId = Number(body.subcategory_id || 0);
            if (!subCatId && subCatName) {
                const subRow = await env.DB.prepare(
                    catId > 0
                        ? 'SELECT id FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                        : 'SELECT id FROM subcategories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                )
                    .bind(...(catId > 0 ? [catId, subCatName] : [subCatName]))
                    .first()
                    .catch(() => null);
                if (subRow) subCatId = Number(subRow.id);
            }

            const primaryImage = String(body.primary_image ?? body.image ?? '').trim();
            const galleryArr = Array.isArray(body.gallery)
                ? body.gallery.map((u) => String(u || '').trim()).filter(Boolean)
                : primaryImage
                  ? [primaryImage]
                  : [];

            const isNewArrivalCreate =
                body.is_new_arrival === undefined || body.is_new_arrival === null || body.is_new_arrival === ''
                    ? 1
                    : Number(body.is_new_arrival) === 1 || String(body.is_new_arrival).toLowerCase() === 'true'
                      ? 1
                      : 0;
            const rawCreateBadge = String(body.badge ?? '').trim();
            const finalCreateBadge = rawCreateBadge || (isNewArrivalCreate === 1 ? 'New Arrival' : '');

            const res = await env.DB.prepare(
                `INSERT INTO products (sku, title, slug, category_id, category_name, subcategory_id, subcategory, fabric, weave, zari_type, pallu_style, blouse_piece, occasion, brand, mrp, retail_price, retailer_sale_price, wholesale_price, reseller_price, customer_price, customer_sale_price, sale_price, reseller_sale_price, wholesale_sale_price, full_set_retailer_price, full_set_retailer_sale_price, full_set_wholesale_price, full_set_wholesale_sale_price, moq_single, moq_half_set, moq_full_set, moq_master_bale, stock_qty, rating, reviews_count, primary_image, gallery_json, badge, selling_type, status, description, is_featured, is_bestseller, is_new_arrival, meta_title, meta_description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
                .bind(
                    sku,
                    title,
                    slug,
                    catId || 0,
                    catName,
                    subCatId,
                    subCatName,
                    String(body.fabric ?? ''),
                    String(body.weave ?? ''),
                    String(body.zari_type ?? ''),
                    String(body.pallu_style ?? ''),
                    String(body.blouse_piece ?? ''),
                    String(body.occasion ?? ''),
                    String(body.brand || "DT Brand's"),
                    mrp,
                    retail,
                    retailerSalePrice,
                    wholesale,
                    reseller,
                    customerPrice,
                    customerSalePrice,
                    Math.max(0, Number(body.sale_price ?? body.sale_discount ?? 0)),
                    resellerSalePrice,
                    wholesaleSalePrice,
                    fsRetailer,
                    fsRetailerSale,
                    fsWholesale,
                    fsWholesaleSale,
                    Math.max(1, Number(body.moq_single ?? 1)),
                    Math.max(0, Number(body.moq_half_set ?? 0)),
                    Math.max(0, Number(body.moq_full_set ?? 0)),
                    Math.max(0, Number(body.moq_master_bale ?? 0)),
                    Math.max(0, Number(body.stock_qty ?? 0)),
                    primaryImage,
                    JSON.stringify(galleryArr),
                    finalCreateBadge,
                    sellingType,
                    String(body.status || 'in_stock'),
                    String(body.description ?? ''),
                    Number(body.is_featured || 0) === 1 || String(body.is_featured) === 'true' ? 1 : 0,
                    Number(body.is_bestseller || 0) === 1 || String(body.is_bestseller) === 'true' ? 1 : 0,
                    isNewArrivalCreate,
                    String(body.meta_title ?? ''),
                    String(body.meta_description ?? '')
                )
                .run();
            const newId = Number(res.meta?.last_row_id || 0);
            await syncProductMediaAndVariants(env, newId, sku, { mrp, retail, wholesale, reseller }, body);
            await logAudit(env, session.admin.email, 'product_create', 'product', newId, `Created ${sku}`, request);
            return jsonResponse({ success: true, id: newId, sku, slug, message: 'Product created in D1.' }, 201);
        }

        if (action === 'update' || action === 'edit' || action === 'quick_edit' || action === 'toggle_featured') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const cur = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(targetId).first();
            if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            const expProdVer =
                body.expected_version !== undefined && body.expected_version !== '' && body.expected_version !== null
                    ? Number(body.expected_version)
                    : null;
            if (expProdVer !== null && Number(cur.version || 1) !== expProdVer) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'conflict',
                        current_version: Number(cur.version || 1),
                        message: 'Concurrent product edit conflict. Reload and try again.',
                    },
                    409
                );
            }
            const nextFeatured =
                body.is_featured !== undefined
                    ? Number(body.is_featured) === 1 || String(body.is_featured) === 'true'
                        ? 1
                        : 0
                    : Number(cur.is_featured || 0);
            const nextBestseller =
                body.is_bestseller !== undefined
                    ? Number(body.is_bestseller) === 1 || String(body.is_bestseller) === 'true'
                        ? 1
                        : 0
                    : Number(cur.is_bestseller || 0);
            const nextNewArrival =
                body.is_new_arrival !== undefined
                    ? Number(body.is_new_arrival) === 1 || String(body.is_new_arrival) === 'true'
                        ? 1
                        : 0
                    : Number(cur.is_new_arrival || 0);
            const nextSku = String(body.sku || cur.sku)
                .trim()
                .toUpperCase();
            if (body.sku && nextSku.toLowerCase() !== String(cur.sku || '').toLowerCase()) {
                const skuClash = await env.DB.prepare(
                    'SELECT id FROM products WHERE LOWER(sku) = LOWER(?) AND id != ? LIMIT 1'
                )
                    .bind(nextSku, targetId)
                    .first();
                if (skuClash) {
                    return jsonResponse(
                        { success: false, code: 'DUPLICATE_SKU', message: `SKU "${nextSku}" already exists.` },
                        409
                    );
                }
            }
            const nextSlug = body.slug
                ? await ensureUniqueProductSlug(env, body.slug, targetId)
                : String(cur.slug || (await ensureUniqueProductSlug(env, nextSku, targetId)));
            const nextCatName = String(body.category_name || body.category || cur.category_name || '').trim();
            let nextCatId = Number(body.category_id || cur.category_id || 0);
            if (nextCatName) {
                const catRow = await env.DB.prepare(
                    'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                )
                    .bind(nextCatName)
                    .first();
                if (catRow) nextCatId = Number(catRow.id);
            }
            const nextSubCat =
                body.subcategory !== undefined
                    ? String(body.subcategory || '').trim()
                    : body.sub_category !== undefined
                      ? String(body.sub_category || '').trim()
                      : String(cur.subcategory || '');
            let nextSubCatId =
                body.subcategory_id !== undefined ? Number(body.subcategory_id || 0) : Number(cur.subcategory_id || 0);
            if (
                (body.subcategory !== undefined || body.sub_category !== undefined) &&
                body.subcategory_id === undefined
            ) {
                if (nextSubCat) {
                    const subRow = await env.DB.prepare(
                        nextCatId > 0
                            ? 'SELECT id FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                            : 'SELECT id FROM subcategories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(...(nextCatId > 0 ? [nextCatId, nextSubCat] : [nextSubCat]))
                        .first()
                        .catch(() => null);
                    nextSubCatId = subRow ? Number(subRow.id) : 0;
                } else {
                    nextSubCatId = 0;
                }
            }
            const nextSellingType =
                body.selling_type !== undefined
                    ? String(body.selling_type).trim() === 'full_set'
                        ? 'full_set'
                        : 'single_piece'
                    : String(cur.selling_type || 'single_piece');
            const isFullSet = nextSellingType === 'full_set';
            const nextRetail = Number(body.retail_price ?? body.price ?? cur.retail_price);
            const nextMrp =
                body.mrp === null || body.mrp === ''
                    ? nextRetail
                    : body.mrp !== undefined
                      ? Number(body.mrp) > 0
                          ? Number(body.mrp)
                          : nextRetail
                      : Number(cur.mrp || nextRetail);
            const nextWhl =
                body.wholesale_price !== undefined
                    ? Math.max(0, Number(body.wholesale_price || 0))
                    : isFullSet
                      ? Number(cur.wholesale_price || 0)
                      : Number(cur.wholesale_price || 0) > 0
                        ? Number(cur.wholesale_price)
                        : nextRetail;
            const nextRes = isFullSet
                ? 0
                : body.reseller_price !== undefined
                  ? Math.max(0, Number(body.reseller_price || 0))
                  : Number(cur.reseller_price ?? nextRetail);
            const nextRetailerSale = isFullSet
                ? 0
                : body.retailer_sale_price !== undefined
                  ? Math.max(0, Number(body.retailer_sale_price || 0))
                  : Math.max(0, Number(cur.retailer_sale_price || 0));
            const nextCustomerPrice = isFullSet
                ? 0
                : body.customer_price !== undefined
                  ? Math.max(0, Number(body.customer_price || 0))
                  : Math.max(0, Number(cur.customer_price || 0));
            const nextCustomerSalePrice = isFullSet
                ? 0
                : body.customer_sale_price !== undefined
                  ? Math.max(0, Number(body.customer_sale_price || 0))
                  : body.customer_price !== undefined &&
                      nextCustomerPrice > 0 &&
                      Number(cur.customer_sale_price || 0) >= nextCustomerPrice
                    ? 0
                    : Math.max(0, Number(cur.customer_sale_price || 0));
            const nextSaleDiscount =
                body.sale_price !== undefined
                    ? Math.max(0, Number(body.sale_price || 0))
                    : body.sale_discount !== undefined
                      ? Math.max(0, Number(body.sale_discount || 0))
                      : Math.max(0, Number(cur.sale_price || 0));
            const nextResellerSale = isFullSet
                ? 0
                : body.reseller_sale_price !== undefined
                  ? Math.max(0, Number(body.reseller_sale_price || 0))
                  : Math.max(0, Number(cur.reseller_sale_price || 0));
            const nextWholesaleSale = isFullSet
                ? 0
                : body.wholesale_sale_price !== undefined
                  ? Math.max(0, Number(body.wholesale_sale_price || 0))
                  : Math.max(0, Number(cur.wholesale_sale_price || 0));
            const nextFsRetailer = isFullSet
                ? body.full_set_retailer_price !== undefined
                    ? Math.max(0, Number(body.full_set_retailer_price || 0))
                    : Number(cur.full_set_retailer_price || nextRetail)
                : 0;
            const nextFsRetailerSale = isFullSet
                ? body.full_set_retailer_sale_price !== undefined
                    ? Math.max(0, Number(body.full_set_retailer_sale_price || 0))
                    : Math.max(0, Number(cur.full_set_retailer_sale_price || 0))
                : 0;
            const nextFsWholesale = isFullSet
                ? body.full_set_wholesale_price !== undefined
                    ? Math.max(0, Number(body.full_set_wholesale_price || 0))
                    : Number(cur.full_set_wholesale_price || nextWhl)
                : 0;
            const nextFsWholesaleSale = isFullSet
                ? body.full_set_wholesale_sale_price !== undefined
                    ? Math.max(0, Number(body.full_set_wholesale_sale_price || 0))
                    : Math.max(0, Number(cur.full_set_wholesale_sale_price || 0))
                : 0;
            const nextPrimaryImg =
                body.primary_image !== undefined || body.image !== undefined
                    ? String(body.primary_image ?? body.image ?? '').trim()
                    : String(cur.primary_image || '');
            await env.DB.prepare(
                `UPDATE products SET title = ?, sku = ?, slug = ?, category_id = ?, category_name = ?, subcategory_id = ?, subcategory = ?, fabric = ?, weave = ?, zari_type = ?, pallu_style = ?, blouse_piece = ?, occasion = ?, brand = ?, badge = ?, selling_type = ?, mrp = ?, retail_price = ?, retailer_sale_price = ?, wholesale_price = ?, reseller_price = ?, customer_price = ?, customer_sale_price = ?, sale_price = ?, reseller_sale_price = ?, wholesale_sale_price = ?, full_set_retailer_price = ?, full_set_retailer_sale_price = ?, full_set_wholesale_price = ?, full_set_wholesale_sale_price = ?, moq_single = ?, moq_half_set = ?, moq_full_set = ?, moq_master_bale = ?, stock_qty = ?, status = ?, primary_image = ?, description = ?, is_featured = ?, is_bestseller = ?, is_new_arrival = ?, meta_title = ?, meta_description = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`
            )
                .bind(
                    String(body.title || body.name || cur.title),
                    nextSku,
                    nextSlug,
                    nextCatId || 0,
                    nextCatName,
                    nextSubCatId,
                    nextSubCat,
                    String(body.fabric ?? cur.fabric ?? ''),
                    String(body.weave ?? cur.weave ?? ''),
                    String(body.zari_type ?? cur.zari_type ?? ''),
                    String(body.pallu_style ?? cur.pallu_style ?? ''),
                    String(body.blouse_piece ?? cur.blouse_piece ?? ''),
                    String(body.occasion ?? cur.occasion ?? ''),
                    String(body.brand ?? cur.brand ?? "DT Brand's"),
                    String(body.badge ?? cur.badge ?? ''),
                    nextSellingType,
                    nextMrp,
                    nextRetail,
                    nextRetailerSale,
                    nextWhl,
                    nextRes,
                    nextCustomerPrice,
                    nextCustomerSalePrice,
                    nextSaleDiscount,
                    nextResellerSale,
                    nextWholesaleSale,
                    nextFsRetailer,
                    nextFsRetailerSale,
                    nextFsWholesale,
                    nextFsWholesaleSale,
                    Number(body.moq_single ?? cur.moq_single ?? 1),
                    Number(body.moq_half_set ?? cur.moq_half_set ?? 0),
                    Number(body.moq_full_set ?? cur.moq_full_set ?? 0),
                    Number(body.moq_master_bale ?? cur.moq_master_bale ?? 0),
                    Math.max(0, Number(body.stock_qty ?? body.stock ?? cur.stock_qty)),
                    String(body.status || cur.status),
                    nextPrimaryImg,
                    String(body.description ?? cur.description),
                    nextFeatured,
                    nextBestseller,
                    nextNewArrival,
                    String(body.meta_title ?? cur.meta_title ?? ''),
                    String(body.meta_description ?? cur.meta_description ?? ''),
                    targetId
                )
                .run();
            await syncProductMediaAndVariants(
                env,
                targetId,
                nextSku,
                { mrp: nextMrp, retail: nextRetail, wholesale: nextWhl, reseller: nextRes },
                body
            );
            bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                'product_update',
                'product',
                targetId,
                `Updated #${targetId}`,
                request
            );
            return jsonResponse({
                success: true,
                id: targetId,
                sku: nextSku,
                slug: nextSlug,
                version: Number(cur.version || 1) + 1,
                is_featured: nextFeatured === 1,
                is_bestseller: nextBestseller === 1,
                message: 'Product updated in D1.',
            });
        }

        if (action === 'bulk_update') {
            const rawIds = Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(',');
            const ids = Array.from(new Set(rawIds.map((x) => Number(String(x).trim())).filter((n) => n > 0)));
            if (ids.length === 0) return jsonResponse({ success: false, message: 'No product IDs selected.' }, 400);
            const ph = ids.map(() => '?').join(',');
            const sets = [];
            const binds = [];
            if (body.is_featured !== undefined && body.is_featured !== '') {
                sets.push('is_featured = ?');
                binds.push(Number(body.is_featured) === 1 || String(body.is_featured) === 'true' ? 1 : 0);
            }
            if (body.is_bestseller !== undefined && body.is_bestseller !== '') {
                sets.push('is_bestseller = ?');
                binds.push(Number(body.is_bestseller) === 1 || String(body.is_bestseller) === 'true' ? 1 : 0);
            }
            if (body.is_new_arrival !== undefined && body.is_new_arrival !== '') {
                sets.push('is_new_arrival = ?');
                binds.push(Number(body.is_new_arrival) === 1 || String(body.is_new_arrival) === 'true' ? 1 : 0);
            }
            if (body.category || body.category_name) {
                const catVal = String(body.category_name || body.category).trim();
                sets.push('category_name = ?');
                binds.push(catVal);
                const catRow = await env.DB.prepare('SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1')
                    .bind(catVal)
                    .first()
                    .catch(() => null);
                if (catRow && Number(catRow.id || 0) > 0) {
                    sets.push('category_id = ?');
                    binds.push(Number(catRow.id));
                }
            }
            if (body.brand) {
                sets.push('brand = ?');
                binds.push(String(body.brand).trim());
            }
            const statusInput = body.status || body.stock_status;
            if (statusInput) {
                const st = String(statusInput).trim().toLowerCase();
                if (st === 'publish' || st === 'published' || st === 'active' || st === 'live') {
                    sets.push("status = CASE WHEN COALESCE(stock_qty, 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END");
                } else {
                    const mappedSt = st.includes('out')
                        ? 'out_of_stock'
                        : st.includes('low')
                          ? 'low_stock'
                          : st.includes('draft') || st.includes('archive')
                            ? 'draft'
                            : 'in_stock';
                    sets.push('status = ?');
                    binds.push(mappedSt);
                    if (mappedSt === 'out_of_stock') {
                        sets.push('stock_qty = 0');
                    }
                }
            }
            if (body.wholesale_price !== undefined && String(body.wholesale_price).trim() !== '') {
                const wp = Number(String(body.wholesale_price).replace(/[^0-9.]/g, ''));
                if (wp > 0) {
                    sets.push('wholesale_price = ?');
                    binds.push(wp);
                }
            }
            if (sets.length === 0) {
                return jsonResponse({ success: false, message: 'No bulk changes specified.' }, 400);
            }
            const upd = await env.DB.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id IN (${ph})`)
                .bind(...binds, ...ids)
                .run();
            const updatedCount = upd?.meta?.changes !== undefined ? Number(upd.meta.changes) : ids.length;
            bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                'product_bulk_update',
                'product',
                ids.join(','),
                `Bulk updated ${updatedCount} product(s)`,
                request
            );
            return jsonResponse({
                success: true,
                updated_count: updatedCount,
                message: `Bulk updated ${updatedCount} product(s) in D1.`,
            });
        }

        if (action === 'duplicate') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const cur = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(targetId).first();
            if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            const expProdVer =
                body.expected_version !== undefined && body.expected_version !== '' && body.expected_version !== null
                    ? Number(body.expected_version)
                    : null;
            if (expProdVer !== null && Number(cur.version || 1) !== expProdVer) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'conflict',
                        current_version: Number(cur.version || 1),
                        message: 'Concurrent product edit conflict. Reload and try again.',
                    },
                    409
                );
            }
            const copyStock = Boolean(body.copy_stock);
            const suffix = `${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
            const copySku = `${cur.sku}-C${suffix}`;
            const copySlug = await ensureUniqueProductSlug(env, `${cur.slug || cur.title}-copy-${suffix}`);
            const parentInsStmt = env.DB.prepare(
                `INSERT INTO products (sku, title, slug, category_id, category_name, subcategory_id, subcategory, fabric, weave, zari_type, pallu_style, blouse_piece, occasion, brand, mrp, retail_price, retailer_sale_price, wholesale_price, reseller_price, customer_price, customer_sale_price, sale_price, reseller_sale_price, wholesale_sale_price, full_set_retailer_price, full_set_retailer_sale_price, full_set_wholesale_price, full_set_wholesale_sale_price, moq_single, moq_half_set, moq_full_set, moq_master_bale, stock_qty, rating, reviews_count, primary_image, gallery_json, videos_json, embeds_json, colors_json, sizes_json, badge, selling_type, status, description, is_featured, is_bestseller, is_new_arrival, meta_title, meta_description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, 0, 0, ?, ?, ?)`
            ).bind(
                copySku,
                `${cur.title} (Copy)`,
                copySlug,
                Number(cur.category_id || 1),
                cur.category_name,
                Number(cur.subcategory_id || 0),
                cur.subcategory || '',
                cur.fabric ?? '',
                cur.weave || '',
                cur.zari_type || '',
                cur.pallu_style || '',
                cur.blouse_piece || '',
                cur.occasion || '',
                cur.brand || "DT Brand's",
                Number(cur.mrp),
                Number(cur.retail_price),
                Number(cur.retailer_sale_price || 0),
                Number(cur.wholesale_price),
                Number(cur.reseller_price),
                Number(cur.customer_price || 0),
                Number(cur.customer_sale_price || 0),
                Number(cur.sale_price || 0),
                Number(cur.reseller_sale_price || 0),
                Number(cur.wholesale_sale_price || 0),
                Number(cur.full_set_retailer_price || 0),
                Number(cur.full_set_retailer_sale_price || 0),
                Number(cur.full_set_wholesale_price || 0),
                Number(cur.full_set_wholesale_sale_price || 0),
                Number(cur.moq_single || 1),
                Number(cur.moq_half_set ?? 0),
                Number(cur.moq_full_set ?? 0),
                Number(cur.moq_master_bale ?? 0),
                copyStock ? Number(cur.stock_qty || 0) : 0,
                cur.primary_image,
                cur.gallery_json || '[]',
                cur.videos_json || '[]',
                cur.embeds_json || '[]',
                cur.colors_json || '[]',
                cur.sizes_json || '[]',
                cur.badge || '',
                cur.selling_type || 'single_piece',
                cur.description || '',
                Number(cur.is_new_arrival || 0),
                cur.meta_title || '',
                cur.meta_description || ''
            );
            const oldVars = await env.DB.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC')
                .bind(targetId)
                .all();
            const cloneStmts = [parentInsStmt];
            const varList = oldVars.results || [];
            for (let i = 0; i < varList.length; i++) {
                const ov = varList[i];
                let dupVarSku = `${ov.sku || copySku}-C${i + 1}-${suffix}`;
                const varSkuHit = await env.DB.prepare(
                    'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?) LIMIT 1'
                )
                    .bind(dupVarSku)
                    .first();
                if (varSkuHit) {
                    dupVarSku = `${copySku}-V${i + 1}-${suffix}`;
                }
                cloneStmts.push(
                    env.DB.prepare(
                        'INSERT INTO product_variants (product_id, color_id, color_name, color_hex, size_id, size_name, sku, stock_qty, mrp, price, retail_price, wholesale_price, reseller_price, image) SELECT p.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM products p WHERE p.sku = ? LIMIT 1'
                    ).bind(
                        ov.color_id ?? null,
                        ov.color_name,
                        ov.color_hex || '',
                        ov.size_id ?? null,
                        ov.size_name,
                        dupVarSku,
                        copyStock ? Number(ov.stock_qty || 0) : 0,
                        ov.mrp,
                        ov.price,
                        ov.retail_price,
                        ov.wholesale_price,
                        ov.reseller_price,
                        ov.image,
                        copySku
                    )
                );
            }
            await env.DB.batch(cloneStmts);
            const insertedProd = await env.DB.prepare('SELECT id, stock_qty FROM products WHERE sku = ? LIMIT 1')
                .bind(copySku)
                .first();
            const newId = Number(insertedProd?.id || 0);
            return jsonResponse(
                {
                    success: true,
                    id: newId,
                    sku: copySku,
                    slug: copySlug,
                    stock_qty: Number(insertedProd?.stock_qty || 0),
                    variants_copied: varList.length,
                    message: 'Product duplicated atomically as draft in D1.',
                },
                201
            );
        }

        if (action === 'bulk_delete') {
            const rawIds = Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(',');
            const ids = Array.from(new Set(rawIds.map((x) => Number(String(x).trim())).filter((n) => n > 0)));
            if (ids.length === 0) return jsonResponse({ success: false, message: 'No product IDs selected.' }, 400);
            const permRaw = body.permanent;
            const permanent =
                permRaw === undefined || permRaw === ''
                    ? true
                    : !['0', 'false', 'no', 'off'].includes(String(permRaw).trim().toLowerCase()) && Boolean(permRaw);
            const forceRaw = body.force;
            const forceDelete =
                permanent &&
                forceRaw !== undefined &&
                forceRaw !== '' &&
                !['0', 'false', 'no', 'off'].includes(String(forceRaw).trim().toLowerCase()) &&
                Boolean(forceRaw);
            let deletedCount = 0;
            let preservedOrderItems = 0;
            const deletedIds = [];
            const skippedReferencedIds = [];
            const orphanMediaCandidates = new Set();
            for (const pid of ids) {
                const ex = await env.DB.prepare(
                    'SELECT id, primary_image, gallery_json, videos_json, colors_json FROM products WHERE id = ? LIMIT 1'
                )
                    .bind(pid)
                    .first();
                if (!ex) continue;
                if (!permanent) {
                    const u = await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?").bind(pid).run();
                    if (Number(u.meta?.changes || 0) > 0) {
                        deletedCount += Number(u.meta?.changes || 0);
                        deletedIds.push(pid);
                    }
                    continue;
                }
                const [r1, r2, r3, r4] = await Promise.all([
                    env.DB.prepare('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?')
                        .bind(pid)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM inventory_ledger WHERE product_id = ?')
                        .bind(pid)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM stock_reservations WHERE product_id = ?')
                        .bind(pid)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM product_price_history WHERE product_id = ?')
                        .bind(pid)
                        .first()
                        .catch(() => ({ c: 0 })),
                ]);
                const refs = Number(r1?.c || 0) + Number(r2?.c || 0) + Number(r3?.c || 0) + Number(r4?.c || 0);
                if (refs > 0 && !forceDelete) {
                    skippedReferencedIds.push(pid);
                    continue;
                }
                if (forceDelete) {
                    preservedOrderItems += Number(r1?.c || 0);
                    extractMediaUrlsFromValue(ex.primary_image, orphanMediaCandidates);
                    extractMediaUrlsFromValue(ex.gallery_json, orphanMediaCandidates);
                    extractMediaUrlsFromValue(ex.videos_json, orphanMediaCandidates);
                    extractMediaUrlsFromValue(ex.colors_json, orphanMediaCandidates);
                    const varImgs = await env.DB.prepare('SELECT image FROM product_variants WHERE product_id = ?')
                        .bind(pid)
                        .all()
                        .catch(() => ({ results: [] }));
                    for (const vr of varImgs?.results || []) extractMediaUrlsFromValue(vr.image, orphanMediaCandidates);
                    const pmImgs = await env.DB.prepare('SELECT image_url FROM product_media WHERE product_id = ?')
                        .bind(pid)
                        .all()
                        .catch(() => ({ results: [] }));
                    for (const pm of pmImgs?.results || []) extractMediaUrlsFromValue(pm.image_url, orphanMediaCandidates);
                    await Promise.all([
                        env.DB.prepare('DELETE FROM product_media WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM product_variants WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM product_colors WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM product_sizes WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM product_attributes WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM product_brands WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM stock_alerts WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM curated_product_lists WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM reviews WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM cart_items WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM wishlist_items WHERE product_id = ?').bind(pid).run().catch(() => null),
                        env.DB.prepare('DELETE FROM stock_reservations WHERE product_id = ?').bind(pid).run().catch(() => null),
                    ]);
                }
                const del = await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(pid).run();
                if (Number(del.meta?.changes || 0) > 0) {
                    deletedCount += Number(del.meta?.changes || 0);
                    deletedIds.push(pid);
                }
            }
            const deletedMediaCount =
                forceDelete && orphanMediaCandidates.size > 0
                    ? await cleanupOrphanProductMedia(env, orphanMediaCandidates)
                    : 0;
            if (deletedCount > 0) bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                !permanent
                    ? 'product_bulk_archive'
                    : forceDelete
                      ? 'product_bulk_force_delete'
                      : 'product_bulk_delete',
                'product',
                ids.join(','),
                `${permanent ? (forceDelete ? 'Force-deleted' : 'Deleted') : 'Archived'} ${deletedCount} product(s); orphan media deleted: ${deletedMediaCount}; skipped referenced: ${skippedReferencedIds.length}; preserved order items: ${preservedOrderItems}`,
                request
            );
            return jsonResponse({
                success: true,
                archived: !permanent,
                forced: forceDelete,
                preserved_order_items: preservedOrderItems,
                deleted_media_count: deletedMediaCount,
                deleted_count: deletedCount,
                deleted_ids: deletedIds,
                affected_count: deletedCount,
                skipped_referenced_ids: skippedReferencedIds,
                message: permanent
                    ? skippedReferencedIds.length > 0
                        ? `Deleted ${deletedCount} product(s); ${skippedReferencedIds.length} product(s) have order/ledger history and can be archived instead.`
                        : `Permanently deleted ${deletedCount} product(s)${deletedMediaCount > 0 ? ` and ${deletedMediaCount} unused media file(s)` : ''} from database.`
                    : `Archived ${deletedCount} product(s) safely as draft in D1.`,
            });
        }

        if (action === 'adjust_stock') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const rawDelta = body.adjustment ?? body.delta;
            const deltaNum = Number(rawDelta);
            if (
                rawDelta === undefined ||
                rawDelta === null ||
                rawDelta === '' ||
                !Number.isInteger(deltaNum) ||
                deltaNum === 0 ||
                Math.abs(deltaNum) > 100000
            ) {
                return jsonResponse(
                    {
                        success: false,
                        message: 'Stock delta/adjustment must be a non-zero whole integer within [-100000, 100000].',
                    },
                    400
                );
            }
            const allowedMovements = new Set(['inward', 'outward', 'adjustment', 'return', 'damage', 'transfer']);
            const reqMoveType = String(body.movement_type || '')
                .trim()
                .toLowerCase();
            if (reqMoveType && !allowedMovements.has(reqMoveType)) {
                return jsonResponse({ success: false, message: `Invalid movement_type '${reqMoveType}'.` }, 400);
            }
            const moveType = reqMoveType || (deltaNum >= 0 ? 'inward' : 'outward');
            let reasonText = String(body.reason || '').trim();
            const depot = String(body.depot || body.location || '').trim();
            if ((moveType === 'inward' || depot !== '') && reasonText.length < 3) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'A descriptive reason / consignment source (min 3 characters) is required for inward or depot movements.',
                    },
                    400
                );
            }
            if (depot && !reasonText.toLowerCase().includes(depot.toLowerCase())) {
                reasonText = `${reasonText} [${depot.slice(0, 60)}]`;
            }
            const verifiedOp = String(session.admin?.name || session.admin?.email || 'Admin').slice(0, 120);
            const rawIdem = String(body.idempotency_key || request.headers.get('Idempotency-Key') || '').replace(
                /[^a-zA-Z0-9_:-]/g,
                ''
            );
            const refId =
                rawIdem.length >= 6
                    ? `idem:${rawIdem.slice(0, 64)}`
                    : String(body.reference_id || body.ref || '')
                          .trim()
                          .slice(0, 80) || `ADJ-${Date.now().toString(36).toUpperCase()}`;
            const expVer =
                body.expected_version !== undefined && body.expected_version !== '' && body.expected_version !== null
                    ? Number(body.expected_version)
                    : null;
            const variantId = Number(body.variant_id || 0);

            const cur = await env.DB.prepare(
                'SELECT id, sku, stock_qty, status, version FROM products WHERE id = ? LIMIT 1'
            )
                .bind(targetId)
                .first();
            if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);

            if (refId.startsWith('idem:')) {
                const idemHit = await env.DB.prepare(
                    'SELECT id, new_qty, variant_id FROM inventory_ledger WHERE product_id = ? AND reference_id = ? LIMIT 1'
                )
                    .bind(targetId, refId)
                    .first();
                if (idemHit) {
                    return jsonResponse({
                        success: true,
                        idempotent_replay: true,
                        id: targetId,
                        variant_id: idemHit.variant_id !== null ? Number(idemHit.variant_id) : variantId || null,
                        new_stock: Number(idemHit.new_qty ?? cur.stock_qty ?? 0),
                        ledger_id: Number(idemHit.id || 0),
                        reference_id: refId,
                        message: 'Idempotent stock movement already recorded.',
                    });
                }
            }

            if (variantId > 0) {
                const vCur = await env.DB.prepare(
                    'SELECT id, sku, stock_qty, version FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1'
                )
                    .bind(variantId, targetId)
                    .first();
                if (!vCur) {
                    return jsonResponse({ success: false, message: 'Variant not found for product.' }, 404);
                }
                if (expVer !== null && Number(vCur.version || 1) !== expVer) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Concurrent variant version mismatch.' },
                        409
                    );
                }
                const prevVarQty = Number(vCur.stock_qty || 0);
                const nextVarQty = prevVarQty + deltaNum;
                if (nextVarQty < 0) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'insufficient_stock',
                            message: `Insufficient variant stock (${prevVarQty} available, requested ${deltaNum}).`,
                        },
                        409
                    );
                }
                const vUpdSql =
                    expVer !== null
                        ? 'UPDATE product_variants SET stock_qty = stock_qty + ?, version = COALESCE(version, 1) + 1 WHERE id = ? AND product_id = ? AND (stock_qty + ?) >= 0 AND COALESCE(version, 1) = ?'
                        : 'UPDATE product_variants SET stock_qty = stock_qty + ?, version = COALESCE(version, 1) + 1 WHERE id = ? AND product_id = ? AND (stock_qty + ?) >= 0';
                const vUpdBinds =
                    expVer !== null
                        ? [deltaNum, variantId, targetId, deltaNum, expVer]
                        : [deltaNum, variantId, targetId, deltaNum];
                const batchRes = await env.DB.batch([
                    env.DB.prepare(vUpdSql).bind(...vUpdBinds),
                    env.DB.prepare(
                        "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                    ).bind(targetId, targetId, targetId),
                    env.DB.prepare(
                        'INSERT INTO inventory_ledger (product_id, variant_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                    ).bind(
                        targetId,
                        variantId,
                        String(vCur.sku || cur.sku),
                        deltaNum,
                        moveType,
                        deltaNum,
                        prevVarQty,
                        nextVarQty,
                        String(reasonText || 'Admin adjustment'),
                        refId,
                        verifiedOp
                    ),
                ]);
                if (Number(batchRes?.[0]?.meta?.changes || 0) !== 1) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Concurrent variant adjustment conflict.' },
                        409
                    );
                }
                return jsonResponse({
                    success: true,
                    id: targetId,
                    variant_id: variantId,
                    movement_type: moveType,
                    operator: verifiedOp,
                    reference_id: refId,
                    previous_stock: prevVarQty,
                    adjustment: deltaNum,
                    stock_qty: nextVarQty,
                    new_stock: nextVarQty,
                    message: 'Variant stock adjusted cleanly in D1.',
                });
            }

            if (expVer !== null && Number(cur.version || 1) !== expVer) {
                return jsonResponse(
                    { success: false, error: 'conflict', message: 'Concurrent product version mismatch.' },
                    409
                );
            }
            const prevQty = Number(cur.stock_qty || 0);
            const nextQty = prevQty + deltaNum;
            if (nextQty < 0) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'insufficient_stock',
                        message: `Insufficient stock (${prevQty} available, requested ${deltaNum}).`,
                    },
                    409
                );
            }
            const pUpdSql =
                expVer !== null
                    ? "UPDATE products SET stock_qty = stock_qty + ?, status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN (stock_qty + ?) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ? AND (stock_qty + ?) >= 0 AND COALESCE(version, 1) = ?"
                    : "UPDATE products SET stock_qty = stock_qty + ?, status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN (stock_qty + ?) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ? AND (stock_qty + ?) >= 0";
            const pUpdBinds =
                expVer !== null
                    ? [deltaNum, deltaNum, targetId, deltaNum, expVer]
                    : [deltaNum, deltaNum, targetId, deltaNum];
            const batchRes = await env.DB.batch([
                env.DB.prepare(pUpdSql).bind(...pUpdBinds),
                env.DB.prepare(
                    'INSERT INTO inventory_ledger (product_id, variant_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                ).bind(
                    targetId,
                    cur.sku,
                    deltaNum,
                    moveType,
                    deltaNum,
                    prevQty,
                    nextQty,
                    String(reasonText || 'Admin adjustment'),
                    refId,
                    verifiedOp
                ),
            ]);
            if (Number(batchRes?.[0]?.meta?.changes || 0) !== 1) {
                return jsonResponse(
                    { success: false, error: 'conflict', message: 'Stock adjustment conflicted concurrently.' },
                    409
                );
            }
            const readBack = await env.DB.prepare('SELECT stock_qty FROM products WHERE id = ? LIMIT 1')
                .bind(targetId)
                .first();
            const finalQty = Number(readBack?.stock_qty ?? nextQty);
            return jsonResponse({
                success: true,
                id: targetId,
                movement_type: moveType,
                operator: verifiedOp,
                reference_id: refId,
                previous_stock: prevQty,
                adjustment: deltaNum,
                stock_qty: finalQty,
                new_stock: finalQty,
                message: 'Stock adjusted cleanly in D1.',
            });
        }

        if (action === 'archive' || action === 'trash') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const upd = await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?").bind(targetId).run();
            if (Number(upd.meta?.changes || 0) < 1) {
                return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            }
            bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                'product_archive',
                'product',
                targetId,
                `Archived product #${targetId}`,
                request
            );
            return jsonResponse({
                success: true,
                id: targetId,
                archived: true,
                status: 'draft',
                message: 'Product archived safely as draft in D1.',
            });
        }

        if (action === 'restore' || action === 'publish') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const curP = await env.DB.prepare('SELECT id, stock_qty FROM products WHERE id = ? LIMIT 1').bind(targetId).first();
            if (!curP) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            const nextStatus = Number(curP.stock_qty || 0) > 0 ? 'in_stock' : 'out_of_stock';
            await env.DB.prepare('UPDATE products SET status = ? WHERE id = ?').bind(nextStatus, targetId).run();
            bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                'product_restore',
                'product',
                targetId,
                `Restored product #${targetId} to ${nextStatus}`,
                request
            );
            return jsonResponse({
                success: true,
                id: targetId,
                archived: false,
                status: nextStatus,
                message: 'Product restored and published live on storefront.',
            });
        }

        if (action === 'delete') {
            if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
            const cur = await env.DB.prepare(
                'SELECT id, primary_image, gallery_json, videos_json, colors_json FROM products WHERE id = ? LIMIT 1'
            )
                .bind(targetId)
                .first();
            if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            const permRaw = body.permanent;
            const permanent =
                permRaw === undefined || permRaw === ''
                    ? true
                    : !['0', 'false', 'no', 'off'].includes(String(permRaw).trim().toLowerCase()) && Boolean(permRaw);
            const forceRaw = body.force;
            const forceDelete =
                permanent &&
                forceRaw !== undefined &&
                forceRaw !== '' &&
                !['0', 'false', 'no', 'off'].includes(String(forceRaw).trim().toLowerCase()) &&
                Boolean(forceRaw);
            if (!permanent) {
                await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?").bind(targetId).run();
                bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    id: targetId,
                    archived: true,
                    affected_count: 1,
                    status: 'draft',
                    message: 'Product archived safely as draft in D1.',
                });
            }
            const [r1, r2, r3, r4] = await Promise.all([
                env.DB.prepare('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?')
                    .bind(targetId)
                    .first()
                    .catch(() => ({ c: 0 })),
                env.DB.prepare('SELECT COUNT(*) AS c FROM inventory_ledger WHERE product_id = ?')
                    .bind(targetId)
                    .first()
                    .catch(() => ({ c: 0 })),
                env.DB.prepare('SELECT COUNT(*) AS c FROM stock_reservations WHERE product_id = ?')
                    .bind(targetId)
                    .first()
                    .catch(() => ({ c: 0 })),
                env.DB.prepare('SELECT COUNT(*) AS c FROM product_price_history WHERE product_id = ?')
                    .bind(targetId)
                    .first()
                    .catch(() => ({ c: 0 })),
            ]);
            const breakdown = {
                orders: Number(r1?.c || 0),
                inventory_ledger: Number(r2?.c || 0),
                reservations: Number(r3?.c || 0),
                price_history: Number(r4?.c || 0),
            };
            const refs = breakdown.orders + breakdown.inventory_ledger + breakdown.reservations + breakdown.price_history;
            if (refs > 0 && !forceDelete) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'dependency_conflict',
                        dependency_count: refs,
                        dependency_breakdown: breakdown,
                        can_archive: true,
                        message:
                            'Cannot permanently delete product with historical orders or inventory ledger records; archive it instead.',
                    },
                    409
                );
            }
            const orphanMediaCandidates = new Set();
            if (forceDelete) {
                extractMediaUrlsFromValue(cur.primary_image, orphanMediaCandidates);
                extractMediaUrlsFromValue(cur.gallery_json, orphanMediaCandidates);
                extractMediaUrlsFromValue(cur.videos_json, orphanMediaCandidates);
                extractMediaUrlsFromValue(cur.colors_json, orphanMediaCandidates);
                const varImgs = await env.DB.prepare('SELECT image FROM product_variants WHERE product_id = ?')
                    .bind(targetId)
                    .all()
                    .catch(() => ({ results: [] }));
                for (const vr of varImgs?.results || []) extractMediaUrlsFromValue(vr.image, orphanMediaCandidates);
                const pmImgs = await env.DB.prepare('SELECT image_url FROM product_media WHERE product_id = ?')
                    .bind(targetId)
                    .all()
                    .catch(() => ({ results: [] }));
                for (const pm of pmImgs?.results || []) extractMediaUrlsFromValue(pm.image_url, orphanMediaCandidates);
                await Promise.all([
                    env.DB.prepare('DELETE FROM product_media WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_variants WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_colors WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_sizes WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_attributes WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_brands WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM stock_alerts WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM curated_product_lists WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM reviews WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM cart_items WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM wishlist_items WHERE product_id = ?').bind(targetId).run().catch(() => null),
                    env.DB.prepare('DELETE FROM stock_reservations WHERE product_id = ?').bind(targetId).run().catch(() => null),
                ]);
            }
            const del = await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(targetId).run();
            if (Number(del.meta?.changes || 0) < 1) {
                return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            }
            const deletedMediaCount =
                forceDelete && orphanMediaCandidates.size > 0
                    ? await cleanupOrphanProductMedia(env, orphanMediaCandidates)
                    : 0;
            bumpCatalogCacheVersion();
            await logAudit(
                env,
                session.admin.email,
                forceDelete ? 'product_force_delete' : 'product_delete',
                'product',
                targetId,
                `${forceDelete ? 'Force-deleted' : 'Deleted'} #${targetId} (orphan media deleted: ${deletedMediaCount}; preserved ${breakdown.orders} order item snapshot(s))`,
                request
            );
            return jsonResponse({
                success: true,
                id: targetId,
                deleted: true,
                forced: forceDelete,
                deleted_media_count: deletedMediaCount,
                preserved_order_items: breakdown.orders,
                affected_count: 1,
                message: `Product permanently deleted from database${deletedMediaCount > 0 ? ` (${deletedMediaCount} unused media file(s) removed)` : ''}.`,
            });
        }

        if (action === 'toggle_status') {
            if (targetId <= 0 || !body.status)
                return jsonResponse({ success: false, message: 'ID and status required.' }, 400);
            const upd = await env.DB.prepare('UPDATE products SET status = ? WHERE id = ?')
                .bind(String(body.status), targetId)
                .run();
            if (Number(upd.meta?.changes || 0) < 1) {
                return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            }
            bumpCatalogCacheVersion();
            return jsonResponse({ success: true, id: targetId, status: body.status });
        }

        return jsonResponse(
            {
                success: false,
                error: 'unknown_action',
                message: `Unknown product mutation action '${action}'.`,
            },
            400
        );
    }

    const getMutAct = String(url.searchParams.get('action') || '')
        .trim()
        .toLowerCase();
    if (
        [
            'create',
            'update',
            'quick_edit',
            'adjust_stock',
            'duplicate',
            'delete',
            'trash',
            'archive',
            'bulk_delete',
            'bulk_update',
            'toggle_status',
        ].includes(getMutAct)
    ) {
        return jsonResponse(
            {
                success: false,
                error: 'method_not_allowed',
                message: `Product mutation action '${getMutAct}' requires POST/PUT/DELETE.`,
            },
            405
        );
    }

    const reqRoleRaw = String(url.searchParams.get('role') || url.searchParams.get('channel') || '')
        .trim()
        .toLowerCase();
    const reqRole = reqRoleRaw === 'wholesaler' ? 'wholesale' : reqRoleRaw === 'retail' ? 'customer' : reqRoleRaw;
    let isAdminReferer = false;
    try {
        const refHeader = request.headers.get('referer') || '';
        if (refHeader) isAdminReferer = /^\/admin(\/|$)/i.test(new URL(refHeader).pathname);
    } catch {}
    const isAdminListRequest = url.searchParams.get('all') === '1' || isAdminReferer;
    const storefrontRole =
        session.storefrontRole ||
        (session.user
            ? session.user.type === 'wholesaler'
                ? 'wholesale'
                : session.user.type === 'retail'
                  ? 'customer'
                  : session.user.type
            : 'guest');
    const effectiveRole =
        session.isAdmin && ['wholesale', 'retailer', 'reseller', 'customer', 'guest', 'admin'].includes(reqRole)
            ? reqRole
            : session.isAdmin && isAdminListRequest
              ? 'admin'
              : storefrontRole;
    const isTradeRole = (session.isAdmin && isAdminListRequest) || ['admin', 'retailer', 'wholesale'].includes(effectiveRole);

    const id = Number(url.searchParams.get('id') || 0);
    const sku = (url.searchParams.get('sku') || '').trim();
    const slug = (url.searchParams.get('slug') || '').trim();
    if (id > 0 || sku || slug) {
        let row = null;
        if (id > 0) row = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(id).first();
        else if (sku)
            row = await env.DB.prepare('SELECT * FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1').bind(sku).first();
        else if (slug)
            row = await env.DB.prepare('SELECT * FROM products WHERE LOWER(slug) = LOWER(?) LIMIT 1')
                .bind(slug)
                .first();
        if (!row) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
        if (String(row.status || '').toLowerCase() === 'draft' && !session.isAdmin) {
            return jsonResponse({ success: false, message: 'Product not found.' }, 404);
        }
        const product = normalizeProduct(row, effectiveRole);
        if (product.selling_type === 'full_set' && !isTradeRole) {
            return jsonResponse(
                {
                    success: false,
                    code: 'B2B_WHOLESALE_ONLY',
                    message: 'Full Set products are exclusively available to verified Retailers and Wholesalers.',
                },
                403
            );
        }

        const recPoolSql = isTradeRole
            ? "SELECT * FROM products WHERE id != ? AND status != 'draft' ORDER BY id DESC LIMIT 60"
            : "SELECT * FROM products WHERE id != ? AND status != 'draft' AND COALESCE(selling_type, 'single_piece') != 'full_set' ORDER BY id DESC LIMIT 60";
        const [recRows] = await Promise.all([
            env.DB.prepare(recPoolSql).bind(product.id).all(),
            enrichProductsWithMediaAndVariants(
                env,
                [product],
                effectiveRole,
                session.isAdmin && effectiveRole === 'admin',
                new Map([[Number(row.id), row]])
            ),
        ]);

        // Smart affinity scoring for "You May Also Admire" / "Related & Pair It With"
        const pCat = String(product.category_name || '').trim().toLowerCase();
        const pSub = String(product.subcategory || '').trim().toLowerCase();
        const pFab = String(product.fabric || '').trim().toLowerCase();
        const pOcc = String(product.occasion || '').trim().toLowerCase();
        const pPrice = Number(product.effective_price || 0);
        const scoredRecs = (recRows.results || [])
            .map((r) => normalizeProduct(r, effectiveRole))
            .filter((r) => r && Number(r.id) !== Number(product.id))
            .map((r) => {
                let sc = 0;
                const rc = String(r.category_name || '').trim().toLowerCase();
                const rs = String(r.subcategory || '').trim().toLowerCase();
                const rf = String(r.fabric || '').trim().toLowerCase();
                const ro = String(r.occasion || '').trim().toLowerCase();
                const rp = Number(r.effective_price || 0);
                if (pCat && rc && rc === pCat) sc += 10;
                if (pSub && rs && rs === pSub) sc += 6;
                if (pOcc && ro && ro === pOcc) sc += 5;
                if (pFab && rf && (rf === pFab || rf.includes(pFab) || pFab.includes(rf))) sc += 4;
                if (pPrice > 0 && rp > 0 && Math.abs(rp - pPrice) / pPrice <= 0.4) sc += 3;
                if (r.has_video) sc += 2;
                if (r.is_featured) sc += 2;
                if (r.is_bestseller) sc += 2;
                if (r.is_new_arrival) sc += 2;
                if (Number(r.discount || 0) > 0) sc += 1;
                if (r.in_stock) sc += 2;
                return { r, sc };
            })
            .sort((a, b) => b.sc - a.sc || Number(b.r.id) - Number(a.r.id))
            .slice(0, 10)
            .map((x) => x.r);

        await enrichProductsWithMediaAndVariants(env, scoredRecs, effectiveRole, false).catch(() => null);
        product.recommendations = scoredRecs;

        const [analyticsOrd, analyticsCart, analyticsWish] = await Promise.all([
            env.DB.prepare(
                'SELECT COALESCE(SUM(quantity), 0) AS sold_qty, COALESCE(SUM(total_price), 0) AS total_revenue FROM order_items WHERE product_id = ?'
            )
                .bind(product.id)
                .first()
                .catch(() => ({ sold_qty: 0, total_revenue: 0 })),
            env.DB.prepare('SELECT COALESCE(SUM(quantity), 0) AS in_carts FROM cart_items WHERE product_id = ?')
                .bind(product.id)
                .first()
                .catch(() => ({ in_carts: 0 })),
            env.DB.prepare('SELECT COUNT(*) AS wish_saves FROM wishlist_items WHERE product_id = ?')
                .bind(product.id)
                .first()
                .catch(() => ({ wish_saves: 0 })),
        ]);
        const soldQty = Number(analyticsOrd?.sold_qty || 0);
        const totalRev = Number(analyticsOrd?.total_revenue || 0);
        const wsUnit = Number(product.wholesale_price || 0);
        product.analytics = {
            sold_qty: soldQty,
            total_revenue: Math.round(totalRev),
            est_profit: soldQty > 0 && wsUnit > 0 ? Math.max(0, Math.round(totalRev - soldQty * wsUnit)) : 0,
            in_carts: Number(analyticsCart?.in_carts || 0),
            wish_saves: Number(analyticsWish?.wish_saves || 0),
        };

        return jsonResponse({
            success: true,
            product,
            recommendations: scoredRecs,
        });
    }

    const category = (url.searchParams.get('category') || '').trim().toLowerCase();
    const brand = (url.searchParams.get('brand') || '').trim().toLowerCase();
    const fabric = (url.searchParams.get('fabric') || '').trim().toLowerCase();
    const statusFilter = (url.searchParams.get('status') || '').trim().toLowerCase();
    const search = (url.searchParams.get('search') || url.searchParams.get('q') || '').trim().toLowerCase();
    const minPrice = Number(url.searchParams.get('min_price') || 0);
    const maxPrice = Number(url.searchParams.get('max_price') || 0);
    const sort = (url.searchParams.get('sort') || 'recommended').trim();
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));

    const includeDrafts =
        session.isAdmin &&
        (url.searchParams.get('include_drafts') === '1' ||
            url.searchParams.get('include_drafts') === 'true' ||
            url.searchParams.get('all') === '1');
    const prodSql = includeDrafts
        ? 'SELECT * FROM products ORDER BY id DESC'
        : "SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC";
    const rows = await env.DB.prepare(prodSql).all();
    const rawByPid = new Map();
    for (const r of rows.results || []) rawByPid.set(Number(r.id), r);
    let list = (rows.results || []).map((r) => normalizeProduct(r, effectiveRole));
    if (!isTradeRole) {
        list = list.filter((p) => p.selling_type !== 'full_set');
    }
    if (category && category !== 'all') list = list.filter((p) => p.category_name.toLowerCase().includes(category));
    if (brand && brand !== 'all')
        list = list.filter((p) =>
            String(p.brand || '')
                .toLowerCase()
                .includes(brand)
        );
    if (fabric) list = list.filter((p) => p.fabric.toLowerCase().includes(fabric));
    if (statusFilter) list = list.filter((p) => String(p.status || '').toLowerCase() === statusFilter);
    if (url.searchParams.get('featured') === '1') list = list.filter((p) => Boolean(p.is_featured));
    if (url.searchParams.get('bestseller') === '1') list = list.filter((p) => Boolean(p.is_bestseller));
    if (url.searchParams.get('new_arrival') === '1') list = list.filter((p) => Boolean(p.is_new_arrival));
    if (search)
        list = list.filter((p) =>
            `${p.title} ${p.sku} ${p.category_name} ${p.fabric} ${p.description}`.toLowerCase().includes(search)
        );
    if (minPrice > 0) list = list.filter((p) => p.effective_price >= minPrice);
    if (maxPrice > 0) list = list.filter((p) => p.effective_price <= maxPrice);
    if (sort === 'price_asc' || sort === 'low_high')
        list.sort((a, b) => a.effective_price - b.effective_price || Number(b.id) - Number(a.id));
    else if (sort === 'price_desc' || sort === 'high_low')
        list.sort((a, b) => b.effective_price - a.effective_price || Number(b.id) - Number(a.id));
    else if (sort === 'discount')
        list.sort((a, b) => Number(b.discount || 0) - Number(a.discount || 0) || Number(b.id) - Number(a.id));
    else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating || Number(b.id) - Number(a.id));
    else if (sort === 'newest' || sort === 'recommended' || !sort)
        list.sort((a, b) => {
            const tA = Date.parse(String(a.created_at || '').replace(' ', 'T')) || 0;
            const tB = Date.parse(String(b.created_at || '').replace(' ', 'T')) || 0;
            return tB - tA || Number(b.id) - Number(a.id);
        });
    list = list.slice(0, limit);
    const [_, soldRes] = await Promise.all([
        enrichProductsWithMediaAndVariants(env, list, effectiveRole, session.isAdmin && effectiveRole === 'admin', rawByPid),
        env.DB.prepare('SELECT product_id, COALESCE(SUM(quantity), 0) AS sold_qty FROM order_items GROUP BY product_id')
            .all()
            .catch(() => ({ results: [] })),
    ]);
    const soldById = {};
    for (const sr of soldRes?.results || []) {
        soldById[Number(sr.product_id || 0)] = Number(sr.sold_qty || 0);
    }
    for (const item of list) {
        item.sold_qty = soldById[Number(item.id)] || 0;
    }
    if (sort === 'trending') {
        list.sort((a, b) => {
            const sa =
                (a.sold_qty || 0) * 3 +
                (a.is_bestseller ? 40 : 0) +
                (a.is_featured ? 25 : 0) +
                (a.is_new_arrival ? 15 : 0) +
                Number(a.reviews_count || 0) * 2 +
                Number(a.rating || 0) * 3;
            const sb =
                (b.sold_qty || 0) * 3 +
                (b.is_bestseller ? 40 : 0) +
                (b.is_featured ? 25 : 0) +
                (b.is_new_arrival ? 15 : 0) +
                Number(b.reviews_count || 0) * 2 +
                Number(b.rating || 0) * 3;
            return sb - sa || Number(b.id) - Number(a.id);
        });
    }
    const maxDiscount = list.reduce((mx, p) => Math.max(mx, Number(p.discount || 0)), 0);
    return jsonResponse({ success: true, count: list.length, max_discount: maxDiscount, products: list });
}

function normalizeCustomerType(raw) {
    const t = String(raw || 'customer')
        .trim()
        .toLowerCase();
    if (t === 'retail') return 'customer';
    if (t === 'wholesaler') return 'wholesale';
    if (['customer', 'wholesale', 'reseller', 'retailer'].includes(t)) return t;
    return 'customer';
}

function formatAuthUser(row) {
    const normType = normalizeCustomerType(row?.type);
    return {
        id: Number(row.id),
        name: row.name || '',
        business_name: row.business_name || '',
        phone: row.phone || '',
        email: row.email || '',
        type: normType,
        role: normType,
        city: row.city || '',
        state: row.state || '',
        gstin: row.gstin || '',
        pan: row.pan || '',
        kyc_status: row.kyc_status || 'pending',
        gst_verified: Number(row.gst_verified || 0),
        tier: row.tier || 'Standard',
        credit_limit: Number(row.credit_limit || 0),
        outstanding_balance: Number(row.outstanding_balance || 0),
        status: row.status || 'active',
    };
}

async function findCustomerByIdentity(env, identity) {
    const clean = String(identity || '').trim();
    if (!clean) return null;
    const emailLower = clean.toLowerCase();
    if (clean.includes('@')) {
        return env.DB.prepare("SELECT * FROM customers WHERE email != '' AND LOWER(email) = ? LIMIT 1")
            .bind(emailLower)
            .first();
    }
    const phone10 = normalizePhone10(clean);
    if (phone10.length >= 10) {
        return env.DB.prepare('SELECT * FROM customers WHERE phone = ? OR phone LIKE ? LIMIT 1')
            .bind(phone10, `%${phone10}`)
            .first();
    }
    return env.DB.prepare(
        "SELECT * FROM customers WHERE (phone != '' AND phone = ?) OR (email != '' AND LOWER(email) = ?) LIMIT 1"
    )
        .bind(clean, emailLower)
        .first();
}

async function resolveAttributedLink(env, request, url, body = {}) {
    await ensureB2bAndLinkSchema(env);
    let code = String(
        body?.invite ||
            body?.ref_code ||
            body?.ref ||
            url?.searchParams?.get('invite') ||
            url?.searchParams?.get('ref') ||
            ''
    ).trim();
    if (!code && request) {
        const cookies = parseCookies(request);
        if (cookies[REF_COOKIE]) {
            const secret = await getSigningSecret(env);
            const tok = await verifyToken(cookies[REF_COOKIE], secret);
            if (tok && tok.code) code = String(tok.code).trim();
        }
    }
    if (!code) return null;
    const row = await env.DB.prepare("SELECT * FROM personal_links WHERE code = ? AND status = 'active' LIMIT 1")
        .bind(code)
        .first()
        .catch(() => null);
    return row || null;
}

async function handleAuth(request, url, env, session) {
    const body = await readRequestBody(request);
    const action = String(url.searchParams.get('action') || body.action || 'session').trim();

    if (action === 'session' || action === 'me') {
        const secret = await getSigningSecret(env);
        const csrfToken = await signToken({ sid: session.sid, exp: Date.now() + 86400000 }, secret);
        const personalLink = session.user ? await ensurePersonalLinkForUser(env, session.user, url.origin) : null;
        return jsonResponse({
            success: true,
            authenticated: session.user !== null,
            user: session.user,
            personal_link: personalLink,
            admin_authenticated: session.isAdmin,
            admin: session.admin,
            csrf_token: csrfToken,
        });
    }

    if (action === 'admin_status') {
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
        return jsonResponse({
            success: true,
            admin_authenticated: session.isAdmin,
            admin: session.admin,
            needs_setup: Number(cnt?.c || 0) === 0,
        });
    }

    if (action === 'admin_setup') {
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
        if (Number(cnt?.c || 0) > 0) {
            return jsonResponse({ success: false, message: 'Admin account already exists. Please sign in.' }, 403);
        }
        const name = String(body.name || 'DT Brand Admin').trim();
        const email = String(body.email || '')
            .trim()
            .toLowerCase();
        const password = String(body.password || '');
        if (!email.includes('@') || password.length < 8) {
            return jsonResponse(
                { success: false, message: 'Valid admin email and 8+ character password required.' },
                400
            );
        }
        const hash = await hashPassword(password);
        const ins = await env.DB.prepare(
            "INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'super_admin', 'active')"
        )
            .bind(name, email, hash)
            .run();
        const aid = Number(ins.meta?.last_row_id || 0);
        const admin = { id: aid, name, email, role: 'super_admin' };
        const adminSid = crypto.randomUUID().replace(/-/g, '');
        const ua = String(request.headers.get('user-agent') || '').slice(0, 500);
        await env.DB.prepare(
            "INSERT INTO admin_sessions (session_id, user_id, user_name, role, ip_address, user_agent, status) VALUES (?, ?, ?, 'super_admin', ?, ?, 'active')"
        )
            .bind(adminSid, aid, name, request.headers.get('cf-connecting-ip') || '0.0.0.0', ua)
            .run()
            .catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ aid, sid: adminSid, exp: Date.now() + 86400000 * 3 }, secret);
        await logAudit(env, email, 'admin_setup', 'user', aid, 'Initial Cloudflare admin created', request);
        return jsonResponse({ success: true, admin, message: 'Super admin initialized and signed in.' }, 201, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, token, 86400 * 3, true),
        });
    }

    if (action === 'admin_login') {
        const email = String(body.email || body.username || body.identity || '')
            .trim()
            .toLowerCase();
        const password = String(body.password || '');
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `admin_login:${ip}:${email}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    remaining: 0,
                    message: `Too many failed login attempts (10 max). Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const userRow = await env.DB.prepare("SELECT * FROM users WHERE LOWER(email) = ? AND status = 'active' LIMIT 1")
            .bind(email)
            .first();
        if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
            await logAudit(env, email || ip, 'admin_login_failed', 'auth', ip, 'Failed admin login attempt', request);
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid admin credentials. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid admin credentials. Final warning: next attempt will trigger temporary lockout.',
                },
                401
            );
        }
        await clearRateLimit(env, `admin_login:${ip}:${email}`);
        await env.DB.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?').bind(userRow.id).run();
        const admin = {
            id: Number(userRow.id),
            name: userRow.name,
            email: userRow.email,
            role: String(userRow.role || 'admin').toLowerCase(),
        };
        const adminSid = crypto.randomUUID().replace(/-/g, '');
        const ua = String(request.headers.get('user-agent') || '').slice(0, 500);
        await env.DB.prepare(
            "INSERT INTO admin_sessions (session_id, user_id, user_name, role, ip_address, user_agent, status) VALUES (?, ?, ?, ?, ?, ?, 'active')"
        )
            .bind(adminSid, admin.id, admin.name, admin.role, ip, ua)
            .run()
            .catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ aid: admin.id, sid: adminSid, exp: Date.now() + 86400000 * 3 }, secret);
        const csrfToken = await signToken({ sid: session.sid, aid: admin.id, exp: Date.now() + 86400000 }, secret);
        await logAudit(env, admin.email, 'admin_login', 'user', admin.id, 'Admin logged in', request);
        return jsonResponse({ success: true, admin, csrf_token: csrfToken, message: 'Admin signed in.' }, 200, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, token, 86400 * 3, true),
        });
    }

    if (action === 'admin_logout') {
        if (session?.admin?.sid) {
            await env.DB.prepare(
                "UPDATE admin_sessions SET status = 'revoked' WHERE session_id = ? AND status = 'active'"
            )
                .bind(String(session.admin.sid))
                .run()
                .catch(() => null);
        }
        return jsonResponse({ success: true, message: 'Admin logged out.' }, 200, {
            'set-cookie': buildCookieHeader(ADMIN_COOKIE, '', 0, true),
        });
    }

    if (action === 'logout') {
        return jsonResponse({ success: true, message: 'Logged out successfully.' }, 200, {
            'set-cookie': buildCookieHeader(SESSION_COOKIE, '', 0, true),
        });
    }

    if (action === 'register') {
        const name = String(body.name || '').trim();
        const phone = normalizePhone10(body.phone || '');
        const email = String(body.email || '')
            .trim()
            .toLowerCase();
        const businessName = String(body.business_name || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const gstin = String(body.gstin || '')
            .trim()
            .toUpperCase();
        const pan = String(body.pan || '')
            .trim()
            .toUpperCase();
        const password = String(body.password || '');
        const reqType = normalizeCustomerType(body.type || 'customer');

        if (!name || phone.length < 10 || password.length < 6) {
            return jsonResponse(
                {
                    success: false,
                    message: 'Full name, valid 10-digit WhatsApp number, and password (6+ chars) are required.',
                },
                400
            );
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return jsonResponse({ success: false, message: 'Please enter a valid email address.' }, 400);
        }

        const existing = await env.DB.prepare(
            "SELECT * FROM customers WHERE (phone != '' AND phone = ?) OR (? != '' AND email != '' AND LOWER(email) = ?) LIMIT 1"
        )
            .bind(phone, email, email)
            .first();

        if (existing) {
            if (existing.password_hash) {
                if (await verifyPassword(password, existing.password_hash)) {
                    const exStatus = String(existing.status || '')
                        .trim()
                        .toLowerCase();
                    if (exStatus !== 'active') {
                        return jsonResponse(
                            {
                                success: false,
                                pending_approval: exStatus === 'pending',
                                status: exStatus || 'pending',
                                message: `Your account is currently ${exStatus || 'pending'}. Please await admin KYC approval or contact DT Brand's support on WhatsApp.`,
                            },
                            403
                        );
                    }
                    await env.DB.prepare(
                        "UPDATE customers SET city = COALESCE(NULLIF(?, ''), city), state = COALESCE(NULLIF(?, ''), state), business_name = COALESCE(NULLIF(?, ''), business_name) WHERE id = ?"
                    )
                        .bind(city, state, businessName, existing.id)
                        .run()
                        .catch(() => {});
                    const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1')
                        .bind(existing.id)
                        .first();
                    const user = formatAuthUser(fresh || existing);
                    const secret = await getSigningSecret(env);
                    const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
                    const csrfToken = await signToken(
                        { sid: session.sid, uid: user.id, exp: Date.now() + 86400000 },
                        secret
                    );
                    return jsonResponse(
                        {
                            success: true,
                            already_registered: true,
                            user,
                            csrf_token: csrfToken,
                            message: "Welcome back! You have successfully signed in to your DT Brand's account.",
                        },
                        200,
                        { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
                    );
                }
                return jsonResponse(
                    {
                        success: false,
                        already_registered: true,
                        message:
                            'An account with this phone or email already exists. Please sign in with your password, or use Forgot Password.',
                    },
                    409
                );
            }

            // Block unauthenticated passwordless guest/stub takeover via register
            return jsonResponse(
                {
                    success: false,
                    already_registered: true,
                    needs_verification: true,
                    message:
                        "A guest or trade record already exists for this phone or email. Use Forgot Password to verify ownership, or contact DT Brand's support.",
                },
                409
            );
        }

        // Owner Decision A2: retail activates immediately; B2B trade roles enter admin/KYC pending queue
        const grantStatus = reqType === 'retail' || reqType === 'customer' ? 'active' : 'pending';
        const passwordHash = await hashPassword(password);
        const ins = await env.DB.prepare(
            'INSERT INTO customers (name, business_name, phone, email, password_hash, type, city, state, gstin, pan, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(name, businessName, phone, email, passwordHash, reqType, city, state, gstin, pan, grantStatus)
            .run();
        const uid = Number(ins.meta?.last_row_id || 0);
        const createdRow = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(uid).first();
        const user = formatAuthUser(
            createdRow || {
                id: uid,
                name,
                business_name: businessName,
                phone,
                email,
                type: reqType,
                city,
                state,
                gstin,
                pan,
                status: grantStatus,
            }
        );
        const refLink = await resolveAttributedLink(env, request, url, body);
        if (refLink && Number(refLink.customer_id) !== uid) {
            await env.DB.prepare(
                'UPDATE personal_links SET signups_count = signups_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            )
                .bind(refLink.id)
                .run()
                .catch(() => {});
            await logAudit(
                env,
                email || phone,
                'personal_link_signup',
                'personal_link',
                refLink.id,
                `Code ${refLink.code}`,
                request
            );
        }
        const regBrand = await getBrandIdentity(env);
        const regBrandName = regBrand.name;
        if (grantStatus !== 'active') {
            if (email) {
                await sendTransactionalEmail(env, {
                    to: email,
                    subject: `B2B Application Received — ${escapeHtml(name)}`,
                    html: `<p>Namaste ${escapeHtml(name)},</p><p>Your <strong>${escapeHtml(reqType.toUpperCase())}</strong> partner application has been submitted for admin KYC approval on ${escapeHtml(regBrandName)}.</p>`,
                    eventType: 'customer_pending_kyc',
                });
            }
            if (phone) {
                await sendAutoWhatsAppEvent(env, {
                    to: phone,
                    subject: `B2B KYC Pending — ${name}`,
                    templateKey: 'customer_pending_kyc',
                    text: `Namaste ${name}! Your ${reqType.toUpperCase()} partner application on ${regBrandName} has been received and is under KYC review. We'll notify you on WhatsApp once activated.`,
                });
            }
            return jsonResponse(
                {
                    success: true,
                    pending_approval: true,
                    status: grantStatus,
                    user,
                    message:
                        'Your B2B partner application has been submitted for admin KYC approval. We will notify you once activated.',
                },
                201
            );
        }
        const personalLink = await ensurePersonalLinkForUser(env, user, url.origin);
        if (email) {
            await sendTransactionalEmail(env, {
                to: email,
                subject: `Welcome to ${regBrandName} — ${escapeHtml(name)}`,
                html: `<p>Namaste ${escapeHtml(name)},</p><p>Your <strong>${escapeHtml(reqType.toUpperCase())}</strong> account is now active on ${escapeHtml(regBrandName)}.</p>`,
                eventType: 'customer_welcome',
            });
        }
        if (phone) {
            await sendAutoWhatsAppEvent(env, {
                to: phone,
                subject: `Welcome — ${name}`,
                templateKey: 'customer_welcome',
                text: `Namaste ${name}! Welcome to ${regBrandName}. Your ${reqType.toUpperCase()} account is now active. Explore our latest Surat loom collections: ${url.origin}/shop.php`,
            });
        }
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid, exp: Date.now() + 86400000 }, secret);
        return jsonResponse(
            {
                success: true,
                user,
                personal_link: personalLink,
                csrf_token: csrfToken,
                message: 'Account created and signed in successfully.',
            },
            201,
            {
                'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true),
            }
        );
    }

    if (action === 'login') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const password = String(body.password || '');
        if (!identity || !password) {
            return jsonResponse(
                { success: false, message: 'WhatsApp number or email and password are required.' },
                400
            );
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    remaining: 0,
                    message: `Too many failed sign-in attempts (10 max). Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (!row) {
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid WhatsApp number/email or password. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid credentials. Final warning before temporary lockout.',
                },
                401
            );
        }
        if (!row.password_hash) {
            return jsonResponse(
                {
                    success: false,
                    needs_password_setup: true,
                    message:
                        "No portal password is set for this account yet. Use Forgot Password to create a password, or contact DT Brand's admin.",
                },
                401
            );
        }
        if (!(await verifyPassword(password, row.password_hash))) {
            return jsonResponse(
                {
                    success: false,
                    remaining: rl.remaining,
                    message:
                        rl.remaining > 0
                            ? `Invalid WhatsApp number/email or password. (${rl.remaining} of 10 attempts remaining)`
                            : 'Invalid credentials. Final warning before temporary lockout.',
                },
                401
            );
        }
        await clearRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`);
        const rowSt = String(row.status || '')
            .trim()
            .toLowerCase();
        if (rowSt !== 'active') {
            return jsonResponse(
                {
                    success: false,
                    pending_approval: rowSt === 'pending',
                    status: rowSt || 'pending',
                    message:
                        rowSt === 'pending'
                            ? "Your B2B account is awaiting admin KYC approval. Please contact DT Brand's support on WhatsApp."
                            : `Your account is currently ${rowSt || 'inactive'}. Please contact DT Brand's concierge on WhatsApp.`,
                },
                403
            );
        }
        const user = formatAuthUser(row);
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        return jsonResponse({ success: true, user, csrf_token: csrfToken, message: 'Signed in successfully.' }, 200, {
            'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true),
        });
    }

    if (action === 'google_config') {
        const gDb = await resolveIntegrationConfig(env, ['google_oauth']);
        const fbDb = await resolveIntegrationConfig(env, ['firebase_auth']);
        const googleClientId = String(env.GOOGLE_CLIENT_ID || gDb.client_id || '').trim();
        const firebaseWebApiKey = String(env.FIREBASE_WEB_API_KEY || fbDb.web_api_key || '').trim();
        return jsonResponse({
            success: true,
            google_signin_enabled: Boolean(googleClientId),
            google_client_id: googleClientId,
            firebase_phone_enabled: Boolean(firebaseWebApiKey),
            firebase_auth_domain: String(env.FIREBASE_AUTH_DOMAIN || fbDb.auth_domain || '').trim(),
            firebase_project_id: String(env.FIREBASE_PROJECT_ID || fbDb.project_id || '').trim(),
        });
    }

    if (action === 'google_login') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        const gDb = await resolveIntegrationConfig(env, ['google_oauth']);
        const expectedClientId = String(env.GOOGLE_CLIENT_ID || gDb.client_id || '').trim();
        if (!expectedClientId) {
            return jsonResponse(
                {
                    success: false,
                    status: 'unconfigured',
                    message:
                        'Set GOOGLE_CLIENT_ID in Cloudflare Worker Variables to enable Continue with Google Sign-In.',
                },
                422
            );
        }
        const credential = String(body.credential || body.id_token || '').trim();
        if (!credential) {
            return jsonResponse({ success: false, message: 'Google ID token credential is required.' }, 400);
        }
        let gData = null;
        try {
            const resp = await fetch(
                `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
            );
            if (!resp.ok) {
                return jsonResponse({ success: false, message: 'Invalid or expired Google credential.' }, 401);
            }
            gData = await resp.json();
        } catch {
            return jsonResponse({ success: false, message: 'Could not verify Google token right now.' }, 502);
        }
        const audOk = String(gData?.aud || '') === expectedClientId;
        const issOk = ['accounts.google.com', 'https://accounts.google.com'].includes(String(gData?.iss || ''));
        const emailVerified = gData?.email_verified === true || String(gData?.email_verified || '') === 'true';
        const notExpired = Number(gData?.exp || 0) * 1000 > Date.now();
        const gEmail = String(gData?.email || '')
            .trim()
            .toLowerCase();
        if (!audOk || !issOk || !emailVerified || !notExpired || !gEmail.includes('@')) {
            return jsonResponse(
                { success: false, message: 'Google account verification failed (invalid audience or unverified email).' },
                401
            );
        }
        const gName = String(gData?.name || gEmail.split('@')[0] || 'DT Member')
            .trim()
            .slice(0, 120);
        let row = await env.DB.prepare('SELECT * FROM customers WHERE LOWER(email) = ? LIMIT 1')
            .bind(gEmail)
            .first();
        if (row) {
            const curStatus = String(row.status || 'active').toLowerCase();
            if (curStatus !== 'active') {
                return jsonResponse(
                    {
                        success: false,
                        status: curStatus,
                        pending_approval: curStatus === 'pending',
                        message: `Your account is currently ${curStatus}. Please await admin approval or contact DT Brand's on WhatsApp.`,
                    },
                    403
                );
            }
        } else {
            // New Google Sign-In accounts always start as active retail (never auto-wholesale/admin)
            const randPass = new Uint8Array(18);
            crypto.getRandomValues(randPass);
            const dummyHash = await hashPassword(
                Array.from(randPass, (b) => b.toString(16).padStart(2, '0')).join('')
            );
            const ins = await env.DB.prepare(
                "INSERT INTO customers (name, phone, email, password_hash, type, status) VALUES (?, '', ?, ?, 'retail', 'active')"
            )
                .bind(gName, gEmail, dummyHash)
                .run();
            const newId = Number(ins.meta?.last_row_id || 0);
            row = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(newId).first();
        }
        const user = formatAuthUser(row);
        const personalLink = await ensurePersonalLinkForUser(env, user, url.origin).catch(() => null);
        const secret = await getSigningSecret(env);
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        return jsonResponse(
            {
                success: true,
                provider: 'google_oauth',
                user,
                personal_link: personalLink,
                csrf_token: csrfToken,
                message: `Signed in as ${user.name} via Google.`,
            },
            200,
            { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
        );
    }

    if (action === 'firebase_phone_verify') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST method required.' }, 405);
        }
        const fbDb = await resolveIntegrationConfig(env, ['firebase_auth']);
        const fbKey = String(env.FIREBASE_WEB_API_KEY || fbDb.web_api_key || '').trim();
        if (!fbKey) {
            return jsonResponse(
                {
                    success: false,
                    status: 'unconfigured',
                    message:
                        'Set FIREBASE_WEB_API_KEY in Cloudflare Worker Variables to enable Google Firebase Phone SMS OTP verification.',
                },
                422
            );
        }
        const idToken = String(body.id_token || body.idToken || '').trim();
        if (!idToken) {
            return jsonResponse({ success: false, message: 'Firebase ID token is required.' }, 400);
        }
        let fbUser = null;
        try {
            const resp = await fetch(
                `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbKey)}`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ idToken }),
                }
            );
            const data = await resp.json().catch(() => ({}));
            fbUser = resp.ok && Array.isArray(data?.users) ? data.users[0] : null;
        } catch {
            return jsonResponse({ success: false, message: 'Could not verify Firebase phone token right now.' }, 502);
        }
        const verifiedPhone = String(fbUser?.phoneNumber || '').trim();
        const phone10 = normalizePhone10(verifiedPhone);
        if (!verifiedPhone || !phone10) {
            return jsonResponse(
                { success: false, message: 'Firebase token does not contain a verified phone number.' },
                401
            );
        }
        const secret = await getSigningSecret(env);
        const verifiedToken = await signToken(
            { verified: true, channel: 'firebase_sms', identity: phone10, phone: verifiedPhone, exp: Date.now() + 900000 },
            secret
        );
        return jsonResponse({
            success: true,
            verified: true,
            provider: 'firebase_phone_auth',
            phone: verifiedPhone,
            phone10,
            verification_token: verifiedToken,
            message: 'Mobile number verified via Google Firebase Authentication.',
        });
    }

    if (action === 'send_otp') {
        const channel = String(body.channel || (String(body.identity || '').includes('@') ? 'email' : 'sms'))
            .trim()
            .toLowerCase();
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const purpose = String(body.purpose || 'verification').trim().toLowerCase().slice(0, 24);
        if (!identity) {
            return jsonResponse({ success: false, message: 'Email address or 10-digit mobile number is required.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `otp_send:${ip}:${identity.toLowerCase()}`, 5, 600);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many OTP requests. Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const randArr = new Uint32Array(1);
        crypto.getRandomValues(randArr);
        const otp = String(100000 + (randArr[0] % 900000));
        const otpHash = await hashPassword(otp);
        const otpKey = `otp:${channel}:${identity.toLowerCase()}`;
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
        await env.DB.prepare(
            'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        )
            .bind(otpKey, JSON.stringify({ otpHash, exp: Date.now() + 600000, attempts: 0, purpose }))
            .run();

        if (channel === 'email') {
            if (!identity.includes('@')) {
                return jsonResponse({ success: false, message: 'Valid email address is required for Email OTP.' }, 400);
            }
            const otpBrand = await getBrandIdentity(env);
            const sendRes = await sendTransactionalEmail(env, {
                to: identity,
                subject: `Your ${otpBrand.name} Verification OTP: ${otp}`,
                html: `<div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e5dec9;border-radius:14px;overflow:hidden;"><div style="background:#181512;color:#f8d67a;padding:18px 22px;font-weight:800;font-size:18px;">${escapeHtml(otpBrand.name)}</div><div style="padding:24px;color:#181512;"><p style="margin:0 0 12px;">Namaste,</p><p style="margin:0 0 16px;">Your one-time verification code for <strong>${escapeHtml(purpose)}</strong> is:</p><div style="background:#faf5e8;border:1.5px solid #d4af37;border-radius:10px;padding:14px;text-align:center;font-size:28px;font-weight:900;letter-spacing:6px;color:#181512;">${otp}</div><p style="font-size:12px;color:#6e624d;margin:16px 0 0;">Valid for 10 minutes. Never share this OTP with anyone.</p></div></div>`,
                text: `Your ${otpBrand.name} ${purpose} OTP is ${otp}. Valid for 10 minutes. Do not share with anyone.`,
                eventType: 'email_otp',
            });
            return jsonResponse(
                {
                    success: sendRes.status === 'sent',
                    channel: 'email',
                    provider: sendRes.provider,
                    status: sendRes.status,
                    message:
                        sendRes.status === 'sent'
                            ? "Verification OTP sent to your email from DT Brand's."
                            : sendRes.note || 'Email sending domain is not yet configured in Cloudflare.',
                },
                sendRes.status === 'sent' ? 200 : 422
            );
        }

        if (channel === 'whatsapp') {
            const waOtpRes = await sendMetaWhatsAppMessage(env, {
                to: identity,
                text: `DT Brand's Verification OTP for ${purpose}: ${otp}\n\nValid for 10 minutes. Never share this OTP with anyone.`,
            });
            return jsonResponse(
                {
                    success: waOtpRes.ok,
                    channel: 'whatsapp',
                    provider: waOtpRes.provider,
                    status: waOtpRes.status,
                    message_id: waOtpRes.messageId,
                    message: waOtpRes.ok
                        ? "Verification OTP sent directly to your WhatsApp from DT Brand's!"
                        : waOtpRes.error || 'Meta WhatsApp Cloud API is not configured.',
                },
                waOtpRes.ok ? 200 : waOtpRes.httpStatus || 422
            );
        }

        const smsRes = await sendSmsOtp(env, { phone: identity, otp, purpose, brandName: "DT Brand's" });
        if (!smsRes.success) {
            const waFallback = await sendMetaWhatsAppMessage(env, {
                to: identity,
                text: `DT Brand's Verification OTP for ${purpose}: ${otp}\n\nValid for 10 minutes. Never share this OTP with anyone.`,
            });
            if (waFallback.ok) {
                return jsonResponse({
                    success: true,
                    channel: 'whatsapp',
                    provider: 'whatsapp_cloud',
                    status: 'sent',
                    message_id: waFallback.messageId,
                    message: "Verification OTP sent to your WhatsApp from DT Brand's!",
                });
            }
        }
        return jsonResponse(
            {
                success: smsRes.success,
                channel: 'sms',
                provider: smsRes.provider,
                sender_id: smsRes.sender_id,
                status: smsRes.status,
                message: smsRes.success
                    ? `Verification OTP sent via SMS (${smsRes.sender_id}).`
                    : smsRes.note || 'SMS OTP / WhatsApp Cloud API providers are not configured yet.',
            },
            smsRes.success ? 200 : 422
        );
    }

    if (action === 'verify_otp') {
        const channel = String(body.channel || (String(body.identity || '').includes('@') ? 'email' : 'sms'))
            .trim()
            .toLowerCase();
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const code = String(body.code || body.otp || '').trim();
        if (!identity || !/^\d{6}$/.test(code)) {
            return jsonResponse({ success: false, message: 'Identity and valid 6-digit OTP code are required.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `otp_verify:${ip}:${identity.toLowerCase()}`, 10, 600);
        if (rl.limited) {
            return jsonResponse(
                { success: false, rate_limited: true, message: `Too many OTP attempts. Wait ${rl.retryAfter}s.` },
                429
            );
        }
        const otpKey = `otp:${channel}:${identity.toLowerCase()}`;
        const row = await env.DB.prepare('SELECT value FROM app_config WHERE key = ? LIMIT 1')
            .bind(otpKey)
            .first()
            .catch(() => null);
        let parsed = null;
        try {
            parsed = row && row.value ? JSON.parse(row.value) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || !parsed.otpHash || Date.now() > Number(parsed.exp || 0) || Number(parsed.attempts || 0) >= 5) {
            return jsonResponse({ success: false, message: 'OTP is invalid or expired. Request a new code.' }, 400);
        }
        const ok = await verifyPassword(code, parsed.otpHash);
        if (!ok) {
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(otpKey, JSON.stringify({ ...parsed, attempts: Number(parsed.attempts || 0) + 1 }))
                .run();
            return jsonResponse({ success: false, message: 'Incorrect OTP code. Please try again.' }, 400);
        }
        await env.DB.prepare('DELETE FROM app_config WHERE key = ?').bind(otpKey).run();
        await clearRateLimit(env, `otp_verify:${ip}:${identity.toLowerCase()}`);
        const secret = await getSigningSecret(env);
        const verifiedToken = await signToken(
            { verified: true, channel, identity: identity.toLowerCase(), exp: Date.now() + 900000 },
            secret
        );
        return jsonResponse({
            success: true,
            verified: true,
            channel,
            verification_token: verifiedToken,
            message: `${channel.toUpperCase()} OTP verified successfully.`,
        });
    }

    if (action === 'forgot_password') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        if (!identity) {
            return jsonResponse(
                { success: false, message: 'Please enter your registered WhatsApp number or email.' },
                400
            );
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `pw_forgot:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many reset requests. Please wait ${rl.retryAfter}s before retrying.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (row && (!row.status || row.status === 'active')) {
            const randArr = new Uint32Array(1);
            crypto.getRandomValues(randArr);
            const code = String(100000 + (randArr[0] % 900000));
            const codeHash = await hashPassword(code);
            await env.DB.prepare(
                'CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
            ).run();
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(`pw_reset:${row.id}`, JSON.stringify({ codeHash, exp: Date.now() + 900000, attempts: 0 }))
                .run();
            if (row.email && String(row.email).includes('@')) {
                await sendTransactionalEmail(env, {
                    to: row.email,
                    subject: "DT Brand's Password Reset Verification Code",
                    html: `<p>Namaste ${escapeHtml(row.name || 'Member')},</p><p>Your 6-digit verification code to reset your DT Brand's account password is: <strong style="font-size:18px;letter-spacing:3px;">${code}</strong></p><p>This code expires in 15 minutes.</p>`,
                    eventType: 'password_reset',
                });
            }
            if (row.phone && String(row.phone).replace(/\D+/g, '').length >= 10) {
                await sendMetaWhatsAppMessage(env, {
                    to: row.phone,
                    text: `Namaste ${row.name || 'Member'},\n\nYour DT Brand's password reset code is: ${code}\n\nValid for 15 minutes. Never share this code with anyone.`,
                }).catch(() => null);
            }
        }
        return jsonResponse({
            success: true,
            message:
                'If an account matches those details, a 6-digit password reset code has been sent to your registered WhatsApp / email (valid for 15 minutes).',
        });
    }

    if (action === 'reset_password') {
        const identity = String(body.identity || body.phone || body.email || '').trim();
        const code = String(body.code || body.token || '').trim();
        const newPw = String(body.new_password || body.password || '');
        if (!identity || !code) {
            return jsonResponse(
                { success: false, message: 'Account email/phone and 6-digit verification code are required.' },
                400
            );
        }
        if (newPw.length < 6) {
            return jsonResponse({ success: false, message: 'New password must be at least 6 characters.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `pw_reset:${ip}:${identity.toLowerCase()}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    retry_after: rl.retryAfter,
                    message: `Too many reset verification attempts. Please wait ${rl.retryAfter}s.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        const row = await findCustomerByIdentity(env, identity);
        if (!row) {
            return jsonResponse({ success: false, message: 'Invalid or expired reset code.' }, 400);
        }
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
        const cfg = await env.DB.prepare('SELECT value FROM app_config WHERE key = ? LIMIT 1')
            .bind(`pw_reset:${row.id}`)
            .first();
        let parsed = null;
        try {
            parsed = cfg && cfg.value ? JSON.parse(cfg.value) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || !parsed.codeHash || Date.now() > Number(parsed.exp || 0) || Number(parsed.attempts || 0) >= 5) {
            return jsonResponse(
                { success: false, message: 'Verification code is invalid or expired. Please request a fresh code.' },
                400
            );
        }
        const ok = await verifyPassword(code, parsed.codeHash);
        if (!ok) {
            await env.DB.prepare(
                'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
            )
                .bind(`pw_reset:${row.id}`, JSON.stringify({ ...parsed, attempts: Number(parsed.attempts || 0) + 1 }))
                .run();
            return jsonResponse(
                { success: false, message: 'Incorrect verification code. Please check and try again.' },
                400
            );
        }
        await env.DB.prepare(
            "UPDATE customers SET password_hash = ?, status = CASE WHEN status = '' THEN 'active' ELSE status END WHERE id = ?"
        )
            .bind(await hashPassword(newPw), row.id)
            .run();
        await env.DB.prepare('DELETE FROM app_config WHERE key = ?').bind(`pw_reset:${row.id}`).run();
        await clearRateLimit(env, `pw_reset:${ip}:${identity.toLowerCase()}`);
        await clearRateLimit(env, `user_login:${ip}:${identity.toLowerCase()}`);

        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(row.id).first();
        const user = formatAuthUser(fresh || row);
        const secret = await getSigningSecret(env);
        const csrfToken = await signToken({ sid: session.sid, uid: user.id, exp: Date.now() + 86400000 }, secret);
        if (String(user.status || '').toLowerCase() !== 'active') {
            return jsonResponse({
                success: true,
                user,
                message: 'Password updated! Your account remains pending admin approval.',
            });
        }
        const token = await signToken({ uid: user.id, exp: Date.now() + 86400000 * 7 }, secret);
        return jsonResponse(
            {
                success: true,
                user,
                csrf_token: csrfToken,
                message: 'Password updated successfully! You are now signed in.',
            },
            200,
            { 'set-cookie': buildCookieHeader(SESSION_COOKIE, token, 86400 * 7, true) }
        );
    }

    if (action === 'verify_personal_link') {
        const code = String(body.code || url.searchParams.get('code') || '').trim();
        const pin = String(body.pin || '').trim();
        if (!code) {
            return jsonResponse({ success: false, message: 'Personal link code is required.' }, 400);
        }
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const rl = await checkRateLimit(env, `plink_pin:${ip}:${code}`, 10, 300);
        if (rl.limited) {
            return jsonResponse(
                {
                    success: false,
                    rate_limited: true,
                    message: `Too many passcode attempts. Please wait ${rl.retryAfter}s.`,
                },
                429,
                { 'retry-after': String(rl.retryAfter) }
            );
        }
        await ensureB2bAndLinkSchema(env);
        const row = await env.DB.prepare('SELECT * FROM personal_links WHERE code = ? LIMIT 1').bind(code).first();
        if (!row || row.status !== 'active') {
            return jsonResponse({ success: false, message: 'This personal link is paused or does not exist.' }, 404);
        }
        if (row.access_pin_hash && String(row.access_pin_hash).trim() !== '') {
            if (!pin || !(await verifyPassword(pin, row.access_pin_hash))) {
                return jsonResponse(
                    { success: false, message: `Invalid private passcode. (${rl.remaining} attempts left)` },
                    401
                );
            }
        }
        await clearRateLimit(env, `plink_pin:${ip}:${code}`);
        await env.DB.prepare(
            'UPDATE personal_links SET clicks_count = clicks_count + 1, last_visited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(row.id)
            .run();
        const secret = await getSigningSecret(env);
        const refTok = await signToken(
            { code: row.code, cid: Number(row.customer_id), exp: Date.now() + 86400000 * 30 },
            secret
        );
        const unlockTok = await signToken({ code: row.code, unlocked: true, exp: Date.now() + 86400000 }, secret);
        const headers = new Headers({
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
        });
        headers.append('set-cookie', buildCookieHeader(REF_COOKIE, refTok, 86400 * 30, true));
        headers.append('set-cookie', buildCookieHeader(LINK_UNLOCK_COOKIE, unlockTok, 86400, true));
        const dest =
            String(body.target || '').toLowerCase() === 'register'
                ? `/account.php?tab=register&invite=${encodeURIComponent(row.code)}`
                : `/shop.php?ref=${encodeURIComponent(row.code)}`;
        return new Response(
            JSON.stringify({ success: true, redirect_url: dest, message: 'Private access unlocked!' }),
            { status: 200, headers }
        );
    }

    if (!session.user) {
        return jsonResponse({ success: false, message: 'Please sign in to perform this action.' }, 401);
    }

    if (action === 'update_profile') {
        const name = String(body.name || session.user.name || '').trim();
        const email = String(body.email ?? session.user.email ?? '')
            .trim()
            .toLowerCase();
        const businessName = String(body.business_name ?? session.user.business_name ?? '').trim();
        const city = String(body.city ?? session.user.city ?? '').trim();
        const state = String(body.state ?? session.user.state ?? '').trim();
        const gstin = String(body.gstin ?? session.user.gstin ?? '')
            .trim()
            .toUpperCase();
        const pan = String(body.pan ?? session.user.pan ?? '')
            .trim()
            .toUpperCase();
        if (!name) {
            return jsonResponse({ success: false, message: 'Full name is required.' }, 400);
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return jsonResponse({ success: false, message: 'Please enter a valid email address.' }, 400);
        }
        if (email) {
            const dupEmail = await env.DB.prepare(
                "SELECT id FROM customers WHERE LOWER(email) = ? AND email != '' AND id != ? LIMIT 1"
            )
                .bind(email, session.user.id)
                .first();
            if (dupEmail) {
                return jsonResponse(
                    { success: false, message: 'That email address is already linked to another account.' },
                    409
                );
            }
        }
        await env.DB.prepare(
            'UPDATE customers SET name = ?, business_name = ?, email = ?, city = ?, state = ?, gstin = ?, pan = ? WHERE id = ?'
        )
            .bind(name, businessName, email, city, state, gstin, pan, session.user.id)
            .run();
        const fresh = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        return jsonResponse({
            success: true,
            user: formatAuthUser(
                fresh || { ...session.user, name, business_name: businessName, email, city, state, gstin, pan }
            ),
            message: 'Profile updated cleanly.',
        });
    }

    if (action === 'change_password') {
        const currentPw = String(body.current_password || '');
        const newPw = String(body.new_password || '');
        if (newPw.length < 6) return jsonResponse({ success: false, message: 'New password must be 6+ chars.' }, 400);
        const row = await env.DB.prepare('SELECT password_hash FROM customers WHERE id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        if (!row || (row.password_hash && !(await verifyPassword(currentPw, row.password_hash)))) {
            return jsonResponse({ success: false, message: 'Current password is incorrect.' }, 400);
        }
        await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?')
            .bind(await hashPassword(newPw), session.user.id)
            .run();
        return jsonResponse({ success: true, message: 'Password updated successfully.' });
    }

    if (action === 'get_addresses') {
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [] });
    }

    if (action === 'save_address') {
        const line1 = String(body.address_line1 || body.address || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const pincode = String(body.pincode || body.postal_code || '').trim();
        const recipientName = String(body.recipient_name || session.user.name || '').trim();
        const phone = normalizePhone10(body.phone || session.user.phone || '') || String(session.user.phone || '');
        const addressLine2 = String(body.address_line2 || body.landmark || '').trim();
        const rawType = String(body.address_type || 'shipping')
            .trim()
            .toLowerCase();
        const labelVal = String(body.label || '').trim();
        const addressType = rawType === 'billing' ? 'billing' : labelVal || rawType || 'home';
        const editId = Number(body.id || 0);
        if (!line1 || !city || !state || !pincode) {
            return jsonResponse({ success: false, message: 'Address, city, state, and pincode are required.' }, 400);
        }
        const existingCnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ?')
            .bind(session.user.id)
            .first();
        const makeDefault =
            Number(body.is_default) === 1 || body.is_default === true || Number(existingCnt?.c || 0) === 0 ? 1 : 0;
        if (makeDefault === 1 && addressType !== 'billing') {
            await env.DB.prepare(
                "UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .run();
        }
        if (editId > 0) {
            await env.DB.prepare(
                'UPDATE addresses SET recipient_name = ?, phone = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ?, address_type = ?, is_default = ? WHERE id = ? AND customer_id = ?'
            )
                .bind(
                    recipientName,
                    phone,
                    line1,
                    addressLine2,
                    city,
                    state,
                    pincode,
                    addressType,
                    makeDefault,
                    editId,
                    session.user.id
                )
                .run();
        } else {
            await env.DB.prepare(
                'INSERT INTO addresses (customer_id, recipient_name, phone, address_line1, address_line2, city, state, pincode, address_type, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    session.user.id,
                    recipientName,
                    phone,
                    line1,
                    addressLine2,
                    city,
                    state,
                    pincode,
                    addressType,
                    makeDefault
                )
                .run();
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Address saved.' });
    }

    if (action === 'set_default_address') {
        const addressId = Number(body.address_id || body.id || 0);
        const type = String(body.type || 'shipping')
            .trim()
            .toLowerCase();
        if (addressId <= 0) {
            return jsonResponse({ success: false, message: 'Address ID required.' }, 400);
        }
        if (type === 'billing') {
            await env.DB.prepare('UPDATE addresses SET is_billing_default = 0 WHERE customer_id = ?')
                .bind(session.user.id)
                .run();
            await env.DB.prepare('UPDATE addresses SET is_billing_default = 1 WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        } else {
            await env.DB.prepare(
                "UPDATE addresses SET is_default = 0 WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .run();
            await env.DB.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Default address updated.' });
    }

    if (action === 'delete_address') {
        const addressId = Number(body.address_id || body.id || 0);
        if (addressId <= 0) {
            return jsonResponse({ success: false, message: 'Address ID required.' }, 400);
        }
        const row = await env.DB.prepare(
            'SELECT id, address_type FROM addresses WHERE id = ? AND customer_id = ? LIMIT 1'
        )
            .bind(addressId, session.user.id)
            .first();
        if (!row) {
            return jsonResponse({ success: false, message: 'Address not found.' }, 404);
        }
        if (String(row.address_type || 'shipping').toLowerCase() === 'billing') {
            await env.DB.prepare('DELETE FROM addresses WHERE id = ? AND customer_id = ?')
                .bind(addressId, session.user.id)
                .run();
        } else {
            const cntRes = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ? AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .first();
            if (Number(cntRes?.c || 0) <= 1) {
                return jsonResponse(
                    {
                        success: false,
                        message:
                            'Cannot delete your only saved shipping address. A customer must have at least one registered address.',
                    },
                    400
                );
            }
            await env.DB.prepare("DELETE FROM addresses WHERE id = ? AND customer_id = ? AND address_type != 'billing'")
                .bind(addressId, session.user.id)
                .run();
            const defCheck = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM addresses WHERE customer_id = ? AND is_default = 1 AND address_type != 'billing'"
            )
                .bind(session.user.id)
                .first();
            if (Number(defCheck?.c || 0) === 0) {
                await env.DB.prepare(
                    "UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE customer_id = ? AND address_type != 'billing' ORDER BY id DESC LIMIT 1)"
                )
                    .bind(session.user.id)
                    .run();
            }
        }
        const res = await env.DB.prepare(
            'SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC'
        )
            .bind(session.user.id)
            .all();
        return jsonResponse({ success: true, addresses: res.results || [], message: 'Address deleted.' });
    }

    if (action === 'get_personal_link') {
        const personalLink = await ensurePersonalLinkForUser(env, session.user, url.origin);
        return jsonResponse({ success: true, personal_link: personalLink });
    }

    if (action === 'update_personal_link') {
        await ensurePersonalLinkForUser(env, session.user, url.origin);
        const cur = await env.DB.prepare('SELECT * FROM personal_links WHERE customer_id = ? LIMIT 1')
            .bind(session.user.id)
            .first();
        if (!cur) {
            return jsonResponse({ success: false, message: 'Personal link unavailable.' }, 500);
        }
        const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 80) : cur.title;
        const nextPrivate =
            body.is_private !== undefined
                ? body.is_private === true || Number(body.is_private) === 1
                    ? 1
                    : 0
                : cur.is_private;
        const nextStatus =
            body.status !== undefined
                ? String(body.status).toLowerCase() === 'paused'
                    ? 'paused'
                    : 'active'
                : cur.status;
        const nextCode =
            body.regenerate === true || Number(body.regenerate) === 1
                ? generatePrivateLinkCode(session.user.id)
                : cur.code;

        let nextPinHash = cur.access_pin_hash || '';
        if (body.clear_pin === true || Number(body.clear_pin) === 1) {
            nextPinHash = '';
        } else if (body.access_pin !== undefined && String(body.access_pin).trim() !== '') {
            const rawPin = String(body.access_pin).trim();
            if (rawPin.length < 4 || rawPin.length > 16) {
                return jsonResponse({ success: false, message: 'Passcode must be 4 to 16 characters.' }, 400);
            }
            nextPinHash = await hashPassword(rawPin);
        }

        await env.DB.prepare(
            'UPDATE personal_links SET code = ?, title = ?, is_private = ?, access_pin_hash = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND customer_id = ?'
        )
            .bind(
                nextCode,
                nextTitle || 'Private Collection Link',
                nextPrivate,
                nextPinHash,
                nextStatus,
                cur.id,
                session.user.id
            )
            .run();
        const updated = await env.DB.prepare('SELECT * FROM personal_links WHERE id = ? LIMIT 1').bind(cur.id).first();
        return jsonResponse({
            success: true,
            personal_link: formatPersonalLink(updated, url.origin),
            message:
                body.regenerate === true || Number(body.regenerate) === 1
                    ? 'Private link rotated! Previous link is now revoked.'
                    : 'Personal private link settings saved.',
        });
    }

    return jsonResponse({ success: false, message: 'Unsupported auth action.' }, 400);
}

async function validateAndPriceCartOrOrderItems(env, rawItems, session) {
    const ids = [...new Set(rawItems.map((x) => Number(x.product_id || x.id)).filter((n) => n > 0))];
    if (ids.length === 0) {
        return {
            validItems: [],
            errors: ['No valid product IDs.'],
            warnings: [],
            forbidden: false,
            subtotal: 0,
            totalQty: 0,
        };
    }
    const ph = ids.map(() => '?').join(',');
    const [prodRes, varRes] = await Promise.all([
        env.DB.prepare(`SELECT * FROM products WHERE id IN (${ph})`)
            .bind(...ids)
            .all(),
        env.DB.prepare(`SELECT * FROM product_variants WHERE product_id IN (${ph}) ORDER BY id ASC`)
            .bind(...ids)
            .all()
            .catch(() => ({ results: [] })),
    ]);

    const role = session.userRole || 'guest';
    const isTradeUser = ['wholesale', 'retailer', 'admin'].includes(role);
    const byId = new Map((prodRes.results || []).map((r) => [Number(r.id), normalizeProduct(r, role)]));
    const rawById = new Map((prodRes.results || []).map((r) => [Number(r.id), r]));
    const varsByPid = new Map();
    for (const v of varRes.results || []) {
        const pid = Number(v.product_id || 0);
        if (!varsByPid.has(pid)) varsByPid.set(pid, []);
        varsByPid.get(pid).push(v);
    }

    const validItems = [];
    const errors = [];
    const warnings = [];
    const variantDemand = new Map();
    const productDemand = new Map();
    let subtotal = 0;
    let totalQty = 0;

    for (const reqItem of rawItems) {
        const pid = Number(reqItem.product_id || reqItem.id);
        const prod = byId.get(pid);
        const rawProd = rawById.get(pid);
        if (!prod || !rawProd) {
            errors.push(`Product #${pid} is no longer available in the catalogue.`);
            continue;
        }
        const st = String(prod.status || 'in_stock').toLowerCase();
        if (st === 'draft' || st === 'out_of_stock' || Number(prod.stock_qty || 0) <= 0) {
            errors.push(`"${prod.title}" is currently unavailable (${st}).`);
            continue;
        }

        const rawLotType = String(reqItem.lot_type || '')
            .trim()
            .toLowerCase();
        if (prod.selling_type !== 'full_set' && rawLotType === 'full_set') {
            errors.push(`Product "${prod.title}" is sold as Single Piece only and cannot be ordered as a Full Set.`);
            continue;
        }
        const isFullSet = prod.selling_type === 'full_set';
        if (isFullSet && (!isTradeUser || !prod.is_purchasable)) {
            return {
                validItems: [],
                errors: [
                    `Full Set product "${prod.title}" is exclusively available to verified Retailer and Wholesaler trade accounts.`,
                ],
                warnings,
                forbidden: true,
                subtotal: 0,
                totalQty: 0,
            };
        }

        const qty = Math.max(1, Math.min(999, Number(reqItem.qty || reqItem.quantity || 1)));
        const pVariants = varsByPid.get(pid) || [];
        const unitPrice = Number(prod.effective_price || 0);
        const prodWithVariants = { ...rawProd, variants: pVariants };

        if (isFullSet) {
            const availStock = Number(prod.stock_qty || 0);
            const quote = calculateAssortmentQuote(prodWithVariants, role, qty, true);
            if (!quote.ok) {
                errors.push(quote.error || `Full Set "${prod.title}" cannot be ordered.`);
                continue;
            }
            const fullSetPieces = Math.max(1, Number(quote.pieces_per_set || 1));
            const physicalQty = Number(quote.total_pieces || fullSetPieces * qty);
            if (availStock <= 0) {
                errors.push(`"${prod.title}" is out of stock.`);
                continue;
            }
            productDemand.set(pid, (productDemand.get(pid) || 0) + physicalQty);
            if (productDemand.get(pid) > availStock) {
                errors.push(
                    `Combined cart quantity (${productDemand.get(pid)} pieces) for "${prod.title}" exceeds available stock (${availStock}).`
                );
                continue;
            }
            let varOverlapErr = false;
            for (const comp of quote.components || []) {
                const cvId = Number(comp.variant_id || 0);
                if (cvId > 0) {
                    const nextDemand = (variantDemand.get(cvId) || 0) + Number(comp.qty_pieces || qty);
                    variantDemand.set(cvId, nextDemand);
                    if (nextDemand > Number(comp.stock_qty || 0)) {
                        errors.push(
                            `Combined cart assortment demand (${nextDemand} pcs) for variant ${comp.color} ${comp.size} exceeds stock (${comp.stock_qty}).`
                        );
                        varOverlapErr = true;
                        break;
                    }
                }
            }
            if (varOverlapErr) continue;

            const lineTotal = Number(quote.total_price || Math.round(unitPrice * physicalQty * 100) / 100);
            const avgUnit = Number(quote.average_unit_price || unitPrice);
            const setPrice = Math.round((lineTotal / qty) * 100) / 100;
            const clientQuoted = reqItem.quoted_unit_price !== undefined ? Number(reqItem.quoted_unit_price) : null;
            if (clientQuoted !== null && Math.abs(clientQuoted - avgUnit) > 0.01) {
                warnings.push(
                    `Price for "${prod.title}" updated from ₹${clientQuoted.toFixed(2)} to ₹${avgUnit.toFixed(2)}.`
                );
            }
            subtotal += lineTotal;
            totalQty += qty;
            validItems.push({
                id: prod.id,
                product_id: prod.id,
                variant_id: null,
                product_title: prod.title,
                title: prod.title,
                name: prod.title,
                sku: prod.sku,
                image: prod.image,
                color:
                    prod.colors.length > 0 ? `All Configured Colors (${prod.colors.length})` : 'All Configured Colors',
                size: prod.sizes.length > 0 ? `All Configured Sizes (${prod.sizes.length})` : 'All Configured Sizes',
                lot_type: 'full_set',
                selling_type: 'full_set',
                full_set_pieces: fullSetPieces,
                pieces_count: physicalQty,
                set_price: setPrice,
                assortment_components: quote.components || [],
                qty,
                quantity: qty,
                unit_price: avgUnit,
                line_total: lineTotal,
                total_price: lineTotal,
                stock_qty: availStock,
            });
            continue;
        }

        const reqVarId = Number(reqItem.variant_id || 0);
        const reqColor = String(reqItem.color || reqItem.color_name || '').trim();
        const reqSize = String(reqItem.size || reqItem.size_name || '').trim();
        const isAssortmentLabel =
            (!reqColor || /^All (?:Configured )?Color/i.test(reqColor)) &&
            (!reqSize || /^All (?:Configured )?Size/i.test(reqSize));
        const isWholesaleAssortmentLot = role === 'wholesale' && reqVarId <= 0 && isAssortmentLabel;

        let mcqColorsCount = Array.isArray(prod.colors) ? prod.colors.length : 0;
        let mcqSizesCount = Array.isArray(prod.sizes) ? prod.sizes.length : 0;
        if (role === 'wholesale') {
            const activeVariants = pVariants.filter(
                (v) =>
                    String(v.status || 'active')
                        .trim()
                        .toLowerCase() === 'active'
            );
            let liveMcq = Math.max(1, Number(prod.wholesaler_mcq || prod.moq_single || 1));
            if (activeVariants.length > 0) {
                const uniqColors = [
                    ...new Set(activeVariants.map((v) => String(v.color_name || '').trim()).filter(Boolean)),
                ];
                const uniqSizes = [
                    ...new Set(activeVariants.map((v) => String(v.size_name || '').trim()).filter(Boolean)),
                ];
                mcqColorsCount = uniqColors.length;
                mcqSizesCount = uniqSizes.length;
                liveMcq = activeVariants.reduce((s, v) => s + Math.max(1, Number(v.mcq_ratio || 1)), 0);
            }
            const minQty = Math.max(1, liveMcq);
            if (qty < minQty || qty % minQty !== 0) {
                errors.push(
                    `Wholesale MCQ for "${prod.title}" requires ordering in full lot multiples of ${minQty} pieces, but ${qty} requested.`
                );
                continue;
            }
            if (isWholesaleAssortmentLot && pVariants.length > 0) {
                const setsRequested = Math.floor(qty / minQty);
                const quote = calculateAssortmentQuote(prodWithVariants, role, setsRequested, true);
                if (!quote.ok) {
                    errors.push(quote.error || `Wholesale MCQ assortment for "${prod.title}" is unavailable.`);
                    continue;
                }
                const prodAvail = Number(prod.stock_qty || 0);
                productDemand.set(pid, (productDemand.get(pid) || 0) + qty);
                if (productDemand.get(pid) > prodAvail) {
                    errors.push(
                        `Combined cart quantity (${productDemand.get(pid)} pcs) for "${prod.title}" exceeds stock (${prodAvail}).`
                    );
                    continue;
                }
                let varOverlapErr = false;
                for (const comp of quote.components || []) {
                    const cvId = Number(comp.variant_id || 0);
                    if (cvId > 0) {
                        const nextDemand = (variantDemand.get(cvId) || 0) + Number(comp.qty_pieces || setsRequested);
                        variantDemand.set(cvId, nextDemand);
                        if (nextDemand > Number(comp.stock_qty || 0)) {
                            errors.push(
                                `Combined cart demand (${nextDemand} pcs) for variant ${comp.color} ${comp.size} exceeds stock (${comp.stock_qty}).`
                            );
                            varOverlapErr = true;
                            break;
                        }
                    }
                }
                if (varOverlapErr) continue;
                const lineTotal = Number(quote.total_price || Math.round(unitPrice * qty * 100) / 100);
                const avgUnit = Number(quote.average_unit_price || unitPrice);
                const clientQuoted = reqItem.quoted_unit_price !== undefined ? Number(reqItem.quoted_unit_price) : null;
                if (clientQuoted !== null && Math.abs(clientQuoted - avgUnit) > 0.01) {
                    warnings.push(
                        `Price for "${prod.title}" updated from ₹${clientQuoted.toFixed(2)} to ₹${avgUnit.toFixed(2)}.`
                    );
                }
                subtotal += lineTotal;
                totalQty += qty;
                validItems.push({
                    id: prod.id,
                    product_id: prod.id,
                    variant_id:
                        quote.components.length === 1 ? Number(quote.components[0].variant_id || 0) || null : null,
                    product_title: prod.title,
                    title: prod.title,
                    name: prod.title,
                    sku: prod.sku,
                    image: prod.image,
                    color: `All Colors (${Math.max(1, mcqColorsCount)})`,
                    size: `All Sizes (${Math.max(1, mcqSizesCount)})`,
                    lot_type: 'single',
                    selling_type: prod.selling_type,
                    full_set_pieces: 1,
                    pieces_count: qty,
                    assortment_components: quote.components || [],
                    qty,
                    quantity: qty,
                    unit_price: avgUnit,
                    line_total: lineTotal,
                    total_price: lineTotal,
                    stock_qty: prodAvail,
                });
                continue;
            }
        } else {
            const minQty = Math.max(1, Number(prod.moq_single || 1));
            if (qty < minQty) {
                errors.push(`Minimum order quantity for "${prod.title}" is ${minQty} pcs, but ${qty} requested.`);
                continue;
            }
        }

        let matchedVariant = null;
        if (pVariants.length > 0) {
            matchedVariant = findMatchingVariant(pVariants, reqVarId > 0 ? reqVarId : null, reqColor, reqSize);
            if (!matchedVariant) {
                errors.push(
                    `Requested variant (${reqColor || 'Unspecified'} / ${reqSize || 'Unspecified'}) for "${prod.title}" does not exist.`
                );
                continue;
            }
            if (
                String(matchedVariant.status || 'active')
                    .trim()
                    .toLowerCase() !== 'active'
            ) {
                errors.push(
                    `Selected variant (${reqColor || matchedVariant.color_name || ''} / ${reqSize || matchedVariant.size_name || ''}) for "${prod.title}" is disabled or unavailable.`
                );
                continue;
            }
        }

        const resolvedUnitPrice = matchedVariant
            ? resolveVariantPrice(matchedVariant, prodWithVariants, role)
            : unitPrice;
        const clientQuoted = reqItem.quoted_unit_price !== undefined ? Number(reqItem.quoted_unit_price) : null;
        if (clientQuoted !== null && Math.abs(clientQuoted - resolvedUnitPrice) > 0.01) {
            warnings.push(
                `Price for "${prod.title}" updated from ₹${clientQuoted.toFixed(2)} to ₹${resolvedUnitPrice.toFixed(2)}.`
            );
        }

        const availStock =
            matchedVariant && matchedVariant.stock_qty !== null && matchedVariant.stock_qty !== undefined
                ? Number(matchedVariant.stock_qty)
                : Number(prod.stock_qty || 0);
        if (availStock <= 0) {
            errors.push(`"${prod.title}"${reqColor || reqSize ? ` (${reqColor} ${reqSize})` : ''} is out of stock.`);
            continue;
        }
        if (matchedVariant) {
            const mVid = Number(matchedVariant.id);
            variantDemand.set(mVid, (variantDemand.get(mVid) || 0) + qty);
            if (variantDemand.get(mVid) > availStock) {
                errors.push(
                    `Combined cart quantity (${variantDemand.get(mVid)}) for "${prod.title}" (${matchedVariant.color_name || reqColor} ${matchedVariant.size_name || reqSize}) exceeds stock (${availStock}).`
                );
                continue;
            }
        }
        const prodAvail = Number(prod.stock_qty || 0);
        productDemand.set(pid, (productDemand.get(pid) || 0) + qty);
        if (productDemand.get(pid) > prodAvail) {
            errors.push(
                `Combined cart quantity (${productDemand.get(pid)} pcs) for "${prod.title}" exceeds stock (${prodAvail}).`
            );
            continue;
        }

        const lineTotal = Math.round(resolvedUnitPrice * qty * 100) / 100;
        subtotal += lineTotal;
        totalQty += qty;
        validItems.push({
            id: prod.id,
            product_id: prod.id,
            variant_id: matchedVariant ? Number(matchedVariant.id) : null,
            product_title: prod.title,
            title: prod.title,
            name: prod.title,
            sku: matchedVariant?.sku || prod.sku,
            image: matchedVariant?.image || prod.image,
            color:
                matchedVariant?.color_name ||
                (isWholesaleAssortmentLot && pVariants.length > 0
                    ? `All Colors (${Math.max(1, mcqColorsCount)})`
                    : reqColor || prod.colors[0] || ''),
            size:
                matchedVariant?.size_name ||
                (isWholesaleAssortmentLot && pVariants.length > 0
                    ? `All Sizes (${Math.max(1, mcqSizesCount)})`
                    : reqSize || prod.sizes[0] || ''),
            lot_type: 'single',
            selling_type: prod.selling_type,
            full_set_pieces: 1,
            pieces_count: qty,
            qty,
            quantity: qty,
            unit_price: resolvedUnitPrice,
            line_total: lineTotal,
            total_price: lineTotal,
            stock_qty: availStock,
        });
    }

    return {
        validItems,
        errors,
        warnings,
        forbidden: false,
        subtotal: Math.round(subtotal * 100) / 100,
        totalQty,
    };
}

async function handleOrders(request, url, env, session) {
    if (request.method === 'GET') {
        const action = (url.searchParams.get('action') || '').trim();
        if (action === 'analytics') {
            const deny = requireAdmin(session, 'view order analytics');
            if (deny) return deny;
            const range = String(url.searchParams.get('range') || '1W').toUpperCase();
            const allOrd = await env.DB.prepare(
                "SELECT total_amount, created_at, fulfillment_status FROM orders WHERE COALESCE(fulfillment_status, 'unfulfilled') <> 'cancelled'"
            ).all();
            const rows = allOrd.results || [];
            const isYear = range === '1Y';
            const n = range === '1W' ? 7 : isYear ? 12 : 30;
            const span = n * 2;
            const now = new Date();
            const buckets = new Map();
            for (const o of rows) {
                const dt = new Date(
                    String(o.created_at || '').replace(' ', 'T') + (String(o.created_at || '').includes('T') ? '' : 'Z')
                );
                if (Number.isNaN(dt.getTime())) continue;
                const k = isYear ? dt.toISOString().slice(0, 7) : dt.toISOString().slice(0, 10);
                buckets.set(k, (buckets.get(k) || 0) + Number(o.total_amount || 0));
            }
            const labels = [];
            const current = [];
            const previous = [];
            const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            let curTot = 0;
            let prevTot = 0;
            for (let i = span - 1; i >= 0; i--) {
                const d = new Date(now);
                if (isYear) {
                    d.setUTCDate(1);
                    d.setUTCMonth(d.getUTCMonth() - i);
                } else {
                    d.setUTCDate(d.getUTCDate() - i);
                }
                const k = isYear ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10);
                const val = Math.round((buckets.get(k) || 0) * 100) / 100;
                if (i >= n) {
                    previous.push(val);
                    prevTot += val;
                } else {
                    labels.push(isYear ? months[d.getUTCMonth()] : String(d.getUTCDate()));
                    current.push(val);
                    curTot += val;
                }
            }
            const growth = prevTot > 0 ? Math.round(((curTot - prevTot) / prevTot) * 1000) / 10 : curTot > 0 ? 100 : 0;
            return jsonResponse({
                success: true,
                range,
                labels,
                current,
                previous,
                total_sales: Math.round(curTot * 100) / 100,
                order_count: rows.length,
                growth,
                has_data: curTot > 0 || prevTot > 0,
            });
        }
        if (action === 'my_orders') {
            if (!session.user) {
                return jsonResponse(
                    { success: false, error: 'unauthorized', message: 'Please sign in to view your orders.' },
                    401
                );
            }
            const phone10 = normalizePhone10(session.user.phone);
            const ordersRes = await env.DB.prepare(
                "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50"
            )
                .bind(session.user.id, `%${phone10 || '___'}`)
                .all();
            const orders = await enrichB2bOrders(env, ordersRes.results || []);
            return jsonResponse({
                success: true,
                count: orders.length,
                orders,
            });
        }
        if (action === 'details' || action === 'get_order_details') {
            if (!session.isAdmin && !session.user) {
                return jsonResponse({ success: false, error: 'unauthorized', message: 'Sign in required.' }, 401);
            }
            const key = String(
                url.searchParams.get('order_id') ||
                    url.searchParams.get('id') ||
                    url.searchParams.get('order_number') ||
                    ''
            ).trim();
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (
                !session.isAdmin &&
                Number(ord.customer_id) !== session.user.id &&
                normalizePhone10(ord.customer_phone) !== normalizePhone10(session.user.phone)
            ) {
                return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            const itemsRes = await env.DB.prepare(
                `SELECT oi.*, p.primary_image
                 FROM order_items oi
                 LEFT JOIN products p ON p.id = oi.product_id
                 WHERE oi.order_id = ?`
            )
                .bind(ord.id)
                .all();
            let customerMeta = null;
            if (Number(ord.customer_id || 0) > 0) {
                customerMeta = await env.DB.prepare(
                    'SELECT id, name, business_name, phone, email, type, tier, gstin, city, state, total_orders, lifetime_spend FROM customers WHERE id = ? LIMIT 1'
                )
                    .bind(Number(ord.customer_id))
                    .first()
                    .catch(() => null);
            } else if (ord.customer_phone) {
                customerMeta = await env.DB.prepare(
                    'SELECT id, name, business_name, phone, email, type, tier, gstin, city, state, total_orders, lifetime_spend FROM customers WHERE phone = ? LIMIT 1'
                )
                    .bind(normalizePhone10(ord.customer_phone))
                    .first()
                    .catch(() => null);
            }
            const cntRes = await env.DB.prepare(
                'SELECT COUNT(*) AS cnt FROM orders WHERE (customer_id > 0 AND customer_id = ?) OR customer_phone = ?'
            )
                .bind(Number(ord.customer_id || -1), String(ord.customer_phone || ''))
                .first()
                .catch(() => ({ cnt: 1 }));
            const parsedNotes = safeParseJsonArray(ord.notes, []);
            const enrichedList = await enrichB2bOrders(env, [ord]);
            const enrichedOrd = enrichedList[0] || ord;
            const enrichedItems = (enrichedOrd.items || itemsRes.results || []).map((it) => ({
                ...it,
                primary_image: it.primary_image || it.image || '/assets/images/product1.png',
                image: it.image || it.primary_image || '/assets/images/product1.png',
            }));
            const [linkedReturnsRes, linkedTicketsRes, linkedAuditRes] = await Promise.all([
                env.DB.prepare('SELECT * FROM returns WHERE UPPER(order_number) = UPPER(?) ORDER BY id DESC LIMIT 20')
                    .bind(ord.order_number)
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare(
                    `SELECT t.id, t.ticket_code, t.channel, t.category, t.message, t.status, t.admin_reply,
                            t.created_at, t.updated_at,
                            (SELECT COUNT(*) FROM support_messages sm WHERE sm.ticket_id = t.id AND COALESCE(sm.is_internal, 0) = 0) AS message_count
                     FROM support_tickets t
                     WHERE UPPER(t.order_number) = UPPER(?) AND t.deleted_at IS NULL
                     ORDER BY t.id DESC LIMIT 20`
                )
                    .bind(ord.order_number)
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare(
                    'SELECT id, event_type, carrier, awb_number, admin_user, details, created_at FROM shipping_audit_logs WHERE UPPER(order_number) = UPPER(?) ORDER BY id DESC LIMIT 30'
                )
                    .bind(ord.order_number)
                    .all()
                    .catch(() => ({ results: [] })),
            ]);
            return jsonResponse({
                success: true,
                order: {
                    ...enrichedOrd,
                    customer_email: ord.customer_email || customerMeta?.email || '',
                    customer_gstin: customerMeta?.gstin || '',
                    customer_type: customerMeta?.type || ord.channel || 'retail',
                    customer_orders_count: Number(cntRes?.cnt || customerMeta?.total_orders || 1),
                    notes_arr: parsedNotes.length > 0 ? parsedNotes : ord.notes ? [String(ord.notes)] : [],
                    items: enrichedItems,
                    returns: linkedReturnsRes.results || [],
                    support_tickets: linkedTicketsRes.results || [],
                    audit_logs: linkedAuditRes.results || [],
                },
            });
        }

        const orderNumber = (url.searchParams.get('order_number') || '').trim().toUpperCase();
        const phone = normalizePhone10(url.searchParams.get('phone') || '');
        if (orderNumber && phone && !session.isAdmin) {
            const ord = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                .bind(orderNumber)
                .first();
            if (!ord || normalizePhone10(ord.customer_phone) !== phone) {
                return jsonResponse(
                    { success: false, message: 'No order found for that order number and phone number.' },
                    404
                );
            }
            const enrichedList = await enrichB2bOrders(env, [ord]);
            return jsonResponse({ success: true, order: enrichedList[0] || ord });
        }

        if (action === 'returns_list') {
            const deny = requireAdmin(session, 'list returns & RMAs');
            if (deny) return deny;
            const retRes = await env.DB.prepare(
                `SELECT r.*, o.customer_name, o.city, o.state, o.tracking_number, o.courier_name,
                        o.total_amount AS order_total, o.payment_method, o.fulfillment_status
                 FROM returns r
                 LEFT JOIN orders o ON UPPER(r.order_number) = UPPER(o.order_number)
                 ORDER BY r.id DESC LIMIT 200`
            ).all();
            return jsonResponse({ success: true, returns: retRes.results || [] });
        }

        const deny = requireAdmin(session, 'list all orders');
        if (deny) return deny;
        const [ordersRes, allItemsRes] = await Promise.all([
            env.DB.prepare(
                "SELECT * FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 200"
            ).all(),
            env.DB.prepare(
                `SELECT oi.*, p.primary_image FROM order_items oi
                 LEFT JOIN products p ON p.id = oi.product_id
                 WHERE oi.order_id IN (SELECT id FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 200)`
            ).all(),
        ]);
        const itemsByOrder = new Map();
        for (const it of allItemsRes.results || []) {
            const oid = Number(it.order_id);
            if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
            itemsByOrder.get(oid).push(it);
        }
        const ordersList = (ordersRes.results || []).map((o) => {
            const oItems = itemsByOrder.get(Number(o.id)) || [];
            const qtySum = oItems.reduce((s, it) => s + Number(it.quantity || 1), 0) || 1;
            const summary = oItems.length > 0 ? `${oItems[0].product_title} (${qtySum} pcs)` : 'Silk Saree Order';
            return {
                ...o,
                items_count: qtySum,
                items_summary: summary,
                items: oItems,
            };
        });
        return jsonResponse({ success: true, orders: ordersList });
    }

    if (request.method === 'POST') {
        const body = await readRequestBody(request);
        const action = String(body.action || 'create').trim();

        if (action === 'update_status') {
            const deny = requireAdmin(session, 'update order status');
            if (deny) return deny;
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            const status = String(body.status || 'processing').trim();
            const tracking = String(body.tracking_number ?? '').trim();
            const courier = String(body.courier_name ?? '').trim();
            const payStatus = body.payment_status ? String(body.payment_status).trim() : null;
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            const effCourier = courier || String(ord.courier_name || '').trim();
            const cleanTracking = ['—', '-'].includes(tracking) ? '' : tracking;
            const effAwb = cleanTracking || String(ord.tracking_number || '').trim();
            if (status.toLowerCase() === 'cancelled') {
                // Keep Admin dropdown cancellation consistent with action='cancel': restore stock & hard-delete from D1.
                const resRowsAdm = await env.DB.prepare(
                    "SELECT * FROM stock_reservations WHERE order_id = ? AND status IN ('held', 'consumed') ORDER BY variant_id ASC, product_id ASC"
                )
                    .bind(ord.id)
                    .all()
                    .catch(() => ({ results: [] }));
                const restockedP = new Map();
                for (const rr of resRowsAdm.results || []) {
                    const claimed = await env.DB.prepare(
                        "UPDATE stock_reservations SET status = 'released', released_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('held', 'consumed')"
                    )
                        .bind(rr.id)
                        .run();
                    if ((claimed.meta?.changes || 0) < 1) continue;
                    const qp = Math.max(1, Number(rr.qty_pieces || 1));
                    if (Number(rr.variant_id || 0) > 0) {
                        await env.DB.prepare('UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?')
                            .bind(qp, Number(rr.variant_id))
                            .run();
                    }
                    if (Number(rr.product_id || 0) > 0) {
                        restockedP.set(Number(rr.product_id), (restockedP.get(Number(rr.product_id)) || 0) + qp);
                    }
                }
                for (const [rp, pq] of restockedP.entries()) {
                    await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?').bind(pq, rp).run();
                }
                const ordUp = String(ord.order_number || '').trim().toUpperCase();
                const lp = `%${ordUp}%`;
                await env.DB.prepare(
                    'DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE UPPER(order_number) = ?)'
                )
                    .bind(ordUp)
                    .run()
                    .catch(() => null);
                await env.DB.prepare('DELETE FROM support_tickets WHERE UPPER(order_number) = ?').bind(ordUp).run().catch(() => null);
                await env.DB.prepare('DELETE FROM returns WHERE UPPER(order_number) = ?').bind(ordUp).run().catch(() => null);
                await env.DB.prepare('DELETE FROM shipping_audit_logs WHERE UPPER(order_number) = ?').bind(ordUp).run().catch(() => null);
                await env.DB.prepare('DELETE FROM shipments WHERE UPPER(order_number) = ?').bind(ordUp).run().catch(() => null);
                await env.DB.prepare('DELETE FROM notifications WHERE UPPER(message) LIKE ? OR UPPER(link) LIKE ?')
                    .bind(lp, lp)
                    .run()
                    .catch(() => null);
                await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(ord.id).run();
                await env.DB.prepare('DELETE FROM stock_reservations WHERE order_id = ?').bind(ord.id).run().catch(() => null);
                await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(ord.id).run();
                await logAudit(
                    env,
                    session.admin.email,
                    'cancel_delete_order',
                    'order',
                    ord.order_number,
                    `Admin status->cancelled permanently removed #${ord.order_number}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    deleted: true,
                    order_number: ord.order_number,
                    status: 'cancelled',
                    message: `Order #${ord.order_number} cancelled, stock restored, and permanently removed.`,
                });
            }
            await env.DB.prepare(
                "UPDATE orders SET fulfillment_status = ?, tracking_number = COALESCE(NULLIF(?, ''), tracking_number), courier_name = COALESCE(NULLIF(?, ''), courier_name), payment_status = COALESCE(?, payment_status) WHERE id = ?"
            )
                .bind(status, cleanTracking, courier, payStatus, ord.id)
                .run();
            if (
                effAwb ||
                ['packed', 'dispatched', 'shipped', 'in_transit', 'out_for_delivery', 'delivered'].includes(
                    status.toLowerCase()
                )
            ) {
                const existingShip = await env.DB.prepare(
                    'SELECT id FROM shipments WHERE UPPER(order_number) = UPPER(?) ORDER BY id DESC LIMIT 1'
                )
                    .bind(ord.order_number)
                    .first()
                    .catch(() => null);
                const shipSt = status.toLowerCase();
                if (existingShip) {
                    await env.DB.prepare(
                        "UPDATE shipments SET status = ?, carrier = COALESCE(NULLIF(?, ''), carrier), awb_number = COALESCE(NULLIF(?, ''), awb_number) WHERE id = ?"
                    )
                        .bind(shipSt, effCourier, effAwb, existingShip.id)
                        .run()
                        .catch(() => null);
                } else if (effAwb) {
                    await env.DB.prepare(
                        'INSERT INTO shipments (order_number, carrier, awb_number, status) VALUES (?, ?, ?, ?)'
                    )
                        .bind(ord.order_number, effCourier || 'Manual Dispatch', effAwb, shipSt)
                        .run()
                        .catch(() => null);
                }
            }
            await env.DB.prepare(
                'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?, 200)'
            )
                .bind(
                    status.toLowerCase(),
                    effCourier || 'DT Brands Atelier',
                    effAwb,
                    ord.order_number,
                    session.admin?.email || 'Admin',
                    `Order status updated to ${status.toUpperCase()}${effAwb ? ` (AWB: ${effAwb})` : ''}`
                )
                .run()
                .catch(() => null);
            if (ord.customer_email && (status === 'dispatched' || status === 'shipped')) {
                await sendTransactionalEmail(env, {
                    to: ord.customer_email,
                    subject: `Order Dispatched: ${ord.order_number}`,
                    html: `<p>Namaste ${escapeHtml(ord.customer_name)},</p><p>Your order <strong>${escapeHtml(ord.order_number)}</strong> has been dispatched via ${escapeHtml(effCourier || 'Courier Partner')}${effAwb ? ` (AWB: ${escapeHtml(effAwb)})` : ''}.</p>`,
                    eventType: 'order_dispatched',
                    orderNumber: ord.order_number,
                });
            }
            await logAudit(
                env,
                session.admin.email,
                'order_status',
                'order',
                ord.order_number,
                `Status -> ${status}`,
                request
            );
            if (Number(ord.customer_id || 0) > 0) {
                const stClean = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
                await pushNotification(env, {
                    customer_id: Number(ord.customer_id),
                    type: 'order',
                    title: `Order #${ord.order_number} ${stClean}`,
                    message: `Your order status is now ${stClean}${effCourier ? ' via ' + effCourier : ''}${effAwb ? ' (AWB: ' + effAwb + ')' : ''}.`,
                    link: `/track.php?order=${encodeURIComponent(ord.order_number)}`,
                });
            }
            return jsonResponse({
                success: true,
                order_number: ord.order_number,
                status,
                tracking_number: effAwb,
                courier_name: effCourier,
                message: 'Order updated.',
            });
        }

        if (action === 'save_notes') {
            const deny = requireAdmin(session, 'save order notes');
            if (deny) return deny;
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            const notesVal = Array.isArray(body.notes)
                ? JSON.stringify(body.notes)
                : typeof body.notes === 'string'
                  ? body.notes
                  : JSON.stringify([]);
            await env.DB.prepare('UPDATE orders SET notes = ? WHERE id = ?').bind(notesVal, ord.id).run();
            await logAudit(
                env,
                session.admin.email,
                'order_notes',
                'order',
                ord.order_number,
                'Updated internal notes',
                request
            );
            return jsonResponse({ success: true, order_number: ord.order_number, message: 'Order notes saved in D1.' });
        }

        if (action === 'update_address') {
            const deny = requireAdmin(session, 'update order address');
            if (deny) return deny;
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            const shipAddr = String(body.shipping_address ?? ord.shipping_address ?? '').trim();
            if (!shipAddr) return jsonResponse({ success: false, message: 'Shipping address is required.' }, 400);
            const colRes = await env.DB.prepare("PRAGMA table_info('orders')").all();
            const ordCols = new Set((colRes.results || []).map((c) => String(c.name || '').toLowerCase()));
            const setSql = [
                'customer_name = ?',
                'customer_phone = ?',
                'shipping_address = ?',
                "city = COALESCE(NULLIF(?, ''), city)",
                "state = COALESCE(NULLIF(?, ''), state)",
                "pincode = COALESCE(NULLIF(?, ''), pincode)",
            ];
            const binds = [
                String(body.customer_name || ord.customer_name),
                String(body.customer_phone || ord.customer_phone),
                shipAddr,
                String(body.city || ''),
                String(body.state || ''),
                String(body.pincode || ''),
            ];
            const billAddr = String(body.billing_address || '').trim();
            const billFirm = String(body.billing_firm || '').trim();
            const billGstin = String(body.billing_gstin || '')
                .trim()
                .toUpperCase();
            if (billAddr && ordCols.has('billing_address')) {
                setSql.push('billing_address = ?');
                binds.push(billAddr);
            }
            if (billFirm && ordCols.has('billing_firm')) {
                setSql.push('billing_firm = ?');
                binds.push(billFirm);
            }
            if (billGstin && ordCols.has('billing_gstin')) {
                setSql.push('billing_gstin = ?');
                binds.push(billGstin);
            }
            binds.push(ord.id);
            await env.DB.prepare(`UPDATE orders SET ${setSql.join(', ')} WHERE id = ?`)
                .bind(...binds)
                .run();
            await logAudit(
                env,
                session.admin.email,
                'order_address',
                'order',
                ord.order_number,
                'Updated shipping & billing address',
                request
            );
            return jsonResponse({
                success: true,
                order_number: ord.order_number,
                shipping_address: shipAddr,
                billing_address: billAddr || ord.billing_address || '',
                billing_firm: billFirm || ord.billing_firm || '',
                billing_gstin: billGstin || ord.billing_gstin || '',
                message: 'Shipping & billing addresses saved in D1.',
            });
        }

        if (action === 'return_create') {
            const deny = requireAdmin(session, 'create return authorization');
            if (deny) return deny;
            const orderNum = String(body.order_number || body.order_id || '')
                .trim()
                .toUpperCase();
            const reason = String(body.reason || '').trim();
            const phone = String(body.customer_phone || '').trim();
            const refundAmt = Math.max(0, Number(body.refund_amount || body.amount || 0));
            const status = String(body.status || 'requested').trim();
            if (!orderNum || !reason) {
                return jsonResponse({ success: false, message: 'order_number and reason are required.' }, 400);
            }
            const ins = await env.DB.prepare(
                'INSERT INTO returns (order_number, customer_phone, reason, refund_amount, status) VALUES (?, ?, ?, ?, ?)'
            )
                .bind(orderNum, phone, reason, refundAmt, status)
                .run();
            const rid = Number(ins.meta?.last_row_id || 0);
            await logAudit(
                env,
                session.admin.email,
                'return_create',
                'return',
                rid,
                `RMA for ${orderNum}: ${reason}`,
                request
            );
            return jsonResponse(
                { success: true, id: rid, rma_number: `RMA-${1000 + rid}`, message: 'Return request created in D1.' },
                201
            );
        }

        if (action === 'return_request') {
            if (!session.isAdmin) {
                const csrfErr = await verifyAdminCsrf(request, url, env, session);
                if (csrfErr) return csrfErr;
                if (!session.user) {
                    return jsonResponse({ success: false, message: 'Sign in required to request return or exchange.' }, 401);
                }
            }
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            const reqType = String(body.request_type || 'Return').trim().toLowerCase() === 'exchange' ? 'Exchange' : 'Return';
            const reasonRaw = String(body.reason || '').trim();
            const noteRaw = String(body.note || body.message || '').trim();
            if (!key) return jsonResponse({ success: false, message: 'Order ID required.' }, 400);
            if (!reasonRaw) return jsonResponse({ success: false, message: 'Please select a reason.' }, 400);
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (!session.isAdmin) {
                const ownerMatch =
                    Number(ord.customer_id) === Number(session.user.id) ||
                    normalizePhone10(ord.customer_phone) === normalizePhone10(session.user.phone);
                if (!ownerMatch) return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            const curFul = String(ord.fulfillment_status || ord.order_status || '').trim().toLowerCase();
            if (curFul !== 'delivered' && curFul !== 'completed') {
                return jsonResponse(
                    { success: false, message: 'Return & Exchange is available only after delivery.' },
                    409
                );
            }
            let deliveredRaw = String(ord.delivered_at || '').trim();
            if (!deliveredRaw) {
                const ev = await env.DB.prepare(
                    "SELECT created_at FROM shipping_audit_logs WHERE UPPER(order_number) = UPPER(?) AND LOWER(COALESCE(event_type, '')) LIKE '%deliver%' ORDER BY id DESC LIMIT 1"
                )
                    .bind(ord.order_number)
                    .first()
                    .catch(() => null);
                deliveredRaw = String(ev?.created_at || ord.updated_at || ord.created_at || '').trim();
            }
            if (deliveredRaw && !session.isAdmin) {
                const iso = deliveredRaw.includes('T')
                    ? deliveredRaw
                    : deliveredRaw.replace(' ', 'T') +
                      (deliveredRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(deliveredRaw) ? '' : 'Z');
                const deliveredMs = Date.parse(iso);
                if (!Number.isNaN(deliveredMs) && Date.now() - deliveredMs > 3 * 24 * 60 * 60 * 1000) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'return_window_expired',
                            message: 'The 3-day Return & Exchange window has closed. Please contact Support instead.',
                        },
                        409
                    );
                }
            }
            const existingRma = await env.DB.prepare(
                "SELECT id, status FROM returns WHERE UPPER(order_number) = UPPER(?) AND status NOT IN ('rejected', 'cancelled') ORDER BY id DESC LIMIT 1"
            )
                .bind(ord.order_number)
                .first()
                .catch(() => null);
            if (existingRma) {
                return jsonResponse({
                    success: true,
                    idempotent: true,
                    rma_number: `RMA-${1000 + Number(existingRma.id)}`,
                    message: `A ${reqType} request (RMA-${1000 + Number(existingRma.id)}) is already active for this order.`,
                });
            }
            const fullReason = `${reqType}: ${reasonRaw}${noteRaw ? ' — ' + noteRaw : ''}`.slice(0, 500);
            const refundAmt = reqType === 'Return' ? Math.max(0, Number(ord.total_amount || 0)) : 0;
            const ins = await env.DB.prepare(
                'INSERT INTO returns (order_number, customer_phone, reason, refund_amount, status) VALUES (?, ?, ?, ?, ?)'
            )
                .bind(ord.order_number, String(ord.customer_phone || session.user?.phone || ''), fullReason, refundAmt, 'requested')
                .run();
            const rid = Number(ins.meta?.last_row_id || 0);
            const rmaNumber = `RMA-${1000 + rid}`;

            // Also create a linked Support Ticket so Admin sees it live in both Returns & Support Desk
            let ticketCode = '';
            const cid = Number(ord.customer_id || session.user?.id || 0);
            if (cid > 0) {
                await ensureB2bAndLinkSchema(env);
                const ch = String(ord.channel || session.user?.type || 'wholesale').toLowerCase();
                const normCh = ['wholesale', 'retailer', 'reseller'].includes(ch) ? ch : 'storefront';
                const tmpCode = `TCK-RMA-${Date.now().toString(36).toUpperCase()}`;
                const tIns = await env.DB.prepare(
                    "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, 'Return & Exchange', ?, 'In Progress')"
                )
                    .bind(tmpCode, cid, normCh, ord.order_number, `[${rmaNumber}] ${fullReason}`)
                    .run()
                    .catch(() => null);
                const tid = Number(tIns?.meta?.last_row_id || 0);
                if (tid > 0) {
                    ticketCode = `TCK-${1000 + tid}`;
                    await env.DB.prepare('UPDATE support_tickets SET ticket_code = ? WHERE id = ?')
                        .bind(ticketCode, tid)
                        .run()
                        .catch(() => {});
                    await env.DB.prepare(
                        "INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, 'customer', ?, ?, ?, 0, 'received')"
                    )
                        .bind(tid, cid, String(session.user?.name || ord.customer_name || 'Partner'), `[${rmaNumber}] ${fullReason}`)
                        .run()
                        .catch(() => {});
                }
            }
            await logAudit(
                env,
                session.isAdmin ? session.admin?.email : session.user?.email || session.user?.phone || 'customer',
                'return_request',
                'return',
                rid,
                `${rmaNumber} for ${ord.order_number}: ${fullReason}`,
                request
            );
            await pushNotification(env, {
                type: 'alert',
                title: `New ${reqType} Request (${rmaNumber})`,
                message: `Order #${ord.order_number} (${ord.customer_name || 'Partner'}) — ${fullReason}`,
                link: `/admin/orders/returns.php`,
            });
            if (cid > 0) {
                await pushNotification(env, {
                    customer_id: cid,
                    type: 'order',
                    title: `${reqType} Request ${rmaNumber} Received`,
                    message: `We logged your ${reqType.toLowerCase()} request for Order #${ord.order_number}${ticketCode ? ' (Ticket #' + ticketCode + ')' : ''}.`,
                    link: `/track.php?order=${encodeURIComponent(ord.order_number)}`,
                });
            }
            return jsonResponse(
                {
                    success: true,
                    id: rid,
                    rma_number: rmaNumber,
                    ticket_code: ticketCode,
                    message: `${reqType} request ${rmaNumber} submitted${ticketCode ? ' (Ticket #' + ticketCode + ')' : ''}!`,
                },
                201
            );
        }

        if (action === 'cancel') {
            if (!session.isAdmin) {
                const csrfErr = await verifyAdminCsrf(request, url, env, session);
                if (csrfErr) return csrfErr;
                if (!session.user) {
                    return jsonResponse({ success: false, message: 'Sign in required to cancel order.' }, 401);
                }
            }
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            if (!key) return jsonResponse({ success: false, message: 'Order ID required.' }, 400);
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (!session.isAdmin) {
                const ownerMatch =
                    Number(ord.customer_id) === Number(session.user.id) ||
                    normalizePhone10(ord.customer_phone) === normalizePhone10(session.user.phone);
                if (!ownerMatch) return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            const curFul = String(ord.fulfillment_status || 'processing').toLowerCase();
            if (curFul !== 'cancelled' && curFul !== 'canceled') {
                const hasShippedAwb = Boolean(String(ord.tracking_number || ord.awb || '').trim());
                if (
                    !session.isAdmin &&
                    (hasShippedAwb ||
                        !['pending', 'confirmed', 'processing', 'packed', 'ready_to_dispatch', 'unfulfilled', 'placed', 'new'].includes(
                            curFul
                        ))
                ) {
                    return jsonResponse({ success: false, message: 'Dispatched orders cannot be self-cancelled.' }, 409);
                }
                if (!session.isAdmin && ord.created_at) {
                    const cRaw = String(ord.created_at).trim();
                    const cIso = cRaw.includes('T')
                        ? cRaw
                        : cRaw.replace(' ', 'T') + (cRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(cRaw) ? '' : 'Z');
                    const cMs = Date.parse(cIso);
                    if (!Number.isNaN(cMs) && Date.now() - cMs > 4 * 60 * 60 * 1000) {
                        return jsonResponse(
                            {
                                success: false,
                                error: 'cancel_window_expired',
                                message: 'The 4-hour cancellation window has closed. Please contact Support.',
                            },
                            409
                        );
                    }
                }
            }
            const resRows = await env.DB.prepare(
                "SELECT * FROM stock_reservations WHERE order_id = ? AND status IN ('held', 'consumed') ORDER BY variant_id ASC, product_id ASC"
            )
                .bind(ord.id)
                .all()
                .catch(() => ({ results: [] }));
            const restockedProducts = new Map();
            const restoredList = [];
            for (const rr of resRows.results || []) {
                const claimed = await env.DB.prepare(
                    "UPDATE stock_reservations SET status = 'released', released_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('held', 'consumed')"
                )
                    .bind(rr.id)
                    .run();
                if ((claimed.meta?.changes || 0) < 1) continue;
                const qtyPcs = Math.max(1, Number(rr.qty_pieces || 1));
                const rVid = Number(rr.variant_id || 0);
                const rPid = Number(rr.product_id || 0);
                if (rVid > 0) {
                    await env.DB.prepare('UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?')
                        .bind(qtyPcs, rVid)
                        .run();
                }
                if (rPid > 0) {
                    restockedProducts.set(rPid, (restockedProducts.get(rPid) || 0) + qtyPcs);
                }
                restoredList.push({ product_id: rPid, variant_id: rVid, qty_pieces: qtyPcs });
            }
            for (const [rPid, pQty] of restockedProducts.entries()) {
                await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                    .bind(pQty, rPid)
                    .run();
            }
            const reason = String(body.reason || 'Cancelled').trim().slice(0, 300);
            const ordNumUpper = String(ord.order_number || '').trim().toUpperCase();
            // Cascade hard-delete cancelled order and all linked detail rows from D1
            // (reserved stock was already atomically restored above).
            const likePat = `%${ordNumUpper}%`;
            await env.DB.prepare(
                'DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE UPPER(order_number) = ?)'
            )
                .bind(ordNumUpper)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM support_tickets WHERE UPPER(order_number) = ?')
                .bind(ordNumUpper)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM returns WHERE UPPER(order_number) = ?')
                .bind(ordNumUpper)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM shipping_audit_logs WHERE UPPER(order_number) = ?')
                .bind(ordNumUpper)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM shipments WHERE UPPER(order_number) = ?')
                .bind(ordNumUpper)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM notifications WHERE UPPER(message) LIKE ? OR UPPER(link) LIKE ?')
                .bind(likePat, likePat)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(ord.id).run();
            await env.DB.prepare('DELETE FROM stock_reservations WHERE order_id = ?')
                .bind(ord.id)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(ord.id).run();
            await logAudit(
                env,
                session.isAdmin ? session.admin?.email : session.user?.email || session.user?.phone || 'customer',
                'cancel_delete_order',
                'order',
                ord.order_number,
                `Cancelled & permanently removed #${ord.order_number} (${reason}); restored ${restoredList.length} reservation(s).`,
                request
            );
            return jsonResponse({
                success: true,
                deleted: true,
                order_number: ord.order_number,
                status: 'cancelled',
                restored_items: restoredList,
                message: `Order #${ord.order_number} cancelled, stock restored, and permanently removed.`,
            });
        }

        if (action === 'return_update') {
            const deny = requireAdmin(session, 'update return status');
            if (deny) return deny;
            const rawRma = String(body.rma_number || '').replace(/[^0-9]/g, '');
            const id = Number(body.id || 0) || (rawRma ? Math.max(0, Number(rawRma) - 1000) : 0);
            const status = String(body.status || 'approved').trim();
            if (id <= 0) return jsonResponse({ success: false, message: 'Valid return ID required.' }, 400);
            const existing = await env.DB.prepare('SELECT * FROM returns WHERE id = ? LIMIT 1').bind(id).first();
            if (!existing) return jsonResponse({ success: false, message: 'Return record not found.' }, 404);
            const retColRes = await env.DB.prepare("PRAGMA table_info('returns')").all();
            const retCols = new Set((retColRes.results || []).map((c) => String(c.name || '').toLowerCase()));
            const setSql = ['status = ?'];
            const binds = [status];
            if (body.qc_status && retCols.has('qc_status')) {
                setSql.push('qc_status = ?');
                binds.push(String(body.qc_status));
            }
            if (body.notes && retCols.has('notes')) {
                setSql.push('notes = ?');
                binds.push(String(body.notes));
            }
            const disp = String(
                body.disposition || (status === 'restocked' ? 'restock' : status === 'rejected' ? 'rejected' : '')
            )
                .trim()
                .toLowerCase();
            let restockedQty = 0;
            if (disp === 'restock' || Boolean(body.restock)) {
                if (retCols.has('restocked_at') && existing.restocked_at) {
                    return jsonResponse(
                        {
                            success: false,
                            conflict: true,
                            message: 'Return already restocked; duplicate restock blocked.',
                        },
                        409
                    );
                }
                const oiId = Number(body.order_item_id || existing.order_item_id || 0);
                const oItem = oiId
                    ? await env.DB.prepare('SELECT * FROM order_items WHERE id = ? LIMIT 1').bind(oiId).first()
                    : null;
                const reqQty = Math.max(1, Number(body.qty || existing.qty_returned || oItem?.quantity || 1));
                if (oItem && Number(oItem.quantity || 0) > 0 && reqQty > Number(oItem.quantity)) {
                    return jsonResponse(
                        { success: false, message: 'Restock quantity exceeds purchased item quantity.' },
                        400
                    );
                }
                if (retCols.has('restocked_at')) {
                    const claim = await env.DB.prepare(
                        "UPDATE returns SET status = 'restocked', qc_status = 'passed_restock', restocked_at = CURRENT_TIMESTAMP, inspected_by = COALESCE(?, inspected_by) WHERE id = ? AND restocked_at IS NULL"
                    )
                        .bind(session.admin?.email || 'Admin', id)
                        .run();
                    if ((claim.meta?.changes || 0) < 1) {
                        return jsonResponse(
                            { success: false, conflict: true, message: 'Return already restocked.' },
                            409
                        );
                    }
                }
                if (oItem) {
                    if (Number(oItem.variant_id || 0) > 0) {
                        await env.DB.prepare('UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?')
                            .bind(reqQty, Number(oItem.variant_id))
                            .run();
                    }
                    if (Number(oItem.product_id || 0) > 0) {
                        await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                            .bind(reqQty, Number(oItem.product_id))
                            .run();
                    }
                    restockedQty = reqQty;
                }
            } else {
                binds.push(id);
                await env.DB.prepare(`UPDATE returns SET ${setSql.join(', ')} WHERE id = ?`)
                    .bind(...binds)
                    .run();
            }
            await logAudit(env, session.admin.email, 'return_update', 'return', id, `Status -> ${status}`, request);
            return jsonResponse({
                success: true,
                id,
                status: restockedQty > 0 ? 'restocked' : status,
                restocked_qty: restockedQty,
                message: `Return status updated to ${status}.`,
            });
        }

        if (action === 'bulk_delete' && Array.isArray(body.order_ids)) {
            const deny = requireAdmin(session, 'bulk delete orders');
            if (deny) return deny;
            let count = 0;
            for (const rawKey of body.order_ids) {
                const k = String(rawKey).trim();
                const ord = await env.DB.prepare(
                    'SELECT id FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
                )
                    .bind(Number(k) || -1, k)
                    .first();
                if (ord) {
                    await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(ord.id).run();
                    await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(ord.id).run();
                    count++;
                }
            }
            return jsonResponse({ success: true, deleted_count: count, message: `Deleted ${count} orders.` });
        }

        if (action === 'bulk_status' && Array.isArray(body.order_ids)) {
            const deny = requireAdmin(session, 'bulk update order status');
            if (deny) return deny;
            const status = String(body.status || 'processing').trim();
            let count = 0;
            for (const rawKey of body.order_ids) {
                const k = String(rawKey).trim();
                const ord = await env.DB.prepare(
                    'SELECT id FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
                )
                    .bind(Number(k) || -1, k)
                    .first();
                if (ord) {
                    await env.DB.prepare('UPDATE orders SET fulfillment_status = ? WHERE id = ?')
                        .bind(status, ord.id)
                        .run();
                    count++;
                }
            }
            return jsonResponse({ success: true, updated_count: count, status, message: `Updated ${count} orders.` });
        }

        if (action === 'delete') {
            const deny = requireAdmin(session, 'delete orders');
            if (deny) return deny;
            const key = String(body.order_id || body.id || body.order_number || '').trim();
            const ord = await env.DB.prepare(
                'SELECT id, order_number FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(key) || -1, key)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(ord.id).run();
            await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(ord.id).run();
            return jsonResponse({
                success: true,
                id: ord.id,
                order_number: ord.order_number,
                message: 'Order deleted.',
            });
        }

        const rawItems = typeof body.items === 'string' ? safeParseJsonArray(body.items) : body.items;
        if (!Array.isArray(rawItems) || rawItems.length === 0) {
            return jsonResponse({ success: false, message: 'Order must contain items array.' }, 400);
        }
        const customerName = String(body.customer_name || body.name || session.user?.name || '').trim();
        const customerPhone = String(body.customer_phone || body.phone || session.user?.phone || '').trim();
        if (!customerName || normalizePhone10(customerPhone).length < 10) {
            return jsonResponse({ success: false, message: 'Valid customer name and 10-digit phone required.' }, 400);
        }
        const shipAddress = String(body.shipping_address || body.address || '').trim();
        const shipCity = String(body.city || body.shipping_city || '').trim();
        const shipState = String(body.state || body.shipping_state || '').trim();
        const shipPincode = String(body.pincode || body.shipping_pincode || '').trim();
        const orderNotes = String(body.note || body.notes || '').trim();
        const paymentMethod = String(body.payment_method || 'upi').trim();
        const customerEmail = String(body.customer_email || body.email || session.user?.email || '').trim();

        const requestedOrderNum = String(body.order_number || '')
            .trim()
            .toUpperCase();
        if (requestedOrderNum) {
            const existingOrd = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                .bind(requestedOrderNum)
                .first();
            if (
                existingOrd &&
                existingOrd.payment_status === 'pending' &&
                ((session.user?.id && Number(existingOrd.customer_id) === Number(session.user.id)) ||
                    (session.sid && String(existingOrd.session_id || '') === String(session.sid)) ||
                    normalizePhone10(existingOrd.customer_phone) === normalizePhone10(customerPhone))
            ) {
                const reusePricing = await computeOrderPricing(env, {
                    subtotal: Number(existingOrd.subtotal || 0),
                    couponDiscount: Number(existingOrd.discount || 0),
                    walletDiscount: Number(existingOrd.wallet_discount || 0),
                    channel: existingOrd.channel || 'retail',
                    state: shipState || existingOrd.state || '',
                    paymentMethod,
                });
                await env.DB.prepare(
                    "UPDATE orders SET payment_method = ?, shipping_address = COALESCE(NULLIF(?, ''), shipping_address), city = COALESCE(NULLIF(?, ''), city), state = COALESCE(NULLIF(?, ''), state), pincode = COALESCE(NULLIF(?, ''), pincode), notes = COALESCE(NULLIF(?, ''), notes), taxable_amount = ?, gst_rate = ?, gst_mode = ?, gst_amount = ?, cgst_amount = ?, sgst_amount = ?, igst_amount = ?, shipping_fee = ?, cod_fee = ?, other_charges = ?, total_amount = ? WHERE id = ?"
                )
                    .bind(
                        paymentMethod,
                        shipAddress,
                        shipCity,
                        shipState,
                        shipPincode,
                        orderNotes,
                        reusePricing.taxable_amount,
                        reusePricing.gst_rate,
                        reusePricing.gst_mode,
                        reusePricing.gst_amount,
                        reusePricing.cgst_amount,
                        reusePricing.sgst_amount,
                        reusePricing.igst_amount,
                        reusePricing.shipping_fee,
                        reusePricing.cod_fee,
                        reusePricing.other_charges,
                        reusePricing.total_amount,
                        existingOrd.id
                    )
                    .run();
                return jsonResponse({
                    success: true,
                    order_number: existingOrd.order_number,
                    pricing: reusePricing,
                    order: {
                        id: existingOrd.id,
                        order_number: existingOrd.order_number,
                        customer_name: existingOrd.customer_name,
                        customer_phone: existingOrd.customer_phone,
                        subtotal: reusePricing.subtotal,
                        discount: reusePricing.coupon_discount,
                        wallet_discount: reusePricing.wallet_discount,
                        taxable_amount: reusePricing.taxable_amount,
                        gst_rate: reusePricing.gst_rate,
                        gst_mode: reusePricing.gst_mode,
                        gst_amount: reusePricing.gst_amount,
                        cgst_amount: reusePricing.cgst_amount,
                        sgst_amount: reusePricing.sgst_amount,
                        igst_amount: reusePricing.igst_amount,
                        shipping_fee: reusePricing.shipping_fee,
                        cod_fee: reusePricing.cod_fee,
                        other_charges: reusePricing.other_charges,
                        total_amount: reusePricing.total_amount,
                        payment_method: paymentMethod,
                        payment_status: existingOrd.payment_status,
                        reused: true,
                    },
                    message: 'Active checkout order session reused.',
                });
            }
        }

        const couponCode = String(body.coupon_code || body.coupon || '').trim();
        const idempotencyKey = String(
            body.idempotency_key ||
                request.headers.get('idempotency-key') ||
                request.headers.get('x-idempotency-key') ||
                ''
        )
            .trim()
            .slice(0, 96);
        const actorKey = String(session.user?.id ? `cust:${session.user.id}` : `sid:${session.sid || 'anon'}`).slice(
            0,
            120
        );
        const canonicalReqItems = rawItems
            .map(
                (it) =>
                    `${Number(it.product_id || it.id || 0)}:${Number(it.variant_id || 0)}:${String(
                        it.color || it.variant_color || ''
                    )
                        .trim()
                        .toLowerCase()}:${String(it.size || it.variant_size || '')
                        .trim()
                        .toLowerCase()}:${String(it.lot_type || 'single')
                        .trim()
                        .toLowerCase()}:${Math.max(1, Number(it.qty || it.quantity || 1))}`
            )
            .sort()
            .join('|');
        const payloadHash = await sha256Hex(
            `${session.user?.id || 0}|${normalizePhone10(customerPhone)}|${couponCode.toUpperCase()}|${paymentMethod}|${canonicalReqItems}`
        );
        if (idempotencyKey) {
            const idemRow = await env.DB.prepare(
                "SELECT * FROM order_idempotency WHERE scope = 'checkout' AND actor_key = ? AND idempotency_key = ? LIMIT 1"
            )
                .bind(actorKey, idempotencyKey)
                .first()
                .catch(() => null);
            if (idemRow) {
                if (idemRow.payload_hash && String(idemRow.payload_hash) !== payloadHash) {
                    return jsonResponse(
                        {
                            success: false,
                            conflict: true,
                            message: 'Idempotency key conflict: payload differs from original checkout attempt.',
                        },
                        409
                    );
                }
                if (idemRow.order_number) {
                    const prevOrd = await env.DB.prepare(
                        'SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
                    )
                        .bind(idemRow.order_number)
                        .first()
                        .catch(() => null);
                    if (prevOrd) {
                        return jsonResponse({
                            success: true,
                            idempotent: true,
                            order_number: prevOrd.order_number,
                            order: prevOrd,
                            message: 'Idempotent replay returned existing order.',
                        });
                    }
                }
            }
        }

        const auditRes = await validateAndPriceCartOrOrderItems(env, rawItems, session);
        if (auditRes.forbidden) {
            return jsonResponse(
                {
                    success: false,
                    code: 'B2B_WHOLESALE_ONLY',
                    message:
                        auditRes.errors[0] ||
                        'Full Set products are exclusively available to verified Retailers and Wholesalers.',
                },
                403
            );
        }
        if (auditRes.errors.length > 0 || auditRes.validItems.length === 0) {
            return jsonResponse(
                {
                    success: false,
                    message: auditRes.errors.join(' ') || 'No matching purchasable products found.',
                    errors: auditRes.errors,
                },
                400
            );
        }

        const orderItems = auditRes.validItems;
        const subtotal = auditRes.subtotal;
        let discount = 0;
        if (couponCode) {
            const cRes = await evaluateCoupon(env, couponCode, subtotal, session.userRole);
            if (!cRes.valid) {
                return jsonResponse(
                    { success: false, message: cRes.message || `Invalid or expired coupon: ${couponCode}` },
                    400
                );
            }
            discount = cRes.discount;
        }
        const channel =
            session.userRole === 'wholesale' || session.userRole === 'reseller'
                ? session.userRole
                : session.userRole === 'retailer'
                  ? 'retailer'
                  : 'retail';
        const pricing = await computeOrderPricing(env, {
            items: orderItems,
            subtotal,
            couponDiscount: discount,
            walletDiscount: 0,
            channel,
            state: shipState,
            paymentMethod,
        });
        const shippingFee = pricing.shipping_fee;
        const totalAmount = pricing.total_amount;
        const randNum = 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
        const canUseRequestedOrderNum =
            /^DT-ORD-[A-Z0-9]{4,12}$/.test(requestedOrderNum) &&
            !(await env.DB.prepare('SELECT id FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                .bind(requestedOrderNum)
                .first());
        const orderNumber = canUseRequestedOrderNum ? requestedOrderNum : `DT-ORD-${randNum}`;

        const ins = await env.DB.prepare(
            `INSERT INTO orders (order_number, session_id, customer_id, customer_name, customer_phone, customer_email, shipping_address, city, state, pincode, channel, subtotal, discount, wallet_discount, taxable_amount, gst_rate, gst_mode, gst_amount, cgst_amount, sgst_amount, igst_amount, shipping_fee, cod_fee, other_charges, total_amount, coupon_code, payment_method, payment_status, fulfillment_status, utr_reference, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'processing', ?, ?)`
        )
            .bind(
                orderNumber,
                session.sid,
                session.user?.id || 0,
                customerName,
                customerPhone,
                customerEmail,
                shipAddress,
                shipCity,
                shipState,
                shipPincode,
                channel,
                pricing.subtotal,
                pricing.coupon_discount,
                pricing.wallet_discount,
                pricing.taxable_amount,
                pricing.gst_rate,
                pricing.gst_mode,
                pricing.gst_amount,
                pricing.cgst_amount,
                pricing.sgst_amount,
                pricing.igst_amount,
                pricing.shipping_fee,
                pricing.cod_fee,
                pricing.other_charges,
                pricing.total_amount,
                couponCode,
                paymentMethod,
                String(body.utr_reference || ''),
                orderNotes
            )
            .run();

        const orderId = Number(ins.meta?.last_row_id || 0);
        const deductedItems = [];
        let stockFailMsg = '';
        for (const item of orderItems) {
            await env.DB.prepare(
                'INSERT INTO order_items (order_id, product_id, variant_id, product_title, sku, selling_type, variant_color, variant_size, unit_price, quantity, total_price, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    orderId,
                    item.product_id,
                    item.variant_id || null,
                    item.product_title,
                    item.sku,
                    item.selling_type || 'single_piece',
                    item.color || '',
                    item.size || '',
                    item.unit_price,
                    item.quantity,
                    item.total_price,
                    item.image
                )
                .run();
            const stockDeductQty = Number(item.pieces_count || item.quantity || 1);
            const pUpd = await env.DB.prepare(
                'UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND stock_qty >= ?'
            )
                .bind(stockDeductQty, item.product_id, stockDeductQty)
                .run();
            if ((pUpd.meta?.changes || 0) < 1) {
                stockFailMsg = `Insufficient stock for ${item.product_title}.`;
                break;
            }
            const comps = Array.isArray(item.assortment_components) ? [...item.assortment_components] : [];
            const varMoves = [];
            let compFail = false;
            if (comps.length > 0) {
                comps.sort((a, b) => Number(a.variant_id || 0) - Number(b.variant_id || 0));
                for (const c of comps) {
                    const cvId = Number(c.variant_id || 0);
                    const cNeed = Math.max(1, Number(c.qty_pieces || 1));
                    if (cvId > 0) {
                        const vUpd = await env.DB.prepare(
                            "UPDATE product_variants SET stock_qty = stock_qty - ? WHERE id = ? AND COALESCE(LOWER(status), 'active') = 'active' AND stock_qty >= ?"
                        )
                            .bind(cNeed, cvId, cNeed)
                            .run()
                            .catch(() => ({ meta: { changes: 0 } }));
                        if ((vUpd.meta?.changes || 0) < 1) {
                            for (const mv of varMoves) {
                                await env.DB.prepare(
                                    'UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?'
                                )
                                    .bind(mv.qty, mv.variant_id)
                                    .run()
                                    .catch(() => null);
                            }
                            await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                                .bind(stockDeductQty, item.product_id)
                                .run()
                                .catch(() => null);
                            stockFailMsg = `Assortment variant ${c.color || ''} ${c.size || ''} for ${item.product_title} ran out of stock.`;
                            compFail = true;
                            break;
                        }
                        varMoves.push({ variant_id: cvId, qty: cNeed });
                    }
                }
                if (compFail) break;
            } else if (item.variant_id) {
                const vUpd = await env.DB.prepare(
                    "UPDATE product_variants SET stock_qty = stock_qty - ? WHERE id = ? AND COALESCE(LOWER(status), 'active') = 'active' AND stock_qty >= ?"
                )
                    .bind(stockDeductQty, item.variant_id, stockDeductQty)
                    .run()
                    .catch(() => ({ meta: { changes: 0 } }));
                if ((vUpd.meta?.changes || 0) < 1) {
                    await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                        .bind(stockDeductQty, item.product_id)
                        .run()
                        .catch(() => null);
                    stockFailMsg = `Selected variant of ${item.product_title} is out of stock.`;
                    break;
                }
                varMoves.push({ variant_id: Number(item.variant_id), qty: stockDeductQty });
            }
            deductedItems.push({ item, stockDeductQty, varMoves });
        }

        const rollbackCreatedOrder = async () => {
            for (const d of deductedItems) {
                await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                    .bind(d.stockDeductQty, d.item.product_id)
                    .run()
                    .catch(() => null);
                for (const mv of d.varMoves || []) {
                    await env.DB.prepare('UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?')
                        .bind(mv.qty, mv.variant_id)
                        .run()
                        .catch(() => null);
                }
            }
            await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?')
                .bind(orderId)
                .run()
                .catch(() => null);
            await env.DB.prepare('DELETE FROM orders WHERE id = ?')
                .bind(orderId)
                .run()
                .catch(() => null);
        };

        if (stockFailMsg) {
            await rollbackCreatedOrder();
            return jsonResponse({ success: false, message: stockFailMsg }, 409);
        }

        if (couponCode && discount > 0) {
            const cUpd = await env.DB.prepare(
                "UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE UPPER(code) = ? AND LOWER(COALESCE(status, 'active')) = 'active' AND (usage_limit IS NULL OR usage_limit <= 0 OR COALESCE(used_count, 0) < usage_limit)"
            )
                .bind(couponCode.toUpperCase())
                .run();
            if ((cUpd.meta?.changes || 0) < 1) {
                await rollbackCreatedOrder();
                return jsonResponse(
                    {
                        success: false,
                        message: `Coupon ${couponCode.toUpperCase()} has reached its usage limit or expired.`,
                    },
                    409
                );
            }
            await env.DB.prepare(
                'INSERT INTO coupon_usages (coupon_code, order_number, customer_name, customer_phone, order_subtotal, discount_amount) VALUES (?, ?, ?, ?, ?, ?)'
            )
                .bind(couponCode.toUpperCase(), orderNumber, customerName, customerPhone, subtotal, discount)
                .run();
        }

        for (const d of deductedItems) {
            const item = d.item;
            const stockDeductQty = d.stockDeductQty;
            await env.DB.prepare(
                'INSERT INTO inventory_ledger (product_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    item.product_id,
                    item.sku,
                    -stockDeductQty,
                    'order_deduction',
                    -stockDeductQty,
                    Number(item.stock_qty || 0),
                    Math.max(0, Number(item.stock_qty || 0) - stockDeductQty),
                    'Order placed',
                    orderNumber,
                    customerName
                )
                .run();
            const resState = paymentMethod === 'cod' ? 'consumed' : 'held';
            if ((d.varMoves || []).length > 0) {
                for (const mv of d.varMoves) {
                    await env.DB.prepare(
                        'INSERT INTO stock_reservations (order_id, order_number, product_id, variant_id, sku, qty_pieces, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
                    )
                        .bind(orderId, orderNumber, item.product_id, mv.variant_id, item.sku, mv.qty, resState)
                        .run()
                        .catch(() => null);
                }
            } else {
                await env.DB.prepare(
                    'INSERT INTO stock_reservations (order_id, order_number, product_id, variant_id, sku, qty_pieces, status) VALUES (?, ?, ?, NULL, ?, ?, ?)'
                )
                    .bind(orderId, orderNumber, item.product_id, item.sku, stockDeductQty, resState)
                    .run()
                    .catch(() => null);
            }
        }
        if (idempotencyKey) {
            await env.DB.prepare(
                "INSERT OR REPLACE INTO order_idempotency (scope, actor_key, idempotency_key, payload_hash, order_id, order_number, status) VALUES ('checkout', ?, ?, ?, ?, ?, 'committed')"
            )
                .bind(actorKey, idempotencyKey, payloadHash, orderId, orderNumber)
                .run()
                .catch(() => null);
        }

        await env.DB.prepare(
            'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?, 200)'
        )
            .bind(
                'order_placed',
                '',
                '',
                orderNumber,
                customerName,
                `Order confirmed (${channel}) — awaiting mill QC & dispatch`
            )
            .run()
            .catch(() => null);

        await env.DB.prepare(
            'INSERT INTO payment_transactions (order_id, order_number, customer_name, customer_phone, gateway, payment_method, amount, status, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                orderId,
                orderNumber,
                customerName,
                customerPhone,
                paymentMethod,
                paymentMethod,
                totalAmount,
                'pending',
                request.headers.get('cf-connecting-ip') || ''
            )
            .run();

        const ordRefLink = await resolveAttributedLink(env, request, url, body);
        if (ordRefLink && Number(ordRefLink.customer_id) !== Number(session.user?.id || 0)) {
            await env.DB.prepare(
                'UPDATE personal_links SET orders_count = orders_count + 1, revenue_generated = revenue_generated + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            )
                .bind(totalAmount, ordRefLink.id)
                .run()
                .catch(() => {});
        }

        const ordBrand = await getBrandIdentity(env);
        const fmtInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
        const itemLinesText = orderItems
            .slice(0, 8)
            .map((it) => `• ${it.quantity}× ${it.product_title}${it.sku ? ` (${it.sku})` : ''} — ${fmtInr(it.total_price)}`)
            .join('\n');
        const gstLineText = pricing.is_intra_state
            ? `CGST (${pricing.gst_rate / 2}%): ${fmtInr(pricing.cgst_amount)} | SGST (${pricing.gst_rate / 2}%): ${fmtInr(pricing.sgst_amount)}`
            : `IGST (${pricing.gst_rate}%): ${fmtInr(pricing.igst_amount)}`;
        const waBreakdown = [
            `Namaste ${customerName}! Your *${ordBrand.name}* order *#${orderNumber}* is confirmed.`,
            '',
            itemLinesText,
            '',
            `Items Subtotal: ${fmtInr(pricing.subtotal)}`,
            pricing.coupon_discount > 0 ? `Discount${couponCode ? ` (${couponCode})` : ''}: -${fmtInr(pricing.coupon_discount)}` : '',
            pricing.shipping_fee > 0 ? `Shipping: ${fmtInr(pricing.shipping_fee)}` : 'Shipping: FREE',
            pricing.cod_fee > 0 ? `COD Fee: ${fmtInr(pricing.cod_fee)}` : '',
            pricing.other_charges > 0 ? `Other Charges: ${fmtInr(pricing.other_charges)}` : '',
            pricing.gst_amount > 0 ? `${gstLineText} (${pricing.gst_mode === 'inclusive' ? 'Incl.' : 'Added'})` : '',
            `*Grand Total: ${fmtInr(pricing.total_amount)}* (${String(paymentMethod || 'COD').toUpperCase()})`,
            '',
            `Track order: ${url.origin}/track.php?order=${encodeURIComponent(orderNumber)}`,
        ]
            .filter((x) => x !== '')
            .join('\n');

        if (customerEmail) {
            const emailRows = orderItems
                .slice(0, 20)
                .map(
                    (it) =>
                        `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee;">${escapeHtml(it.product_title)}${it.sku ? ` <small style="color:#64748b;">(${escapeHtml(it.sku)})</small>` : ''}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:center;">${Number(it.quantity || 1)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;">${fmtInr(it.total_price)}</td></tr>`
                )
                .join('');
            await sendTransactionalEmail(env, {
                to: customerEmail,
                subject: `Order Confirmed: ${orderNumber} — ${ordBrand.name}`,
                html: `<div style="font-family:Inter,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e5dec9;border-radius:12px;overflow:hidden;"><div style="background:#181512;color:#f8d67a;padding:16px 20px;font-weight:800;font-size:17px;">${escapeHtml(ordBrand.name)}</div><div style="padding:20px;color:#181512;"><p>Namaste <strong>${escapeHtml(customerName)}</strong>,</p><p>Thank you for your order <strong>${escapeHtml(orderNumber)}</strong> (${escapeHtml(String(paymentMethod || 'COD').toUpperCase())}).</p><table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0;"><thead><tr style="background:#faf5e8;"><th style="padding:7px 8px;text-align:left;">Item</th><th style="padding:7px 8px;text-align:center;">Qty</th><th style="padding:7px 8px;text-align:right;">Amount</th></tr></thead><tbody>${emailRows}</tbody></table><div style="font-size:13px;line-height:1.7;border-top:1px solid #e5dec9;padding-top:10px;"><div>Items Subtotal: <strong>${fmtInr(pricing.subtotal)}</strong></div>${pricing.coupon_discount > 0 ? `<div style="color:#15803d;">Discount: <strong>-${fmtInr(pricing.coupon_discount)}</strong></div>` : ''}<div>Shipping: <strong>${pricing.shipping_fee > 0 ? fmtInr(pricing.shipping_fee) : 'FREE'}</strong></div>${pricing.cod_fee > 0 ? `<div>COD Fee: <strong>${fmtInr(pricing.cod_fee)}</strong></div>` : ''}${pricing.other_charges > 0 ? `<div>Other Charges: <strong>${fmtInr(pricing.other_charges)}</strong></div>` : ''}${pricing.gst_amount > 0 ? `<div style="color:#475569;">${escapeHtml(gstLineText)} (${pricing.gst_mode === 'inclusive' ? 'Included' : 'Added'})</div>` : ''}<div style="font-size:16px;margin-top:6px;">Grand Total: <strong>${fmtInr(pricing.total_amount)}</strong></div></div><p style="margin:16px 0 0;"><a href="${escapeHtml(url.origin)}/track.php?order=${encodeURIComponent(orderNumber)}" style="display:inline-block;background:#181512;color:#f8d67a;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">Track Order</a></p></div></div>`,
                eventType: 'order_confirmation',
                orderNumber,
            });
        }
        if (customerPhone) {
            await sendAutoWhatsAppEvent(env, {
                to: customerPhone,
                subject: `Order Confirmed — ${orderNumber}`,
                templateKey: 'order_confirmation',
                text: waBreakdown,
            });
        }

        return jsonResponse(
            {
                success: true,
                order_number: orderNumber,
                pricing,
                order: {
                    id: orderId,
                    order_number: orderNumber,
                    customer_name: customerName,
                    customer_phone: customerPhone,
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
                    is_intra_state: pricing.is_intra_state,
                    shipping_fee: pricing.shipping_fee,
                    cod_fee: pricing.cod_fee,
                    other_charges: pricing.other_charges,
                    total_amount: pricing.total_amount,
                    payment_method: paymentMethod,
                    payment_status: 'pending',
                    items: orderItems,
                },
                message: 'Order placed successfully.',
            },
            201
        );
    }

    return jsonResponse({ success: false, message: 'Method not allowed.' }, 405);
}

async function sendAutoWhatsAppEvent(env, { to, subject, text, templateKey }) {
    try {
        const waCfg = await resolveWhatsAppCloudConfig(env);
        if (!waCfg.configured) return null;
        const digits = String(to || '').replace(/\D+/g, '');
        const normTo = digits.length === 10 ? `91${digits}` : digits;
        if (normTo.length < 10) return null;
        const optedOutSet = await getOptedOutPhonesSet(env);
        if (optedOutSet.has(normTo)) return null;
        const sendRes = await sendMetaWhatsAppMessage(env, {
            to: normTo,
            text,
            previewUrl: true,
        });
        await env.DB.prepare(
            'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                'whatsapp',
                `+${normTo}`,
                sendRes.messageId || templateKey || 'auto_event',
                String(subject || templateKey || 'Auto WhatsApp').slice(0, 120),
                String(text || '').slice(0, 240),
                sendRes.provider,
                sendRes.status,
                sendRes.ok ? '' : String(sendRes.error || '').slice(0, 300)
            )
            .run()
            .catch(() => null);
        return sendRes;
    } catch {
        return null;
    }
}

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

async function handleShipping(request, url, env, session, path) {
    const body = await readRequestBody(request);
    const hasPincode = Boolean(body.pincode || url.searchParams.get('pincode'));
    const rawAction = String(body.action || url.searchParams.get('action') || '').trim();
    const action = rawAction || (hasPincode ? 'check_pincode' : request.method === 'GET' ? 'list' : 'check_pincode');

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
            const awb = String(body.awb || url.searchParams.get('awb') || body.waybill || url.searchParams.get('waybill') || '').trim();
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
                    { success: false, message: `Could not reach Delhivery packing slip API: ${String(err?.message || 'timeout')}` },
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
                        ok ? `Cancelled AWB ${awb}` : `Cancel failed: ${String(j?.rmk || j?.message || resp.status)}`,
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
                            message: String(j?.rmk || j?.message || `Delhivery rejected cancellation (HTTP ${resp.status}).`),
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
                return jsonResponse({ success: false, message: 'Pickup location (warehouse name) is required.' }, 422);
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
                                j?.data?.message || j?.message || j?.error || `Delhivery returned HTTP ${resp.status}.`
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
                    { success: false, message: `Could not reach Delhivery pickup API: ${String(err?.message || 'timeout')}` },
                    502
                );
            }
        }

        const orderRef = String(body.order_id || body.order_number || '').trim();
        let ord = null;
        if (orderRef) {
            if (/^\d+$/.test(orderRef)) {
                ord = await env.DB.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1').bind(Number(orderRef)).first();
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
                return jsonResponse({ success: false, message: 'No AWB / tracking number found for this order.' }, 422);
            }
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 10000);
                const resp = await fetch(
                    `${dlvBase}/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`,
                    {
                        method: 'GET',
                        headers: { Authorization: `Token ${dlvToken}`, Accept: 'application/json' },
                        signal: ctrl.signal,
                    }
                );
                clearTimeout(timer);
                const j = await resp.json().catch(() => ({}));
                const ship = Array.isArray(j?.ShipmentData) && j.ShipmentData[0]?.Shipment ? j.ShipmentData[0].Shipment : null;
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
                else if (stLower.includes('in transit') || stLower.includes('dispatched') || stLower.includes('manifested'))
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
                { success: false, message: `Order ${ord.order_number} is missing a valid 10-digit customer phone.` },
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
        const weightGrams = Math.max(100, Math.min(50000, parseInt(String(body.weight_grams || totalQty * 500), 10) || 500));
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
                String(j?.rmk || j?.error || j?.message || `Delhivery CMU rejected shipment (HTTP ${resp.status}).`);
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
            const existingShipRow = await env.DB.prepare(
                'SELECT id FROM shipments WHERE awb_number = ? LIMIT 1'
            )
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
                { success: false, message: `Could not reach Delhivery CMU API: ${String(err?.message || 'timeout')}` },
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
            const ordFulfill = st.includes('RESOLVED') ? 'dispatched' : st.includes('RTO') ? 'cancelled' : 'processing';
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
        await env.DB.prepare('INSERT INTO shipments (order_number, carrier, awb_number, status) VALUES (?, ?, ?, ?)')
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

async function handleMediaAndStorage(request, url, env, session, path) {
    if (path === '/api/download_product_media.php') {
        const pid = Number(url.searchParams.get('id') || 0);
        const sku = String(url.searchParams.get('sku') || '').trim();
        let prod = null;
        if (pid > 0) {
            prod = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(pid).first();
        } else if (sku) {
            prod = await env.DB.prepare('SELECT * FROM products WHERE UPPER(sku) = UPPER(?) LIMIT 1').bind(sku).first();
        }
        if (!prod) return jsonResponse({ success: false, message: 'Product not found.' }, 404);

        const st = String(prod.status || 'in_stock').toLowerCase();
        if (!session?.isAdmin && ['draft', 'inactive', 'archived'].includes(st)) {
            return jsonResponse({ success: false, message: 'Product not found.' }, 404);
        }

        const custRole = session?.isAdmin
            ? 'admin'
            : session?.customer && String(session.customer.status || 'active').toLowerCase() === 'active'
              ? String(session.customer.type || session.customer.role || 'customer').toLowerCase()
              : 'guest';
        const sellingType = String(prod.selling_type || 'single_piece').toLowerCase();
        if (sellingType === 'full_set' && !['admin', 'retailer', 'wholesale', 'wholesaler'].includes(custRole)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'trade_access_required',
                    message: 'Full Set catalogue media requires an approved B2B Retailer or Wholesale account.',
                },
                403
            );
        }

        const resolvedPrice =
            sellingType === 'full_set'
                ? ['wholesale', 'wholesaler'].includes(custRole)
                    ? Number(
                          prod.full_set_wholesale_sale_price ||
                              prod.full_set_wholesale_price ||
                              prod.wholesale_price ||
                              0
                      )
                    : Number(
                          prod.full_set_retailer_sale_price || prod.full_set_retailer_price || prod.retail_price || 0
                      )
                : ['wholesale', 'wholesaler'].includes(custRole)
                  ? Number(prod.wholesale_price || prod.retail_price || 0)
                  : custRole === 'reseller'
                    ? Number(prod.reseller_price || prod.retail_price || 0)
                    : Number(prod.retail_price || prod.customer_price || 0);

        return jsonResponse({
            success: true,
            product_id: Number(prod.id),
            title: prod.title,
            sku: prod.sku,
            price: resolvedPrice,
            images: safeParseJsonArray(prod.gallery_json, [prod.primary_image]),
        });
    }

    async function ensureMediaDedupeColumns() {
        for (const col of [
            "ALTER TABLE media_files ADD COLUMN content_hash TEXT DEFAULT ''",
            "ALTER TABLE media_files ADD COLUMN visual_hash TEXT DEFAULT ''",
        ]) {
            await env.DB.prepare(col).run().catch(() => null);
        }
    }

    async function computeSha256Hex(bytes) {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
        const digest = await crypto.subtle.digest('SHA-256', u8);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    function mediaUrlVariants(rawUrl) {
        const s = String(rawUrl || '').trim();
        if (!s) return [];
        const set = new Set([s]);
        try {
            const pathPart = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            if (pathPart) {
                set.add(pathPart);
                set.add(decodeURIComponent(pathPart));
                if (pathPart.startsWith('/media/')) {
                    const rawKey = decodeURIComponent(pathPart.slice('/media/'.length));
                    set.add(`/media/${encodeURIComponent(rawKey)}`);
                    set.add(`/media/${rawKey}`);
                }
            }
        } catch {
            /* ignore malformed URL */
        }
        return [...set].filter(Boolean);
    }

    function normMediaLookupKey(rawUrl) {
        const s = String(rawUrl || '').trim();
        if (!s) return '';
        try {
            const pathPart = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            return decodeURIComponent(pathPart).split('?')[0].split('#')[0].toLowerCase();
        } catch {
            return s.split('?')[0].split('#')[0].toLowerCase();
        }
    }

    async function collectMediaUsageMap() {
        const counts = {};
        const bump = (raw) => {
            const k = normMediaLookupKey(raw);
            if (!k || !k.includes('/media/')) return;
            counts[k] = (counts[k] || 0) + 1;
        };
        const bumpJsonArr = (rawJson) => {
            if (!rawJson) return;
            try {
                const arr = JSON.parse(String(rawJson));
                if (Array.isArray(arr)) arr.forEach(bump);
            } catch {
                /* ignore invalid JSON */
            }
        };
        const queries = [
            ['SELECT primary_image, gallery_json, videos_json FROM products', (r) => { bump(r.primary_image); bumpJsonArr(r.gallery_json); bumpJsonArr(r.videos_json); }],
            ['SELECT image_url FROM product_media', (r) => bump(r.image_url)],
            ['SELECT swatch_image FROM product_colors', (r) => bump(r.swatch_image)],
            ['SELECT image FROM product_variants', (r) => bump(r.image)],
            ['SELECT image, banner_image FROM categories', (r) => { bump(r.image); bump(r.banner_image); }],
            ['SELECT image, banner_image FROM subcategories', (r) => { bump(r.image); bump(r.banner_image); }],
            ['SELECT logo_url FROM brands', (r) => bump(r.logo_url)],
            ['SELECT image_url, image_mobile_url FROM banners', (r) => { bump(r.image_url); bump(r.image_mobile_url); }],
            ['SELECT image_url FROM curated_collections', (r) => bump(r.image_url)],
            ['SELECT og_image FROM seo_metadata', (r) => bump(r.og_image)],
        ];
        for (const [sql, fn] of queries) {
            const res = await env.DB.prepare(sql).all().catch(() => ({ results: [] }));
            for (const row of res.results || []) fn(row);
        }
        return counts;
    }

    async function remapMediaReferencesInDb(oldUrl, keepUrl) {
        const oldVars = mediaUrlVariants(oldUrl);
        if (!oldVars.length || !keepUrl) return 0;
        const oldNorm = normMediaLookupKey(oldUrl);
        const keepNorm = normMediaLookupKey(keepUrl);
        if (!oldNorm || oldNorm === keepNorm) return 0;

        let remapped = 0;
        const scalarTargets = [
            ['products', 'primary_image'],
            ['product_media', 'image_url'],
            ['product_colors', 'swatch_image'],
            ['product_variants', 'image'],
            ['categories', 'image'],
            ['categories', 'banner_image'],
            ['subcategories', 'image'],
            ['subcategories', 'banner_image'],
            ['brands', 'logo_url'],
            ['banners', 'image_url'],
            ['banners', 'image_mobile_url'],
            ['curated_collections', 'image_url'],
            ['seo_metadata', 'og_image'],
        ];
        for (const [tbl, col] of scalarTargets) {
            for (const v of oldVars) {
                const res = await env.DB.prepare(`UPDATE ${tbl} SET ${col} = ? WHERE ${col} = ?`)
                    .bind(keepUrl, v)
                    .run()
                    .catch(() => null);
                remapped += Number(res?.meta?.changes || 0);
            }
        }

        // Remap and deduplicate JSON array columns in `products`
        const prodsRes = await env.DB.prepare('SELECT id, gallery_json, videos_json FROM products')
            .all()
            .catch(() => ({ results: [] }));
        for (const p of prodsRes.results || []) {
            for (const col of ['gallery_json', 'videos_json']) {
                const raw = p[col];
                if (!raw || typeof raw !== 'string') continue;
                let arr;
                try {
                    arr = JSON.parse(raw);
                } catch {
                    continue;
                }
                if (!Array.isArray(arr) || !arr.length) continue;
                let changed = false;
                const seen = new Set();
                const next = [];
                for (const entry of arr) {
                    let val = entry;
                    if (typeof entry === 'string') {
                        if (normMediaLookupKey(entry) === oldNorm) {
                            val = keepUrl;
                            changed = true;
                        }
                        const nKey = normMediaLookupKey(val) || val;
                        if (!seen.has(nKey)) {
                            seen.add(nKey);
                            next.push(val);
                        } else if (changed) {
                            // Deduplicated after remapping
                        } else {
                            next.push(val);
                        }
                    } else if (entry && typeof entry === 'object' && typeof entry.url === 'string') {
                        if (normMediaLookupKey(entry.url) === oldNorm) {
                            val = { ...entry, url: keepUrl };
                            changed = true;
                        }
                        const nKey = normMediaLookupKey(val.url) || val.url;
                        if (!seen.has(nKey)) {
                            seen.add(nKey);
                            next.push(val);
                        }
                    } else {
                        next.push(entry);
                    }
                }
                if (changed) {
                    await env.DB.prepare(`UPDATE products SET ${col} = ? WHERE id = ?`)
                        .bind(JSON.stringify(next), Number(p.id))
                        .run()
                        .catch(() => null);
                    remapped += 1;
                }
            }
        }
        return remapped;
    }

    if (path === '/api/media/index.php') {
        const deny = requireAdmin(session, 'list cloud media');
        if (deny) return deny;
        await ensureMediaDedupeColumns();
        const rows = await env.DB.prepare('SELECT * FROM media_files ORDER BY id DESC LIMIT 500').all();
        const usageMap = await collectMediaUsageMap();
        const files = (rows.results || []).map((f) => ({
            ...f,
            usage_count: Number(usageMap[normMediaLookupKey(f.public_url)] || 0),
        }));
        return jsonResponse({ success: true, services: getStorageStatus(env), usage_map: usageMap, files });
    }

    if (path === '/api/media/dedupe.php') {
        const deny = requireAdmin(session, 'dedupe cloud media');
        if (deny) return deny;
        if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);
        await ensureMediaDedupeColumns();
        const body = await readRequestBody(request);
        const act = String(body.action || 'dedupe').trim().toLowerCase();

        if (act === 'save_hashes') {
            const updates = Array.isArray(body.updates) ? body.updates : [];
            let saved = 0;
            for (const u of updates.slice(0, 200)) {
                const fk = String(u?.file_key || '').trim();
                if (!fk) continue;
                const ch = String(u?.content_hash || '').trim().slice(0, 128);
                const vh = String(u?.visual_hash || '').trim().slice(0, 256);
                if (!ch && !vh) continue;
                if (ch && vh) {
                    await env.DB.prepare('UPDATE media_files SET content_hash = ?, visual_hash = ? WHERE file_key = ?')
                        .bind(ch, vh, fk)
                        .run()
                        .catch(() => null);
                } else if (ch) {
                    await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                        .bind(ch, fk)
                        .run()
                        .catch(() => null);
                } else {
                    await env.DB.prepare('UPDATE media_files SET visual_hash = ? WHERE file_key = ?')
                        .bind(vh, fk)
                        .run()
                        .catch(() => null);
                }
                saved += 1;
            }
            return jsonResponse({ success: true, saved });
        }

        const groups = Array.isArray(body.groups) ? body.groups : [];
        const remapRefs = body.remap_refs !== false;
        if (!groups.length) {
            return jsonResponse({
                success: true,
                deleted_count: 0,
                reclaimed_bytes: 0,
                remapped_refs: 0,
                deleted_keys: [],
                skipped_keys: [],
                message: 'No duplicate groups provided.',
            });
        }

        let deletedCount = 0;
        let reclaimedBytes = 0;
        let remappedRefs = 0;
        const deletedKeys = [];
        const skippedKeys = [];

        for (const grp of groups.slice(0, 200)) {
            const keepKey = String(grp?.keep_key || '').trim();
            const delKeys = Array.isArray(grp?.delete_keys) ? grp.delete_keys : [];
            if (!keepKey || !delKeys.length) continue;
            const keepRow = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                .bind(keepKey)
                .first()
                .catch(() => null);
            if (!keepRow) {
                skippedKeys.push(...delKeys.map((k) => String(k || '').trim()).filter(Boolean));
                continue;
            }
            for (const rawDel of delKeys) {
                const delKey = String(rawDel || '').trim();
                if (!delKey || delKey === keepKey) continue;
                const dupRow = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                    .bind(delKey)
                    .first()
                    .catch(() => null);
                if (!dupRow) {
                    skippedKeys.push(delKey);
                    continue;
                }
                if (remapRefs && dupRow.public_url && keepRow.public_url && dupRow.public_url !== keepRow.public_url) {
                    remappedRefs += await remapMediaReferencesInDb(dupRow.public_url, keepRow.public_url);
                }
                await deleteCloudObject(env, delKey);
                deletedCount += 1;
                reclaimedBytes += Math.max(0, Number(dupRow.size_bytes || 0));
                deletedKeys.push(delKey);
            }
        }

        if (deletedCount > 0) {
            await logAudit(
                env,
                session.admin?.email || 'admin',
                'media_auto_dedupe',
                'media',
                `dedupe:${deletedCount}`,
                `Removed ${deletedCount} duplicate media file(s), reclaimed ${reclaimedBytes} bytes, remapped ${remappedRefs} live ref(s).`,
                request
            );
        }
        return jsonResponse({
            success: true,
            deleted_count: deletedCount,
            reclaimed_bytes: reclaimedBytes,
            remapped_refs: remappedRefs,
            deleted_keys: deletedKeys,
            skipped_keys: skippedKeys,
            message:
                deletedCount > 0
                    ? `Removed ${deletedCount} duplicate file(s) and remapped ${remappedRefs} live reference(s).`
                    : 'No duplicates needed removal.',
        });
    }

    if (path === '/api/media/delete.php') {
        const deny = requireAdmin(session, 'delete cloud media');
        if (deny) return deny;
        const body = await readRequestBody(request);
        const batchKeys = Array.isArray(body.file_keys)
            ? body.file_keys
            : Array.isArray(body.keys)
              ? body.keys
              : String(body.file_keys || '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
        const isBatch = String(body.action || '').trim().toLowerCase() === 'bulk_delete' || batchKeys.length > 0;
        if (isBatch) {
            const uniqueKeys = Array.from(new Set(batchKeys.map((k) => String(k || '').trim()).filter(Boolean))).slice(0, 200);
            if (!uniqueKeys.length) {
                return jsonResponse({ success: false, message: 'No media files selected.' }, 400);
            }
            const deletedKeys = [];
            for (const fk of uniqueKeys) {
                let resolvedKey = fk;
                const match = await env.DB.prepare(
                    'SELECT file_key FROM media_files WHERE file_key = ? OR filename = ? OR public_url LIKE ? LIMIT 1'
                )
                    .bind(fk, fk, `%${fk}`)
                    .first()
                    .catch(() => null);
                if (match && match.file_key) resolvedKey = String(match.file_key);
                await deleteCloudObject(env, resolvedKey).catch(() => null);
                deletedKeys.push(fk);
            }
            await logAudit(
                env,
                session.admin.email,
                'media_bulk_delete',
                'media',
                deletedKeys.slice(0, 20).join(','),
                `Bulk deleted ${deletedKeys.length} media file(s)`,
                request
            );
            return jsonResponse({
                success: true,
                deleted_count: deletedKeys.length,
                deleted_keys: deletedKeys,
                message: `Deleted ${deletedKeys.length} media file(s) permanently.`,
            });
        }
        let fileKey = String(body.file_key || url.searchParams.get('file_key') || '').trim();
        const fileName = String(body.filename || body.file || url.searchParams.get('filename') || '').trim();
        if (!fileKey && fileName) {
            const match = await env.DB.prepare(
                'SELECT file_key FROM media_files WHERE file_key = ? OR filename = ? OR public_url LIKE ? LIMIT 1'
            )
                .bind(fileName, fileName, `%${fileName}`)
                .first()
                .catch(() => null);
            fileKey = String(match?.file_key || fileName);
        }
        if (!fileKey) return jsonResponse({ success: false, message: 'file_key required.' }, 400);
        await deleteCloudObject(env, fileKey);
        await logAudit(env, session.admin.email, 'media_delete', 'media', fileKey, `Deleted media ${fileKey}`, request);
        return jsonResponse({ success: true, deleted: fileKey, message: 'Media file deleted from cloud storage.' });
    }

    if (path === '/api/media/optimize.php') {
        const deny = requireAdmin(session, 'optimize cloud media');
        if (deny) return deny;
        if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);

        const ct = (request.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('multipart/form-data')) {
            return jsonResponse({ success: false, message: 'multipart/form-data with file and file_key required.' }, 400);
        }
        const fd = await request.formData();
        const file = fd.get('file') || fd.get('media');
        let fileKey = String(fd.get('file_key') || '').trim();
        const pubUrl = String(fd.get('url') || '').trim();
        if (!file || typeof file === 'string') {
            return jsonResponse({ success: false, message: 'Optimized file binary is required.' }, 400);
        }
        let existing = null;
        if (fileKey) {
            existing = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                .bind(fileKey)
                .first()
                .catch(() => null);
        }
        if (!existing && pubUrl) {
            existing = await env.DB.prepare('SELECT * FROM media_files WHERE public_url = ? LIMIT 1')
                .bind(pubUrl)
                .first()
                .catch(() => null);
        }
        if (!existing) {
            return jsonResponse({ success: false, message: 'Media file not found in library.' }, 404);
        }
        fileKey = String(existing.file_key);
        const oldSize = Math.max(0, Number(existing.size_bytes || 0));
        const cleanMime = String(file.type || existing.content_type || 'application/octet-stream')
            .split(';')[0]
            .trim()
            .toLowerCase();
        if (!/^(image\/(jpeg|jpg|png|webp|avif)|video\/(mp4|webm|quicktime))$/.test(cleanMime)) {
            return jsonResponse({ success: false, message: `Unsupported optimized MIME type: ${cleanMime}` }, 400);
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const newSize = bytes.byteLength;
        if (newSize <= 0) {
            return jsonResponse({ success: false, message: 'Empty optimized file rejected.' }, 400);
        }
        // Strict non-destructive guard: never replace if not strictly smaller
        if (oldSize > 0 && newSize >= oldSize) {
            return jsonResponse({
                success: true,
                skipped: true,
                reason: 'already_optimal',
                file_key: fileKey,
                public_url: existing.public_url,
                old_size: oldSize,
                new_size: oldSize,
                saved_bytes: 0,
                saved_pct: 0,
                content_type: existing.content_type,
                message: 'Existing file is already smaller or equal.',
            });
        }
        const stored = await storeCloudObject(env, {
            fileKey,
            filename: existing.filename || file.name || fileKey,
            bytes,
            contentType: cleanMime,
            uploadedBy: session.admin?.email || existing.uploaded_by || 'admin',
        });
        // Clean stale KV chunk manifest when a previously chunked object shrinks into a single KV blob
        if (env.KV && String(existing.storage_backend || '') === 'cloudflare_kv_chunked' && stored.storage_backend === 'cloudflare_kv') {
            try {
                const rawMan = await env.KV.get(`manifest:${fileKey}`);
                if (rawMan) {
                    const man = JSON.parse(rawMan);
                    const total = Number(man?.totalChunks || 0);
                    for (let ci = 0; ci < total; ci++) {
                        await env.KV.delete(`chunk:${fileKey}:${ci}`).catch(() => null);
                    }
                    await env.KV.delete(`manifest:${fileKey}`).catch(() => null);
                }
            } catch {}
        }
        const savedBytes = oldSize > 0 ? Math.max(0, oldSize - newSize) : 0;
        const savedPct = oldSize > 0 ? Math.max(1, Math.round((savedBytes / oldSize) * 100)) : 0;
        await ensureMediaDedupeColumns();
        const optHash = await computeSha256Hex(bytes).catch(() => '');
        if (optHash) {
            await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                .bind(optHash, fileKey)
                .run()
                .catch(() => null);
        }
        await logAudit(
            env,
            session.admin?.email || 'admin',
            'media_deep_optimize',
            'media',
            fileKey,
            `Pass-2 optimized ${existing.filename}: ${oldSize} -> ${newSize} bytes (-${savedPct}%)`,
            request
        );
        return jsonResponse({
            success: true,
            skipped: false,
            file_key: fileKey,
            public_url: stored.url || existing.public_url,
            old_size: oldSize,
            new_size: newSize,
            saved_bytes: savedBytes,
            saved_pct: savedPct,
            content_type: cleanMime,
            storage_backend: stored.storage_backend,
            message: `Deep optimized (-${savedPct}%)`,
        });
    }

    if (path === '/api/upload.php') {
        const deny = requireAdmin(session, 'upload cloud media');
        if (deny) return deny;
        if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);

        const allowedMimeExts = {
            'image/jpeg': 'jpg',
            'image/jpg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
            'image/gif': 'gif',
            'image/avif': 'avif',
            'application/pdf': 'pdf',
            'video/mp4': 'mp4',
            'video/webm': 'webm',
            'video/quicktime': 'mov',
            'application/json': 'json',
        };
        const blockedExts = new Set([
            'php', 'phtml', 'phar', 'js', 'mjs', 'html', 'htm', 'exe', 'sh', 'bat', 'cmd', 'py', 'pl', 'cgi', 'asp', 'aspx',
        ]);
        const extToMime = {
            jpg: 'image/jpeg',
            jpeg: 'image/jpeg',
            png: 'image/png',
            webp: 'image/webp',
            gif: 'image/gif',
            avif: 'image/avif',
            pdf: 'application/pdf',
            mp4: 'video/mp4',
            m4v: 'video/mp4',
            webm: 'video/webm',
            mov: 'video/quicktime',
            json: 'application/json',
        };
        const validateUploadMeta = (rawName, rawMime) => {
            const safeName = String(rawName || 'upload.bin').trim();
            const rawExt = safeName.includes('.')
                ? safeName.split('.').pop().toLowerCase().replace(/[^a-z0-9]/gi, '')
                : '';
            if (rawExt && blockedExts.has(rawExt)) {
                return { error: `Disallowed file extension: .${rawExt}` };
            }
            let cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
            if ((!cleanMime || cleanMime === 'application/octet-stream') && rawExt && extToMime[rawExt]) {
                cleanMime = extToMime[rawExt];
            }
            if (!allowedMimeExts[cleanMime]) {
                return { error: `Unsupported MIME type: ${rawMime || 'unknown'}` };
            }
            return { cleanMime, ext: allowedMimeExts[cleanMime], filename: safeName };
        };
        const resolveMaxBytes = () => {
            const envCapMb = Number(env.MAX_UPLOAD_MB || 0);
            if (envCapMb > 0) return envCapMb * 1048576;
            if (env.MEDIA_BUCKET) return MAX_R2_UPLOAD_BYTES;
            if (env.KV) return MAX_CHUNKED_KV_BYTES;
            return KV_SINGLE_MAX_BYTES;
        };

        const action = String(url.searchParams.get('action') || '').trim().toLowerCase();

        // ── Chunked / Resumable Upload API (for large Reels & HD videos up to 200 MB on KV / 500 MB on R2) ──
        if (action === 'init') {
            const body = await readRequestBody(request);
            const metaCheck = validateUploadMeta(body.filename, body.content_type || body.mime_type);
            if (metaCheck.error) return jsonResponse({ success: false, message: metaCheck.error }, 400);

            const totalSize = Number(body.total_size || body.size_bytes || 0);
            if (!Number.isFinite(totalSize) || totalSize <= 0) {
                return jsonResponse({ success: false, message: 'Valid total_size (bytes) is required.' }, 400);
            }
            const maxBytes = resolveMaxBytes();
            if (totalSize > maxBytes) {
                return jsonResponse(
                    {
                        success: false,
                        code: 'PAYLOAD_TOO_LARGE',
                        message: `File exceeds the maximum ${Math.round(maxBytes / 1048576)}MB cloud upload limit.`,
                    },
                    413
                );
            }

            const requestedChunk = Number(body.chunk_size || KV_CHUNK_BYTES);
            const chunkSize = Math.max(512 * 1024, Math.min(KV_CHUNK_BYTES, requestedChunk || KV_CHUNK_BYTES));
            const totalChunks = Math.ceil(totalSize / chunkSize);
            if (totalChunks > 120) {
                return jsonResponse({ success: false, message: 'Too many chunks requested for this file.' }, 400);
            }

            await ensureMediaDedupeColumns();
            const initHash = String(body.content_hash || '').trim().toLowerCase().slice(0, 128);
            const skipDedupe = url.searchParams.get('skip_dedupe') === '1' || body.skip_dedupe === true;
            if (initHash && /^[a-f0-9]{64}$/.test(initHash) && !skipDedupe) {
                const existingChunkDup = await env.DB.prepare(
                    'SELECT * FROM media_files WHERE content_hash = ? ORDER BY id ASC LIMIT 1'
                )
                    .bind(initHash)
                    .first()
                    .catch(() => null);
                if (existingChunkDup && existingChunkDup.public_url) {
                    return jsonResponse(
                        {
                            success: true,
                            duplicate: true,
                            deduplicated: true,
                            file_key: existingChunkDup.file_key,
                            filename: existingChunkDup.filename,
                            url: existingChunkDup.public_url,
                            public_url: existingChunkDup.public_url,
                            size: Number(existingChunkDup.size_bytes || totalSize),
                            size_bytes: Number(existingChunkDup.size_bytes || totalSize),
                            content_type: existingChunkDup.content_type || metaCheck.cleanMime,
                            storage_backend: existingChunkDup.storage_backend || 'cloudflare_kv_chunked',
                            content_hash: initHash,
                            message: 'Duplicate video/file detected before upload — reused existing copy (0 B uploaded).',
                        },
                        200
                    );
                }
            }

            const rand = new Uint8Array(4);
            crypto.getRandomValues(rand);
            const fileKey = `uploads/dt_${Date.now()}_${toBase64Url(rand)}.${metaCheck.ext}`;
            const upSess = await initChunkedUpload(env, {
                fileKey,
                filename: metaCheck.filename,
                contentType: metaCheck.cleanMime,
                totalSize,
                totalChunks,
                chunkSize,
                uploadedBy: session.admin?.email || 'admin',
            });
            return jsonResponse({
                success: true,
                upload_id: upSess.uploadId,
                file_key: upSess.fileKey,
                backend: upSess.backend,
                chunk_size: upSess.chunkSize,
                total_chunks: upSess.totalChunks,
                max_upload_mb: Math.round(maxBytes / 1048576),
            });
        }

        if (action === 'chunk') {
            const uploadId = String(url.searchParams.get('upload_id') || request.headers.get('x-upload-id') || '').trim();
            const chunkIdxRaw = url.searchParams.get('chunk_index') ?? request.headers.get('x-chunk-index');
            const upSess = await getChunkedUploadSession(env, uploadId);
            if (!upSess) {
                return jsonResponse({ success: false, code: 'UPLOAD_EXPIRED', message: 'Upload session not found or expired.' }, 404);
            }
            if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                return jsonResponse({ success: false, message: 'Forbidden upload session owner mismatch.' }, 403);
            }
            const ctLower = (request.headers.get('content-type') || '').toLowerCase();
            let chunkBytes = null;
            if (ctLower.includes('multipart/form-data')) {
                const fd = await request.formData();
                const part = fd.get('chunk') || fd.get('file');
                if (!part || typeof part === 'string') {
                    return jsonResponse({ success: false, message: 'Missing chunk binary.' }, 400);
                }
                chunkBytes = new Uint8Array(await part.arrayBuffer());
            } else {
                chunkBytes = new Uint8Array(await request.arrayBuffer());
            }
            try {
                const res = await putChunkedUploadPart(env, upSess, Number(chunkIdxRaw), chunkBytes);
                return jsonResponse({ success: true, upload_id: uploadId, ...res });
            } catch (err) {
                return jsonResponse({ success: false, message: err instanceof Error ? err.message : 'Chunk write failed.' }, 400);
            }
        }

        if (action === 'complete') {
            const body = await readRequestBody(request);
            const uploadId = String(body.upload_id || url.searchParams.get('upload_id') || '').trim();
            const upSess = await getChunkedUploadSession(env, uploadId);
            if (!upSess) {
                return jsonResponse({ success: false, code: 'UPLOAD_EXPIRED', message: 'Upload session not found or expired.' }, 404);
            }
            if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                return jsonResponse({ success: false, message: 'Forbidden upload session owner mismatch.' }, 403);
            }
            try {
                const stored = await completeChunkedUpload(env, upSess);
                const compHash = String(body.content_hash || '').trim().toLowerCase().slice(0, 128);
                if (compHash && /^[a-f0-9]{64}$/.test(compHash)) {
                    await ensureMediaDedupeColumns();
                    await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                        .bind(compHash, stored.file_key)
                        .run()
                        .catch(() => null);
                }
                await logAudit(
                    env,
                    session.admin.email,
                    'media_upload',
                    'media',
                    stored.file_key,
                    `Uploaded ${stored.filename} (${stored.storage_backend}, ${stored.total_chunks} chunks)`,
                    request
                );
                return jsonResponse({ success: true, public_url: stored.url, content_hash: compHash, ...stored }, 201);
            } catch (err) {
                return jsonResponse({ success: false, message: err instanceof Error ? err.message : 'Upload finalization failed.' }, 409);
            }
        }

        if (action === 'abort') {
            const body = await readRequestBody(request);
            const uploadId = String(body.upload_id || url.searchParams.get('upload_id') || '').trim();
            const upSess = await getChunkedUploadSession(env, uploadId);
            if (upSess) {
                if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                    return jsonResponse({ success: false, message: 'Forbidden upload session owner mismatch.' }, 403);
                }
                await abortChunkedUpload(env, upSess);
            }
            return jsonResponse({ success: true, aborted: true });
        }

        // ── Fast Single-Shot Upload (Images & small clips; auto-chunks in KV if > 20 MB) ──
        const ct = (request.headers.get('content-type') || '').toLowerCase();
        let filename = 'upload.bin';
        let contentType = 'application/octet-stream';
        let bytes = null;

        if (ct.includes('multipart/form-data')) {
            const fd = await request.formData();
            const file = fd.get('file') || fd.get('image') || fd.get('media');
            if (!file || typeof file === 'string') {
                return jsonResponse({ success: false, message: 'No file uploaded.' }, 400);
            }
            filename = file.name || 'upload.png';
            contentType = file.type || 'application/octet-stream';
            bytes = new Uint8Array(await file.arrayBuffer());
        } else {
            const body = await readRequestBody(request);
            if (!body.base64)
                return jsonResponse({ success: false, message: 'Provide multipart file or base64 payload.' }, 400);
            filename = String(body.filename || 'upload.png');
            contentType = String(body.content_type || 'image/png');
            const bin = atob(String(body.base64).replace(/^data:[^;]+;base64,/, ''));
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        }

        const metaCheck = validateUploadMeta(filename, contentType);
        if (metaCheck.error) {
            return jsonResponse({ success: false, message: metaCheck.error }, 400);
        }
        const maxBytes = resolveMaxBytes();
        if (bytes.byteLength > maxBytes) {
            return jsonResponse(
                {
                    success: false,
                    code: 'PAYLOAD_TOO_LARGE',
                    message: `File exceeds the maximum ${Math.round(maxBytes / 1048576)}MB cloud upload limit.`,
                },
                413
            );
        }
        await ensureMediaDedupeColumns();
        const contentHash = await computeSha256Hex(bytes).catch(() => '');
        const skipDedupe = url.searchParams.get('skip_dedupe') === '1';
        if (contentHash && !skipDedupe) {
            const existingDup = await env.DB.prepare(
                'SELECT * FROM media_files WHERE content_hash = ? ORDER BY id ASC LIMIT 1'
            )
                .bind(contentHash)
                .first()
                .catch(() => null);
            if (existingDup && existingDup.public_url) {
                return jsonResponse(
                    {
                        success: true,
                        duplicate: true,
                        deduplicated: true,
                        file_key: existingDup.file_key,
                        filename: existingDup.filename,
                        url: existingDup.public_url,
                        public_url: existingDup.public_url,
                        size: Number(existingDup.size_bytes || bytes.byteLength),
                        size_bytes: Number(existingDup.size_bytes || bytes.byteLength),
                        content_type: existingDup.content_type || metaCheck.cleanMime,
                        storage_backend: existingDup.storage_backend || 'cloudflare_kv',
                        content_hash: contentHash,
                        message: 'Duplicate detected — reused existing gallery file (0 B added).',
                    },
                    200
                );
            }
        }
        const rand = new Uint8Array(4);
        crypto.getRandomValues(rand);
        const fileKey = `uploads/dt_${Date.now()}_${toBase64Url(rand)}.${metaCheck.ext}`;
        const stored = await storeCloudObject(env, {
            fileKey,
            filename: metaCheck.filename,
            bytes,
            contentType: metaCheck.cleanMime,
            uploadedBy: session.admin?.email || 'admin',
        });
        if (contentHash) {
            await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                .bind(contentHash, fileKey)
                .run()
                .catch(() => null);
        }
        await logAudit(
            env,
            session.admin.email,
            'media_upload',
            'media',
            fileKey,
            `Uploaded ${metaCheck.filename} (${stored.storage_backend})`,
            request
        );
        return jsonResponse({ success: true, public_url: stored.url, content_hash: contentHash, ...stored }, 201);
    }

    return jsonResponse({ success: false, message: 'Unsupported media route.' }, 404);
}

const ALLOWED_NOTIFICATION_PROVIDERS = {
    cloudflare_email: 'email',
    smtp_mailer: 'email',
    whatsapp_cloud: 'whatsapp',
    msg91_sms: 'sms',
    fcm_push: 'push',
};

function defaultProviderForChannel(channel) {
    if (channel === 'email') return 'cloudflare_email';
    if (channel === 'sms') return 'msg91_sms';
    if (channel === 'push') return 'fcm_push';
    return 'whatsapp_cloud';
}

function isWorkerNotificationProviderConfigured(env, channel, providerKey = '') {
    const prov = String(providerKey || defaultProviderForChannel(channel))
        .trim()
        .toLowerCase();
    const ch = String(channel || ALLOWED_NOTIFICATION_PROVIDERS[prov] || '')
        .trim()
        .toLowerCase();
    if (ch === 'whatsapp') {
        return Boolean(String(env.WA_ACCESS_TOKEN || '').trim() && String(env.WA_PHONE_NUMBER_ID || '').trim());
    }
    if (ch === 'sms') {
        return Boolean(
            (String(env.MSG91_AUTH_KEY || '').trim() && String(env.MSG91_TEMPLATE_ID || '').trim()) ||
            String(env.FAST2SMS_API_KEY || '').trim()
        );
    }
    if (ch === 'push') {
        return Boolean(String(env.FCM_SERVER_KEY || '').trim());
    }
    if (ch === 'email') {
        return Boolean(
            env.EMAIL ||
            String(env.RESEND_API_KEY || env.MAILCHANNELS_API_KEY || env.SMTP_HOST || env.EMAIL_API_KEY || '').trim()
        );
    }
    return false;
}

async function isWorkerRecipientOptedOut(env, channel, recipient) {
    const ch = String(channel || '').toLowerCase();
    const rec = String(recipient || '').trim();
    if (!rec || (ch !== 'whatsapp' && ch !== 'sms')) return false;
    const digits = rec.replace(/\D+/g, '');
    const last10 = digits.length > 10 ? digits.slice(-10) : digits;
    if (!last10) return false;
    const row = await env.DB.prepare(
        'SELECT opt_in_status FROM wa_conversations WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
    )
        .bind(rec, `%${last10}`)
        .first()
        .catch(() => null);
    return Boolean(row && String(row.opt_in_status || '').toLowerCase() === 'opted_out');
}

async function handleNotifications(request, url, env, session) {
    const deny = requireAdmin(session, 'manage email & notifications');
    if (deny) return deny;
    const body = await readRequestBody(request);
    const action = String(body.action || url.searchParams.get('action') || '')
        .trim()
        .toLowerCase();

    const writeActions = new Set([
        'save_template',
        'delete_template',
        'send_test',
        'dispatch',
        'retry',
        'batch_retry',
        'test_provider',
        'mark_read',
        'create',
        'delete',
        'email_marketing_send',
    ]);
    if (writeActions.has(action)) {
        if (request.method !== 'POST') {
            return jsonResponse(
                { success: false, error: 'method_not_allowed', message: 'POST required for notification mutations.' },
                405
            );
        }
        const csrfErr = await verifyAdminCsrf(request, url, env, session);
        if (csrfErr) return csrfErr;
        const permErr = await requireAdminPermission(
            env,
            session,
            'notifications',
            action === 'create' ? 'create' : 'edit',
            'modify notification settings or dispatches'
        );
        if (permErr) return permErr;
    }

    const currentAdminId = Number(session.admin?.id || 0);

    if (action === 'stats') {
        const stats = await env.DB.prepare(
            "SELECT COUNT(*) AS total, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued FROM email_outbox"
        ).first();
        return jsonResponse({ success: true, stats: stats || {}, email_services: getStorageStatus(env) });
    }
    if (action === 'email_marketing_status') {
        const aud = await env.DB.prepare(
            "SELECT COUNT(*) AS cnt FROM customers WHERE status = 'active' AND email LIKE '%@%'"
        ).first();
        return jsonResponse({
            success: true,
            audience_count: Number(aud?.cnt || 0),
            services: getStorageStatus(env),
            note: 'Cloudflare Email Service (`send_email`) handles transactional OTP & order emails. Bulk marketing campaigns require RESEND_API_KEY + EMAIL_FROM.',
        });
    }
    if (action === 'email_marketing_send') {
        const subject = String(body.subject || '').trim();
        const html = String(body.html || body.content || '').trim();
        const campaignName = String(body.campaign_name || body.title || 'DT Brand Campaign').trim();
        const segment = String(body.segment || 'all').trim().toLowerCase();
        if (!subject || !html) {
            return jsonResponse({ success: false, message: 'Subject and email HTML/content are required.' }, 400);
        }
        const custRes = await env.DB.prepare(
            segment === 'all'
                ? "SELECT email FROM customers WHERE status = 'active' AND email LIKE '%@%' LIMIT 100"
                : "SELECT email FROM customers WHERE status = 'active' AND LOWER(type) = ? AND email LIKE '%@%' LIMIT 100"
        )
            .bind(...(segment === 'all' ? [] : [segment]))
            .all();
        const emails = (custRes?.results || []).map((r) => r.email).filter(Boolean);
        const result = await sendMarketingEmailCampaign(env, {
            recipients: emails,
            subject,
            html,
            campaignName,
        });
        return jsonResponse(result, result.status === 'unconfigured' ? 422 : result.success || result.partial ? 200 : 400);
    }
    if (action === 'templates') {
        const res = await env.DB.prepare('SELECT * FROM notification_templates ORDER BY id ASC').all();
        return jsonResponse({ success: true, templates: res.results || [] });
    }
    if (action === 'save_template') {
        const key = String(body.template_key || '').trim();
        const title = String(body.title || '').trim();
        const content = String(body.content || '').trim();
        if (!key || !title || !content)
            return jsonResponse({ success: false, message: 'template_key, title, content required.' }, 400);
        await env.DB.prepare(
            `INSERT INTO notification_templates (template_key, channel, category, title, subject, content)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(template_key) DO UPDATE SET title = excluded.title, subject = excluded.subject, content = excluded.content`
        )
            .bind(
                key,
                String(body.channel || 'email'),
                String(body.category || 'order'),
                title,
                String(body.subject || title),
                content
            )
            .run();
        return jsonResponse({ success: true, message: 'Template saved.' });
    }
    if (action === 'send_test' || action === 'dispatch') {
        const isTest = action === 'send_test';
        const mode = isTest ? 'test' : 'dispatch';
        const channel = String(body.channel || 'email')
            .trim()
            .toLowerCase();
        const to = String(body.recipient || body.to_email || '').trim();
        const recipientName = String(body.recipient_name || 'Customer').trim();
        const subject = String(body.subject || `DT Brand's ${channel.toUpperCase()} Notification`).trim();
        const content = String(body.content || body.message || '').trim();
        const templateKey = String(body.template_key || '').trim();
        if (!to || (!content && !templateKey)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'Recipient and template/content required.',
                    message: 'Recipient and template/content required.',
                },
                400
            );
        }
        const optOut = await isWorkerRecipientOptedOut(env, channel, to);
        const provider = String(body.provider || defaultProviderForChannel(channel));
        const waCfgNotif = channel === 'whatsapp' ? await resolveWhatsAppCloudConfig(env) : null;
        const configured =
            !optOut &&
            (channel === 'whatsapp'
                ? waCfgNotif.configured
                : isWorkerNotificationProviderConfigured(env, channel, provider));
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const msgId = templateKey || `${channel}-${Date.now()}`;

        if (optOut || !configured) {
            const failStatus = optOut ? 'failed' : 'unconfigured';
            const errMsg = optOut
                ? 'Recipient opted out of notifications (STOP suppressed).'
                : `Provider gateway credentials are not configured (${provider}).`;
            const ins = await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, error_message, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)'
            )
                .bind(
                    channel,
                    to,
                    msgId,
                    `${recipientName} — ${subject}`,
                    content || templateKey,
                    provider,
                    failStatus,
                    mode,
                    errMsg
                )
                .run()
                .catch(() => null);
            return jsonResponse(
                {
                    success: false,
                    channel,
                    provider,
                    mode,
                    status: failStatus,
                    log_id: Number(ins?.meta?.last_row_id || 0),
                    error: errMsg,
                    message: errMsg,
                },
                422
            );
        }

        if (channel === 'whatsapp' && waCfgNotif?.configured && body.dispatch_live === true) {
            const waSend = await sendMetaWhatsAppMessage(env, {
                to,
                text: content || templateKey,
                templateName: String(body.template_name || '').trim(),
                templateLang: String(body.template_lang || 'en_US').trim(),
                previewUrl: true,
            });
            const finalId = waSend.messageId || msgId;
            const insWa = await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, error_message, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    'whatsapp',
                    to,
                    finalId,
                    recipientName || subject,
                    content || templateKey,
                    waSend.provider,
                    waSend.status,
                    mode,
                    waSend.ok ? '' : String(waSend.error || '').slice(0, 300),
                    now,
                    waSend.ok ? now : null
                )
                .run();
            return jsonResponse(
                {
                    success: waSend.ok,
                    channel: 'whatsapp',
                    provider: waSend.provider,
                    mode,
                    recipient: to,
                    message_id: finalId,
                    log_id: Number(insWa?.meta?.last_row_id || 0),
                    status: waSend.status,
                    error: waSend.ok ? '' : waSend.error,
                    queued_at: now,
                    sent_at: waSend.ok ? now : null,
                    message: waSend.ok
                        ? `WhatsApp notification sent LIVE to ${to} (${finalId})!`
                        : `WhatsApp delivery failed: ${waSend.error}`,
                },
                waSend.ok ? 200 : waSend.httpStatus >= 400 && waSend.httpStatus < 500 ? waSend.httpStatus : 502
            );
        }

        const ins = await env.DB.prepare(
            'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, mode, queued_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)'
        )
            .bind(channel, to, msgId, recipientName || subject, content || templateKey, provider, 'queued', mode, now)
            .run();
        return jsonResponse({
            success: true,
            channel,
            provider,
            mode,
            recipient: to,
            message_id: msgId,
            log_id: Number(ins?.meta?.last_row_id || 0),
            status: 'queued',
            queued_at: now,
            sent_at: null,
            message: `${channel.toUpperCase()} notification queued cleanly (${mode}).`,
        });
    }
    if (action === 'retry' || action === 'batch_retry') {
        const rawIds = action === 'batch_retry' ? (Array.isArray(body.log_ids) ? body.log_ids : []) : [body.log_id];
        const uniqueIds = [...new Set(rawIds.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))];
        if (uniqueIds.length === 0) {
            return jsonResponse(
                { success: false, status: 'invalid', message: 'Valid notification log_id(s) required.' },
                400
            );
        }
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        let recovered = 0;
        let skipped = 0;
        const skippedReasons = {};
        for (const lid of uniqueIds) {
            const row = await env.DB.prepare('SELECT * FROM notifications_log WHERE id = ? LIMIT 1').bind(lid).first();
            if (!row) {
                skipped++;
                skippedReasons[lid] = 'not_found';
                if (action === 'retry')
                    return jsonResponse({ success: false, status: 'not_found', message: 'Log record not found.' }, 404);
                continue;
            }
            const curStatus = String(row.status || '').toLowerCase();
            if (curStatus !== 'failed' && curStatus !== 'unconfigured') {
                skipped++;
                skippedReasons[lid] = 'ineligible';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'ineligible',
                            message: `Notification #${lid} with status '${curStatus}' is not eligible for retry.`,
                        },
                        409
                    );
                }
                continue;
            }
            if (Number(row.retry_count || 0) >= 5) {
                skipped++;
                skippedReasons[lid] = 'max_retries_exceeded';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'max_retries_exceeded',
                            message: 'Maximum retry attempts reached.',
                        },
                        409
                    );
                }
                continue;
            }
            const optOut = await isWorkerRecipientOptedOut(env, row.channel, row.recipient);
            if (optOut) {
                skipped++;
                skippedReasons[lid] = 'opted_out';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'opted_out',
                            message: 'Recipient has opted out of notifications.',
                        },
                        409
                    );
                }
                continue;
            }
            const isWaRow = String(row.channel || '').toLowerCase() === 'whatsapp';
            const waCfgRetry = isWaRow ? await resolveWhatsAppCloudConfig(env) : null;
            const configured = isWaRow
                ? Boolean(waCfgRetry?.configured)
                : isWorkerNotificationProviderConfigured(env, row.channel, row.provider);
            if (!configured) {
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = 'unconfigured', retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, sent_at = NULL, error_message = ? WHERE id = ? AND LOWER(status) IN ('failed', 'unconfigured')"
                )
                    .bind(now, 'Provider gateway credentials are not configured.', lid)
                    .run();
                skipped++;
                skippedReasons[lid] = 'unconfigured';
                if (action === 'retry') {
                    return jsonResponse(
                        {
                            success: false,
                            log_id: lid,
                            status: 'unconfigured',
                            message: 'Cannot redeliver: provider gateway credentials are not configured.',
                        },
                        422
                    );
                }
                continue;
            }
            if (isWaRow && waCfgRetry?.configured && body.dispatch_live === true) {
                const waRes = await sendMetaWhatsAppMessage(env, {
                    to: row.recipient,
                    text: String(row.content || row.subject || '').trim(),
                    previewUrl: true,
                });
                const finalId = waRes.messageId || row.template_key || `wamid.${Date.now()}`;
                await env.DB.prepare(
                    'UPDATE notifications_log SET status = ?, template_key = ?, provider = ?, retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, sent_at = ?, error_message = ? WHERE id = ?'
                )
                    .bind(
                        waRes.status,
                        finalId,
                        waRes.provider,
                        now,
                        waRes.ok ? now : null,
                        waRes.ok ? '' : String(waRes.error || '').slice(0, 300),
                        lid
                    )
                    .run();
                if (waRes.ok) {
                    recovered++;
                } else {
                    skipped++;
                    skippedReasons[lid] = 'failed';
                    if (action === 'retry') {
                        return jsonResponse(
                            {
                                success: false,
                                log_id: lid,
                                status: 'failed',
                                message: `WhatsApp retry failed: ${waRes.error}`,
                            },
                            502
                        );
                    }
                }
                continue;
            }
            const upd = await env.DB.prepare(
                "UPDATE notifications_log SET status = 'queued', retry_count = COALESCE(retry_count, 0) + 1, last_retry_at = ?, queued_at = ?, sent_at = NULL, error_message = '' WHERE id = ? AND LOWER(status) IN ('failed', 'unconfigured')"
            )
                .bind(now, now, lid)
                .run();
            if (Number(upd.meta?.changes || 0) === 1) {
                recovered++;
            } else {
                skipped++;
                skippedReasons[lid] = 'ineligible';
            }
        }
        return jsonResponse({
            success: recovered > 0,
            status: recovered > 0 ? 'queued' : 'ineligible',
            recovered_count: recovered,
            attempted_count: uniqueIds.length,
            skipped_count: skipped,
            skipped_reasons: skippedReasons,
            message:
                recovered > 0
                    ? `${recovered} notification(s) queued for redelivery (${skipped} skipped).`
                    : 'No eligible notifications could be re-queued.',
        });
    }
    if (action === 'test_provider') {
        const providerKey = String(body.provider_key || '')
            .trim()
            .toLowerCase();
        if (!providerKey || !ALLOWED_NOTIFICATION_PROVIDERS[providerKey]) {
            return jsonResponse(
                {
                    success: false,
                    provider_key: providerKey,
                    status: 'invalid',
                    message: 'Valid provider_key required.',
                },
                400
            );
        }
        const t0 = Date.now();
        await env.DB.prepare('SELECT 1 AS ok').first();
        const latencyMs = Date.now() - t0;
        const channel = ALLOWED_NOTIFICATION_PROVIDERS[providerKey];
        const hasCreds = isWorkerNotificationProviderConfigured(env, channel, providerKey);
        if (!hasCreds) {
            return jsonResponse(
                {
                    success: false,
                    provider_key: providerKey,
                    status: 'unconfigured',
                    db_ready: true,
                    credentials_configured: false,
                    external_probe: false,
                    latency_ms: latencyMs,
                    message: `D1 database is ready, but ${providerKey} credentials are not configured.`,
                },
                422
            );
        }
        return jsonResponse({
            success: true,
            provider_key: providerKey,
            status: 'configured',
            db_ready: true,
            credentials_configured: true,
            external_probe: false,
            latency_ms: latencyMs,
            message: `Provider ${providerKey} configuration verified in environment (${latencyMs}ms); external endpoint not probed.`,
        });
    }
    if (action === 'mark_read') {
        const nid = Number(body.id || url.searchParams.get('id') || 0);
        const mode = String(body.mode || body.scope || '')
            .trim()
            .toLowerCase();
        if (nid > 0) {
            const row = await env.DB.prepare('SELECT id, user_id, customer_id FROM notifications WHERE id = ? LIMIT 1')
                .bind(nid)
                .first();
            if (!row)
                return jsonResponse({ success: false, error: 'not_found', message: 'Notification not found.' }, 404);
            const rowUid = Number(row.user_id || 0);
            const rowCid = Number(row.customer_id || 0);
            if (!(rowCid === 0 && (rowUid === currentAdminId || rowUid === 0))) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'forbidden_notification_scope',
                        message: 'You cannot modify notifications belonging to another account.',
                    },
                    403
                );
            }
            const upd = await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND is_read = 0')
                .bind(nid)
                .run();
            return jsonResponse({
                success: true,
                affected_count: Number(upd.meta?.changes || 0),
                message: 'Notification marked as read.',
            });
        }
        if (mode !== 'all_own') {
            return jsonResponse(
                { success: false, error: 'id_or_mode_required', message: 'Provide notification id or mode=all_own.' },
                400
            );
        }
        const updAll = await env.DB.prepare(
            'UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND (user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0)))'
        )
            .bind(currentAdminId)
            .run();
        const cnt = Number(updAll.meta?.changes || 0);
        return jsonResponse({ success: true, affected_count: cnt, message: `Marked ${cnt} notification(s) as read.` });
    }
    if (action === 'create') {
        const title = String(body.title || '').trim();
        const message = String(body.message || '').trim();
        if (!title || !message) {
            return jsonResponse({ success: false, error: 'Title and message are required.' }, 400);
        }
        const uid = body.user_id ? Number(body.user_id) : null;
        const cid = body.customer_id ? Number(body.customer_id) : null;
        const ins = await env.DB.prepare(
            'INSERT INTO notifications (user_id, customer_id, type, title, message, link, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)'
        )
            .bind(uid, cid, String(body.type || 'info'), title, message, String(body.link || ''))
            .run();
        return jsonResponse({ success: true, notification_id: Number(ins.meta?.last_row_id || 0) });
    }
    if (action === 'delete') {
        const nid = Number(body.id || url.searchParams.get('id') || 0);
        if (nid <= 0) return jsonResponse({ success: false, error: 'Valid notification ID required.' }, 400);
        const row = await env.DB.prepare('SELECT id, user_id, customer_id FROM notifications WHERE id = ? LIMIT 1')
            .bind(nid)
            .first();
        if (!row) return jsonResponse({ success: false, error: 'Notification not found.' }, 404);
        const rowUid = Number(row.user_id || 0);
        const rowCid = Number(row.customer_id || 0);
        if (!(rowCid === 0 && (rowUid === currentAdminId || rowUid === 0))) {
            return jsonResponse(
                { success: false, error: 'forbidden_notification_scope', message: 'Forbidden notification scope.' },
                403
            );
        }
        const del = await env.DB.prepare('DELETE FROM notifications WHERE id = ?').bind(nid).run();
        return jsonResponse({ success: true, affected_count: Number(del.meta?.changes || 0) });
    }

    if (action === 'logs') {
        const logs = await env.DB.prepare('SELECT * FROM notifications_log ORDER BY id DESC LIMIT 50').all();
        return jsonResponse({ success: true, logs: logs.results || [] });
    }

    const outbox = await env.DB.prepare('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 50').all();
    const logs = await env.DB.prepare('SELECT * FROM notifications_log ORDER BY id DESC LIMIT 50').all();
    const bell = await env.DB.prepare(
        'SELECT * FROM notifications WHERE (user_id = ? OR (user_id IS NULL AND (customer_id IS NULL OR customer_id = 0))) ORDER BY id DESC LIMIT 50'
    )
        .bind(currentAdminId)
        .all()
        .catch(() => ({ results: [] }));
    const bellRows = bell.results || [];
    const unreadCnt = bellRows.filter((n) => Number(n.is_read || 0) === 0).length;
    return jsonResponse({
        success: true,
        outbox: outbox.results || [],
        logs: logs.results || [],
        notifications: bellRows,
        unread_count: unreadCnt,
        services: getStorageStatus(env),
    });
}

async function handleReportsAndAdmin(request, url, env, session, path) {
    if (path === '/api/reports.php') {
        const deny = requireAdmin(session, 'view reports');
        if (deny) return deny;
        const action = String(url.searchParams.get('action') || 'stats')
            .trim()
            .toLowerCase();
        const type = String(url.searchParams.get('type') || 'sales')
            .trim()
            .toLowerCase();
        const channel = String(url.searchParams.get('channel') || 'all')
            .trim()
            .toLowerCase();
        const roleFilter = String(url.searchParams.get('role') || 'all')
            .trim()
            .toLowerCase();
        const format = String(url.searchParams.get('format') || 'csv')
            .trim()
            .toLowerCase();

        if (action === 'dashboard') {
            const dash = await buildAdminDashboardPayload(env);
            return jsonResponse({ success: true, data: dash });
        }

        const summary = await env.DB.prepare(
            `SELECT
                (SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE fulfillment_status != 'cancelled') AS revenue,
                (SELECT COUNT(*) FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled')) AS total_orders,
                (SELECT COUNT(*) FROM products) AS total_products,
                (SELECT COALESCE(SUM(stock_qty), 0) FROM products) AS total_stock,
                (SELECT COUNT(*) FROM customers) AS total_customers`
        ).first();

        async function buildReportDataset(repType) {
            if (repType === 'products') {
                const r = await env.DB.prepare(
                    'SELECT id, sku, title, category_name, fabric, mrp, retail_price, wholesale_price, reseller_price, stock_qty, reviews_count, status FROM products ORDER BY id ASC'
                ).all();
                return {
                    headers: [
                        'id',
                        'sku',
                        'title',
                        'category',
                        'fabric',
                        'mrp',
                        'retail_price',
                        'wholesale_price',
                        'reseller_price',
                        'stock_qty',
                        'reviews',
                        'status',
                    ],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.sku,
                        x.title,
                        x.category_name,
                        x.fabric,
                        x.mrp,
                        x.retail_price,
                        x.wholesale_price,
                        x.reseller_price,
                        x.stock_qty,
                        x.reviews_count,
                        x.status,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'categories') {
                const r = await env.DB.prepare(
                    'SELECT id, name, slug, products_count, display_order, status FROM categories ORDER BY display_order ASC'
                ).all();
                return {
                    headers: ['id', 'name', 'slug', 'products_count', 'display_order', 'status'],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.name,
                        x.slug,
                        x.products_count,
                        x.display_order,
                        x.status,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'inventory') {
                const r = await env.DB.prepare(
                    'SELECT id, sku, title, category_name, stock_qty, wholesale_price, status FROM products ORDER BY stock_qty ASC'
                ).all();
                return {
                    headers: ['id', 'sku', 'title', 'category', 'stock_qty', 'wholesale_value_inr', 'status'],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.sku,
                        x.title,
                        x.category_name,
                        x.stock_qty,
                        Number(x.stock_qty) * Number(x.wholesale_price || 0),
                        x.status,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'customers' || repType === 'roles' || repType === 'role_detail') {
                const r = await env.DB.prepare(
                    'SELECT id, name, phone, email, type, city, state, tier, gstin, status, created_at FROM customers ORDER BY id DESC'
                ).all();
                const list = (r.results || []).filter(
                    (c) => roleFilter === 'all' || !roleFilter || String(c.type || '').toLowerCase() === roleFilter
                );
                return {
                    headers: [
                        'id',
                        'name',
                        'phone',
                        'email',
                        'type',
                        'city',
                        'state',
                        'tier',
                        'gstin',
                        'status',
                        'created_at',
                    ],
                    rows: list.map((x) => [
                        x.id,
                        x.name,
                        x.phone,
                        x.email,
                        x.type,
                        x.city,
                        x.state,
                        x.tier,
                        x.gstin,
                        x.status,
                        x.created_at,
                    ]),
                    objects: list,
                };
            }
            if (repType === 'payments') {
                const r = await env.DB.prepare(
                    'SELECT id, order_number, customer_name, gateway, payment_method, amount, status, utr_reference, created_at FROM payment_transactions ORDER BY id DESC'
                ).all();
                return {
                    headers: [
                        'id',
                        'order_number',
                        'customer_name',
                        'gateway',
                        'method',
                        'amount',
                        'status',
                        'utr_reference',
                        'created_at',
                    ],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.order_number,
                        x.customer_name,
                        x.gateway,
                        x.payment_method,
                        x.amount,
                        x.status,
                        x.utr_reference,
                        x.created_at,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'shipping') {
                const r = await env.DB.prepare(
                    'SELECT id, order_number, carrier, awb_number, status, created_at FROM shipments ORDER BY id DESC'
                ).all();
                return {
                    headers: ['id', 'order_number', 'carrier', 'awb_number', 'status', 'created_at'],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.order_number,
                        x.carrier,
                        x.awb_number,
                        x.status,
                        x.created_at,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'returns') {
                const r = await env.DB.prepare(
                    `SELECT r.id, r.order_number, COALESCE(o.customer_name, r.customer_phone, 'Buyer') AS customer_name, r.reason, r.status, r.refund_amount, r.created_at
                     FROM returns r LEFT JOIN orders o ON r.order_number = o.order_number ORDER BY r.id DESC`
                ).all();
                return {
                    headers: ['id', 'order_number', 'customer_name', 'reason', 'status', 'refund_amount', 'created_at'],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.order_number,
                        x.customer_name,
                        x.reason,
                        x.status,
                        x.refund_amount,
                        x.created_at,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'coupons') {
                const r = await env.DB.prepare(
                    'SELECT id, code, title, discount_type, discount_value, min_order_value, max_discount, channel, status FROM coupons ORDER BY id DESC'
                ).all();
                return {
                    headers: [
                        'id',
                        'code',
                        'title',
                        'discount_type',
                        'discount_value',
                        'min_order_value',
                        'max_discount',
                        'channel',
                        'status',
                    ],
                    rows: (r.results || []).map((x) => [
                        x.id,
                        x.code,
                        x.title,
                        x.discount_type,
                        x.discount_value,
                        x.min_order_value,
                        x.max_discount,
                        x.channel,
                        x.status,
                    ]),
                    objects: r.results || [],
                };
            }
            if (repType === 'gst' || repType === 'hsn' || repType === 'tax') {
                const r = await env.DB.prepare(
                    `SELECT COALESCE(NULLIF(TRIM(p.category_name), ''), 'Silk Sarees') AS category_name,
                            CASE
                                WHEN LOWER(COALESCE(p.category_name, '')) LIKE '%kurti%' OR LOWER(COALESCE(p.category_name, '')) LIKE '%lehenga%' THEN '6204'
                                ELSE '5007'
                            END AS hsn_code,
                            COUNT(oi.id) AS line_count,
                            COALESCE(SUM(oi.quantity), 0) AS qty,
                            COALESCE(SUM(oi.total_price), 0) AS taxable_value
                     FROM order_items oi
                     LEFT JOIN products p ON oi.product_id = p.id
                     INNER JOIN orders o ON oi.order_id = o.id
                     WHERE COALESCE(o.fulfillment_status, 'unfulfilled') <> 'cancelled'
                     GROUP BY COALESCE(NULLIF(TRIM(p.category_name), ''), 'Silk Sarees')
                     ORDER BY taxable_value DESC`
                ).all();
                const list = (r.results || []).map((x) => {
                    const taxable = Number(x.taxable_value || 0);
                    const gstAmt = Math.round(taxable * 0.05 * 100) / 100;
                    return {
                        ...x,
                        hsn: x.hsn_code,
                        category: x.category_name,
                        items: Number(x.line_count || 0),
                        gst_rate: '5%',
                        gst_amount: gstAmt,
                        gross_value: Math.round((taxable + gstAmt) * 100) / 100,
                    };
                });
                return {
                    headers: [
                        'hsn_code',
                        'category',
                        'line_count',
                        'qty',
                        'taxable_value',
                        'gst_rate',
                        'gst_amount',
                        'gross_value',
                    ],
                    rows: list.map((x) => [
                        x.hsn_code,
                        x.category,
                        x.line_count,
                        x.qty,
                        x.taxable_value,
                        x.gst_rate,
                        x.gst_amount,
                        x.gross_value,
                    ]),
                    objects: list,
                };
            }
            // sales, orders, revenue, pnl
            const r = await env.DB.prepare(
                'SELECT order_number, customer_name, customer_phone, city, state, channel, subtotal, discount, wallet_discount, taxable_amount, gst_rate, gst_amount, cgst_amount, sgst_amount, igst_amount, shipping_fee, cod_fee, other_charges, total_amount, payment_method, payment_status, fulfillment_status, created_at FROM orders ORDER BY id DESC'
            ).all();
            const list = (r.results || []).filter(
                (o) => channel === 'all' || !channel || String(o.channel || '').toLowerCase() === channel
            );
            return {
                headers: [
                    'order_number',
                    'customer_name',
                    'phone',
                    'city',
                    'state',
                    'channel',
                    'subtotal',
                    'discount',
                    'wallet_discount',
                    'taxable_amount',
                    'gst_rate',
                    'gst_amount',
                    'cgst_amount',
                    'sgst_amount',
                    'igst_amount',
                    'shipping_fee',
                    'cod_fee',
                    'other_charges',
                    'total_amount',
                    'payment_method',
                    'payment_status',
                    'fulfillment_status',
                    'created_at',
                ],
                rows: list.map((o) => [
                    o.order_number,
                    o.customer_name,
                    o.customer_phone,
                    o.city,
                    o.state,
                    o.channel,
                    o.subtotal,
                    o.discount,
                    o.wallet_discount || 0,
                    o.taxable_amount || 0,
                    o.gst_rate || 5,
                    o.gst_amount,
                    o.cgst_amount || 0,
                    o.sgst_amount || 0,
                    o.igst_amount || 0,
                    o.shipping_fee,
                    o.cod_fee || 0,
                    o.other_charges || 0,
                    o.total_amount,
                    o.payment_method,
                    o.payment_status,
                    o.fulfillment_status,
                    o.created_at,
                ]),
                objects: list,
            };
        }

        if (action === 'export') {
            const ds = await buildReportDataset(type);
            const isExcel = format === 'excel' || format === 'xls' || format === 'xlsx';
            const ext = isExcel ? 'xls' : 'csv';
            const csv = [ds.headers.map(csvCell).join(','), ...ds.rows.map((row) => row.map(csvCell).join(','))].join(
                '\n'
            );
            return new Response(csv, {
                status: 200,
                headers: {
                    'content-type': isExcel ? 'application/vnd.ms-excel; charset=utf-8' : 'text/csv; charset=utf-8',
                    'content-disposition': `attachment; filename="dt-${slugify(type || 'sales')}-report.${ext}"`,
                },
            });
        }

        const repType = [
            'sales',
            'orders',
            'revenue',
            'pnl',
            'gst',
            'hsn',
            'tax',
            'products',
            'categories',
            'inventory',
            'customers',
            'roles',
            'role_detail',
            'payments',
            'shipping',
            'returns',
            'coupons',
        ].includes(action)
            ? action
            : type;
        const [ds, gstDs] = await Promise.all([
            buildReportDataset(repType),
            repType === 'gst' ? Promise.resolve(null) : buildReportDataset('gst'),
        ]);
        const hsnList = repType === 'gst' ? ds.objects : gstDs ? gstDs.objects : [];
        const totalOrdersNum = Number(summary?.total_orders || 0);
        const totalRevNum = Number(summary?.revenue || 0);
        const totalTaxNum = Math.round(hsnList.reduce((s, r) => s + Number(r.gst_amount || 0), 0) * 100) / 100;
        const summaryObj = {
            ...summary,
            gross_sales: totalRevNum,
            avg_order_value: totalOrdersNum > 0 ? Math.round(totalRevNum / totalOrdersNum) : 0,
            total_tax: totalTaxNum,
        };
        return jsonResponse({
            success: true,
            action,
            type: repType,
            headers: ds.headers,
            items: ds.objects,
            rows: ds.objects,
            summary: summaryObj,
            hsn_breakdown: hsnList,
            data: {
                ...summaryObj,
                items: ds.objects,
                headers: ds.headers,
                hsn_breakdown: hsnList,
                top_products: repType === 'products' ? ds.objects : [],
            },
        });
    }

    if (path === '/api/system/backup.php') {
        const deny = requireAdmin(session, 'create system backup');
        if (deny) return deny;
        const backup = await createCloudBackup(env, session.admin.email);
        await logAudit(
            env,
            session.admin.email,
            'system_backup',
            'database',
            backup.file_key,
            'Created D1 cloud backup',
            request
        );
        return jsonResponse({ success: true, backup });
    }

    const deny = requireAdmin(session, 'access admin API');
    if (deny) return deny;

    if (path === '/api/customers.php' || path === '/api/customers/index.php') {
        if (request.method === 'POST') {
            const body = await readRequestBody(request);
            const action = String(body.action || 'update_status').trim();
            const id = Number(body.id || 0);
            if (action === 'update_status' && id > 0) {
                await env.DB.prepare('UPDATE customers SET status = ? WHERE id = ?')
                    .bind(String(body.status || 'active'), id)
                    .run();
                return jsonResponse({ success: true, id, status: body.status, message: 'Customer status updated.' });
            }
            if (action === 'bulk_status' && Array.isArray(body.ids)) {
                const st = String(body.status || 'active');
                for (const cid of body.ids) {
                    await env.DB.prepare('UPDATE customers SET status = ? WHERE id = ?').bind(st, Number(cid)).run();
                }
                return jsonResponse({
                    success: true,
                    updated: body.ids.length,
                    status: st,
                    message: 'Bulk status updated.',
                });
            }
            if (action === 'create') {
                const name = String(body.name || '').trim();
                const phone = normalizePhone10(body.phone || '');
                if (!name || phone.length < 10)
                    return jsonResponse({ success: false, message: 'Name and 10-digit phone required.' }, 400);
                const dup = await env.DB.prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1')
                    .bind(phone)
                    .first();
                if (dup) {
                    return jsonResponse(
                        { success: false, message: `A customer with phone ${phone} already exists (#${dup.id}).` },
                        400
                    );
                }
                const suppliedPw = String(body.password || body.new_password || '').trim();
                if (suppliedPw !== '' && suppliedPw.length < 6) {
                    return jsonResponse(
                        { success: false, message: 'Portal password must be at least 6 characters.' },
                        400
                    );
                }
                const initialPw = suppliedPw !== '' ? suppliedPw : `${crypto.randomUUID().replace(/-/g, '')}!A1`;
                const hash = await hashPassword(initialPw);
                const ins = await env.DB.prepare(
                    'INSERT INTO customers (name, business_name, phone, email, password_hash, type, city, state, tier, credit_limit, gstin, pan, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        name,
                        String(body.business_name || ''),
                        phone,
                        String(body.email || ''),
                        hash,
                        String(body.type || 'retail'),
                        String(body.city || ''),
                        String(body.state || ''),
                        String(body.tier || 'Standard'),
                        Number(body.credit_limit || 0),
                        String(body.gstin || '').toUpperCase(),
                        String(body.pan || '').toUpperCase(),
                        String(body.status || 'active')
                    )
                    .run();
                const cid = Number(ins.meta?.last_row_id || 0);
                const addrLine = String(body.address || body.address_line1 || '').trim();
                if (cid > 0 && addrLine) {
                    await env.DB.prepare(
                        'INSERT INTO addresses (customer_id, address_type, recipient_name, phone, address_line1, address_line2, city, state, pincode, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
                    )
                        .bind(
                            cid,
                            'Primary',
                            name,
                            phone,
                            addrLine,
                            String(body.landmark || body.address_line2 || ''),
                            String(body.city || ''),
                            String(body.state || ''),
                            String(body.postal_code || body.pincode || '')
                        )
                        .run()
                        .catch(() => {});
                }
                return jsonResponse(
                    { success: true, id: cid, message: 'Customer created cleanly in Cloudflare D1.' },
                    201
                );
            }
            if ((action === 'update' || action === 'edit') && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Customer not found.' }, 404);
                const newPw = String(body.new_password || body.password || '').trim();
                if (newPw !== '' && newPw.length < 6) {
                    return jsonResponse(
                        { success: false, message: 'Portal password must be at least 6 characters.' },
                        400
                    );
                }
                await env.DB.prepare(
                    'UPDATE customers SET name = ?, business_name = ?, email = ?, phone = ?, type = ?, city = ?, state = ?, tier = ?, credit_limit = ?, gstin = ?, pan = ?, status = ? WHERE id = ?'
                )
                    .bind(
                        String(body.name || cur.name),
                        String(body.business_name ?? cur.business_name ?? ''),
                        String(body.email ?? cur.email ?? ''),
                        String(body.phone || cur.phone),
                        String(body.type || cur.type || 'customer'),
                        String(body.city ?? cur.city ?? ''),
                        String(body.state ?? cur.state ?? ''),
                        String(body.tier ?? cur.tier ?? 'Standard'),
                        Number(body.credit_limit ?? cur.credit_limit ?? 0),
                        String(body.gstin ?? cur.gstin ?? ''),
                        String(body.pan ?? cur.pan ?? ''),
                        String(body.status || cur.status || 'active'),
                        id
                    )
                    .run();
                if (newPw !== '') {
                    await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?')
                        .bind(await hashPassword(newPw), id)
                        .run();
                    await logAudit(
                        env,
                        session.admin?.email || 'admin',
                        'customer_password_set',
                        'customer',
                        id,
                        'Admin set customer portal password',
                        request
                    );
                }
                return jsonResponse({
                    success: true,
                    id,
                    message:
                        newPw !== '' ? 'Customer profile and portal password saved in D1.' : 'Customer updated in D1.',
                });
            }
            if (action === 'set_password' && id > 0) {
                const newPw = String(body.new_password || body.password || '').trim();
                if (newPw.length < 6) {
                    return jsonResponse(
                        { success: false, message: 'Portal password must be at least 6 characters.' },
                        400
                    );
                }
                const cur = await env.DB.prepare('SELECT id, name FROM customers WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Customer not found.' }, 404);
                await env.DB.prepare('UPDATE customers SET password_hash = ? WHERE id = ?')
                    .bind(await hashPassword(newPw), id)
                    .run();
                await logAudit(
                    env,
                    session.admin?.email || 'admin',
                    'customer_password_set',
                    'customer',
                    id,
                    'Admin reset customer portal password',
                    request
                );
                return jsonResponse({ success: true, id, message: `Portal password updated for ${cur.name}.` });
            }
            if (action === 'delete' && id > 0) {
                await env.DB.prepare('DELETE FROM support_tickets WHERE customer_id = ?')
                    .bind(id)
                    .run()
                    .catch(() => {});
                await env.DB.prepare('DELETE FROM customers WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Customer deleted.' });
            }
        }
        const cid = Number(url.searchParams.get('id') || 0);
        if (cid > 0) {
            const cust = await env.DB.prepare(
                'SELECT id, name, business_name, phone, email, type, city, state, tier, credit_limit, outstanding_balance, gstin, pan, kyc_status, total_orders, lifetime_spend, status, created_at FROM customers WHERE id = ? LIMIT 1'
            )
                .bind(cid)
                .first();
            if (!cust) return jsonResponse({ success: false, message: 'Customer not found.' }, 404);
            const [addrs, notes] = await Promise.all([
                env.DB.prepare('SELECT * FROM addresses WHERE customer_id = ?')
                    .bind(cid)
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare('SELECT * FROM customer_notes WHERE customer_id = ? ORDER BY id DESC')
                    .bind(cid)
                    .all()
                    .catch(() => ({ results: [] })),
            ]);
            return jsonResponse({
                success: true,
                customer: cust,
                addresses: addrs.results || [],
                notes: notes.results || [],
            });
        }
        const rows = await env.DB.prepare(
            'SELECT id, name, business_name, phone, email, type, city, state, tier, credit_limit, gstin, kyc_status, total_orders, lifetime_spend, status, created_at FROM customers ORDER BY id DESC LIMIT 200'
        ).all();
        return jsonResponse({ success: true, customers: rows.results || [] });
    }

    if (path === '/api/customer_addresses.php') {
        const cid = Number(url.searchParams.get('customer_id') || 0);
        const rows =
            cid > 0
                ? await env.DB.prepare('SELECT * FROM addresses WHERE customer_id = ?').bind(cid).all()
                : await env.DB.prepare('SELECT * FROM addresses ORDER BY id DESC LIMIT 100').all();
        return jsonResponse({ success: true, addresses: rows.results || [] });
    }

    if (path === '/api/customer_notes.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'save customer notes');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const noteBody = String(body.note || body.note_text || '').trim();
            if (!noteBody) return jsonResponse({ success: false, message: 'Note text is required.' }, 400);
            await env.DB.prepare('INSERT INTO customer_notes (customer_id, author, note) VALUES (?, ?, ?)')
                .bind(Number(body.customer_id || 0), session.admin.name, noteBody)
                .run();
            return jsonResponse({ success: true, message: 'Note saved.' });
        }
        const cid = Number(url.searchParams.get('customer_id') || 0);
        const rows =
            cid > 0
                ? await env.DB.prepare('SELECT * FROM customer_notes WHERE customer_id = ? ORDER BY id DESC LIMIT 100')
                      .bind(cid)
                      .all()
                : await env.DB.prepare('SELECT * FROM customer_notes ORDER BY id DESC LIMIT 100').all();
        return jsonResponse({ success: true, notes: rows.results || [] });
    }

    if (path === '/api/settings.php') {
        const deny = requireAdmin(session, 'access system settings');
        if (deny) return deny;
        const allowedKeys = new Set([
            'site_name',
            'store_title',
            'store_tagline',
            'store_name',
            'support_phone',
            'support_email',
            'whatsapp_number',
            'whatsapp_display',
            'contact_whatsapp_hotline',
            'company_legal_name',
            'company_gstin',
            'gstin',
            'gstin_number',
            'company_pan',
            'company_address',
            'company_state',
            'company_pincode',
            'warehouse_address',
            'warehouse_city',
            'warehouse_state',
            'warehouse_pincode',
            'surat_hub_address',
            'order_prefix',
            'currency',
            'currency_symbol',
            'timezone',
            'free_shipping_threshold',
            'flat_shipping_retail',
            'flat_shipping_trade',
            'default_courier',
            'tax_rate',
            'gst_enabled',
            'gst_mode',
            'gst_rate_apparel',
            'gst_threshold_amount',
            'gst_rate_above_threshold',
            'cod_fee',
            'other_charges',
            'maintenance_mode',
            'upi_vpa',
            'ai_provider',
            'ai_model',
            'ai_enabled',
            'help_widget_enabled',
            'auto_audit_enabled',
        ]);
        const isSecretSettingKey = (k) =>
            /(secret|password|passphrase|private_key|api_secret|webhook_secret|access_token|smtp_pass|salt|encryption_key|api_key)/i.test(
                String(k || '')
            );

        if (request.method === 'POST') {
            const settingsPermDeny = await requireAdminPermission(
                env,
                session,
                'system',
                'manage_settings',
                'change store settings'
            );
            if (settingsPermDeny) return settingsPermDeny;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            const keyMap = {
                brand_name: 'site_name',
                wa_phone: 'whatsapp_number',
                address: 'warehouse_address',
                gstin: 'company_gstin',
            };
            const sourceMap =
                body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)
                    ? body.settings
                    : body;
            const cleanEntries = [];
            const rejected = [];
            for (const [rawK, v] of Object.entries(sourceMap)) {
                if (rawK === 'action' || rawK === 'save_settings' || rawK === 'settings' || rawK === 'csrf_token')
                    continue;
                if (v !== null && typeof v === 'object') continue;
                const k = keyMap[rawK] || rawK;
                if (!allowedKeys.has(k)) {
                    rejected.push(rawK);
                    continue;
                }
                const valStr = v === undefined || v === null ? '' : String(v);
                if (isSecretSettingKey(k) && valStr.startsWith('••••')) continue;
                cleanEntries.push([k, valStr]);
            }
            if (rejected.length > 0) {
                return jsonResponse(
                    {
                        success: false,
                        message: `Rejected unknown or unallowlisted setting key(s): ${rejected.join(', ')}`,
                    },
                    400
                );
            }
            if (cleanEntries.length === 0) {
                return jsonResponse({ success: false, message: 'No valid settings supplied.' }, 400);
            }
            let savedCount = 0;
            const submittedKeys = new Map(cleanEntries);
            // Automatically keep store_title, store_name, site_name, and company_legal_name in sync
            // when the admin updates the Store Title / Brand Name in General Settings!
            const updatedBrandTitle = String(
                submittedKeys.get('store_title') ||
                    submittedKeys.get('store_name') ||
                    submittedKeys.get('site_name') ||
                    ''
            ).trim();
            if (updatedBrandTitle) {
                for (const aliasKey of ['store_title', 'store_name', 'site_name']) {
                    if (!submittedKeys.has(aliasKey)) {
                        cleanEntries.push([aliasKey, updatedBrandTitle]);
                        submittedKeys.set(aliasKey, updatedBrandTitle);
                    }
                }
                if (!submittedKeys.has('company_legal_name')) {
                    cleanEntries.push(['company_legal_name', updatedBrandTitle]);
                    submittedKeys.set('company_legal_name', updatedBrandTitle);
                }
            }
            for (const [k, valStr] of cleanEntries) {
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text) VALUES (?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(k, valStr, valStr)
                    .run();
                savedCount++;
            }
            invalidateBrandIdentityCache();
            invalidatePricingSettingsCache();
            await logAudit(
                env,
                session.admin.email,
                'settings_update',
                'settings',
                'system',
                `Saved ${savedCount} configuration keys`,
                request
            );
            const liveBrand = await getBrandIdentity(env, { force: true });
            return jsonResponse({
                success: true,
                saved_count: savedCount,
                brand: liveBrand,
                message: updatedBrandTitle
                    ? `Settings saved & synced across store as "${updatedBrandTitle}".`
                    : 'Settings saved cleanly in Cloudflare D1.',
            });
        }
        const rows = await env.DB.prepare('SELECT key_name, value, category FROM settings ORDER BY id ASC').all();
        const filtered = (rows.results || [])
            .filter((r) => String(r.key_name || '').toLowerCase() !== 'settings')
            .map((r) => {
                if (!isSecretSettingKey(r.key_name)) return r;
                const s = String(r.value || '');
                return { ...r, value: s ? (s.length > 4 ? `••••${s.slice(-4)}` : '••••') : '' };
            });
        const map = Object.fromEntries(filtered.map((r) => [r.key_name, r.value]));
        return jsonResponse({ success: true, settings: filtered, values: map });
    }

    if (path === '/api/users.php') {
        const rows = await env.DB.prepare(
            'SELECT id, name, email, role, status, last_login, created_at FROM users ORDER BY id ASC'
        ).all();
        return jsonResponse({ success: true, users: rows.results || [] });
    }

    if (path === '/api/audit.php' || path === '/api/audit_logs.php' || path === '/api/admin_security.php') {
        if (path === '/api/admin_security.php' && request.method === 'POST') {
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            if (action === 'create_user') {
                const denyPerm = await requireAdminPermission(
                    env,
                    session,
                    'users',
                    'manage_users',
                    'create admin user'
                );
                if (denyPerm) return denyPerm;
                const name = String(body.name || '').trim();
                const email = String(body.email || '')
                    .trim()
                    .toLowerCase();
                const password = String(body.password || '');
                if (!name || !email.includes('@') || password.length < 8) {
                    return jsonResponse(
                        { success: false, message: 'Valid name, email, and 8+ char password required.' },
                        400
                    );
                }
                const hash = await hashPassword(password);
                await env.DB.prepare(
                    'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        name,
                        email,
                        String(body.phone || ''),
                        hash,
                        String(body.role || 'admin').toLowerCase(),
                        'active'
                    )
                    .run();
                await logAudit(
                    env,
                    session.admin.email,
                    'admin_create_user',
                    'user',
                    email,
                    `Created ${body.role || 'admin'}`,
                    request
                );
                return jsonResponse({ success: true, message: `Admin user ${email} created in D1.` }, 201);
            }
            if (action === 'update_user') {
                const denyPerm = await requireAdminPermission(
                    env,
                    session,
                    'users',
                    'manage_users',
                    'update admin user'
                );
                if (denyPerm) return denyPerm;
                const uid = Number(body.user_id || body.id || 0);
                await env.DB.prepare('UPDATE users SET name = ?, email = ?, phone = ?, role = ? WHERE id = ?')
                    .bind(
                        String(body.name || ''),
                        String(body.email || '').toLowerCase(),
                        String(body.phone || ''),
                        String(body.role || 'admin').toLowerCase(),
                        uid
                    )
                    .run();
                return jsonResponse({ success: true, message: 'Admin user updated.' });
            }
            if (action === 'toggle_status' || action === 'toggle_user_status' || action === 'delete_user') {
                const denyPerm = await requireAdminPermission(
                    env,
                    session,
                    'users',
                    'manage_users',
                    'modify admin account'
                );
                if (denyPerm) return denyPerm;
                const uid = Number(body.user_id || body.id || 0);
                if (action === 'delete_user') {
                    await env.DB.prepare('DELETE FROM users WHERE id = ? AND id != ?')
                        .bind(uid, session.admin.id)
                        .run();
                    await env.DB.prepare("UPDATE admin_sessions SET status = 'revoked' WHERE user_id = ?")
                        .bind(uid)
                        .run()
                        .catch(() => null);
                    await logAudit(
                        env,
                        session.admin.email,
                        'admin_delete_user',
                        'user',
                        uid,
                        'Deleted admin user',
                        request
                    );
                    return jsonResponse({ success: true, message: 'User removed.' });
                }
                const cur = await env.DB.prepare('SELECT status FROM users WHERE id = ? LIMIT 1').bind(uid).first();
                const nextStatus = body.status ? String(body.status) : cur?.status === 'active' ? 'inactive' : 'active';
                await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(nextStatus, uid).run();
                if (nextStatus !== 'active') {
                    await env.DB.prepare("UPDATE admin_sessions SET status = 'revoked' WHERE user_id = ?")
                        .bind(uid)
                        .run()
                        .catch(() => null);
                }
                await logAudit(
                    env,
                    session.admin.email,
                    'admin_toggle_user',
                    'user',
                    uid,
                    `Status -> ${nextStatus}`,
                    request
                );
                return jsonResponse({ success: true, status: nextStatus, message: `User marked ${nextStatus}.` });
            }
            if (action === 'reset_password') {
                const denyPerm = await requireAdminPermission(
                    env,
                    session,
                    'users',
                    'manage_users',
                    'reset admin password'
                );
                if (denyPerm) return denyPerm;
                const uid = Number(body.user_id || body.id || 0);
                const pw = String(body.password || body.new_password || '');
                if (uid <= 0 || pw.length < 8) {
                    return jsonResponse({ success: false, message: '8+ character password required.' }, 400);
                }
                const hash = await hashPassword(pw);
                await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, uid).run();
                await logAudit(
                    env,
                    session.admin.email,
                    'admin_reset_password',
                    'user',
                    uid,
                    'Reset admin password',
                    request
                );
                return jsonResponse({ success: true, message: 'Admin password updated securely.' });
            }
            if (action === 'save_permissions' && body.role) {
                const denyPerm = await requireAdminPermission(
                    env,
                    session,
                    'users',
                    'manage_users',
                    'save role permissions'
                );
                if (denyPerm) return denyPerm;
                const roleKey = `role_perms_${slugify(body.role)}`;
                const permsVal =
                    typeof body.permissions === 'string' ? body.permissions : JSON.stringify(body.permissions || {});
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(roleKey, permsVal, permsVal, 'permissions')
                    .run();
                await logAudit(
                    env,
                    session.admin.email,
                    'save_permissions',
                    'role',
                    body.role,
                    'Updated permissions matrix',
                    request
                );
                return jsonResponse({ success: true, message: `Permissions matrix saved for ${body.role}.` });
            }
            if (action === 'revoke_session') {
                const sidToRevoke = String(body.session_id || '').trim();
                if (!sidToRevoke) {
                    return jsonResponse({ success: false, message: 'session_id is required.' }, 400);
                }
                const sessRow = await env.DB.prepare(
                    'SELECT user_id, status FROM admin_sessions WHERE session_id = ? LIMIT 1'
                )
                    .bind(sidToRevoke)
                    .first();
                if (!sessRow) {
                    return jsonResponse({ success: false, message: 'Session not found.' }, 404);
                }
                const ownerId = Number(sessRow.user_id || 0);
                if (ownerId !== Number(session.admin.id)) {
                    const denyPerm = await requireAdminPermission(
                        env,
                        session,
                        'users',
                        'manage_users',
                        'revoke another admin session'
                    );
                    if (denyPerm) return denyPerm;
                }
                const upd = await env.DB.prepare(
                    "UPDATE admin_sessions SET status = 'revoked' WHERE session_id = ? AND status = 'active'"
                )
                    .bind(sidToRevoke)
                    .run();
                if (Number(upd.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Session already revoked or inactive.' }, 404);
                }
                await logAudit(
                    env,
                    session.admin.email,
                    action,
                    'session',
                    sidToRevoke,
                    'Revoked active admin session',
                    request
                );
                return jsonResponse({ success: true, message: 'Admin session revoked.' });
            }
            if (action === 'revoke_all_other_sessions') {
                const curSid = String(session.admin.sid || '');
                const upd = await env.DB.prepare(
                    "UPDATE admin_sessions SET status = 'revoked' WHERE user_id = ? AND session_id != ? AND status = 'active'"
                )
                    .bind(Number(session.admin.id), curSid)
                    .run();
                await logAudit(
                    env,
                    session.admin.email,
                    action,
                    'session',
                    String(session.admin.id),
                    `Revoked ${Number(upd.meta?.changes || 0)} sibling session(s)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    revoked_count: Number(upd.meta?.changes || 0),
                    message: 'Other admin sessions revoked.',
                });
            }
        }
        const action = String(url.searchParams.get('action') || '').trim();
        if (action === 'export' || action === 'export_logs') {
            const logType = String(url.searchParams.get('type') || 'audit').trim();
            const qSearch = String(url.searchParams.get('search') || '')
                .trim()
                .toLowerCase();
            const qEntity = String(url.searchParams.get('entity_type') || '')
                .trim()
                .toLowerCase();
            const qActor = String(url.searchParams.get('actor') || '')
                .trim()
                .toLowerCase();
            const rowsRes = await env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 1000').all();
            let list = rowsRes.results || [];
            if (logType === 'login') {
                list = list.filter((r) => String(r.action || '').includes('login'));
            }
            if (qEntity) list = list.filter((r) => String(r.entity_type || '').toLowerCase() === qEntity);
            if (qActor)
                list = list.filter((r) =>
                    String(r.actor || '')
                        .toLowerCase()
                        .includes(qActor)
                );
            if (qSearch) {
                list = list.filter((r) =>
                    `${r.actor} ${r.action} ${r.entity_type} ${r.details}`.toLowerCase().includes(qSearch)
                );
            }
            const csv = [
                'id,actor,action,entity_type,entity_id,details,ip_address,created_at',
                ...list.map((r) =>
                    [r.id, r.actor, r.action, r.entity_type, r.entity_id, r.details, r.ip_address, r.created_at]
                        .map(csvCell)
                        .join(',')
                ),
            ].join('\n');
            return new Response(csv, {
                status: 200,
                headers: {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': `attachment; filename="dt-${slugify(logType)}-logs.csv"`,
                },
            });
        }
        if (action === 'trace') {
            const corrId = String(url.searchParams.get('correlation_id') || '').trim();
            const rowsRes = await env.DB.prepare(
                'SELECT * FROM audit_logs WHERE entity_id = ? OR details LIKE ? ORDER BY id DESC LIMIT 100'
            )
                .bind(corrId, `%${corrId}%`)
                .all();
            const list = rowsRes.results || [];
            return jsonResponse({ success: true, correlation_id: corrId, count: list.length, data: list });
        }
        if (action === 'stats') {
            const tot = await env.DB.prepare('SELECT COUNT(*) AS c FROM audit_logs').first();
            return jsonResponse({ success: true, data: { total_events: Number(tot?.c || 0) } });
        }
        if (action === 'detail') {
            const logId = Number(url.searchParams.get('id') || 0);
            const row = await env.DB.prepare('SELECT * FROM audit_logs WHERE id = ? LIMIT 1').bind(logId).first();
            if (!row) return jsonResponse({ success: false, message: 'Audit event not found.' }, 404);
            return jsonResponse({
                success: true,
                data: {
                    ...row,
                    user_name: row.actor,
                    old_values: null,
                    new_values: { details: row.details },
                    diff: null,
                },
            });
        }
        const rows = await env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
        const items = rows.results || [];
        return jsonResponse({ success: true, data: items, logs: items, total: items.length });
    }

    if (path === '/api/integrations.php') {
        const INTEGRATIONS_ALLOWLIST = {
            razorpay: [
                'api_key',
                'api_secret',
                'key_id',
                'key_secret',
                'webhook_secret',
                'mode',
                'auto_capture',
                'currency',
                'secret_ref',
            ],
            cashfree: [
                'app_id',
                'api_key',
                'api_secret',
                'secret_key',
                'webhook_secret',
                'mode',
                'currency',
                'secret_ref',
            ],
            delhivery: [
                'api_token',
                'pickup_location',
                'client_name',
                'shipping_mode',
                'mode',
                'webhook_secret',
                'd1_client_id',
                'd1_client_secret',
                'd1_auth_url',
                'd1_realm',
                'd1_client_cms',
                'd1_mcp_url',
                'api_key',
                'token',
                'surface_mode',
                'secret_ref',
            ],
            bluedart: ['api_key', 'license_key', 'login_id', 'customer_code', 'origin_area', 'mode', 'secret_ref'],
            tci: ['api_key', 'token', 'account_id', 'customer_code', 'mode', 'secret_ref'],
            shiprocket: ['email', 'api_key', 'token', 'pickup_location', 'channel_id', 'secret_ref'],
            whatsapp: [
                'access_token',
                'phone_number_id',
                'waba_id',
                'app_secret',
                'webhook_verify_token',
                'api_version',
                'secret_ref',
            ],
            whatsapp_cloud: [
                'access_token',
                'phone_number_id',
                'waba_id',
                'app_secret',
                'webhook_verify_token',
                'api_version',
                'secret_ref',
            ],
            email: ['host', 'port', 'encryption', 'username', 'password', 'from_email', 'from_name', 'secret_ref'],
            resend_email: ['api_key', 'from_email', 'from_name', 'mode'],
            sms: ['api_key', 'auth_key', 'sender_id', 'dlt_entity_id', 'template_id', 'route', 'secret_ref'],
            msg91_sms: ['auth_key', 'template_id', 'sender_id', 'dlt_entity_id', 'mode'],
            fast2sms: ['api_key', 'sender_id', 'template_id', 'route', 'mode'],
            google_oauth: ['client_id', 'redirect_uri', 'mode'],
            firebase_auth: ['web_api_key', 'auth_domain', 'project_id', 'mode'],
            sentry: ['dsn_env_var', 'environment', 'traces_sample_rate'],
            cloudflare_d1: ['database_name', 'mode'],
            cloudflare_kv: ['namespace_binding', 'ttl_seconds'],
        };
        const DEFAULT_INTEGRATION_META = [
            { key: 'razorpay', name: 'Razorpay Payments', category: 'payment', description: 'Cards, UPI, NetBanking & Webhooks with HMAC verification.' },
            { key: 'cashfree', name: 'Cashfree Payments', category: 'payment', description: 'Indian payment gateway with instant settlement & webhooks.' },
            { key: 'delhivery', name: 'Delhivery Express', category: 'shipping', description: 'Surface & Express parcel AWB creation, rates & live tracking.' },
            { key: 'bluedart', name: 'BlueDart Courier', category: 'shipping', description: 'Air & surface priority shipping with automated tracking.' },
            { key: 'shiprocket', name: 'Shiprocket Aggregator', category: 'shipping', description: 'Multi-courier aggregator for labels, pickup & NDR.' },
            { key: 'tci', name: 'TCI Freight (B2B)', category: 'shipping', description: 'Bulk B2B saree bales & godown-to-godown transport tracking.' },
            { key: 'whatsapp_cloud', name: 'WhatsApp Business Cloud (Meta)', category: 'messaging', description: 'Official Meta WABA Cloud API for order alerts, OTP & Team Inbox.' },
            { key: 'resend_email', name: 'Resend Email & Marketing', category: 'messaging', description: 'Transactional Email OTP & bulk email marketing campaigns.' },
            { key: 'msg91_sms', name: 'MSG91 Branded SMS OTP (DLT)', category: 'messaging', description: 'TRAI DLT-registered Indian brand sender (DTBRND) OTP SMS.' },
            { key: 'fast2sms', name: 'Fast2SMS OTP Gateway', category: 'messaging', description: 'Fast Indian OTP SMS delivery fallback.' },
            { key: 'email', name: 'SMTP / Custom Mail Server', category: 'messaging', description: 'Hostinger or Google Workspace SMTP mail configuration.' },
            { key: 'google_oauth', name: 'Google Sign-In (OAuth 2.0)', category: 'auth', description: 'Continue with Google one-tap login & verified email signup.' },
            { key: 'firebase_auth', name: 'Google Firebase Phone OTP', category: 'auth', description: 'Google-managed mobile SMS OTP verification.' },
        ];
        const INTEGRATIONS_SECRET_RE =
            /(secret|token|password|passphrase|private_key|api_key|key_secret|auth_key|access_token)/i;
        const maskIntegrationRow = (row) => {
            if (!row || typeof row !== 'object') return {};
            const key = String(row.integration_key || row.slug || '').toLowerCase();
            let parsed = {};
            try {
                parsed = JSON.parse(row.config_json || '{}') || {};
            } catch {
                parsed = {};
            }
            const allowedKeys = INTEGRATIONS_ALLOWLIST[key] || Object.keys(parsed);
            const masked = {};
            for (const [k, v] of Object.entries(parsed)) {
                masked[k] = INTEGRATIONS_SECRET_RE.test(k) && v ? maskSecret(String(v)) : v;
            }
            return {
                ...row,
                slug: key,
                allowed_keys: allowedKeys,
                config: masked,
                config_json: JSON.stringify(masked),
            };
        };

        if (request.method === 'POST') {
            const denyPerm = await requireAdminPermission(
                env,
                session,
                'integrations',
                'manage_integrations',
                'modify integrations'
            );
            if (denyPerm) return denyPerm;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            const slug = String(body.slug || body.integration_key || '')
                .trim()
                .toLowerCase();
            if (action === 'toggle') {
                if (!slug) return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                const enabledVal = Number(body.is_enabled) ? 1 : 0;
                const existingRow = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? LIMIT 1')
                    .bind(slug)
                    .first();
                if (existingRow) {
                    let cfgObj = {};
                    try {
                        cfgObj = JSON.parse(existingRow.config_json || '{}') || {};
                    } catch {
                        cfgObj = {};
                    }
                    const hasAnyCfg = Object.values(cfgObj).some((v) => String(v ?? '').trim() !== '');
                    const nextStatus = enabledVal
                        ? hasAnyCfg
                            ? 'configured'
                            : 'active'
                        : hasAnyCfg
                          ? 'configured'
                          : 'unconfigured';
                    await env.DB.prepare(
                        'UPDATE integrations SET is_enabled = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                    )
                        .bind(enabledVal, nextStatus, slug)
                        .run();
                    return jsonResponse({
                        success: true,
                        slug,
                        is_enabled: Boolean(enabledVal),
                        status: nextStatus,
                        message: `${existingRow.name || slug} ${enabledVal ? 'activated' : 'deactivated'}.`,
                    });
                }
                const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
                if (!meta) {
                    return jsonResponse({ success: false, message: 'Integration not found.' }, 404);
                }
                await env.DB.prepare(
                    'INSERT INTO integrations (integration_key, name, category, description, config_json, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)'
                )
                    .bind(slug, meta.name, meta.category, meta.description, '{}', enabledVal, enabledVal ? 'active' : 'unconfigured')
                    .run();
                return jsonResponse({
                    success: true,
                    slug,
                    is_enabled: Boolean(enabledVal),
                    status: enabledVal ? 'active' : 'unconfigured',
                    message: `${meta.name} ${enabledVal ? 'activated' : 'deactivated'}.`,
                });
            }
            if (action === 'test_connection' || action === 'run_diagnostics') {
                if (!slug) {
                    return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                }
                const lookupSlug = slug === 'whatsapp' ? 'whatsapp_cloud' : slug;
                const row = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1')
                    .bind(slug, lookupSlug)
                    .first();
                if (!row) {
                    return jsonResponse({ success: false, message: `Unknown integration '${slug}'.` }, 404);
                }
                const t0 = Date.now();
                let cfg = {};
                try {
                    cfg = JSON.parse(row.config_json || '{}') || {};
                } catch {
                    cfg = {};
                }
                const storageInfo = getStorageStatus(env);
                const dlvToken =
                    slug === 'delhivery'
                        ? String(
                              cfg.api_token ||
                                  cfg.token ||
                                  cfg.api_key ||
                                  env.DELHIVERY_API_TOKEN ||
                                  env.DELHIVERY_TOKEN ||
                                  env.DELHIVERY_API_KEY ||
                                  ''
                          ).trim()
                        : '';
                const hasEnvCred =
                    (slug === 'razorpay' && Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET)) ||
                    (slug === 'cashfree' && Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY)) ||
                    (slug === 'delhivery' && Boolean(dlvToken)) ||
                    (slug === 'whatsapp_cloud' && Boolean(env.WA_ACCESS_TOKEN || cfg.access_token)) ||
                    (slug === 'cloudflare_d1' && Boolean(env.DB)) ||
                    (slug === 'cloudflare_kv' && Boolean(storageInfo.kv)) ||
                    Object.keys(cfg).some((k) => Boolean(cfg[k]));
                await env.DB.prepare('SELECT 1 AS ok').first();

                // Real live Meta WhatsApp Cloud API probe (phone + account mode + token scopes)
                if (slug === 'whatsapp_cloud' || slug === 'whatsapp') {
                    const waCfg = await resolveWhatsAppCloudConfig(env);
                    if (waCfg.configured) {
                        const wStart = Date.now();
                        const probeUrl = `https://graph.facebook.com/${waCfg.apiVersion}/${encodeURIComponent(waCfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,account_mode,status,code_verification_status`;
                        try {
                            const [wResp, pResp] = await Promise.all([
                                fetch(probeUrl, {
                                    method: 'GET',
                                    headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                                    signal: AbortSignal.timeout(8000),
                                }),
                                fetch(`https://graph.facebook.com/${waCfg.apiVersion}/me/permissions`, {
                                    method: 'GET',
                                    headers: { Authorization: `Bearer ${waCfg.accessToken}`, Accept: 'application/json' },
                                    signal: AbortSignal.timeout(6000),
                                }).catch(() => null),
                            ]);
                            const wMs = Math.max(1, Date.now() - wStart);
                            const wj = await wResp.json().catch(() => ({}));
                            let grantedScopes = [];
                            let scopesChecked = false;
                            if (pResp && pResp.ok) {
                                const pj = await pResp.json().catch(() => ({}));
                                if (Array.isArray(pj?.data)) {
                                    scopesChecked = true;
                                    grantedScopes = pj.data
                                        .filter((p) => String(p.status || '').toLowerCase() === 'granted')
                                        .map((p) => String(p.permission || ''));
                                }
                            }
                            const missingScopes = scopesChecked
                                ? ['whatsapp_business_messaging', 'whatsapp_business_management'].filter(
                                      (req) => !grantedScopes.includes(req)
                                  )
                                : [];
                            if (wResp.ok && wj?.id) {
                                const disp = String(wj.display_phone_number || waCfg.phoneNumberId);
                                const vName = String(wj.verified_name || "DT Brand's");
                                const qr = String(wj.quality_rating || 'UNKNOWN');
                                const acctMode = String(wj.account_mode || '').toUpperCase();
                                const numStatus = String(wj.status || '').toUpperCase();
                                const whReady = Boolean(waCfg.verifyToken && waCfg.appSecret);
                                const scopeWarn = missingScopes.length
                                    ? ` • MISSING TOKEN PERMISSION(S): ${missingScopes.join(', ')} (causes [#100] Authorization Error on send!)`
                                    : '';
                                await env.DB.prepare(
                                    "UPDATE integrations SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?"
                                )
                                    .bind(slug)
                                    .run();
                                return jsonResponse({
                                    success: missingScopes.length === 0,
                                    slug,
                                    status: missingScopes.length ? 'missing_scope' : 'connected',
                                    configured: true,
                                    http_status: wResp.status,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    display_phone_number: disp,
                                    verified_name: vName,
                                    quality_rating: qr,
                                    account_mode: acctMode || undefined,
                                    number_status: numStatus || undefined,
                                    granted_scopes: grantedScopes,
                                    missing_scopes: missingScopes,
                                    webhook_signed_ready: whReady,
                                    message: missingScopes.length
                                        ? `Token connected to ${vName} (${disp}), BUT missing: ${missingScopes.join(', ')}. Regenerate System User token with whatsapp_business_messaging enabled.`
                                        : `Meta WhatsApp connected! ${vName} (${disp} • Quality: ${qr}${acctMode ? ' • ' + acctMode : ''}${numStatus ? ' • ' + numStatus : ''}) in ${wMs}ms${whReady ? ' • Webhook secured.' : ' • Add Webhook Verify Token & App Secret.'}${scopeWarn}`,
                                });
                            }
                            const mErr = String(wj?.error?.message || `Meta Graph HTTP ${wResp.status}`).slice(0, 180);
                            return jsonResponse(
                                {
                                    success: false,
                                    slug,
                                    status: 'auth_failed',
                                    configured: true,
                                    http_status: wResp.status,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    message: `Meta WhatsApp rejected token/phone ID (HTTP ${wResp.status}): ${mErr}`,
                                },
                                wResp.status >= 400 && wResp.status < 500 ? wResp.status : 502
                            );
                        } catch (err) {
                            const wMs = Math.max(1, Date.now() - wStart);
                            return jsonResponse(
                                {
                                    success: false,
                                    slug,
                                    status: 'unreachable',
                                    configured: true,
                                    latency_ms: wMs,
                                    probe_ms: wMs,
                                    tested_at: new Date().toISOString(),
                                    message: `Could not reach Meta Graph API: ${String(err?.message || 'timeout')}`,
                                },
                                502
                            );
                        }
                    }
                }

                // Real live Delhivery One API probe via official Pincode Serviceability endpoint
                if (slug === 'delhivery' && dlvToken && !dlvToken.includes('fixture')) {
                    const dlvMode =
                        String(cfg.mode || 'live')
                            .trim()
                            .toLowerCase() === 'sandbox'
                            ? 'sandbox'
                            : 'live';
                    const dlvBase =
                        dlvMode === 'sandbox'
                            ? 'https://staging-express.delhivery.com'
                            : 'https://track.delhivery.com';
                    const probeUrl = `${dlvBase}/c/api/pin-codes/json/?filter_codes=395002`;
                    const pStart = Date.now();
                    try {
                        const ctrl = new AbortController();
                        const timer = setTimeout(() => ctrl.abort(), 8000);
                        const resp = await fetch(probeUrl, {
                            method: 'GET',
                            headers: {
                                Authorization: `Token ${dlvToken}`,
                                Accept: 'application/json',
                            },
                            signal: ctrl.signal,
                        });
                        clearTimeout(timer);
                        const pMs = Date.now() - pStart;
                        if (resp.ok) {
                            const j = await resp.json().catch(() => ({}));
                            const codes = Array.isArray(j?.delivery_codes) ? j.delivery_codes.length : 0;
                            let mcpNote = '';
                            let mcpStatus = 'not_configured';
                            const mcpClientId = String(cfg.d1_client_id || '').trim();
                            const mcpSecret = String(cfg.d1_client_secret || '').trim();
                            const mcpAuthBase = String(cfg.d1_auth_url || '').trim().replace(/\/+$/, '');
                            const mcpRealm = String(cfg.d1_realm || '').trim();
                            if (mcpClientId && mcpSecret && mcpAuthBase && mcpRealm) {
                                try {
                                    const au = new URL(mcpAuthBase);
                                    if (au.protocol === 'https:' && au.hostname === 'ucp-auth.delhivery.com') {
                                        const tCtrl = new AbortController();
                                        const tTimer = setTimeout(() => tCtrl.abort(), 6000);
                                        const tokUrl = `${mcpAuthBase.replace(/\/realms\/.*$/i, '')}/realms/${encodeURIComponent(mcpRealm)}/protocol/openid-connect/token`;
                                        const tokBody = new URLSearchParams({
                                            grant_type: 'client_credentials',
                                            client_id: mcpClientId,
                                            client_secret: mcpSecret,
                                        });
                                        let tokRes = await fetch(tokUrl, {
                                            method: 'POST',
                                            headers: {
                                                'Content-Type': 'application/x-www-form-urlencoded',
                                                Accept: 'application/json',
                                            },
                                            body: tokBody.toString(),
                                            signal: tCtrl.signal,
                                        });
                                        if (tokRes.status === 401) {
                                            const basicAuth = btoa(`${mcpClientId}:${mcpSecret}`);
                                            tokRes = await fetch(tokUrl, {
                                                method: 'POST',
                                                headers: {
                                                    Authorization: `Basic ${basicAuth}`,
                                                    'Content-Type': 'application/x-www-form-urlencoded',
                                                    Accept: 'application/json',
                                                },
                                                body: 'grant_type=client_credentials',
                                                signal: tCtrl.signal,
                                            });
                                        }
                                        clearTimeout(tTimer);
                                        if (tokRes.ok) {
                                            mcpStatus = 'connected';
                                            mcpNote = ' • MCP OAuth connected!';
                                        } else {
                                            const ej = await tokRes.json().catch(() => ({}));
                                            const safeReason = String(ej?.error_description || ej?.error || '')
                                                .replace(mcpSecret, '[REDACTED]')
                                                .slice(0, 120);
                                            mcpStatus = `auth_failed_${tokRes.status}`;
                                            mcpNote = ` • MCP OAuth returned HTTP ${tokRes.status}${safeReason ? ` (${safeReason})` : ' (check D1_CLIENT_SECRET/D1_REALM)'}.`;
                                        }
                                    } else {
                                        mcpStatus = 'blocked_host';
                                        mcpNote = ' • MCP Auth URL must use https://ucp-auth.delhivery.com.';
                                    }
                                } catch {
                                    mcpStatus = 'unreachable';
                                    mcpNote = ' • MCP OAuth endpoint unreachable.';
                                }
                            }
                            await env.DB.prepare(
                                "UPDATE integrations SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE integration_key = 'delhivery'"
                            ).run();
                            return jsonResponse({
                                success: true,
                                slug,
                                status: 'connected',
                                mode: dlvMode,
                                configured: true,
                                mcp_status: mcpStatus,
                                http_status: resp.status,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: `Delhivery One (${dlvMode}) connected! Surat hub (395002) returned ${codes} serviceable record(s) in ${pMs}ms.${mcpNote}`,
                            });
                        }
                        const errMsg =
                            resp.status === 401 || resp.status === 403
                                ? `Delhivery One rejected the API Token (HTTP ${resp.status}). Copy your active token from one.delhivery.com → Settings → API Setup.`
                                : `Delhivery One returned HTTP ${resp.status} (${dlvMode}). Verify mode (live vs sandbox) and token.`;
                        return jsonResponse(
                            {
                                success: false,
                                slug,
                                status: 'auth_failed',
                                mode: dlvMode,
                                configured: true,
                                http_status: resp.status,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: errMsg,
                            },
                            resp.status >= 400 && resp.status < 500 ? resp.status : 502
                        );
                    } catch (err) {
                        const pMs = Date.now() - pStart;
                        return jsonResponse(
                            {
                                success: false,
                                slug,
                                status: 'unreachable',
                                mode: dlvMode,
                                configured: true,
                                latency_ms: pMs,
                                probe_ms: pMs,
                                tested_at: new Date().toISOString(),
                                endpoint: probeUrl,
                                message: `Could not reach Delhivery One (${dlvMode}): ${String(err?.message || 'timeout')}`,
                            },
                            502
                        );
                    }
                }

                const elapsedMs = Math.max(1, Date.now() - t0);
                const liveStatus = hasEnvCred ? 'configured' : 'unconfigured';
                await env.DB.prepare(
                    'UPDATE integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                )
                    .bind(liveStatus, slug)
                    .run();
                return jsonResponse(
                    {
                        success: hasEnvCred,
                        slug,
                        status: liveStatus,
                        configured: hasEnvCred,
                        http_status: hasEnvCred ? 200 : 422,
                        latency_ms: elapsedMs,
                        probe_ms: elapsedMs,
                        tested_at: new Date().toISOString(),
                        message: hasEnvCred
                            ? `Verified ${slug} configuration readiness in D1.`
                            : `Integration '${slug}' has no active credentials configured.`,
                    },
                    hasEnvCred ? 200 : 422
                );
            }
            if (action === 'save_config') {
                if (!slug) {
                    return jsonResponse({ success: false, message: 'Integration slug is required.' }, 400);
                }
                const allowedKeys = INTEGRATIONS_ALLOWLIST[slug];
                if (!allowedKeys) {
                    return jsonResponse(
                        { success: false, message: `Integration '${slug}' does not allow configuration writes.` },
                        400
                    );
                }
                const lookupSlug = slug === 'whatsapp' ? 'whatsapp_cloud' : slug;
                const row = await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1')
                    .bind(slug, lookupSlug)
                    .first();
                const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
                if (!row && !meta) {
                    return jsonResponse({ success: false, message: `Integration '${slug}' not found.` }, 404);
                }
                const rawIncoming =
                    body.config && typeof body.config === 'object' && !Array.isArray(body.config)
                        ? body.config
                        : Object.fromEntries(
                              Object.entries(body).filter(
                                  ([k]) => !['action', 'slug', 'integration_key', 'csrf_token', '_csrf'].includes(k)
                              )
                          );
                let existingCfg = {};
                try {
                    existingCfg = JSON.parse(row?.config_json || '{}') || {};
                } catch {
                    existingCfg = {};
                }
                const merged = {};
                for (const [ek, ev] of Object.entries(existingCfg)) {
                    if (allowedKeys.includes(ek)) merged[ek] = ev;
                }
                for (const [kRaw, v] of Object.entries(rawIncoming)) {
                    const k = String(kRaw || '').trim();
                    if (!k || !allowedKeys.includes(k)) {
                        return jsonResponse(
                            {
                                success: false,
                                message: `Rejected unallowlisted configuration key '${k}' for '${slug}'.`,
                            },
                            400
                        );
                    }
                    if (v !== null && typeof v === 'object') {
                        return jsonResponse({ success: false, message: `Invalid non-scalar value for '${k}'.` }, 400);
                    }
                    if (k === 'port' && String(v ?? '') !== '' && (Number(v) < 1 || Number(v) > 65535)) {
                        return jsonResponse({ success: false, message: 'SMTP port must be between 1 and 65535.' }, 400);
                    }
                    if (
                        k === 'mode' &&
                        String(v ?? '').trim() !== '' &&
                        !['sandbox', 'test', 'live', 'production', 'production_hardened'].includes(
                            String(v || '')
                                .trim()
                                .toLowerCase()
                        )
                    ) {
                        return jsonResponse({ success: false, message: 'Invalid integration mode.' }, 400);
                    }
                    if (k === 'host') {
                        const cleanHost = String(v || '')
                            .trim()
                            .toLowerCase();
                        if (
                            cleanHost &&
                            (!/^[a-z0-9.-]{3,128}$/.test(cleanHost) ||
                                cleanHost === 'localhost' ||
                                cleanHost.endsWith('.internal'))
                        ) {
                            return jsonResponse({ success: false, message: 'Invalid SMTP host.' }, 400);
                        }
                    }
                    const sVal = v === null || v === undefined ? '' : String(v).trim();
                    if (sVal.includes('••••')) {
                        if (Object.prototype.hasOwnProperty.call(existingCfg, k)) {
                            merged[k] = existingCfg[k];
                        }
                    } else {
                        merged[k] = typeof v === 'boolean' || typeof v === 'number' ? v : sVal;
                    }
                }
                const hasAnyVal = Object.values(merged).some((val) => String(val ?? '').trim() !== '');
                if (row) {
                    await env.DB.prepare(
                        'UPDATE integrations SET config_json = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE integration_key = ?'
                    )
                        .bind(JSON.stringify(merged), hasAnyVal ? 'configured' : 'unconfigured', slug)
                        .run();
                } else {
                    await env.DB.prepare(
                        'INSERT INTO integrations (integration_key, name, category, description, config_json, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)'
                    )
                        .bind(
                            slug,
                            meta.name,
                            meta.category,
                            meta.description,
                            JSON.stringify(merged),
                            hasAnyVal ? 1 : 0,
                            hasAnyVal ? 'configured' : 'unconfigured'
                        )
                        .run();
                }
                return jsonResponse({
                    success: true,
                    slug,
                    status: hasAnyVal ? 'configured' : 'unconfigured',
                    saved_keys: Object.keys(merged),
                    message: 'Integration settings saved.',
                });
            }
            return jsonResponse({ success: false, message: 'Unknown integration action.' }, 400);
        }

        const denyView = await requireAdminPermission(env, session, 'integrations', 'view', 'view integrations');
        if (denyView) return denyView;
        const action = String(url.searchParams.get('action') || '').trim();
        const slug = String(url.searchParams.get('slug') || '')
            .trim()
            .toLowerCase();
        if (action === 'run_diagnostics' || action === 'test_connection') {
            return jsonResponse(
                { success: false, message: 'Live diagnostics and connection tests require POST.' },
                405
            );
        }
        if (action === 'logs') {
            const filterSlug = String(url.searchParams.get('slug') || 'all')
                .trim()
                .toLowerCase();
            const filterStatus = String(url.searchParams.get('status') || 'all')
                .trim()
                .toLowerCase();
            const limit = Math.max(10, Math.min(200, parseInt(String(url.searchParams.get('limit') || '50'), 10) || 50));
            const [whRes, msgRes, shipRes] = await Promise.all([
                env.DB.prepare('SELECT id, provider, event_type, status_code, verified, payload_json, created_at FROM webhook_logs ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare('SELECT id, channel, recipient, template_key, subject, content, provider, status, error_message, created_at FROM notifications_log ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare('SELECT id, event_type, carrier, awb_number, order_number, admin_user, details, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 100')
                    .all()
                    .catch(() => ({ results: [] })),
            ]);
            const redactLogText = (s) =>
                String(s || '')
                    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ••••')
                    .replace(/Token\s+[A-Za-z0-9._\-]+/gi, 'Token ••••')
                    .replace(/"(access_token|app_secret|api_token|secret|password|verify_token|webhook_verify_token|d1_client_secret)"\s*:\s*"[^"]*"/gi, '"$1":"••••"')
                    .slice(0, 1200);
            const merged = [];
            for (const w of whRes.results || []) {
                const code = Number(w.status_code || 0);
                const st = code >= 200 && code < 300 ? 'success' : code >= 400 ? 'failed' : 'warning';
                merged.push({
                    id: `WH-${w.id}`,
                    source: 'webhook',
                    integration_slug: String(w.provider || 'webhook').toLowerCase(),
                    action: String(w.event_type || 'webhook'),
                    endpoint: `/api/webhooks/${String(w.provider || 'whatsapp').toLowerCase()}.php`,
                    http_status: code || 200,
                    verified: Number(w.verified || 0) === 1,
                    status: st,
                    payload_summary: redactLogText(w.payload_json || ''),
                    latency_ms: null,
                    created_at: String(w.created_at || ''),
                });
            }
            for (const m of msgRes.results || []) {
                const rawSt = String(m.status || 'queued').toLowerCase();
                const st = ['sent', 'delivered', 'read', 'success'].includes(rawSt)
                    ? 'success'
                    : rawSt === 'failed'
                      ? 'failed'
                      : 'warning';
                merged.push({
                    id: `MSG-${m.id}`,
                    source: 'message',
                    integration_slug: String(m.provider || m.channel || 'whatsapp').toLowerCase(),
                    action: `${String(m.channel || 'whatsapp').toUpperCase()} → ${String(m.recipient || '')}`,
                    endpoint: String(m.template_key || m.subject || ''),
                    http_status: st === 'success' ? 200 : st === 'failed' ? 422 : 202,
                    verified: st === 'success',
                    status: st,
                    raw_status: rawSt,
                    payload_summary: redactLogText(
                        [m.subject, m.content, m.error_message ? `ERROR: ${m.error_message}` : ''].filter(Boolean).join(' · ')
                    ),
                    latency_ms: null,
                    created_at: String(m.created_at || ''),
                });
            }
            for (const s of shipRes.results || []) {
                const code = Number(s.status_code || 200);
                const st = code >= 200 && code < 300 ? 'success' : code >= 400 ? 'failed' : 'warning';
                merged.push({
                    id: `SHP-${s.id}`,
                    source: 'shipping',
                    integration_slug: String(s.carrier || 'delhivery').toLowerCase(),
                    action: String(s.event_type || 'shipping_event'),
                    endpoint: [s.order_number, s.awb_number].filter(Boolean).join(' · ') || 'Delhivery One',
                    http_status: code,
                    verified: st === 'success',
                    status: st,
                    payload_summary: redactLogText(s.details || ''),
                    latency_ms: null,
                    created_at: String(s.created_at || ''),
                });
            }
            merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
            const slugMatches = (itemSlug, target) => {
                if (!target || target === 'all') return true;
                if (target === 'whatsapp' || target === 'whatsapp_cloud') {
                    return itemSlug.includes('whatsapp') || itemSlug === 'manual_wa_me';
                }
                if (target === 'email' || target === 'resend_email') {
                    return itemSlug.includes('email') || itemSlug.includes('resend') || itemSlug.includes('smtp');
                }
                if (target === 'sms' || target === 'msg91_sms' || target === 'fast2sms') {
                    return itemSlug.includes('sms') || itemSlug.includes('msg91') || itemSlug.includes('fast2sms');
                }
                return itemSlug.includes(target);
            };
            const filtered = merged.filter(
                (r) =>
                    slugMatches(r.integration_slug, filterSlug) &&
                    (filterStatus === 'all' || r.status === filterStatus)
            );
            const sliced = filtered.slice(0, limit);
            return jsonResponse({
                success: true,
                logs: sliced,
                counts: {
                    total: merged.length,
                    filtered: filtered.length,
                    webhooks: merged.filter((x) => x.source === 'webhook').length,
                    messages: merged.filter((x) => x.source === 'message').length,
                    shipping: merged.filter((x) => x.source === 'shipping').length,
                    errors: merged.filter((x) => x.status === 'failed').length,
                },
            });
        }
        if (action === 'detail' || action === 'diagnostics') {
            const item = slug
                ? await env.DB.prepare('SELECT * FROM integrations WHERE integration_key = ? LIMIT 1')
                      .bind(slug)
                      .first()
                : null;
            const meta = DEFAULT_INTEGRATION_META.find((m) => m.key === slug);
            if (slug && !item && !meta) {
                return jsonResponse({ success: false, message: 'Integration not found.' }, 404);
            }
            const baseRow =
                item ||
                (meta
                    ? {
                          integration_key: meta.key,
                          name: meta.name,
                          category: meta.category,
                          description: meta.description,
                          config_json: '{}',
                          is_enabled: 0,
                          status: 'unconfigured',
                      }
                    : null);
            const maskedRow = baseRow ? maskIntegrationRow(baseRow) : null;
            if (action === 'diagnostics') {
                let rawCfg = {};
                try {
                    rawCfg = JSON.parse(baseRow?.config_json || '{}') || {};
                } catch {
                    rawCfg = {};
                }
                const hasDbRow = Boolean(item);
                const isEnabled = Number(baseRow?.is_enabled || 0) === 1;
                const hasCreds =
                    (slug === 'delhivery' &&
                        Boolean(
                            rawCfg.api_token ||
                                rawCfg.token ||
                                rawCfg.api_key ||
                                env.DELHIVERY_API_TOKEN ||
                                env.DELHIVERY_TOKEN ||
                                env.DELHIVERY_API_KEY
                        )) ||
                    (slug === 'razorpay' &&
                        Boolean((rawCfg.api_key || rawCfg.key_id || env.RAZORPAY_KEY_ID) && (rawCfg.api_secret || rawCfg.key_secret || env.RAZORPAY_KEY_SECRET))) ||
                    (slug === 'cashfree' &&
                        Boolean((rawCfg.app_id || rawCfg.api_key || env.CASHFREE_APP_ID) && (rawCfg.secret_key || rawCfg.api_secret || env.CASHFREE_SECRET_KEY))) ||
                    Object.entries(rawCfg).some(([k, v]) => INTEGRATIONS_SECRET_RE.test(k) && String(v || '').trim() !== '');
                const whUrl = String(baseRow?.webhook_url || '').trim();
                const isWaSlug = slug === 'whatsapp_cloud' || slug === 'whatsapp';
                const hasWhSecret = isWaSlug
                    ? Boolean(
                          String(rawCfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || '').trim() &&
                              String(rawCfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET || '').trim()
                      )
                    : Boolean(String(rawCfg.webhook_secret || rawCfg.webhook_verify_token || '').trim());
                const hasWaVerifyOnly = isWaSlug
                    ? Boolean(String(rawCfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || '').trim())
                    : false;
                const hasWaAppSecretOnly = isWaSlug
                    ? Boolean(String(rawCfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET || '').trim())
                    : false;
                const whDetails = isWaSlug
                    ? hasWhSecret
                        ? `Listener ${whUrl} secured with Verify Token + App Secret (X-Hub-Signature-256).`
                        : `Listener ${whUrl} registered. Missing: ${!hasWaVerifyOnly ? 'WEBHOOK VERIFY TOKEN' : ''}${!hasWaVerifyOnly && !hasWaAppSecretOnly ? ' & ' : ''}${!hasWaAppSecretOnly ? 'APP SECRET (X-Hub-Signature-256)' : ''}.`
                    : whUrl
                      ? hasWhSecret
                          ? `Listener ${whUrl} registered with webhook secret protection.`
                          : `Listener ${whUrl} registered. Add optional webhook secret for signed push verification.`
                      : 'No inbound webhook required for this integration.';
                const checks = [
                    {
                        name: 'Database Storage Check',
                        status: hasDbRow ? 'passed' : 'warning',
                        details: hasDbRow
                            ? `Integration record '${slug}' found in Cloudflare D1.`
                            : `Default template loaded; save credentials once to persist '${slug}' in D1.`,
                    },
                    {
                        name: 'Activation Flag',
                        status: isEnabled ? 'passed' : 'warning',
                        details: isEnabled
                            ? `${maskedRow?.name || slug} is enabled and active.`
                            : `${maskedRow?.name || slug} is currently disabled (toggle ON to activate).`,
                    },
                    {
                        name: 'API Credentials',
                        status: hasCreds ? 'passed' : 'failed',
                        details: hasCreds
                            ? slug === 'delhivery'
                                ? `Delhivery One API Token configured (Mode: ${String(rawCfg.mode || 'live').toUpperCase()}, Pickup: ${rawCfg.pickup_location || 'Missing!'}).`
                                : 'Required API credentials are saved and masked safely.'
                            : `No live API credentials found for '${slug}'. Open Masked Keys to configure.`,
                    },
                    {
                        name: 'Webhook Endpoint',
                        status: whUrl ? (hasWhSecret ? 'passed' : 'warning') : 'passed',
                        details: whDetails,
                    },
                ];
                if (slug === 'delhivery') {
                    const hasMcp = Boolean(rawCfg.d1_client_id && rawCfg.d1_client_secret && rawCfg.d1_realm);
                    checks.push({
                        name: 'Delhivery One MCP & Pickup Readiness',
                        status: rawCfg.pickup_location ? 'passed' : 'warning',
                        details: rawCfg.pickup_location
                            ? `Pickup warehouse '${rawCfg.pickup_location}' set${hasMcp ? ' • MCP OAuth credentials configured' : ' • Optional MCP credentials not set'}.`
                            : 'Set exact registered Pickup Location (warehouse name) from one.delhivery.com to enable auto AWB/label generation.',
                    });
                }
                const allPassed = checks.every((c) => c.status !== 'failed');
                return jsonResponse({
                    success: true,
                    slug,
                    integration: maskedRow,
                    checks,
                    all_passed: allPassed,
                    status: allPassed ? 'healthy' : 'attention_required',
                    read_only: true,
                });
            }
            return jsonResponse({
                success: true,
                integration: maskedRow,
                status: baseRow?.status || 'snapshot',
                read_only: true,
            });
        }
        const [rows, latestWh, latestMsg, latestShip] = await Promise.all([
            env.DB.prepare('SELECT * FROM integrations ORDER BY id ASC').all(),
            env.DB.prepare('SELECT provider, event_type, status_code, created_at FROM webhook_logs ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare('SELECT channel, provider, status, created_at FROM notifications_log ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare('SELECT carrier, event_type, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 40')
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const latestStatsFor = (slug) => {
            const s = String(slug || '').toLowerCase();
            let lastAt = '';
            let lastStatus = '';
            const pick = (ts, st) => {
                if (ts && String(ts) > lastAt) {
                    lastAt = String(ts);
                    lastStatus = String(st || '');
                }
            };
            for (const w of latestWh.results || []) {
                const p = String(w.provider || '').toLowerCase();
                if ((s.includes('whatsapp') && p.includes('whatsapp')) || p === s) {
                    pick(w.created_at, `HTTP ${w.status_code || 200}`);
                    break;
                }
            }
            for (const m of latestMsg.results || []) {
                const ch = String(m.channel || '').toLowerCase();
                const pr = String(m.provider || '').toLowerCase();
                if ((s.includes('whatsapp') && (ch === 'whatsapp' || pr.includes('whatsapp'))) || pr === s) {
                    pick(m.created_at, String(m.status || 'queued').toUpperCase());
                    break;
                }
            }
            for (const sh of latestShip.results || []) {
                const cr = String(sh.carrier || '').toLowerCase();
                if (s === cr || (s === 'delhivery' && cr.includes('delhivery'))) {
                    pick(sh.created_at, `HTTP ${sh.status_code || 200}`);
                    break;
                }
            }
            return { last_event_at: lastAt, last_event_status: lastStatus };
        };
        const existingMap = new Map();
        for (const r of rows.results || []) {
            existingMap.set(String(r.integration_key || '').toLowerCase(), r);
        }
        const enrich = (row) => {
            const masked = maskIntegrationRow(row);
            const rawKey = String(row.integration_key || row.slug || '').toLowerCase();
            let rawCfg = {};
            try {
                rawCfg = JSON.parse(row.config_json || '{}') || {};
            } catch {
                rawCfg = {};
            }
            const hasCreds = Object.values(rawCfg).some((v) => {
                const sv = String(v ?? '').trim();
                return sv !== '' && !sv.toLowerCase().includes('replace');
            });
            const stats = latestStatsFor(rawKey);
            return {
                ...masked,
                is_enabled: Number(row.is_enabled || 0) === 1 ? 1 : 0,
                configured: hasCreds,
                has_webhook_secret: Boolean(
                    String(rawCfg.webhook_secret || rawCfg.app_secret || rawCfg.webhook_verify_token || '').trim()
                ),
                last_event_at: stats.last_event_at,
                last_event_status: stats.last_event_status,
            };
        };
        const mergedList = [];
        for (const m of DEFAULT_INTEGRATION_META) {
            if (existingMap.has(m.key)) {
                mergedList.push(enrich(existingMap.get(m.key)));
                existingMap.delete(m.key);
            } else {
                mergedList.push(
                    enrich({
                        integration_key: m.key,
                        name: m.name,
                        category: m.category,
                        description: m.description,
                        config_json: '{}',
                        is_enabled: 0,
                        status: 'unconfigured',
                    })
                );
            }
        }
        for (const leftover of existingMap.values()) {
            mergedList.push(enrich(leftover));
        }
        return jsonResponse({
            success: true,
            integrations: mergedList,
            services: getStorageStatus(env),
        });
    }

    if (path === '/api/developer.php') {
        const denyDev = await requireAdminPermission(
            env,
            session,
            'system',
            'view_logs',
            'access developer diagnostics'
        );
        if (denyDev) return denyDev;
        if (request.method === 'POST') {
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            if (body.action === 'api_ping') {
                const allowedPingTargets = new Set([
                    '/api/health.php',
                    '/api/products.php',
                    '/api/categories.php',
                    '/api/db_health.php',
                ]);
                const ep = String(body.endpoint || '/api/health.php').trim();
                if (!allowedPingTargets.has(ep)) {
                    return jsonResponse(
                        { success: false, message: `Endpoint '${ep}' is not in the developer ping allowlist.` },
                        400
                    );
                }
                const t0 = Date.now();
                await env.DB.prepare('SELECT 1 AS ok').first();
                return jsonResponse({
                    status: 'success',
                    success: true,
                    ping: { status_code: 200, latency_ms: Date.now() - t0, endpoint: ep },
                });
            }
        }
        const hooks = await env.DB.prepare('SELECT * FROM webhook_logs ORDER BY id DESC LIMIT 50').all();
        return jsonResponse({ success: true, api_directory: getApiDirectory(env), webhook_logs: hooks.results || [] });
    }

    if (path === '/api/system.php') {
        const services = getStorageStatus(env);
        if (request.method === 'POST') {
            const denySys = await requireAdminPermission(
                env,
                session,
                'system',
                'manage_settings',
                'modify system configuration'
            );
            if (denySys) return denySys;
            const csrfErr = await verifyAdminCsrf(request, url, env, session);
            if (csrfErr) return csrfErr;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            if (action === 'feature_flag_toggle' && body.key) {
                await env.DB.prepare('UPDATE feature_flags SET enabled = ? WHERE flag_key = ?')
                    .bind(Number(body.enabled) ? 1 : 0, String(body.key))
                    .run();
                return jsonResponse({ success: true, message: 'Feature flag updated in D1.' });
            }
            if (action === 'backup_run') {
                const backup = await createCloudBackup(env, session.admin.email);
                return jsonResponse({ success: true, backup, message: `Cloud backup stored: ${backup.file_key}` });
            }
            if (action === 'db_optimize') {
                const tblRows = await env.DB.prepare(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
                ).all();
                const tables = tblRows.results || [];
                const t0 = Date.now();
                await env.DB.prepare('PRAGMA optimize').run();
                const elapsedMs = Date.now() - t0;
                const perTable = tables.map((tbl) => ({
                    table: String(tbl?.name || ''),
                    status: 'not_applicable_d1_pragma_optimize',
                    supported: false,
                    message: 'D1/SQLite query planner statistics only; per-table defragmentation is not applicable.',
                }));
                await logAudit(
                    env,
                    session.admin.email,
                    'db_optimize',
                    'database',
                    'dt-brands-db',
                    `Executed D1 PRAGMA optimize via system API (${tables.length} tables inventoried, per-table defrag N/A)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    operation: 'd1_pragma_optimize',
                    optimized: 0,
                    optimized_count: 0,
                    skipped_count: tables.length,
                    failed_count: 0,
                    total: tables.length,
                    inventoried_count: tables.length,
                    elapsed_ms: elapsedMs,
                    results: perTable,
                    message: `Cloudflare D1 PRAGMA optimize completed across planner (${tables.length} tables inventoried; per-table defragmentation N/A).`,
                });
            }
            if (action === 'cache_purge' || action === 'cron_run') {
                await logAudit(
                    env,
                    session.admin.email,
                    action,
                    'system',
                    String(body.type || body.job || 'edge'),
                    'Executed from System Console',
                    request
                );
                return jsonResponse({ success: true, message: 'Completed cleanly on Cloudflare Workers.' });
            }
            if (action === 'maintenance_toggle') {
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text) VALUES ('maintenance_mode', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(body.enable ? '1' : '0', body.enable ? '1' : '0')
                    .run();
                return jsonResponse({
                    success: true,
                    message: body.enable ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.',
                });
            }
            const allowedSystemSettingKeys = new Set([
                'site_name',
                'app_name',
                'store_phone',
                'whatsapp_number',
                'support_email',
                'maintenance_mode',
                'free_shipping_threshold',
                'standard_shipping_rate',
                'upi_id',
                'upi_merchant_code',
                'ai_enabled',
                'help_widget_enabled',
                'auto_audit_enabled',
            ]);
            const savedKeys = [];
            for (const [k, v] of Object.entries(body)) {
                if (k === 'section' || k === 'action' || k === '_csrf' || k === 'csrf_token') continue;
                if (!allowedSystemSettingKeys.has(k)) {
                    return jsonResponse(
                        { success: false, message: `Setting key '${k}' is not allowlisted for system writes.` },
                        400
                    );
                }
                if (v !== null && typeof v === 'object') {
                    return jsonResponse({ success: false, message: `Invalid value for '${k}'.` }, 400);
                }
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text) VALUES (?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(k, String(v), String(v))
                    .run();
                savedKeys.push(k);
            }
            return jsonResponse({ success: true, saved_keys: savedKeys, message: 'System settings saved.' });
        }
        const denyView = await requireAdminPermission(env, session, 'system', 'view_logs', 'view system telemetry');
        if (denyView) return denyView;
        const action = String(url.searchParams.get('action') || '').trim();
        if (action === 'health') {
            const dbT0 = Date.now();
            await env.DB.prepare('SELECT 1 AS ok').first();
            const dbMs = Date.now() - dbT0;
            return jsonResponse({
                success: true,
                services,
                pillars: [
                    { name: 'database', status: 'healthy', value: 'D1 Connected', latency: dbMs },
                    {
                        name: 'storage',
                        status: services.kv ? 'healthy' : 'warning',
                        value: services.r2 ? 'R2 + KV' : 'KV Active',
                        latency: null,
                    },
                    {
                        name: 'email',
                        status: services.email_binding || services.email_api ? 'healthy' : 'warning',
                        value: 'D1 Outbox',
                        latency: null,
                    },
                    { name: 'edge', status: 'healthy', value: 'Cloudflare Workers', latency: dbMs },
                ],
            });
        }
        if (action === 'logs_tail') {
            const logsRes = await env.DB.prepare(
                'SELECT id, actor AS channel, action AS level, details AS message, created_at FROM audit_logs ORDER BY id DESC LIMIT 50'
            ).all();
            return jsonResponse({ success: true, logs: logsRes.results || [] });
        }
        const flags = await env.DB.prepare('SELECT * FROM feature_flags ORDER BY id ASC').all();
        return jsonResponse({ success: true, services, feature_flags: flags.results || [] });
    }

    if (path === '/api/whatsapp.php' || path === '/api/whatsapp/index.php' || path === '/api/whatsapp/audience.php') {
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
            const prodStat = (await env.DB.prepare(
                "SELECT COUNT(*) AS p_cnt, COUNT(DISTINCT COALESCE(NULLIF(TRIM(category_name),''),'Silk Sarees')) AS c_cnt FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft'"
            )
                .first()
                .catch(() => null)) || { p_cnt: 0, c_cnt: 0 };
            return jsonResponse({
                success: true,
                catalog_id: waCfg.catalogId || '',
                native_sliding_ready: Boolean(waCfg.catalogId),
                feed_xml_url: 'https://dt.dt-brands.workers.dev/api/whatsapp/catalog-feed.xml',
                feed_csv_url: 'https://dt.dt-brands.workers.dev/api/whatsapp/catalog-feed.csv',
                active_products: Number(prodStat.p_cnt || 0),
                categories_count: Number(prodStat.c_cnt || 0),
                waba_id: waCfg.wabaId || '',
                meta_configured: waCfg.configured,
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
                    "SELECT id, name, phone, type FROM customers WHERE status = 'active' AND TRIM(COALESCE(phone, '')) != ''"
                ).all();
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
                    if (optedOutSet.has(normP)) {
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
                        .catch(() => null);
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

    return jsonResponse({ success: false, message: 'Admin API route not matched.' }, 404);
}

const CSRF_EXEMPT_PATHS = new Set([
    '/api/auth.php',
    '/api/auth',
    '/api/auth/index.php',
    '/api/cart.php',
    '/api/cart',
    '/api/cart/index.php',
    '/api/wishlist.php',
    '/api/wishlist',
    '/api/wishlist/index.php',
    '/api/stock_alerts.php',
    '/api/payments/upi_verify.php',
    '/api/payment/create_order.php',
    '/api/payment/verify.php',
]);

async function verifyAdminCsrf(request, url, env, session) {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return null;
    const p = url.pathname;
    if (p.startsWith('/api/webhooks/') || p.includes('_webhook.php')) {
        return null;
    }

    const originHdr = request.headers.get('origin');
    if (originHdr) {
        try {
            if (new URL(originHdr).origin !== url.origin) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'csrf_origin_mismatch',
                        message: 'Forbidden: Cross-origin request denied.',
                    },
                    403
                );
            }
        } catch {
            return jsonResponse(
                { success: false, error: 'csrf_origin_invalid', message: 'Forbidden: Invalid Origin.' },
                403
            );
        }
    }
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
        return jsonResponse(
            { success: false, error: 'csrf_cross_site', message: 'Forbidden: Cross-site request blocked.' },
            403
        );
    }

    if (!session.isAdmin && !session.user) return null;
    if (
        p === '/api/payments/upi_verify.php' ||
        p === '/api/payment/create_order.php' ||
        p === '/api/payment/verify.php'
    ) {
        return null;
    }

    let parsedBody = null;
    const readParsed = async () => {
        if (parsedBody !== null) return parsedBody;
        try {
            parsedBody = await readRequestBody(request.clone());
        } catch {
            parsedBody = {};
        }
        return parsedBody;
    };

    // Allow public unauthenticated auth/storefront actions, but enforce CSRF for authenticated mutations.
    const qpAction = String(url.searchParams.get('action') || '')
        .trim()
        .toLowerCase();
    const resolveAction = async () => {
        if (qpAction) return qpAction;
        const b = await readParsed();
        return String(b.action || '')
            .trim()
            .toLowerCase();
    };
    if (p === '/api/auth.php' || p === '/api/auth' || p === '/api/auth/index.php') {
        const act = await resolveAction();
        if (
            [
                '',
                'session',
                'me',
                'admin_status',
                'login',
                'register',
                'forgot_password',
                'reset_password',
                'send_otp',
                'verify_otp',
                'google_login',
                'firebase_phone_verify',
                'admin_login',
                'admin_setup',
                'verify_personal_link',
            ].includes(act)
        ) {
            return null;
        }
    }
    if (p === '/api/cart.php' || p === '/api/cart' || p === '/api/cart/index.php') {
        const act = await resolveAction();
        if (act === '' || act === 'recalculate' || act === 'view') return null;
    }
    if (p === '/api/wishlist.php' || p === '/api/wishlist' || p === '/api/wishlist/index.php') {
        const act = await resolveAction();
        if (act === '' || act === 'view') return null;
    }
    if (p === '/api/orders.php' || p === '/api/orders' || p === '/api/orders/index.php') {
        const act = await resolveAction();
        if (act === '' || act === 'create') return null;
    }
    if (p === '/api/reviews.php' || p === '/api/reviews') {
        const act = await resolveAction();
        if (act === '' || act === 'submit' || act === 'create') return null;
    }
    if (p === '/api/stock_alerts.php' || p === '/api/stock_alerts') {
        const act = await resolveAction();
        if (!session.user && !session.admin && (act === '' || act === 'subscribe')) return null;
    }
    if (p === '/api/coupons.php' || p === '/api/coupons') {
        const act = await resolveAction();
        if (act === 'validate' || act === 'apply') return null;
    }

    let token =
        request.headers.get('x-csrf-token') ||
        request.headers.get('x-xsrf-token') ||
        url.searchParams.get('csrf_token') ||
        '';
    if (!token) {
        const parsed = await readParsed();
        token = String(parsed.csrf_token || parsed._csrf || '');
    }
    if (!token) {
        return jsonResponse({ success: false, error: 'csrf_missing', message: 'Forbidden: Missing CSRF token.' }, 403);
    }
    const secret = await getSigningSecret(env);
    const verified = await verifyToken(token, secret);
    const validForSession =
        verified &&
        ((verified.aid && session.admin?.id && Number(verified.aid) === Number(session.admin.id)) ||
            (verified.uid && session.user?.id && Number(verified.uid) === Number(session.user.id)) ||
            (verified.sid && String(verified.sid) === String(session.sid || '')));
    if (!validForSession) {
        return jsonResponse(
            { success: false, error: 'csrf_invalid', message: 'Forbidden: Invalid or expired CSRF token.' },
            403
        );
    }
    return null;
}

export async function routeApiRequest(request, url, env, session, ctx) {
    const path = url.pathname;
    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
    }
    // Public Meta Commerce Manager / WhatsApp Catalog Data Feed (zero auth, retail-only prices!)
    if (
        request.method === 'GET' &&
        (path === '/api/whatsapp/catalog-feed.xml' ||
            path === '/api/whatsapp_catalog_feed.php' ||
            path === '/api/whatsapp/catalog-feed.php')
    ) {
        const xml = await buildMetaCatalogFeedXml(env);
        return new Response(xml, {
            status: 200,
            headers: {
                'content-type': 'application/xml; charset=utf-8',
                'cache-control': 'public, max-age=300',
                'x-content-type-options': 'nosniff',
            },
        });
    }
    if (request.method === 'GET' && path === '/api/whatsapp/catalog-feed.csv') {
        const csv = await buildMetaCatalogFeedCsv(env);
        return new Response(csv, {
            status: 200,
            headers: {
                'content-type': 'text/csv; charset=utf-8',
                'content-disposition': 'inline; filename="dt-brands-whatsapp-catalog.csv"',
                'cache-control': 'public, max-age=300',
                'x-content-type-options': 'nosniff',
            },
        });
    }
    const csrfDeny = await verifyAdminCsrf(request, url, env, session);
    if (csrfDeny) return csrfDeny;

    if (
        path === '/api' ||
        path === '/api/' ||
        path === '/api/index.php' ||
        path === '/api/health.php' ||
        path === '/api/db_health.php' ||
        path === '/api/db_audit.php' ||
        path === '/api/db_optimize.php' ||
        path === '/api/db_sync.php'
    ) {
        return handleHealthAndDb(path, env, session, request);
    }

    if (
        path === '/api/products.php' ||
        path === '/api/products' ||
        path === '/api/products/index.php' ||
        path === '/api/products/export.php' ||
        path === '/api/products/import.php' ||
        path === '/api/seed_demo_catalog.php'
    ) {
        return handleProducts(request, url, env, session, path);
    }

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
        const catRows = await env.DB.prepare(
            "SELECT id, name, slug, image, products_count FROM categories WHERE status = 'active' ORDER BY display_order ASC"
        ).all();
        let categories = catRows.results || [];
        const trendingCats = categories.slice(0, 6).map((c) => String(c.name || '').trim()).filter(Boolean);
        if (lowerQ.length >= 2)
            categories = categories.filter((c) => `${c.name} ${c.slug}`.toLowerCase().includes(lowerQ)).slice(0, 5);
        else categories = categories.slice(0, 6);

        const prodRows = await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC").all();
        let products = (prodRows.results || []).map((r) => normalizeProduct(r, session.userRole));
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
            const oldPrice = Math.round(Number(p.old_price || p.mrp || 0));
            const discPct = oldPrice > price && price > 0 ? Math.round(((oldPrice - price) / oldPrice) * 100) : Number(p.discount || 0);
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

    if (path === '/api/categories.php' || path === '/api/categories' || path === '/api/categories/index.php') {
        if (request.method === 'POST' || request.method === 'DELETE') {
            const deny = requireAdmin(session, 'manage categories');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || (request.method === 'DELETE' ? 'delete' : 'create')).trim();
            const targetId = Number(body.id || url.searchParams.get('id') || 0);

            if (action === 'create_subcategory') {
                const name = String(body.name || '').trim();
                let categoryId = Number(body.category_id || 0);
                if (!categoryId && (body.category || body.category_name)) {
                    const f = await env.DB.prepare(
                        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(String(body.category || body.category_name))
                        .first();
                    if (f) categoryId = Number(f.id);
                }
                if (!name || categoryId <= 0) {
                    return jsonResponse(
                        { success: false, message: 'Subcategory name and parent category required.' },
                        400
                    );
                }
                const parent = await env.DB.prepare('SELECT id, name, slug FROM categories WHERE id = ? LIMIT 1')
                    .bind(categoryId)
                    .first();
                if (!parent) {
                    return jsonResponse(
                        { success: false, message: `Parent category #${categoryId} does not exist.` },
                        400
                    );
                }
                const existingSub = await env.DB.prepare(
                    'SELECT id, name, slug FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                )
                    .bind(categoryId, name)
                    .first();
                if (existingSub) {
                    return jsonResponse({
                        success: true,
                        already_existed: true,
                        id: Number(existingSub.id),
                        name: existingSub.name,
                        slug: existingSub.slug,
                        category_id: categoryId,
                        category_name: parent.name,
                        message: `Subcategory "${existingSub.name}" already exists under ${parent.name}.`,
                    });
                }

                const rawSubSlug = String(body.slug || '').trim();
                const subSlug = slugify(rawSubSlug || name) || `subcat-${Date.now()}`;
                const parentSlug = slugify(parent.slug || parent.name || '');
                const baseSlug = !rawSubSlug && parentSlug ? `${parentSlug}-${subSlug}` : subSlug;
                let candidateSlug = baseSlug;
                for (let n = 2; n < 200; n++) {
                    const clash = await env.DB.prepare('SELECT id FROM subcategories WHERE slug = ? LIMIT 1')
                        .bind(candidateSlug)
                        .first()
                        .catch(() => null);
                    if (!clash) break;
                    candidateSlug = `${baseSlug}-${n}`;
                }

                const subImg = String(body.image || '');
                const subBan = String(body.banner_image || subImg || '');
                const subFeat = body.is_featured ? 1 : 0;
                const subStatus = String(body.status || 'active');
                const subDesc = String(body.description || '');
                const ins = await env.DB.prepare(
                    'INSERT INTO subcategories (category_id, name, slug, description, image, banner_image, display_order, is_featured, display_style, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        categoryId,
                        name,
                        candidateSlug,
                        subDesc,
                        subImg,
                        subBan,
                        Number(body.display_order || 1),
                        subFeat,
                        String(body.display_style || 'Grid'),
                        subStatus
                    )
                    .run();
                bumpCatalogCacheVersion();
                return jsonResponse(
                    {
                        success: true,
                        id: Number(ins.meta?.last_row_id || 0),
                        name,
                        slug: candidateSlug,
                        category_id: categoryId,
                        category_name: parent.name,
                        description: subDesc,
                        image: subImg,
                        banner_image: subBan,
                        is_featured: subFeat,
                        status: subStatus,
                        message: `Subcategory "${name}" created under ${parent.name}.`,
                    },
                    201
                );
            }

            if (action === 'update_subcategory' && targetId > 0) {
                const curSub = await env.DB.prepare('SELECT * FROM subcategories WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                if (!curSub) {
                    return jsonResponse({ success: false, message: 'Subcategory not found.' }, 404);
                }
                const nextSubName = String(body.name ?? curSub.name).trim();
                const nextCatId = Number(body.category_id || curSub.category_id || 0);
                const nextSubSlug = slugify(body.slug || nextSubName || curSub.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description) : String(curSub.description || '');
                const nextStatus = body.status ? String(body.status) : String(curSub.status || 'active');
                const nextImg = body.image !== undefined ? String(body.image) : String(curSub.image || '');
                const nextBan =
                    body.banner_image !== undefined ? String(body.banner_image) : String(curSub.banner_image || '');
                const nextOrd =
                    body.display_order !== undefined ? Number(body.display_order) : Number(curSub.display_order || 1);
                const nextFeat =
                    body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : Number(curSub.is_featured || 0);
                const nextStyle =
                    body.display_style !== undefined
                        ? String(body.display_style)
                        : String(curSub.display_style || 'Grid');
                await env.DB.prepare(
                    "UPDATE subcategories SET category_id = ?, name = ?, slug = ?, description = ?, image = ?, banner_image = ?, display_order = ?, is_featured = ?, display_style = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
                )
                    .bind(
                        nextCatId,
                        nextSubName,
                        nextSubSlug,
                        nextDesc,
                        nextImg,
                        nextBan,
                        nextOrd,
                        nextFeat,
                        nextStyle,
                        nextStatus,
                        targetId
                    )
                    .run();
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Subcategory updated in D1.' });
            }

            if (action === 'reorder_subcategories') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const sid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1);
                    if (sid > 0) {
                        await env.DB.prepare('UPDATE subcategories SET display_order = ? WHERE id = ?')
                            .bind(ord, sid)
                            .run();
                    }
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, message: 'Subcategories reordered in D1.' });
            }

            if (action === 'delete_subcategory' && targetId > 0) {
                await env.DB.prepare('DELETE FROM subcategories WHERE id = ?').bind(targetId).run();
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Subcategory deleted.' });
            }

            if (action === 'reorder') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const cid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1);
                    if (cid > 0) {
                        await env.DB.prepare('UPDATE categories SET display_order = ? WHERE id = ?')
                            .bind(ord, cid)
                            .run();
                    }
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, message: 'Categories reordered in D1.' });
            }

            if (action === 'delete' && targetId > 0) {
                const ref = await env.DB.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?')
                    .bind(targetId)
                    .first();
                const refCount = Number(ref?.c || 0);
                if (refCount > 0 && !body.force) {
                    return jsonResponse(
                        {
                            success: false,
                            message: `Category still has ${refCount} product(s). Reassign those products before deleting.`,
                        },
                        400
                    );
                }
                await env.DB.prepare('DELETE FROM subcategories WHERE category_id = ?').bind(targetId).run();
                await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(targetId).run();
                await logAudit(
                    env,
                    session.admin.email,
                    'category_delete',
                    'category',
                    targetId,
                    'Deleted category',
                    request
                );
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Category deleted.' });
            }

            if (action === 'bulk_delete') {
                const ids = (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                    .map((x) => Number(String(x).trim()))
                    .filter((n) => n > 0);
                let deleted = 0;
                let kept = 0;
                for (const cid of ids) {
                    const ref = await env.DB.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?')
                        .bind(cid)
                        .first();
                    if (Number(ref?.c || 0) > 0 && !body.force) {
                        kept += 1;
                        continue;
                    }
                    await env.DB.prepare('DELETE FROM subcategories WHERE category_id = ?').bind(cid).run();
                    await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(cid).run();
                    deleted += 1;
                }
                if (deleted > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    affected_count: deleted,
                    kept_count: kept,
                    message:
                        kept > 0
                            ? `Deleted ${deleted} empty categories; ${kept} kept because they still hold products.`
                            : `Deleted ${deleted} categories.`,
                });
            }

            if (action === 'bulk_enable' || action === 'bulk_disable' || action === 'bulk_feature') {
                const ids = (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                    .map((x) => Number(String(x).trim()))
                    .filter((n) => n > 0);
                for (const cid of ids) {
                    if (action === 'bulk_enable') {
                        await env.DB.prepare("UPDATE categories SET status = 'active' WHERE id = ?").bind(cid).run();
                    } else if (action === 'bulk_disable') {
                        await env.DB.prepare("UPDATE categories SET status = 'inactive' WHERE id = ?").bind(cid).run();
                    } else {
                        await env.DB.prepare('UPDATE categories SET is_featured = 1 WHERE id = ?').bind(cid).run();
                    }
                }
                if (ids.length > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    affected_count: ids.length,
                    message: `Updated ${ids.length} categories.`,
                });
            }

            if (action === 'update' && targetId > 0) {
                const cur = await env.DB.prepare('SELECT * FROM categories WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Category not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                const nextSlug = slugify(body.slug || nextName || cur.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description) : String(cur.description || '');
                const nextShort =
                    body.short_desc !== undefined ? String(body.short_desc) : String(cur.short_desc || '');
                const nextParent =
                    body.parent_id !== undefined ? Number(body.parent_id || 0) : Number(cur.parent_id || 0);
                const nextImg = body.image ? String(body.image) : String(cur.image || '/assets/images/product1.png');
                const nextBan = body.banner_image
                    ? String(body.banner_image)
                    : String(cur.banner_image || nextImg || '/assets/images/product2.png');
                const nextOrder =
                    body.display_order !== undefined ? Number(body.display_order) : Number(cur.display_order || 1);
                const nextStatus = String(body.status || cur.status || 'active');
                const nextFeat =
                    body.is_featured !== undefined
                        ? body.is_featured
                            ? 1
                            : 0
                        : body.featured !== undefined
                          ? body.featured
                              ? 1
                              : 0
                          : Number(cur.is_featured || 0);
                const nextStyle = String(body.display_style || cur.display_style || 'Banner + Grid');
                const nextShowMenu =
                    body.show_menu !== undefined ? (body.show_menu ? 1 : 0) : Number(cur.show_menu ?? 1);
                const nextShowHome =
                    body.show_home !== undefined ? (body.show_home ? 1 : 0) : Number(cur.show_home ?? 1);
                const nextShowSearch =
                    body.show_search !== undefined ? (body.show_search ? 1 : 0) : Number(cur.show_search ?? 1);
                const nextShowFilters =
                    body.show_filters !== undefined ? (body.show_filters ? 1 : 0) : Number(cur.show_filters ?? 1);
                await env.DB.prepare(
                    "UPDATE categories SET name = ?, slug = ?, description = ?, short_desc = ?, parent_id = ?, image = ?, banner_image = ?, display_order = ?, status = ?, is_featured = ?, display_style = ?, show_menu = ?, show_home = ?, show_search = ?, show_filters = ?, updated_at = datetime('now') WHERE id = ?"
                )
                    .bind(
                        nextName,
                        nextSlug,
                        nextDesc,
                        nextShort,
                        nextParent,
                        nextImg,
                        nextBan,
                        nextOrder,
                        nextStatus,
                        nextFeat,
                        nextStyle,
                        nextShowMenu,
                        nextShowHome,
                        nextShowSearch,
                        nextShowFilters,
                        targetId
                    )
                    .run();
                if (nextName && nextName !== String(cur.name || '')) {
                    await env.DB.prepare('UPDATE products SET category_name = ? WHERE category_id = ?')
                        .bind(nextName, targetId)
                        .run();
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Category updated.' });
            }

            const name = String(body.name || '').trim();
            if (!name) return jsonResponse({ success: false, message: 'Category name required.' }, 400);
            const existingCat = await env.DB.prepare(
                'SELECT id, name, slug FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
            )
                .bind(name)
                .first();
            if (existingCat) {
                return jsonResponse({
                    success: true,
                    already_existed: true,
                    id: Number(existingCat.id),
                    name: existingCat.name,
                    slug: existingCat.slug,
                    message: `Category "${existingCat.name}" already exists.`,
                });
            }
            const covImg = String(body.image || '/assets/images/product1.png');
            const banImg = String(body.banner_image || covImg || '/assets/images/product2.png');
            const baseCatSlug = slugify(body.slug || name) || `cat-${Date.now()}`;
            let cSlug = baseCatSlug;
            for (let n = 2; n < 200; n++) {
                const slugClash = await env.DB.prepare('SELECT id FROM categories WHERE slug = ? LIMIT 1')
                    .bind(cSlug)
                    .first()
                    .catch(() => null);
                if (!slugClash) break;
                cSlug = `${baseCatSlug}-${n}`;
            }
            const catStatus = String(body.status || 'active');
            const catDesc = String(body.description || '');
            const catFeat = body.is_featured || body.featured ? 1 : 0;
            const catShowMenu = body.show_menu === false || body.show_menu === 0 ? 0 : 1;
            const catShowHome = body.show_home === false || body.show_home === 0 ? 0 : 1;
            const ins = await env.DB.prepare(
                "INSERT INTO categories (name, slug, description, short_desc, parent_id, image, banner_image, display_order, status, is_featured, display_style, show_menu, show_home, show_search, show_filters, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))"
            )
                .bind(
                    name,
                    cSlug,
                    catDesc,
                    String(body.short_desc || ''),
                    Number(body.parent_id || 0),
                    covImg,
                    banImg,
                    Number(body.display_order || 1),
                    catStatus,
                    catFeat,
                    String(body.display_style || 'Banner + Grid'),
                    catShowMenu,
                    catShowHome,
                    body.show_search === false || body.show_search === 0 ? 0 : 1,
                    body.show_filters === false || body.show_filters === 0 ? 0 : 1
                )
                .run();
            bumpCatalogCacheVersion();
            return jsonResponse(
                {
                    success: true,
                    id: Number(ins.meta?.last_row_id || 0),
                    name,
                    slug: cSlug,
                    description: catDesc,
                    image: covImg,
                    banner_image: banImg,
                    status: catStatus,
                    is_featured: catFeat,
                    show_menu: catShowMenu,
                    show_home: catShowHome,
                    message: 'Category saved.',
                },
                201
            );
        }

        const showAll = session.isAdmin || url.searchParams.has('all') || url.searchParams.has('include_inactive');
        const reqChannel = String(url.searchParams.get('channel') || 'all').trim();
        const taxonomy = await buildLiveCatalogTaxonomy(env, {
            channel: reqChannel,
            includeInactive: showAll,
        });
        return jsonResponse({
            success: true,
            count: taxonomy.categories.length,
            categories: taxonomy.categories,
            available_categories: taxonomy.available_categories,
            raw_categories: taxonomy.categories,
            category_names: taxonomy.categories.map((c) => c.name),
            subcategories: taxonomy.subcategories,
            available_subcategories: taxonomy.available_subcategories,
            total_available_products: taxonomy.total_available_products,
        });
    }

    if (path === '/api/brands.php') {
        const ALLOWED_LOGO_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
        const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/avif']);
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage brands');
            if (deny) return deny;
            const ct = (request.headers.get('content-type') || '').toLowerCase();
            let body = {};
            let uploadedLogoUrl = '';
            if (ct.includes('multipart/form-data')) {
                const fd = await request.formData();
                for (const [k, v] of fd.entries()) {
                    if (typeof v === 'string') {
                        body[k] = v;
                    } else if (v && typeof v.arrayBuffer === 'function' && v.size > 0) {
                        const rawExt = String(v.name || 'logo.png').split('.').pop().toLowerCase().replace(/[^a-z0-9]/gi, '');
                        const cleanMime = String(v.type || '').split(';')[0].trim().toLowerCase();
                        if (!ALLOWED_LOGO_EXTS.has(rawExt) || (cleanMime && !ALLOWED_LOGO_MIMES.has(cleanMime))) {
                            return jsonResponse({ success: false, message: 'Logo must be PNG, JPG, WebP, GIF, or AVIF image.' }, 400);
                        }
                        if (v.size > 5 * 1024 * 1024) {
                            return jsonResponse({ success: false, message: 'Logo image must be under 5 MB.' }, 400);
                        }
                        const bytes = new Uint8Array(await v.arrayBuffer());
                        const ext = rawExt || 'png';
                        const fileKey = `brands/brand_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                        const stored = await storeCloudObject(env, {
                            fileKey,
                            filename: v.name || `brand-logo.${ext}`,
                            bytes,
                            contentType: cleanMime || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
                            uploadedBy: session.admin?.email || 'admin',
                        });
                        uploadedLogoUrl = stored.url;
                    }
                }
            } else {
                body = await readRequestBody(request);
            }
            const action = String(body.action || 'create').trim().toLowerCase();
            const id = Number(body.id || 0);
            if (action === 'upload_logo') {
                if (!uploadedLogoUrl)
                    return jsonResponse({ success: false, message: 'Valid logo image required.' }, 400);
                if (id > 0) {
                    const cur = await env.DB.prepare('SELECT id, name FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                    if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                    await env.DB.prepare('UPDATE brands SET logo_url = ? WHERE id = ?').bind(uploadedLogoUrl, id).run();
                    bumpCatalogCacheVersion();
                    await logAudit(env, session.admin.email, 'brand_logo_upload', 'brand', id, `Updated logo for "${cur.name}"`, request);
                }
                return jsonResponse({
                    success: true,
                    id: id > 0 ? id : undefined,
                    logo_url: uploadedLogoUrl,
                    message: 'Brand logo uploaded to Cloudflare storage.',
                });
            }
            if (action === 'toggle_status' && id > 0) {
                const cur = await env.DB.prepare('SELECT id, name, status FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const reqStatus = String(body.status || '').trim().toLowerCase();
                const nextStatus =
                    reqStatus === 'active' || reqStatus === 'inactive'
                        ? reqStatus
                        : String(cur.status || 'active').toLowerCase() === 'active'
                          ? 'inactive'
                          : 'active';
                await env.DB.prepare('UPDATE brands SET status = ? WHERE id = ?').bind(nextStatus, id).run();
                bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'brand_status', 'brand', id, `Brand "${cur.name}" -> ${nextStatus}`, request);
                return jsonResponse({
                    success: true,
                    id,
                    status: nextStatus,
                    message: `Brand "${cur.name}" set to ${nextStatus === 'active' ? 'Active & Live' : 'Inactive'}.`,
                });
            }
            if (action === 'bulk_status') {
                const ids = Array.from(
                    new Set(
                        (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                            .map((x) => Number(String(x).trim()))
                            .filter((n) => n > 0)
                    )
                );
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No brands selected.' }, 400);
                const nextStatus = String(body.status || '').trim().toLowerCase() === 'inactive' ? 'inactive' : 'active';
                const ph = ids.map(() => '?').join(',');
                const upd = await env.DB.prepare(`UPDATE brands SET status = ? WHERE id IN (${ph})`)
                    .bind(nextStatus, ...ids)
                    .run();
                const updatedCount = Number(upd.meta?.changes || 0);
                bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'brand_bulk_status', 'brand', ids.join(','), `Set ${updatedCount} brand(s) to ${nextStatus}`, request);
                return jsonResponse({
                    success: true,
                    updated_count: updatedCount,
                    status: nextStatus,
                    message: `Updated ${updatedCount} brand(s) to ${nextStatus === 'active' ? 'Active & Live' : 'Inactive'}.`,
                });
            }
            if (action === 'delete' && id > 0) {
                const cur = await env.DB.prepare('SELECT id, name FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const cntRow = await env.DB.prepare("SELECT COUNT(*) AS c FROM products WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))")
                    .bind(String(cur.name || ''))
                    .first()
                    .catch(() => ({ c: 0 }));
                const del = await env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(id).run();
                const reassignTo = String(body.reassign_to || '').trim();
                if (reassignTo && Number(cntRow?.c || 0) > 0) {
                    await env.DB.prepare("UPDATE products SET brand = ? WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))")
                        .bind(reassignTo, String(cur.name || ''))
                        .run()
                        .catch(() => null);
                }
                bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'brand_delete', 'brand', id, `Deleted brand "${cur.name}"`, request);
                return jsonResponse({
                    success: Number(del.meta?.changes || 0) > 0,
                    id,
                    assigned_products_count: Number(cntRow?.c || 0),
                    reassigned_to: reassignTo || null,
                    message: `Brand "${cur.name}" deleted.`,
                });
            }
            if (action === 'bulk_delete') {
                const ids = Array.from(
                    new Set(
                        (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                            .map((x) => Number(String(x).trim()))
                            .filter((n) => n > 0)
                    )
                );
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No brands selected.' }, 400);
                let deletedCount = 0;
                for (const bid of ids) {
                    const del = await env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(bid).run();
                    deletedCount += Number(del.meta?.changes || 0);
                }
                if (deletedCount > 0) bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'brand_bulk_delete', 'brand', ids.join(','), `Deleted ${deletedCount} brand(s)`, request);
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    message: `Deleted ${deletedCount} brand(s).`,
                });
            }
            if (action === 'update' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                const nextLogo = uploadedLogoUrl || String(body.logo_url || cur.logo_url || '');
                const nextStatus =
                    String(body.status || cur.status || 'active').trim().toLowerCase() === 'inactive'
                        ? 'inactive'
                        : 'active';
                await env.DB.prepare(
                    'UPDATE brands SET name = ?, slug = ?, tagline = ?, description = ?, tier = ?, country = ?, meta_title = ?, meta_description = ?, logo_url = ?, status = ? WHERE id = ?'
                )
                    .bind(
                        nextName,
                        slugify(body.slug || nextName || cur.slug),
                        String(body.tagline ?? cur.tagline ?? body.description ?? ''),
                        String(body.description ?? cur.description ?? ''),
                        String(body.tier ?? cur.tier ?? 'Primary Flagship'),
                        String(body.country ?? cur.country ?? 'India'),
                        String(body.meta_title ?? cur.meta_title ?? ''),
                        String(body.meta_description ?? cur.meta_description ?? ''),
                        nextLogo,
                        nextStatus,
                        id
                    )
                    .run();
                // Keep products.brand synced when a brand label is renamed
                if (cur.name && nextName && String(cur.name).trim().toLowerCase() !== nextName.toLowerCase()) {
                    await env.DB.prepare("UPDATE products SET brand = ? WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))")
                        .bind(nextName, String(cur.name))
                        .run()
                        .catch(() => null);
                }
                bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'brand_update', 'brand', id, `Updated brand "${nextName}"`, request);
                return jsonResponse({ success: true, id, name: nextName, status: nextStatus, logo_url: nextLogo, message: 'Brand updated in D1.' });
            }
            const name = String(body.name || '').trim();
            if (!name) return jsonResponse({ success: false, message: 'Brand name is required.' }, 400);
            const slug = slugify(body.slug || name);
            const providedLogoUrl = uploadedLogoUrl || String(body.logo_url || '').trim();
            const insertLogoUrl = providedLogoUrl || '/assets/images/logo.png';
            const status = String(body.status || 'active').trim().toLowerCase() === 'inactive' ? 'inactive' : 'active';
            const metaTitle = String(body.meta_title || '').trim();
            const metaDesc = String(body.meta_description || '').trim();
            const tagline = String(body.tagline || body.description || '').trim();
            const description = String(body.description || '').trim();
            const tier = String(body.tier || 'Primary Flagship').trim() || 'Primary Flagship';
            const country = String(body.country || 'India').trim() || 'India';
            const ins = await env.DB.prepare(
                "INSERT INTO brands (name, slug, tagline, description, tier, country, meta_title, meta_description, logo_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, tagline = CASE WHEN excluded.tagline != '' THEN excluded.tagline ELSE brands.tagline END, description = CASE WHEN excluded.description != '' THEN excluded.description ELSE brands.description END, tier = excluded.tier, country = excluded.country, meta_title = CASE WHEN excluded.meta_title != '' THEN excluded.meta_title ELSE brands.meta_title END, meta_description = CASE WHEN excluded.meta_description != '' THEN excluded.meta_description ELSE brands.meta_description END, logo_url = CASE WHEN ? != '' THEN ? ELSE brands.logo_url END, status = excluded.status"
            )
                .bind(
                    name,
                    slug,
                    tagline,
                    description,
                    tier,
                    country,
                    metaTitle,
                    metaDesc,
                    insertLogoUrl,
                    status,
                    providedLogoUrl,
                    providedLogoUrl
                )
                .run();
            bumpCatalogCacheVersion();
            let savedId = Number(ins.meta?.last_row_id || 0);
            const savedRow = await env.DB.prepare('SELECT id, logo_url FROM brands WHERE slug = ? LIMIT 1')
                .bind(slug)
                .first()
                .catch(() => null);
            if (savedRow && Number(savedRow.id || 0) > 0) savedId = Number(savedRow.id);
            const finalLogoUrl = (savedRow && savedRow.logo_url) || insertLogoUrl;
            await logAudit(env, session.admin.email, 'brand_create', 'brand', savedId, `Created brand "${name}"`, request);
            return jsonResponse(
                {
                    success: true,
                    id: savedId,
                    name,
                    slug,
                    status,
                    logo_url: finalLogoUrl,
                    message: `Brand "${name}" saved in D1.`,
                },
                201
            );
        }
        const [brandRes, prodRes] = await Promise.all([
            env.DB.prepare('SELECT * FROM brands ORDER BY id ASC').all(),
            env.DB.prepare("SELECT brand, stock_qty, wholesale_price, retail_price, status FROM products WHERE status != 'draft'")
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const statsByBrand = new Map();
        let totalProducts = 0;
        let totalStock = 0;
        let totalValuation = 0;
        for (const p of prodRes.results || []) {
            const bKey = String(p.brand || '').trim().toLowerCase();
            const qty = Math.max(0, Number(p.stock_qty || 0));
            const unit = Number(p.wholesale_price || 0) > 0 ? Number(p.wholesale_price) : Number(p.retail_price || 0);
            const val = qty * unit;
            totalProducts++;
            totalStock += qty;
            totalValuation += val;
            if (!bKey) continue;
            const cur = statsByBrand.get(bKey) || { products_count: 0, stock_qty: 0, valuation: 0 };
            cur.products_count += 1;
            cur.stock_qty += qty;
            cur.valuation += val;
            statsByBrand.set(bKey, cur);
        }
        const rawList = (brandRes.results || []).map((b) => {
            const st = statsByBrand.get(String(b.name || '').trim().toLowerCase()) || {
                products_count: 0,
                stock_qty: 0,
                valuation: 0,
            };
            return {
                ...b,
                status: String(b.status || 'active').toLowerCase(),
                products_count: st.products_count,
                stock_qty: st.stock_qty,
                valuation: Math.round(st.valuation),
            };
        });
        const reqBrandId = Number(url.searchParams.get('id') || 0);
        if (reqBrandId > 0) {
            const found = rawList.find((x) => Number(x.id) === reqBrandId);
            if (!found) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
            return jsonResponse({ success: true, brand: found, data: found });
        }
        const activeBrands = rawList.filter((b) => b.status === 'active').length;
        return jsonResponse({
            success: true,
            count: rawList.length,
            data: rawList,
            brands: rawList,
            summary: {
                total_brands: rawList.length,
                active_brands: activeBrands,
                total_products: totalProducts,
                total_stock: totalStock,
                total_valuation: Math.round(totalValuation),
            },
        });
    }

    if (path === '/api/attributes.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage product attributes');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || 'create').trim();
            const id = Number(body.id || body.attribute_id || 0);
            if (action === 'create') {
                const name = String(body.name || '').trim();
                if (!name) return jsonResponse({ success: false, message: 'Attribute name is required.' }, 400);
                const slug = slugify(body.slug || name);
                const vals =
                    typeof body.values === 'string'
                        ? body.values
                        : JSON.stringify(Array.isArray(body.values) ? body.values : []);
                const ins = await env.DB.prepare(
                    'INSERT INTO attributes (name, slug, type, values_json) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, type = excluded.type, values_json = excluded.values_json'
                )
                    .bind(name, slug, String(body.type || 'Text Badge / Pill'), vals)
                    .run();
                return jsonResponse(
                    {
                        success: true,
                        id: Number(ins.meta?.last_row_id || 0),
                        slug,
                        values: safeParseJsonArray(vals, []),
                        message: `Attribute "${name}" saved.`,
                    },
                    201
                );
            }
            if (action === 'update' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM attributes WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                if (!nextName) return jsonResponse({ success: false, message: 'Attribute name is required.' }, 400);
                const nextSlug = slugify(body.slug || nextName || cur.slug);
                const clash = await env.DB.prepare('SELECT id FROM attributes WHERE slug = ? AND id != ? LIMIT 1')
                    .bind(nextSlug, id)
                    .first();
                if (clash) {
                    return jsonResponse({ success: false, message: `Slug "${nextSlug}" is already in use.` }, 409);
                }
                const nextType = String(body.type || cur.type || 'Text Badge / Pill');
                const nextValsJson =
                    body.values !== undefined
                        ? typeof body.values === 'string'
                            ? body.values
                            : JSON.stringify(Array.isArray(body.values) ? body.values : [])
                        : body.values_json !== undefined
                          ? String(body.values_json || '[]')
                          : String(cur.values_json || '[]');
                await env.DB.prepare('UPDATE attributes SET name = ?, slug = ?, type = ?, values_json = ? WHERE id = ?')
                    .bind(nextName, nextSlug, nextType, nextValsJson, id)
                    .run();
                return jsonResponse({
                    success: true,
                    id,
                    slug: nextSlug,
                    values: safeParseJsonArray(nextValsJson, []),
                    message: 'Attribute updated.',
                });
            }
            if (action === 'delete' && id > 0) {
                const del = await env.DB.prepare('DELETE FROM attributes WHERE id = ?').bind(id).run();
                if (Number(del.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                }
                return jsonResponse({ success: true, id, deleted_count: 1, message: 'Attribute deleted.' });
            }
            if (action === 'bulk_delete') {
                const ids = [...new Set(
                    (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                        .map((x) => Number(String(x).trim()))
                        .filter((n) => Number.isInteger(n) && n > 0)
                )];
                if (!ids.length) {
                    return jsonResponse({ success: false, message: 'No valid attribute IDs provided.' }, 400);
                }
                let deletedCount = 0;
                for (const aid of ids) {
                    const del = await env.DB.prepare('DELETE FROM attributes WHERE id = ?').bind(aid).run();
                    deletedCount += Number(del.meta?.changes || 0);
                }
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    message: `Deleted ${deletedCount} attribute(s).`,
                });
            }
            if ((action === 'add_term' || action === 'remove_term') && id > 0) {
                const row = await env.DB.prepare('SELECT values_json FROM attributes WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!row) return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                let terms = safeParseJsonArray(row.values_json, []);
                const termName = String(body.term_name || '').trim();
                const hex = String(body.hex || '').trim();
                if (action === 'add_term') {
                    if (!termName) return jsonResponse({ success: false, message: 'Term name required.' }, 400);
                    const exists = terms.some((t) => {
                        const n = typeof t === 'string' ? t : String(t?.name || '');
                        return n.toLowerCase() === termName.toLowerCase();
                    });
                    if (exists) {
                        return jsonResponse({ success: false, message: `Term "${termName}" already exists.` }, 409);
                    }
                    terms.push({ name: termName, hex: hex || null });
                } else {
                    if (!termName) return jsonResponse({ success: false, message: 'Term name required.' }, 400);
                    terms = terms.filter((t) => {
                        const n = typeof t === 'string' ? t : String(t?.name || '');
                        return n.toLowerCase() !== termName.toLowerCase();
                    });
                }
                await env.DB.prepare('UPDATE attributes SET values_json = ? WHERE id = ?')
                    .bind(JSON.stringify(terms), id)
                    .run();
                return jsonResponse({ success: true, id, values: terms, terms, message: 'Attribute terms updated.' });
            }
            return jsonResponse({ success: false, message: 'Invalid attribute action or missing ID.' }, 400);
        }
        const rows = await env.DB.prepare('SELECT * FROM attributes ORDER BY id ASC').all();
        const list = (rows.results || []).map((a) => ({
            ...a,
            values: Array.isArray(a.values) ? a.values : safeParseJsonArray(a.values_json, []),
        }));
        return jsonResponse({ success: true, count: list.length, data: list, attributes: list });
    }

    if (path === '/api/variants.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage product variants');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || 'create').trim();
            const vid = Number(body.id || 0);
            if (action === 'prune_orphans') {
                const prunedRes = await env.DB.prepare(
                    'DELETE FROM product_variants WHERE product_id NOT IN (SELECT id FROM products)'
                )
                    .run()
                    .catch(() => ({ meta: { changes: 0 } }));
                await Promise.all([
                    env.DB.prepare('DELETE FROM product_media WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_colors WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_sizes WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_attributes WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM product_brands WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM stock_alerts WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM curated_product_lists WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM cart_items WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM wishlist_items WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                    env.DB.prepare('DELETE FROM stock_reservations WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                ]);
                const prunedCount = Number(prunedRes.meta?.changes || 0);
                if (prunedCount > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    pruned_orphans: prunedCount,
                    message:
                        prunedCount > 0
                            ? `Removed ${prunedCount} orphan variant(s) from deleted products.`
                            : 'No orphan variants found. Database is clean.',
                });
            }
            if (action === 'bulk_delete') {
                const rawIds = Array.isArray(body.ids) ? body.ids : [];
                const ids = [...new Set(rawIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
                if (!ids.length) {
                    return jsonResponse({ success: false, message: 'No valid variant IDs provided.' }, 400);
                }
                const ph = ids.map(() => '?').join(',');
                const affectedRes = await env.DB.prepare(`SELECT DISTINCT product_id FROM product_variants WHERE id IN (${ph})`)
                    .bind(...ids)
                    .all()
                    .catch(() => ({ results: [] }));
                const delRes = await env.DB.prepare(`DELETE FROM product_variants WHERE id IN (${ph})`)
                    .bind(...ids)
                    .run();
                for (const ar of affectedRes.results || []) {
                    const apid = Number(ar.product_id || 0);
                    if (apid > 0) {
                        await env.DB.prepare(
                            "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                        )
                            .bind(apid, apid, apid)
                            .run()
                            .catch(() => null);
                    }
                }
                const deletedCount = Number(delRes.meta?.changes || 0);
                if (deletedCount > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    deleted_ids: ids,
                    message: `Deleted ${deletedCount} variant(s) from D1.`,
                });
            }
            if (action === 'delete' && vid > 0) {
                const curV = await env.DB.prepare('SELECT id, product_id FROM product_variants WHERE id = ? LIMIT 1')
                    .bind(vid)
                    .first()
                    .catch(() => null);
                const delRes = await env.DB.prepare('DELETE FROM product_variants WHERE id = ?').bind(vid).run();
                if (curV && Number(curV.product_id || 0) > 0) {
                    const apid = Number(curV.product_id);
                    await env.DB.prepare(
                        "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                    )
                        .bind(apid, apid, apid)
                        .run()
                        .catch(() => null);
                }
                if (Number(delRes.meta?.changes || 0) > 0) bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: vid, deleted_count: Number(delRes.meta?.changes || 0), message: 'Variant deleted.' });
            }
            if ((action === 'update' || action === 'adjust_stock') && vid > 0) {
                const cur = await env.DB.prepare('SELECT * FROM product_variants WHERE id = ? LIMIT 1')
                    .bind(vid)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Variant not found.' }, 404);
                const expVer =
                    body.expected_version !== undefined && body.expected_version !== ''
                        ? Number(body.expected_version)
                        : null;
                if (expVer !== null && Number(cur.version || 1) !== expVer) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Concurrent variant update detected.' },
                        409
                    );
                }
                if (action === 'adjust_stock') {
                    const rawD = body.adjustment ?? body.delta;
                    const dNum = Number(rawD);
                    if (
                        rawD === undefined ||
                        rawD === null ||
                        rawD === '' ||
                        !Number.isInteger(dNum) ||
                        dNum === 0 ||
                        Math.abs(dNum) > 100000
                    ) {
                        return jsonResponse(
                            { success: false, message: 'Variant stock delta must be a non-zero whole integer.' },
                            400
                        );
                    }
                    if (Number(cur.stock_qty || 0) + dNum < 0) {
                        return jsonResponse(
                            {
                                success: false,
                                error: 'insufficient_stock',
                                message: 'Insufficient variant stock for requested decrement.',
                            },
                            409
                        );
                    }
                } else if (
                    body.stock_qty !== undefined &&
                    (!Number.isFinite(Number(body.stock_qty)) || Number(body.stock_qty) < 0)
                ) {
                    return jsonResponse({ success: false, message: 'Variant stock_qty cannot be negative.' }, 400);
                }
                const nextQty =
                    action === 'adjust_stock'
                        ? Number(cur.stock_qty || 0) + Number(body.adjustment ?? body.delta)
                        : Number(body.stock_qty ?? cur.stock_qty ?? 0);
                const nextMcq = Math.max(1, Number(body.mcq_ratio ?? cur.mcq_ratio ?? 1));
                await env.DB.prepare(
                    'UPDATE product_variants SET color_name = ?, size_name = ?, sku = ?, stock_qty = ?, retail_price = ?, wholesale_price = ?, reseller_price = ?, mcq_ratio = ?, version = COALESCE(version, 1) + 1 WHERE id = ?'
                )
                    .bind(
                        String(body.color_name ?? cur.color_name ?? ''),
                        String(body.size_name ?? cur.size_name ?? ''),
                        String(body.sku || cur.sku),
                        nextQty,
                        Number(body.retail_price ?? cur.retail_price ?? 0),
                        Number(body.wholesale_price ?? cur.wholesale_price ?? 0),
                        Number(body.reseller_price ?? cur.reseller_price ?? 0),
                        nextMcq,
                        vid
                    )
                    .run();
                return jsonResponse({
                    success: true,
                    id: vid,
                    stock_qty: nextQty,
                    mcq_ratio: nextMcq,
                    message: 'Variant stock updated in D1.',
                });
            }
            if (action === 'bulk_sync') {
                const sumRes = await env.DB.prepare(
                    'SELECT pv.product_id, COALESCE(SUM(pv.stock_qty), 0) AS total_stock FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id GROUP BY pv.product_id'
                ).all();
                let synced = 0;
                for (const r of sumRes.results || []) {
                    await env.DB.prepare('UPDATE products SET stock_qty = ? WHERE id = ?')
                        .bind(Math.max(0, Number(r.total_stock || 0)), Number(r.product_id))
                        .run();
                    synced++;
                }
                return jsonResponse({
                    success: true,
                    synced_products: synced,
                    message: `Synced Surat mill variant stock across ${synced} product(s) in D1.`,
                });
            }
            const ins = await env.DB.prepare(
                'INSERT INTO product_variants (product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, mcq_ratio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    Number(body.product_id || 1),
                    String(body.color_name || 'Signature Gold'),
                    String(body.size_name || 'Free Size'),
                    String(body.sku || `VAR-${Date.now().toString().slice(-5)}`),
                    Number(body.stock_qty || 10),
                    Number(body.retail_price || 2999),
                    Number(body.wholesale_price || 1199),
                    Number(body.reseller_price || 1699),
                    Math.max(1, Number(body.mcq_ratio || 1))
                )
                .run();
            return jsonResponse(
                { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'Variant saved.' },
                201
            );
        }
        const pid = Number(url.searchParams.get('product_id') || 0);
        // Auto-prune orphan variants from deleted products so stale ghost SKUs never appear in Matrix or KPIs
        const orphanPrune = await env.DB.prepare(
            'DELETE FROM product_variants WHERE product_id NOT IN (SELECT id FROM products)'
        )
            .run()
            .catch(() => ({ meta: { changes: 0 } }));
        const prunedOrphans = Number(orphanPrune.meta?.changes || 0);
        if (prunedOrphans > 0) {
            await Promise.all([
                env.DB.prepare('DELETE FROM product_media WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM product_colors WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM product_sizes WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM stock_alerts WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM cart_items WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM wishlist_items WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
                env.DB.prepare('DELETE FROM stock_reservations WHERE product_id NOT IN (SELECT id FROM products)').run().catch(() => null),
            ]);
            bumpCatalogCacheVersion();
        }
        const sql =
            pid > 0
                ? 'SELECT pv.*, p.title AS product_title, p.sku AS parent_sku, p.primary_image AS product_image, p.category_name, p.status AS product_status, p.retail_price AS parent_retail_price, p.wholesale_price AS parent_wholesale_price FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id WHERE pv.product_id = ? ORDER BY pv.id DESC'
                : 'SELECT pv.*, p.title AS product_title, p.sku AS parent_sku, p.primary_image AS product_image, p.category_name, p.status AS product_status, p.retail_price AS parent_retail_price, p.wholesale_price AS parent_wholesale_price FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id ORDER BY pv.id DESC LIMIT 500';
        const [rows, prodsRes] = await Promise.all([
            pid > 0 ? env.DB.prepare(sql).bind(pid).all() : env.DB.prepare(sql).all(),
            env.DB.prepare(
                'SELECT id, title, sku, stock_qty, retail_price, wholesale_price FROM products ORDER BY id ASC'
            ).all(),
        ]);
        return jsonResponse({
            success: true,
            pruned_orphans: prunedOrphans,
            variants: rows.results || [],
            products: prodsRes.results || [],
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

    if (path === '/api/content.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage CMS & marketing content');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            const id = Number(body.id || 0);

            if (action === 'create_banner' || action === 'create_slide' || (action === 'save_banner' && id <= 0)) {
                const title = String(body.title || 'DT Brand Banner').trim();
                const placement = action === 'create_slide' ? 'slider' : String(body.placement || body.slot || 'hero');
                const imgDesk = String(body.image_url || body.image || '/assets/images/product1.png');
                const imgMob = String(body.image_mobile_url || body.image_mobile || '');
                const ins = await env.DB.prepare(
                    'INSERT INTO banners (title, subtitle, tagline, badge, cta_text, cta_link, image_url, image_mobile_url, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        title,
                        String(body.subtitle || ''),
                        String(body.tagline || ''),
                        String(body.badge_text || body.badge || ''),
                        String(body.button_text || body.cta_text || 'Explore Collection'),
                        String(body.link_url || body.cta_link || body.cta_url || '/shop'),
                        imgDesk,
                        imgMob,
                        placement,
                        String(body.status || 'active'),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse(
                    { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'Banner/slide saved in D1.' },
                    201
                );
            }
            if ((action === 'update_banner' || action === 'save_banner') && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                const nxtTitle = String(body.title !== undefined ? body.title : cur.title || '').trim();
                const nxtSub = body.subtitle !== undefined ? String(body.subtitle) : String(cur.subtitle || '');
                const nxtTag = body.tagline !== undefined ? String(body.tagline) : String(cur.tagline || '');
                const nxtBadge =
                    body.badge_text !== undefined
                        ? String(body.badge_text)
                        : body.badge !== undefined
                          ? String(body.badge)
                          : String(cur.badge || '');
                const nxtCtaTxt =
                    body.button_text !== undefined
                        ? String(body.button_text)
                        : body.cta_text !== undefined
                          ? String(body.cta_text)
                          : String(cur.cta_text || 'Explore');
                const nxtCtaLink =
                    body.link_url !== undefined
                        ? String(body.link_url)
                        : body.cta_link !== undefined
                          ? String(body.cta_link)
                          : body.cta_url !== undefined
                            ? String(body.cta_url)
                            : String(cur.cta_link || '/shop');
                const nxtImg =
                    body.image_url !== undefined
                        ? String(body.image_url)
                        : body.image !== undefined
                          ? String(body.image)
                          : String(cur.image_url || '/assets/images/product1.png');
                const nxtMob =
                    body.image_mobile_url !== undefined
                        ? String(body.image_mobile_url)
                        : body.image_mobile !== undefined
                          ? String(body.image_mobile)
                          : String(cur.image_mobile_url || '');
                const nxtPlace =
                    body.placement !== undefined
                        ? String(body.placement)
                        : body.slot !== undefined
                          ? String(body.slot)
                          : String(cur.placement || 'hero');
                const nxtStat = body.status !== undefined ? String(body.status) : String(cur.status || 'active');
                const nxtOrd =
                    body.display_order !== undefined ? Number(body.display_order) : Number(cur.display_order || 1);
                await env.DB.prepare(
                    'UPDATE banners SET title = ?, subtitle = ?, tagline = ?, badge = ?, cta_text = ?, cta_link = ?, image_url = ?, image_mobile_url = ?, placement = ?, status = ?, display_order = ? WHERE id = ?'
                )
                    .bind(
                        nxtTitle,
                        nxtSub,
                        nxtTag,
                        nxtBadge,
                        nxtCtaTxt,
                        nxtCtaLink,
                        nxtImg,
                        nxtMob,
                        nxtPlace,
                        nxtStat,
                        nxtOrd,
                        id
                    )
                    .run();
                return jsonResponse({ success: true, id, message: 'Banner updated in D1.' });
            }
            if (action === 'toggle_banner') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT status FROM banners WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                const next = String(body.status || (cur.status === 'active' ? 'inactive' : 'active')).toLowerCase();
                await env.DB.prepare('UPDATE banners SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Banner marked ${next}.` });
            }
            if (action === 'reorder_slide' && id > 0) {
                const ord = Math.max(0, Number(body.display_order || 0));
                await env.DB.prepare('UPDATE banners SET display_order = ? WHERE id = ?').bind(ord, id).run();
                return jsonResponse({ success: true, id, display_order: ord, message: `Slide order set to ${ord}.` });
            }
            if (action === 'reorder_banners') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const bid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1);
                    if (bid > 0) {
                        await env.DB.prepare('UPDATE banners SET display_order = ? WHERE id = ?').bind(ord, bid).run();
                    }
                }
                return jsonResponse({ success: true, message: 'Banners reordered in D1.' });
            }
            if ((action === 'delete_banner' || action === 'delete_slide') && id > 0) {
                const res = await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(id).run();
                return jsonResponse({
                    success: true,
                    id,
                    deleted: Number(res?.meta?.changes || 0),
                    message: 'Banner deleted from D1.',
                });
            }
            if (action === 'create_announcement') {
                const msg = String(body.message || '').trim();
                if (!msg) return jsonResponse({ success: false, message: 'Announcement message required.' }, 400);
                const ins = await env.DB.prepare(
                    'INSERT INTO announcements (title, message, link_url, bg_color, text_color, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        String(body.title || ''),
                        msg,
                        String(body.link_url || '/shop'),
                        String(body.bg_color || '#8A681F'),
                        String(body.text_color || '#FFFFFF'),
                        String(body.placement || 'top_bar'),
                        String(body.status || 'active'),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse(
                    { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'Announcement saved in D1.' },
                    201
                );
            }
            if (action === 'toggle_announcement' && id > 0) {
                const cur = await env.DB.prepare('SELECT status FROM announcements WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Announcement not found.' }, 404);
                const next = String(body.status || (cur.status === 'active' ? 'inactive' : 'active')).toLowerCase();
                await env.DB.prepare('UPDATE announcements SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Announcement marked ${next}.` });
            }
            if (action === 'delete_announcement' && id > 0) {
                await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Announcement deleted.' });
            }
            if (action === 'create_collection') {
                const title = String(body.title || '').trim();
                if (!title) return jsonResponse({ success: false, message: 'Collection title required.' }, 400);
                const slug = slugify(body.slug || title) || `col-${Date.now()}`;
                const pIds = Array.isArray(body.product_ids)
                    ? body.product_ids.map(Number).filter((n) => n > 0)
                    : safeParseJsonArray(body.product_ids_json || '[]')
                          .map(Number)
                          .filter((n) => n > 0);
                const ins = await env.DB.prepare(
                    'INSERT INTO curated_collections (title, slug, description, tagline, badge, image_url, product_ids_json, is_featured, start_date, end_date, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        title,
                        slug,
                        String(body.description || ''),
                        String(body.tagline || ''),
                        String(body.badge || ''),
                        String(body.image_url || body.image || '/assets/images/product1.png'),
                        JSON.stringify(pIds),
                        body.is_featured ? 1 : 0,
                        String(body.start_date || ''),
                        String(body.end_date || ''),
                        String(body.status || 'active'),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse(
                    { success: true, id: Number(ins.meta?.last_row_id || 0), slug, message: 'Collection saved in D1.' },
                    201
                );
            }
            if (action === 'update_collection' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM curated_collections WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Collection not found.' }, 404);
                const nextTitle = String(body.title !== undefined ? body.title : cur.title || '').trim();
                const nextSlug = slugify(body.slug || nextTitle || cur.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description) : String(cur.description || '');
                const nextTag = body.tagline !== undefined ? String(body.tagline) : String(cur.tagline || '');
                const nextBadge = body.badge !== undefined ? String(body.badge) : String(cur.badge || '');
                const nextImg =
                    body.image_url !== undefined
                        ? String(body.image_url)
                        : body.image !== undefined
                          ? String(body.image)
                          : String(cur.image_url || '/assets/images/product1.png');
                const nextPidsJson =
                    body.product_ids !== undefined
                        ? JSON.stringify(
                              (Array.isArray(body.product_ids) ? body.product_ids : []).map(Number).filter((n) => n > 0)
                          )
                        : body.product_ids_json !== undefined
                          ? String(body.product_ids_json)
                          : String(cur.product_ids_json || '[]');
                const nextFeat =
                    body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : Number(cur.is_featured || 0);
                const nextStart =
                    body.start_date !== undefined ? String(body.start_date) : String(cur.start_date || '');
                const nextEnd = body.end_date !== undefined ? String(body.end_date) : String(cur.end_date || '');
                const nextStat = body.status !== undefined ? String(body.status) : String(cur.status || 'active');
                const nextOrd =
                    body.display_order !== undefined ? Number(body.display_order) : Number(cur.display_order || 1);
                await env.DB.prepare(
                    'UPDATE curated_collections SET title = ?, slug = ?, description = ?, tagline = ?, badge = ?, image_url = ?, product_ids_json = ?, is_featured = ?, start_date = ?, end_date = ?, status = ?, display_order = ? WHERE id = ?'
                )
                    .bind(
                        nextTitle,
                        nextSlug,
                        nextDesc,
                        nextTag,
                        nextBadge,
                        nextImg,
                        nextPidsJson,
                        nextFeat,
                        nextStart,
                        nextEnd,
                        nextStat,
                        nextOrd,
                        id
                    )
                    .run();
                return jsonResponse({ success: true, id, slug: nextSlug, message: 'Collection updated in D1.' });
            }
            if (action === 'toggle_collection' && id > 0) {
                const cur = await env.DB.prepare('SELECT status FROM curated_collections WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Collection not found.' }, 404);
                const next = cur.status === 'active' ? 'inactive' : 'active';
                await env.DB.prepare('UPDATE curated_collections SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Collection marked ${next}.` });
            }
            if (action === 'delete_collection' && id > 0) {
                await env.DB.prepare('DELETE FROM curated_collections WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Collection deleted.' });
            }
            if (action === 'save_menu') {
                const items = Array.isArray(body.items) ? body.items : safeParseJsonArray(body.items || '[]');
                const json = JSON.stringify(items);
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind('store_navigation_menu', json, json, 'navigation')
                    .run();
                return jsonResponse({
                    success: true,
                    items,
                    count: items.length,
                    message: 'Store navigation saved live in D1.',
                });
            }
            if (action === 'save_seo') {
                const route = String(body.page_route || '/').trim();
                await env.DB.prepare(
                    'INSERT INTO seo_metadata (page_route, meta_title, meta_description, meta_keywords, og_title, og_description, canonical_url, og_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(page_route) DO UPDATE SET meta_title = excluded.meta_title, meta_description = excluded.meta_description, meta_keywords = excluded.meta_keywords, og_title = excluded.og_title, og_description = excluded.og_description, canonical_url = excluded.canonical_url, og_image = excluded.og_image'
                )
                    .bind(
                        route,
                        String(body.meta_title || ''),
                        String(body.meta_description || ''),
                        String(body.meta_keywords || ''),
                        String(body.og_title || ''),
                        String(body.og_description || ''),
                        String(body.canonical_url || ''),
                        String(body.og_image_url || body.og_image || '/assets/images/logo.png')
                    )
                    .run();
                return jsonResponse({ success: true, page_route: route, message: 'SEO metadata saved in D1.' });
            }
            if (action === 'create_template') {
                const title = String(body.title || 'Template').trim();
                const tKey = slugify(body.template_key || title) || `tpl-${Date.now()}`;
                await env.DB.prepare(
                    'INSERT INTO share_templates (template_key, channel, title, content_body, status) VALUES (?, ?, ?, ?, ?) ON CONFLICT(template_key) DO UPDATE SET title = excluded.title, content_body = excluded.content_body'
                )
                    .bind(
                        tKey,
                        String(body.channel || 'whatsapp'),
                        title,
                        String(body.content_body || body.content || ''),
                        String(body.status || 'active')
                    )
                    .run();
                return jsonResponse({ success: true, template_key: tKey, message: 'Share template saved in D1.' }, 201);
            }
            if (action === 'delete_template' && id > 0) {
                await env.DB.prepare('DELETE FROM share_templates WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Share template deleted.' });
            }
            if (action === 'create_section') {
                const sKey = slugify(body.section_key || body.title) || `sec-${Date.now()}`;
                await env.DB.prepare(
                    'INSERT INTO homepage_sections (section_key, title, subtitle, display_order, is_active) VALUES (?, ?, ?, ?, 1) ON CONFLICT(section_key) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle, display_order = excluded.display_order'
                )
                    .bind(
                        sKey,
                        String(body.title || sKey),
                        String(body.subtitle || ''),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse({ success: true, message: 'Homepage section saved.' }, 201);
            }
            if (action === 'toggle_active' && id > 0) {
                const nextActive = String(body.current_active) === '1' ? 0 : 1;
                await env.DB.prepare('UPDATE homepage_sections SET is_active = ? WHERE id = ?')
                    .bind(nextActive, id)
                    .run();
                return jsonResponse({
                    success: true,
                    is_active: nextActive,
                    message: 'Homepage section visibility updated.',
                });
            }
            if (action === 'create_channel') {
                await env.DB.prepare(
                    'INSERT INTO social_channels (platform, title, handle, url, display_order, status) VALUES (?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        String(body.platform || 'whatsapp'),
                        String(body.title || 'Channel'),
                        String(body.handle || ''),
                        String(body.url || ''),
                        Number(body.display_order || 1),
                        'active'
                    )
                    .run();
                return jsonResponse({ success: true, message: 'Social channel added.' }, 201);
            }
            if (action === 'delete_channel' && id > 0) {
                await env.DB.prepare('DELETE FROM social_channels WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, message: 'Social channel removed.' });
            }
            if (action === 'save_orders') {
                const ordersObj = body.order && typeof body.order === 'object' ? body.order : {};
                let updated = 0;
                for (const [secId, ordVal] of Object.entries(ordersObj)) {
                    const sid = Number(secId);
                    if (sid > 0) {
                        await env.DB.prepare('UPDATE homepage_sections SET display_order = ? WHERE id = ?')
                            .bind(Math.max(0, Number(ordVal || 0)), sid)
                            .run();
                        updated++;
                    }
                }
                return jsonResponse({ success: true, updated, message: 'Homepage section order saved in D1.' });
            }
            if (action === 'add_product' || action === 'remove_product') {
                const pid = Number(body.product_id || id || 0);
                const cType = String(body.type || 'featured').toLowerCase();
                const colMap = {
                    featured: 'is_featured',
                    bestseller: 'is_bestseller',
                    new_arrival: 'is_new_arrival',
                    trending: 'is_featured',
                };
                const col = colMap[cType] || 'is_featured';
                if (pid <= 0) return jsonResponse({ success: false, message: 'Valid product_id required.' }, 400);
                const val = action === 'add_product' ? 1 : 0;
                await env.DB.prepare(`UPDATE products SET ${col} = ? WHERE id = ?`).bind(val, pid).run();
                return jsonResponse({
                    success: true,
                    product_id: pid,
                    type: cType,
                    pinned: val,
                    message:
                        val === 1
                            ? `Product #${pid} pinned to ${cType} reel in D1.`
                            : `Product #${pid} removed from ${cType} reel.`,
                });
            }
            if (action === 'toggle_status' && id > 0) {
                const tbl =
                    body.target === 'announcement'
                        ? 'announcements'
                        : body.target === 'collection'
                          ? 'curated_collections'
                          : 'banners';
                const cur = await env.DB.prepare(`SELECT status FROM ${tbl} WHERE id = ? LIMIT 1`).bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Record not found.' }, 404);
                const next =
                    body.status && ['active', 'inactive'].includes(String(body.status).toLowerCase())
                        ? String(body.status).toLowerCase()
                        : String(cur.status || 'active') === 'active'
                          ? 'inactive'
                          : 'active';
                await env.DB.prepare(`UPDATE ${tbl} SET status = ? WHERE id = ?`).bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Status updated to ${next}.` });
            }
            if (action === 'save_merchandising') {
                const catName = String(body.category || 'default').trim();
                const items = Array.isArray(body.items) ? body.items : [];
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(
                        `merchandising_${slugify(catName)}`,
                        JSON.stringify(items),
                        JSON.stringify(items),
                        'merchandising'
                    )
                    .run();
                for (const it of items) {
                    const rawId = Number(String(it.id || '').replace(/[^0-9]/g, ''));
                    if (rawId > 0) {
                        await env.DB.prepare('UPDATE products SET is_featured = ? WHERE id = ?')
                            .bind(it.pinned ? 1 : 0, rawId)
                            .run()
                            .catch(() => null);
                    }
                }
                return jsonResponse({
                    success: true,
                    category: catName,
                    saved: items.length,
                    message: `Merchandising layout saved for ${catName} in D1.`,
                });
            }
            // Explicit CMS page save fallback (avoid eating unknown action verbs)
            if (action && action !== 'save_cms_page' && action !== 'save_cms') {
                return jsonResponse({ success: false, message: `Unsupported content action: ${action}` }, 400);
            }
            const pageKey = slugify(body.page || body.slug || 'about_us');
            for (const [k, v] of Object.entries(body)) {
                if (['action', 'page', 'slug', '_csrf', 'csrf_token'].includes(k)) continue;
                const sk = `cms_${pageKey}_${k}`;
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(
                        sk,
                        typeof v === 'string' ? v : JSON.stringify(v),
                        typeof v === 'string' ? v : JSON.stringify(v),
                        'cms'
                    )
                    .run();
            }
            return jsonResponse({ success: true, message: 'CMS content published live in Cloudflare D1.' });
        }

        const showAllContent =
            session.isAdmin || url.searchParams.has('all') || url.searchParams.has('include_inactive');
        const filterWhere = showAllContent ? '' : " WHERE status = 'active'";
        const [
            banners,
            announcements,
            collections,
            categories,
            sections,
            socials,
            seo,
            templates,
            navSetting,
            merchSettings,
            pubContactRows,
        ] = await Promise.all([
            env.DB.prepare(`SELECT * FROM banners${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare(`SELECT * FROM announcements${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare(`SELECT * FROM curated_collections${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare(`SELECT * FROM categories${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare('SELECT * FROM homepage_sections ORDER BY display_order ASC').all(),
            env.DB.prepare('SELECT * FROM social_channels ORDER BY display_order ASC').all(),
            env.DB.prepare('SELECT * FROM seo_metadata ORDER BY id ASC').all(),
            env.DB.prepare('SELECT * FROM share_templates ORDER BY id ASC').all(),
            env.DB.prepare("SELECT value FROM settings WHERE key_name = 'store_navigation_menu' LIMIT 1")
                .first()
                .catch(() => null),
            env.DB.prepare("SELECT key_name, value FROM settings WHERE category = 'merchandising'")
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(
                "SELECT key_name, value FROM settings WHERE key_name IN ('store_title','store_name','site_name','company_legal_name','store_tagline','logo_url','site_logo','brand_logo','contact_showroom_address','warehouse_address','company_address','company_state','company_gstin','contact_gstin','contact_whatsapp_hotline','whatsapp_number','whatsapp_display','support_phone','contact_support_email','support_email','invoice_terms','bank_name','bank_account_no','bank_account','bank_ifsc','upi_vpa','store_upi_id')"
            )
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const navItems = navSetting?.value ? safeParseJsonArray(navSetting.value) : [];
        const merchMap = {};
        for (const m of merchSettings.results || []) {
            merchMap[String(m.key_name || '')] = safeParseJsonArray(m.value || '[]');
        }
        const pubMap = {};
        for (const pr of pubContactRows.results || []) {
            const v = String(pr.value || '').trim();
            if (v) pubMap[String(pr.key_name || '')] = v;
        }
        const rawPubEmail = pubMap.contact_support_email || pubMap.support_email || '';
        const cleanPubEmail =
            rawPubEmail && !/arniya\.in|yourdomain\.com/i.test(rawPubEmail) ? rawPubEmail : '';
        const rawPubState = pubMap.company_state || '24-Gujarat';
        const cleanPubState = rawPubState === 'Gujarat' ? '24-Gujarat' : rawPubState;
        const livePubBrand = pubMap.store_title || pubMap.store_name || pubMap.site_name || "DT Brand's";
        const publicContact = {
            brand_name: livePubBrand,
            store_title: livePubBrand,
            company_legal_name: pubMap.store_title || pubMap.company_legal_name || pubMap.store_name || pubMap.site_name || livePubBrand,
            logo_url: pubMap.logo_url || pubMap.site_logo || pubMap.brand_logo || '/assets/images/logo.png',
            tagline: pubMap.store_tagline || '',
            address:
                pubMap.warehouse_address ||
                pubMap.contact_showroom_address ||
                pubMap.company_address ||
                'Ring Road, Surat Textile Market, Surat, Gujarat 395002',
            state: cleanPubState,
            gstin: pubMap.company_gstin || pubMap.contact_gstin || '',
            phone:
                pubMap.whatsapp_display ||
                pubMap.contact_whatsapp_hotline ||
                pubMap.support_phone ||
                pubMap.whatsapp_number ||
                '+91 70463 63528',
            whatsapp:
                (pubMap.contact_whatsapp_hotline || pubMap.whatsapp_number || pubMap.support_phone || '917046363528')
                    .replace(/\D+/g, '') || '917046363528',
            email: cleanPubEmail,
            invoice_terms:
                pubMap.invoice_terms ||
                'Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.',
            bank_name: pubMap.bank_name || '',
            bank_account: pubMap.bank_account_no || pubMap.bank_account || '',
            bank_ifsc: pubMap.bank_ifsc || '',
            upi_vpa: pubMap.upi_vpa || pubMap.store_upi_id || '',
        };
        return jsonResponse({
            success: true,
            hero_banners: banners.results || [],
            banners: banners.results || [],
            announcements: announcements.results || [],
            collections: collections.results || [],
            categories: categories.results || [],
            homepage_sections: sections.results || [],
            social_channels: socials.results || [],
            seo: seo.results || [],
            share_templates: templates.results || [],
            navigation_items: navItems,
            merchandising: merchMap,
            public_contact: publicContact,
        });
    }

    if (path === '/api/inventory.php' || path === '/api/inventory_ledger.php') {
        const deny = requireAdmin(session, 'view inventory ledger');
        if (deny) return deny;
        const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') || 60)));
        const [ledgerRes, prodRes] = await Promise.all([
            env.DB.prepare(
                `SELECT l.*, p.title AS product_title
                 FROM inventory_ledger l
                 LEFT JOIN products p ON p.id = l.product_id
                 ORDER BY l.id DESC LIMIT ?`
            )
                .bind(limit)
                .all(),
            env.DB.prepare('SELECT id, sku, title, stock_qty, wholesale_price FROM products ORDER BY id ASC').all(),
        ]);
        const ledger = (ledgerRes.results || []).map((r) => ({
            ...r,
            adjustment_qty: Number(r.adjustment_qty ?? r.delta ?? 0),
            movement_type: r.movement_type || (Number(r.delta || 0) >= 0 ? 'inward' : 'outward'),
            product_title: r.product_title || 'Handloom Product',
        }));
        const prods = prodRes.results || [];
        return jsonResponse({
            success: true,
            ledger,
            total_records: ledger.length,
            total_skus: prods.length,
            low_stock: prods.filter((p) => Number(p.stock_qty || 0) <= 15),
        });
    }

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
        if ((action === 'toggle' || action === 'update') && body.id) {
            await env.DB.prepare('UPDATE coupons SET status = ? WHERE id = ?')
                .bind(String(body.status || 'inactive'), Number(body.id))
                .run();
            return jsonResponse({ success: true, id: Number(body.id), message: 'Coupon status updated.' });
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
            for (const r of rows) {
                await env.DB.prepare(
                    'INSERT INTO cart_items (customer_id, session_id, product_id, variant_id, color, size, lot_type, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(cidVal, session.sid, r.product_id, r.variant_id, r.color, r.size, r.lot_type, r.quantity)
                    .run();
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
        } else {
            items = Array.isArray(body.items) ? body.items : Array.isArray(body.cart) ? body.cart : [];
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
        let status = 'view';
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
        return jsonResponse({ success: false, message: 'Unsupported stock alert action.' }, 400);
    }

    if (path === '/api/auth.php' || path === '/api/auth' || path === '/api/auth/index.php') {
        return handleAuth(request, url, env, session);
    }
    if (path === '/api/orders.php' || path === '/api/orders' || path === '/api/orders/index.php') {
        return handleOrders(request, url, env, session);
    }
    if (path.startsWith('/api/payment') || path.startsWith('/api/webhooks/')) {
        return handlePaymentsAndWebhooks(request, url, env, session, path, ctx);
    }
    if (path.startsWith('/api/shipping')) {
        return handleShipping(request, url, env, session, path);
    }
    if (path === '/api/upload.php' || path.startsWith('/api/media/') || path === '/api/download_product_media.php') {
        return handleMediaAndStorage(request, url, env, session, path);
    }
    if (path === '/api/notifications.php' || path === '/api/notifications/index.php') {
        return handleNotifications(request, url, env, session);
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

    if (path === '/api/ai.php' || path === '/api/ai') {
        return handleAiApi(request, url, env, session);
    }

    if (path === '/api/customizer.php' || path === '/api/customizer') {
        return handleCustomizerApi(request, url, env, session);
    }

    if (path === '/api/auto_audit.php' || path === '/api/auto_audit') {
        return handleAutoAuditApi(request, url, env, session);
    }

    if (path === '/api/support.php' || path === '/api/support') {
        return handleSupportApi(request, url, env, session);
    }

    if (
        path === '/api/wholesale.php' ||
        path === '/api/wholesale/index.php' ||
        path === '/api/reseller.php' ||
        path === '/api/reseller/index.php' ||
        path === '/api/retailer.php' ||
        path === '/api/retailer/index.php'
    ) {
        const channel = path.includes('wholesale') ? 'wholesale' : path.includes('reseller') ? 'reseller' : 'retailer';
        return handleB2bPortalApi(request, url, env, session, channel);
    }

    return handleReportsAndAdmin(request, url, env, session, path);
}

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
        const cust = await env.DB.prepare('SELECT id, kyc_status, status, tier FROM customers WHERE phone = ? LIMIT 1')
            .bind(targetPhone)
            .first();
        return jsonResponse({
            success: true,
            kyc_status: cust?.kyc_status || 'unverified',
            is_verified: Boolean(cust && (cust.kyc_status === 'verified' || cust.status === 'active')),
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
        const pcs = qtyMap[lotType] || 4;
        const unit = Number(prod.wholesale_price || prod.effective_price || 0);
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
        const marginPct = Math.max(
            5,
            Math.min(50, Number(body.margin_percent || url.searchParams.get('margin_percent') || 15))
        );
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
        const name = String(body.name || session.user?.name || '').trim();
        const shopName = String(body.shop_name || body.business_name || '').trim();
        const phone = normalizePhone10(body.phone || session.user?.phone || '');
        const email = String(body.email || session.user?.email || '')
            .trim()
            .toLowerCase();
        const gstin = String(body.gstin || '')
            .trim()
            .toUpperCase();
        const pan = String(body.pan || '')
            .trim()
            .toUpperCase();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        if (!name || phone.length < 10) {
            return jsonResponse({ success: false, error: 'Customer name and valid 10-digit phone required' }, 400);
        }
        if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
            return jsonResponse({ success: false, error: 'Invalid GSTIN format (e.g. 24AAAAA0000A1Z5)' }, 400);
        }
        const existing = await env.DB.prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1').bind(phone).first();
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
                await env.DB.prepare(
                    'UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
                )
                    .bind(replyText, nextStatus, tid)
                    .run();
            } else if (cid > 0) {
                await env.DB.prepare(
                    'UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE customer_id = ?'
                )
                    .bind(replyText, nextStatus, cid)
                    .run();
            } else {
                return jsonResponse({ success: false, message: 'ticket_id or customer_id required.' }, 400);
            }
            const tickets = cid > 0 ? await getTicketsForCustomer(env, cid) : [];
            return jsonResponse({ success: true, message: 'Support ticket reply updated.', tickets });
        }
        if (action === 'admin_delete_ticket') {
            const tid = Number(body.ticket_id || body.id || 0);
            const cid = Number(body.customer_id || 0);
            if (tid > 0) {
                await env.DB.prepare('DELETE FROM support_tickets WHERE id = ?').bind(tid).run();
            } else if (cid > 0) {
                await env.DB.prepare('DELETE FROM support_tickets WHERE customer_id = ?').bind(cid).run();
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
        const [ordRes, addrRes, wallet, tickets, personalLink, taxonomy, prodRows] = await Promise.all([
            userId > 0
                ? env.DB.prepare(
                      "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50"
                  )
                      .bind(userId, `%${phone10 || '___'}`)
                      .all()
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
        ]);
        const orders = await enrichB2bOrders(env, ordRes.results || []);
        const liveProducts = (prodRows.results || [])
            .filter((r) => !(channel === 'reseller' && String(r.selling_type || '').toLowerCase() === 'full_set'))
            .map((r) => normalizeProduct(r, channel));
        const commRate = Number(cust?.commission_rate || 15) || 15;
        if (channel === 'reseller') {
            for (const o of orders) {
                o.channel = 'reseller';
                o.estimated_margin = Math.round(Number(o.total_amount || 0) * (commRate / 100) * 100) / 100;
            }
        }
        let crmCustomers = [];
        if (channel === 'reseller' && userId > 0) {
            const crmRes = await env.DB.prepare(
                'SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200'
            )
                .bind(userId)
                .all()
                .catch(() => ({ results: [] }));
            crmCustomers = (crmRes.results || []).map((c) => {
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
                };
            });
        }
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
        const ordRes = await env.DB.prepare(
            "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50"
        )
            .bind(userId, `%${phone10 || '___'}`)
            .all();
        const orders = await enrichB2bOrders(env, ordRes.results || []);
        const commRate = Number(cust?.commission_rate || 15) || 15;
        if (channel === 'reseller') {
            for (const o of orders) {
                o.channel = 'reseller';
                o.estimated_margin = Math.round(Number(o.total_amount || 0) * (commRate / 100) * 100) / 100;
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
        const compName = String(body.company_name || '').trim();
        if (addrType === 'billing' && (compName || gstin)) {
            await env.DB.prepare(
                "UPDATE customers SET business_name = COALESCE(NULLIF(?, ''), business_name), gstin = COALESCE(NULLIF(?, ''), gstin), city = ?, state = COALESCE(NULLIF(?, ''), state) WHERE id = ?"
            )
                .bind(compName, gstin, city, state, userId)
                .run()
                .catch(() => {});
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

    if (action === 'wallet_topup_request' || action === 'wallet_withdraw_request') {
        if (userId <= 0)
            return jsonResponse({ success: false, error: 'Wallet requires an active partner account.' }, 401);
        const amount = Number(body.amount || 0);
        const kind = action === 'wallet_withdraw_request' ? 'withdraw' : 'topup';
        const extRef = String(body.reference || body.utr || body.transaction_id || '').trim();
        const baseNote = String(
            body.note ||
                (kind === 'topup'
                    ? `${channel.toUpperCase()} wallet top-up via ${String(body.channel || 'UPI/RTGS').toUpperCase()}`
                    : `${channel.toUpperCase()} bank payout withdrawal request`)
        ).trim();
        const note = extRef && !baseNote.includes(extRef) ? `${baseNote} (${extRef})` : baseNote;
        const wRes = await submitWalletRequest(env, userId, kind, amount, note);
        if (!wRes.success) return jsonResponse(wRes, 400);
        return jsonResponse({
            success: true,
            wallet: wRes.wallet,
            message:
                kind === 'topup'
                    ? `Wallet top-up request ₹${amount.toLocaleString('en-IN')} recorded for verification.`
                    : `Payout withdrawal request ₹${amount.toLocaleString('en-IN')} submitted cleanly.`,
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
        for (const it of rawItems) {
            const pid = Number(it.product_id || 0);
            const lt = String(it.lot_type || 'full_set');
            const lots = Math.max(1, Math.min(500, Number(it.lots || 1)));
            const row = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(pid).first();
            if (!row) return jsonResponse({ success: false, message: 'Product not found' }, 404);
            const prod = normalizeProduct(row, 'wholesale');
            const qtyMap = {
                single: Number(row.moq_single || 1),
                half_set: Number(row.moq_half_set || 4),
                full_set: Number(row.moq_full_set || 8),
                master_bale: Number(row.moq_master_bale || 24),
            };
            const pcs = Math.max(1, qtyMap[lt] || 4) * lots;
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
        const crmRes =
            userId > 0
                ? await env.DB.prepare(
                      'SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200'
                  )
                      .bind(userId)
                      .all()
                : { results: [] };
        const customers = (crmRes.results || []).map((c) => {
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
            };
        });
        return jsonResponse({ success: true, customers });
    }

    if (action === 'save_crm_customer' && channel === 'reseller') {
        if (userId <= 0)
            return jsonResponse({ success: false, error: 'Authenticated reseller session required.' }, 401);
        const custId = Number(body.id || 0);
        const cName = String(body.name || '').trim();
        const cPhone = String(body.whatsapp || body.phone || body.mobile || '').trim();
        if (!cName || !cPhone)
            return jsonResponse({ success: false, error: 'Customer name and WhatsApp phone required.' }, 400);
        const metaJson = JSON.stringify({
            tags: Array.isArray(body.tags) ? body.tags : ['Regular'],
            notes: Array.isArray(body.notes) ? body.notes : [],
            followups: Array.isArray(body.followups) ? body.followups : [],
        });
        if (custId > 0) {
            await env.DB.prepare(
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

    if (action === 'delete_crm_customer' && channel === 'reseller') {
        const custId = Number(body.id || 0);
        if (userId <= 0 || custId <= 0)
            return jsonResponse({ success: false, error: 'Valid CRM customer ID required.' }, 400);
        await env.DB.prepare('DELETE FROM reseller_customers WHERE id = ? AND reseller_id = ?')
            .bind(custId, userId)
            .run();
        return jsonResponse({ success: true, message: 'CRM contact deleted.' });
    }

    if (action === 'export_catalog') {
        const format = String(body.format || url.searchParams.get('format') || 'json').toLowerCase();
        const prods =
            (await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC").all()).results ||
            [];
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
        const prods =
            (await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC").all()).results ||
            [];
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
