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
    resolveRegisteredNotificationRecipient,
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
import { handleTaxonomyRoutes } from './routes/taxonomy.js';
import { handleContentRoutes } from './routes/content.js';
import { handleStorefrontCartRoutes } from './routes/storefront-cart.js';
import { handleNotificationRoutes } from './routes/notifications.js';
import { handlePricingReviewsRoutes } from './routes/pricing-reviews.js';
import { handleShippingRoutes } from './routes/shipping.js';
import { handleMediaStorageRoutes } from './routes/media-storage.js';
import { handleOrderRoutes } from './routes/orders.js';
import { handlePaymentRoutes } from './routes/payments.js';
import { handleProductRoutes } from './routes/products.js';
import { handleAuthRoutes } from './routes/auth.js';
import { handleAdminReportsRoutes } from './routes/admin-reports.js';
import { handleB2bPortalRoutes } from './routes/b2b-portal.js';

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
        safeSelect('SELECT image_url, image_mobile_url FROM banners'),
        safeSelect('SELECT image_url FROM curated_collections'),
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
    const normCh = (v) => {
        const s = String(v || 'all').trim().toLowerCase();
        if (s === 'wholesaler') return 'wholesale';
        if (s === 'customer') return 'retail';
        return s || 'all';
    };
    const cCh = normCh(coupon.channel);
    const rCh = normCh(channel);
    if (cCh !== 'all' && rCh !== 'all' && cCh !== rCh) {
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
    const nowMs = Date.now();
    if (coupon.starts_at) {
        const stMs = Date.parse(String(coupon.starts_at).replace(' ', 'T') + (String(coupon.starts_at).includes('Z') ? '' : 'Z'));
        if (Number.isFinite(stMs) && nowMs < stMs) {
            return { valid: false, discount: 0, message: `Coupon ${code} is not active yet.` };
        }
    }
    if (coupon.expires_at) {
        const exMs = Date.parse(String(coupon.expires_at).replace(' ', 'T') + (String(coupon.expires_at).includes('Z') ? '' : 'Z'));
        if (Number.isFinite(exMs) && nowMs > exMs) {
            return { valid: false, discount: 0, message: `Coupon ${code} has expired.` };
        }
    }
    const usageLimit = Number(coupon.usage_limit || 0);
    const usedCount = Number(coupon.used_count || 0);
    if (usageLimit > 0 && usedCount >= usageLimit) {
        return { valid: false, discount: 0, message: `Coupon ${code} usage limit reached.` };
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
            table: String((typeof tbl === 'string' ? tbl : tbl?.name) || ''),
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
    return handleProductRoutes(request, url, env, session, path, {
        requireAdmin,
        parseCsvText,
        generateUniqueAutoSku,
        ensureUniqueProductSlug,
        syncProductMediaAndVariants,
        enrichProductsWithMediaAndVariants,
        extractMediaUrlsFromValue,
        cleanupOrphanProductMedia,
        resolveAttributedLink,
    });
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
    return handleAuthRoutes(request, url, env, session, {
        normalizeCustomerType,
        formatAuthUser,
        findCustomerByIdentity,
        resolveAttributedLink,
        sendAutoWhatsAppEvent,
    });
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
    return handleOrderRoutes(request, url, env, session, {
        requireAdmin,
        verifyAdminCsrf,
        evaluateCoupon,
        resolveAttributedLink,
        sendAutoWhatsAppEvent,
        validateAndPriceCartOrOrderItems,
    });
}

async function sendAutoWhatsAppEvent(
    env,
    { to, subject, text, templateKey, customerId = 0, orderNumber = '', category = 'transactional', recipientSource = 'manual' }
) {
    try {
        const waCfg = await resolveWhatsAppCloudConfig(env);
        const resolved = await resolveRegisteredNotificationRecipient(env, {
            customerId,
            orderNumber,
            fallbackPhone: to,
            channel: 'whatsapp',
            category,
        });
        const finalTo = resolved.phone || to;
        const digits = String(finalTo || '').replace(/\D+/g, '');
        const normTo = digits.length === 10 ? `91${digits}` : digits;
        if (normTo.length < 10) return null;
        if (resolved.opted_out) {
            await env.DB.prepare(
                'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    'whatsapp',
                    `+${normTo}`,
                    templateKey || 'auto_event',
                    String(subject || templateKey || 'Auto WhatsApp').slice(0, 120),
                    String(text || '').slice(0, 240),
                    'whatsapp_cloud',
                    'suppressed',
                    'Recipient opted out of notifications.',
                    resolved.customer_id || null,
                    resolved.order_number || String(orderNumber || ''),
                    String(templateKey || 'auto_event'),
                    resolved.recipient_source || recipientSource
                )
                .run()
                .catch(() => null);
            return null;
        }
        if (!waCfg.configured) return null;
        const optedOutSet = await getOptedOutPhonesSet(env);
        if (optedOutSet.has(normTo) && category !== 'otp') return null;
        const sendRes = await sendMetaWhatsAppMessage(env, {
            to: normTo,
            text,
            previewUrl: true,
        });
        const finalId = sendRes.messageId || '';
        const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
        await env.DB.prepare(
            'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message, customer_id, order_number, event_type, recipient_source, provider_message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                'whatsapp',
                `+${normTo}`,
                finalId || templateKey || 'auto_event',
                String(subject || templateKey || 'Auto WhatsApp').slice(0, 120),
                String(text || '').slice(0, 240),
                sendRes.provider,
                sendRes.status,
                sendRes.ok ? '' : String(sendRes.error || '').slice(0, 300),
                resolved.customer_id || null,
                resolved.order_number || String(orderNumber || ''),
                String(templateKey || 'auto_event'),
                resolved.recipient_source || recipientSource,
                finalId,
                sendRes.ok ? nowStr : null
            )
            .run()
            .catch(() =>
                env.DB.prepare(
                    'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        'whatsapp',
                        `+${normTo}`,
                        finalId || templateKey || 'auto_event',
                        String(subject || templateKey || 'Auto WhatsApp').slice(0, 120),
                        String(text || '').slice(0, 240),
                        sendRes.provider,
                        sendRes.status,
                        sendRes.ok ? '' : String(sendRes.error || '').slice(0, 300)
                    )
                    .run()
                    .catch(() => null)
            );
        return sendRes;
    } catch {
        return null;
    }
}

async function handlePaymentsAndWebhooks(request, url, env, session, path, ctx) {
    return handlePaymentRoutes(request, url, env, session, path, { requireAdmin }, ctx);
}

async function handleShipping(request, url, env, session, path) {
    return handleShippingRoutes(request, url, env, session, path, {
        requireAdmin,
        verifyAdminCsrf,
        sendAutoWhatsAppEvent,
        FREE_SHIPPING_THRESHOLD,
    });
}

async function handleMediaAndStorage(request, url, env, session, path) {
    return handleMediaStorageRoutes(request, url, env, session, path, { requireAdmin });
}

async function handleNotifications(request, url, env, session) {
    return handleNotificationRoutes(request, url, env, session, { requireAdmin, verifyAdminCsrf });
}

async function handleReportsAndAdmin(request, url, env, session, path) {
    return handleAdminReportsRoutes(request, url, env, session, path, {
        requireAdmin,
        verifyAdminCsrf,
        getApiDirectory,
    });
}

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
    // Use the same signed CSRF validation for UPI claims and staff approvals as other mutations.
    if (p === '/api/payment/create_order.php') return null;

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
                'msg91_widget_config',
                'msg91_widget_verify',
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
        if (act === '' || act === 'recalculate' || act === 'view' || act === 'summary') return null;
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

    const searchRouteRes = await handlePricingReviewsRoutes(request, url, env, session, path, { requireAdmin });
    if (searchRouteRes) return searchRouteRes;

    const taxonomyRouteRes = await handleTaxonomyRoutes(request, url, env, session, path, { requireAdmin });
    if (taxonomyRouteRes) return taxonomyRouteRes;

    const contentRouteRes = await handleContentRoutes(request, url, env, session, path, { requireAdmin });
    if (contentRouteRes) return contentRouteRes;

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

    const cartRouteRes = await handleStorefrontCartRoutes(request, url, env, session, path, {
        requireAdmin,
        verifyAdminCsrf,
        evaluateCoupon,
        validateAndPriceCartOrOrderItems,
        FREE_SHIPPING_THRESHOLD,
        STANDARD_SHIPPING_RATE,
    });
    if (cartRouteRes) return cartRouteRes;

    if (path === '/api/auth.php' || path === '/api/auth' || path === '/api/auth/index.php') {
        return handleAuth(request, url, env, session);
    }
    if (path === '/api/orders.php' || path === '/api/orders' || path === '/api/orders/index.php') {
        return handleOrders(request, url, env, session);
    }
    if (path.startsWith('/api/payment') || path.startsWith('/api/webhooks/') || path.includes('_webhook.php')) {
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
        path === '/api/wholesale' ||
        path === '/api/wholesale/index.php' ||
        path === '/api/reseller.php' ||
        path === '/api/reseller' ||
        path === '/api/reseller/index.php' ||
        path === '/api/retailer.php' ||
        path === '/api/retailer' ||
        path === '/api/retailer/index.php'
    ) {
        const channel = path.includes('wholesale') ? 'wholesale' : path.includes('reseller') ? 'reseller' : 'retailer';
        return handleB2bPortalApi(request, url, env, session, channel);
    }

    return handleReportsAndAdmin(request, url, env, session, path);
}

async function handleB2bPortalApi(request, url, env, session, channel) {
    const res = await handleB2bPortalRoutes(request, url, env, session, channel, {
        requireAdmin,
        formatAuthUser,
        normalizeCustomerType,
    });
    if (!res) return res;
    const h = new Headers(res.headers);
    h.set('cache-control', 'no-store, no-cache, must-revalidate, private');
    h.set('pragma', 'no-cache');
    h.set('x-content-type-options', 'nosniff');
    h.set('x-robots-tag', 'noindex, nofollow');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
