/**
 * Live Cloudflare D1 Dashboard & Admin Context Builder.
 * Computes real SQL metrics, sales time series, revenue channel splits,
 * category breakdowns, order streams, product catalogs, and partner lists
 * in the exact shape expected by `admin/index.php`, `admin/assets/js/admin.js`,
 * and `admin/orders/*.php`.
 */

import { getStorageStatus } from './storage.js';
import { safeParseJsonArray } from './utils.js';

function formatDayKey(date) {
    return date.toISOString().slice(0, 10);
}

function formatMonthKey(date) {
    return date.toISOString().slice(0, 7);
}

function buildSalesSeries(orders, range) {
    const isYear = range === '1Y';
    const n = range === '1W' ? 7 : isYear ? 12 : 30;
    const span = n * 2;
    const now = new Date();
    const buckets = new Map();

    for (const o of orders) {
        if ((o.fulfillment_status || 'unfulfilled').toLowerCase() === 'cancelled') continue;
        const dt = new Date(
            String(o.created_at || '').replace(' ', 'T') + (String(o.created_at || '').includes('T') ? '' : 'Z')
        );
        if (Number.isNaN(dt.getTime())) continue;
        const key = isYear ? formatMonthKey(dt) : formatDayKey(dt);
        const prev = buckets.get(key) || { v: 0, c: 0 };
        prev.v += Number(o.total_amount || 0);
        prev.c += 1;
        buckets.set(key, prev);
    }

    const labels = [];
    const current = [];
    const previous = [];
    let total = 0;
    let count = 0;
    let prevTotal = 0;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (let i = span - 1; i >= 0; i--) {
        const d = new Date(now);
        if (isYear) {
            d.setUTCDate(1);
            d.setUTCMonth(d.getUTCMonth() - i);
        } else {
            d.setUTCDate(d.getUTCDate() - i);
        }
        const key = isYear ? formatMonthKey(d) : formatDayKey(d);
        const entry = buckets.get(key) || { v: 0, c: 0 };
        const val = Math.round(entry.v * 100) / 100;

        if (i >= n) {
            previous.push(val);
            prevTotal += val;
        } else {
            labels.push(isYear ? months[d.getUTCMonth()] : String(d.getUTCDate()));
            current.push(val);
            total += val;
            count += entry.c;
        }
    }

    let peak = -1;
    if (total > 0 && current.length > 0) {
        let maxVal = -1;
        current.forEach((v, idx) => {
            if (v > maxVal) {
                maxVal = v;
                peak = idx;
            }
        });
    }

    const growth = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 1000) / 10 : total > 0 ? 100.0 : 0.0;
    const fmtDayShort = (d) => `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
    const startCur = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (isYear) {
        startCur.setUTCMonth(startCur.getUTCMonth() - (n - 1), 1);
    } else {
        startCur.setUTCDate(startCur.getUTCDate() - (n - 1));
    }
    const periodLabel = isYear
        ? `${months[startCur.getUTCMonth()]} ${startCur.getUTCFullYear()} – ${months[now.getUTCMonth()]} ${now.getUTCFullYear()}`
        : `${fmtDayShort(startCur)} – ${fmtDayShort(now)} ${now.getUTCFullYear()}`;

    return {
        labels,
        periodLabel,
        current,
        previous,
        total: Math.round(total * 100) / 100,
        count,
        peak,
        growth,
        hasData: total > 0 || prevTotal > 0,
    };
}

let _adminDashCache = null;
let _adminDashCacheTs = 0;
let _adminSidebarCache = null;
let _adminSidebarCacheTs = 0;
const ADMIN_DASH_CACHE_TTL_MS = 12000;

export function invalidateAdminDashboardCache() {
    _adminDashCache = null;
    _adminDashCacheTs = 0;
    _adminSidebarCache = null;
    _adminSidebarCacheTs = 0;
}

/**
 * Lightweight 1-query sidebar context for non-dashboard admin pages (e.g. /admin/products/add.php,
 * /admin/products/edit.php, /admin/system/*) so they never trigger the 17-query dashboard builder.
 */
export async function buildAdminSidebarCounts(env, opts = {}) {
    const nowMs = Date.now();
    if (!opts?.fresh && _adminSidebarCache && nowMs - _adminSidebarCacheTs < ADMIN_DASH_CACHE_TTL_MS) {
        return { ..._adminSidebarCache, services: getStorageStatus(env) };
    }
    if (!opts?.fresh && _adminDashCache && nowMs - _adminDashCacheTs < ADMIN_DASH_CACHE_TTL_MS) {
        return {
            hasOrders: _adminDashCache.hasOrders,
            sidebar_counts: _adminDashCache.sidebar_counts,
            kpis: {
                total_orders: _adminDashCache.kpis.total_orders,
                total_products: _adminDashCache.kpis.total_products,
                total_categories: _adminDashCache.kpis.total_categories,
                total_customers: _adminDashCache.kpis.total_customers,
            },
            services: getStorageStatus(env),
        };
    }
    let row = {};
    try {
        row =
            (await env.DB.prepare(
                `SELECT
                    (SELECT COUNT(*) FROM products) AS products,
                    (SELECT COUNT(*) FROM categories WHERE status = 'active') AS categories,
                    (SELECT COUNT(*) FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled')) AS orders,
                    (SELECT COUNT(*) FROM customers WHERE type IN ('wholesale','wholesaler')) AS wholesale,
                    (SELECT COUNT(*) FROM customers WHERE type = 'reseller') AS resellers,
                    (SELECT COUNT(*) FROM customers) AS customers,
                    (SELECT COUNT(*) FROM customers WHERE status = 'pending') AS pending_trade,
                    (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS reviews_pending,
                    (SELECT COUNT(*) FROM notifications_log WHERE status = 'failed') AS notifications_failed,
                    (SELECT COUNT(*) FROM orders WHERE LOWER(COALESCE(fulfillment_status, '')) = 'delivered') AS orders_delivered,
                    (SELECT COUNT(*) FROM returns WHERE LOWER(COALESCE(status, '')) NOT IN ('rejected', 'cancelled', 'closed')) AS returns_cnt,
                    (SELECT COUNT(*) FROM payment_refunds) AS refunds_cnt,
                    (SELECT COUNT(*) FROM media_files) AS media_files,
                    (SELECT COUNT(*) FROM email_outbox) AS email_outbox`
            ).first()) || {};
    } catch {
        row = {};
    }
    const slim = {
        hasOrders: Number(row.orders || 0) > 0,
        sidebar_counts: {
            products: Number(row.products || 0),
            categories: Number(row.categories || 0),
            orders: Number(row.orders || 0),
            wholesale: Number(row.wholesale || 0),
            resellers: Number(row.resellers || 0),
            customers: Number(row.customers || 0),
            pending_trade: Number(row.pending_trade || 0),
            reviews_pending: Number(row.reviews_pending || 0),
            notifications_failed: Number(row.notifications_failed || 0),
            orders_delivered: Number(row.orders_delivered || 0),
            returns: Number(row.returns_cnt || 0),
            refunds: Number(row.refunds_cnt || 0),
            media_files: Number(row.media_files || 0),
            email_outbox: Number(row.email_outbox || 0),
        },
        kpis: {
            total_orders: Number(row.orders || 0),
            total_products: Number(row.products || 0),
            total_categories: Number(row.categories || 0),
            total_customers: Number(row.customers || 0),
        },
        services: getStorageStatus(env),
    };
    _adminSidebarCache = slim;
    _adminSidebarCacheTs = nowMs;
    return slim;
}

export async function buildAdminDashboardPayload(env, opts = {}) {
    const nowMs = Date.now();
    if (!opts?.fresh && _adminDashCache && nowMs - _adminDashCacheTs < ADMIN_DASH_CACHE_TTL_MS) {
        return { ..._adminDashCache, services: getStorageStatus(env) };
    }
    const safeAll = async (sql) => {
        try {
            const res = await env.DB.prepare(sql).all();
            return res?.results || [];
        } catch {
            return [];
        }
    };
    const safeFirst = async (sql) => {
        try {
            return (await env.DB.prepare(sql).first()) || {};
        } catch {
            return {};
        }
    };

    const [
        prodRes,
        catRes,
        ordRes,
        ordItemRes,
        custRes,
        revRes,
        notifFailedRes,
        mediaCountRes,
        outboxCountRes,
        couponsList,
        reviewsList,
        reviewTotals,
        usersList,
        paymentsList,
        notifTemplatesList,
        brandsList,
        hsnRows,
    ] = await Promise.all([
        env.DB.prepare('SELECT * FROM products ORDER BY id ASC').all(),
        env.DB.prepare("SELECT * FROM categories WHERE status = 'active' ORDER BY display_order ASC").all(),
        env.DB.prepare(
            "SELECT * FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 200"
        ).all(),
        env.DB.prepare(
            `SELECT oi.order_id, oi.product_id, oi.product_title, oi.quantity, oi.total_price, p.category_name
             FROM order_items oi
             LEFT JOIN products p ON p.id = oi.product_id
             WHERE oi.order_id IN (SELECT id FROM orders WHERE LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 200)`
        ).all(),
        env.DB.prepare('SELECT * FROM customers ORDER BY id DESC LIMIT 200').all(),
        env.DB.prepare("SELECT COUNT(*) AS cnt FROM reviews WHERE status = 'pending'").first(),
        env.DB.prepare("SELECT COUNT(*) AS cnt FROM notifications_log WHERE status = 'failed'").first(),
        env.DB.prepare('SELECT COUNT(*) AS cnt FROM media_files').first(),
        env.DB.prepare('SELECT COUNT(*) AS cnt FROM email_outbox').first(),
        safeAll('SELECT * FROM coupons ORDER BY id DESC LIMIT 25'),
        safeAll(
            `SELECT r.*, p.title AS product_title, p.sku AS product_sku
             FROM reviews r LEFT JOIN products p ON r.product_id = p.id
             ORDER BY r.id DESC LIMIT 25`
        ),
        safeFirst(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
                    SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
                    SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
                    AVG(CASE WHEN status = 'approved' THEN rating ELSE NULL END) AS avg_rating
             FROM reviews`
        ),
        safeAll(
            'SELECT id, name, email, phone, role, status, last_login, created_at FROM users ORDER BY id ASC LIMIT 25'
        ),
        safeAll('SELECT * FROM payment_transactions ORDER BY id DESC LIMIT 25'),
        safeAll('SELECT * FROM notification_templates ORDER BY id DESC LIMIT 25'),
        safeAll("SELECT id, name, slug FROM brands WHERE status = 'active' ORDER BY id ASC"),
        safeAll(
            `SELECT CASE
                        WHEN LOWER(COALESCE(p.category_name, '')) LIKE '%saree%' THEN '5007'
                        WHEN LOWER(COALESCE(p.category_name, '')) LIKE '%kurti%' THEN '6204'
                        WHEN LOWER(COALESCE(p.category_name, '')) LIKE '%lehenga%' THEN '6204'
                        ELSE '5007'
                    END AS hsn_code,
                    COUNT(oi.id) AS line_count,
                    COALESCE(SUM(oi.quantity), 0) AS qty,
                    COALESCE(SUM(oi.total_price), 0) AS taxable_value
             FROM order_items oi
             LEFT JOIN products p ON oi.product_id = p.id
             INNER JOIN orders o ON oi.order_id = o.id
             WHERE COALESCE(o.fulfillment_status, 'unfulfilled') <> 'cancelled'
             GROUP BY hsn_code
             ORDER BY taxable_value DESC`
        ),
    ]);

    const allProducts = prodRes.results || [];
    const allCategories = catRes.results || [];
    const allOrders = ordRes.results || [];
    const allOrderItems = ordItemRes.results || [];
    const allCustomers = custRes.results || [];

    const nonCancelledOrders = allOrders.filter(
        (o) => (o.fulfillment_status || 'unfulfilled').toLowerCase() !== 'cancelled'
    );

    const totalSales = nonCancelledOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const netRevenue = nonCancelledOrders.reduce(
        (s, o) => s + Math.max(0, Number(o.subtotal || 0) - Number(o.discount || 0)),
        0
    );
    const gstCollected = nonCancelledOrders.reduce((s, o) => s + Number(o.gst_amount || 0), 0);
    const discountGiven = nonCancelledOrders.reduce((s, o) => s + Number(o.discount || 0), 0);

    const pendingPayOrders = allOrders.filter((o) =>
        ['pending', 'credit'].includes((o.payment_status || '').toLowerCase())
    );
    const pendingPayments = pendingPayOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const paidOrdersCount = allOrders.filter((o) => (o.payment_status || '').toLowerCase() === 'paid').length;

    const todayStr = formatDayKey(new Date());
    const todayOrders = allOrders.filter(
        (o) =>
            String(o.created_at || '').startsWith(todayStr) &&
            (o.fulfillment_status || '').toLowerCase() !== 'cancelled'
    );
    const todaySales = todayOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const newCustomersToday = allCustomers.filter((c) => String(c.created_at || '').startsWith(todayStr)).length;
    const avgOrderValue =
        nonCancelledOrders.length > 0 ? Math.round((totalSales / nonCancelledOrders.length) * 100) / 100 : 0;

    const totalStockQty = allProducts.reduce((s, p) => s + Number(p.stock_qty || 0), 0);
    const lowStockCount = allProducts.filter((p) => Number(p.stock_qty || 0) <= 10).length;
    const inStockCount = allProducts.filter((p) => String(p.status || '').toLowerCase() === 'in_stock').length;

    const fulfilMap = {
        unfulfilled: 0,
        pending: 0,
        confirmed: 0,
        processing: 0,
        packed: 0,
        dispatched: 0,
        shipped: 0,
        out_for_delivery: 0,
        delivered: 0,
        cancelled: 0,
        refunded: 0,
    };
    for (const o of allOrders) {
        const k = String(o.fulfillment_status || 'unfulfilled').toLowerCase();
        if (Object.prototype.hasOwnProperty.call(fulfilMap, k)) fulfilMap[k] += 1;
        if (k === 'shipped') fulfilMap.dispatched += 1;
        if (String(o.payment_status || '').toLowerCase() === 'refunded') {
            fulfilMap.refunded += 1;
        }
    }

    const salesSeries = {
        '1W': buildSalesSeries(allOrders, '1W'),
        '1M': buildSalesSeries(allOrders, '1M'),
        '1Y': buildSalesSeries(allOrders, '1Y'),
    };

    // 7-day B2B vs B2C revenue split + previous 7-day comparison
    const revLabels = [];
    const revKeys = [];
    const revPrevKeys = new Set();
    const now = new Date();
    const b2bMap = new Map();
    const b2cMap = new Map();
    for (let i = 13; i >= 7; i--) {
        const dPrev = new Date(now);
        dPrev.setUTCDate(dPrev.getUTCDate() - i);
        revPrevKeys.add(formatDayKey(dPrev));
    }
    for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setUTCDate(d.getUTCDate() - i);
        const k = formatDayKey(d);
        revKeys.push(k);
        revLabels.push(String(d.getUTCDate()).padStart(2, '0'));
        b2bMap.set(k, 0);
        b2cMap.set(k, 0);
    }
    let revPrevWeekTotal = 0;
    for (const o of nonCancelledOrders) {
        const k = String(o.created_at || '').slice(0, 10);
        const amt = Number(o.total_amount || 0);
        if (revPrevKeys.has(k)) {
            revPrevWeekTotal += amt;
        }
        if (!b2bMap.has(k)) continue;
        if (String(o.channel || '').toLowerCase() === 'wholesale') {
            b2bMap.set(k, b2bMap.get(k) + amt);
        } else {
            b2cMap.set(k, b2cMap.get(k) + amt);
        }
    }
    const revB2B = revKeys.map((k) => Math.round(b2bMap.get(k) * 100) / 100);
    const revB2C = revKeys.map((k) => Math.round(b2cMap.get(k) * 100) / 100);
    const revB2BTotal = revB2B.reduce((a, b) => a + b, 0);
    const revB2CTotal = revB2C.reduce((a, b) => a + b, 0);
    const revWeekTotal = Math.round((revB2BTotal + revB2CTotal) * 100) / 100;
    const revGrowth =
        revPrevWeekTotal > 0
            ? Math.round(((revWeekTotal - revPrevWeekTotal) / revPrevWeekTotal) * 1000) / 10
            : revWeekTotal > 0
              ? 100.0
              : 0.0;

    // Category breakdown
    const cancelledOrderIds = new Set(
        allOrders.filter((o) => (o.fulfillment_status || '').toLowerCase() === 'cancelled').map((o) => Number(o.id))
    );
    const catSalesMap = new Map();
    const fastMovingMap = new Map();
    for (const oi of allOrderItems) {
        if (cancelledOrderIds.has(Number(oi.order_id))) continue;
        const name = String(oi.category_name || 'Uncategorised').trim() || 'Uncategorised';
        const prev = catSalesMap.get(name) || { value: 0, units: 0 };
        prev.value += Number(oi.total_price || 0);
        prev.units += Number(oi.quantity || 0);
        catSalesMap.set(name, prev);

        const pKey =
            Number(oi.product_id || 0) > 0 ? `id:${Number(oi.product_id)}` : `t:${String(oi.product_title || 'Item')}`;
        const fmPrev = fastMovingMap.get(pKey) || {
            product_id: Number(oi.product_id || 0),
            title: String(oi.product_title || 'Ethnic Apparel').trim() || 'Ethnic Apparel',
            units: 0,
            revenue: 0,
        };
        fmPrev.units += Number(oi.quantity || 0);
        fmPrev.revenue += Number(oi.total_price || 0);
        fastMovingMap.set(pKey, fmPrev);
    }
    const fastMoving = Array.from(fastMovingMap.values())
        .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
        .slice(0, 4)
        .map((r) => ({
            product_id: r.product_id,
            title: r.title,
            units: r.units,
            revenue: Math.round(r.revenue * 100) / 100,
        }));
    let catMode = 'sales';
    let catItems = [];
    const catSalesTotal = Array.from(catSalesMap.values()).reduce((s, x) => s + x.value, 0);
    if (catSalesTotal > 0) {
        catItems = Array.from(catSalesMap.entries())
            .sort((a, b) => b[1].value - a[1].value)
            .slice(0, 6)
            .map(([name, st]) => ({
                name,
                value: Math.round(st.value * 100) / 100,
                units: st.units,
                pct: Math.round((st.value / catSalesTotal) * 1000) / 10,
            }));
    } else {
        catMode = 'catalogue';
        const catCounts = new Map();
        for (const p of allProducts) {
            const name = String(p.category_name || 'Uncategorised').trim() || 'Uncategorised';
            catCounts.set(name, (catCounts.get(name) || 0) + 1);
        }
        const tot = allProducts.length || 1;
        catItems = Array.from(catCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([name, units]) => ({
                name,
                value: 0,
                units,
                pct: Math.round((units / tot) * 1000) / 10,
            }));
    }

    const mappedOrders = allOrders.slice(0, 50).map((o) => {
        const itemsForOrd = allOrderItems.filter((oi) => Number(oi.order_id) === Number(o.id));
        const summaryLabel =
            itemsForOrd.length > 0
                ? `${itemsForOrd[0].product_title} (${itemsForOrd.reduce((s, i) => s + Number(i.quantity || 0), 0)} pcs)`
                : 'Order Items';
        return {
            id: String(o.order_number || `ORD-${o.id}`),
            db_id: Number(o.id),
            date: String(o.created_at || ''),
            customer: String(o.customer_name || 'Customer'),
            phone: String(o.customer_phone || ''),
            city: [o.city, o.state].filter(Boolean).join(', '),
            channel: String(o.channel || 'retail'),
            items: summaryLabel,
            first_item_title: itemsForOrd.length > 0 ? String(itemsForOrd[0].product_title || 'Order Items') : '',
            items_count: itemsForOrd.length,
            items_units: itemsForOrd.reduce((s, i) => s + Number(i.quantity || 0), 0),
            total: Number(o.total_amount || 0),
            payment: String(o.payment_method || 'UPI').toUpperCase(),
            payment_status: String(o.payment_status || 'pending'),
            status: String(o.fulfillment_status || 'unfulfilled'),
            tracking: String(o.tracking_number || '-'),
        };
    });

    const mappedProducts = allProducts.slice(0, 50).map((p) => ({
        id: Number(p.id),
        sku: String(p.sku || ''),
        hsn: String(p.hsn_code || '5007'),
        name: String(p.title || ''),
        category: String(p.category_name || 'Sarees'),
        retail_price: Number(p.retail_price || 0),
        wholesale_price: Number(p.wholesale_price || 0),
        reseller_price: Number(p.reseller_price || 0),
        moq: Number(p.moq_full_set || p.moq_half_set || 4),
        stock: Number(p.stock_qty || 0),
        image: String(p.primary_image || '/assets/images/product1.webp'),
        badge: String(p.badge || ''),
        fabric: String(p.fabric || ''),
        status: Number(p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock',
    }));

    const custOrderStats = new Map();
    for (const o of allOrders) {
        if ((o.fulfillment_status || '').toLowerCase() === 'cancelled') continue;
        const cid = Number(o.customer_id || 0);
        if (cid > 0) {
            const prev = custOrderStats.get(cid) || { count: 0, spend: 0, lastDate: '' };
            prev.count += 1;
            prev.spend += Number(o.total_amount || 0);
            if (!prev.lastDate) prev.lastDate = String(o.created_at || '');
            custOrderStats.set(cid, prev);
        }
    }

    const mappedPartners = allCustomers.slice(0, 50).map((c) => {
        const st = custOrderStats.get(Number(c.id)) || {
            count: Number(c.total_orders || 0),
            spend: Number(c.lifetime_spend || 0),
            lastDate: '',
        };
        return {
            id: `CUST-${c.id}`,
            db_id: Number(c.id),
            name: String(c.name || ''),
            phone: String(c.phone || ''),
            type: String(c.type || 'customer'),
            tier: String(c.tier || 'Standard'),
            gst: String(c.gstin || 'Unregistered'),
            orders_count: st.count,
            total_spend: `₹${Math.round(st.spend).toLocaleString('en-IN')}`,
            city: [c.city, c.state].filter(Boolean).join(', '),
            kyc: String(c.kyc_status || c.status || 'pending'),
        };
    });

    const customersRaw = allCustomers.map((c) => {
        const st = custOrderStats.get(Number(c.id)) || {
            count: Number(c.total_orders || 0),
            spend: Number(c.lifetime_spend || 0),
            lastDate: '',
        };
        return {
            id: Number(c.id),
            name: String(c.name || ''),
            business_name: String(c.business_name || ''),
            phone: String(c.phone || ''),
            email: String(c.email || ''),
            type: String(c.type || 'retail'),
            city: String(c.city || ''),
            state: String(c.state || ''),
            tier: String(c.tier || 'Standard'),
            gstin: String(c.gstin || ''),
            pan: String(c.pan || ''),
            credit_limit: Number(c.credit_limit || 0),
            outstanding_balance: Number(c.outstanding_balance || 0),
            orders_count: st.count,
            total_orders: st.count,
            lifetime_spend: Math.round(st.spend * 100) / 100,
            last_order_date: st.lastDate || null,
            status: String(c.status || 'active'),
            created_at: String(c.created_at || ''),
        };
    });

    const wholesaleCount = allCustomers.filter((c) => c.type === 'wholesale' || c.type === 'wholesaler').length;
    const resellerCount = allCustomers.filter((c) => c.type === 'reseller').length;
    const pendingTradeCount = allCustomers.filter((c) => c.status === 'pending').length;

    const featuredCount = allProducts.filter((p) => Number(p.is_featured || 0) === 1).length;
    const bestsellerCount = allProducts.filter((p) => Number(p.is_bestseller || 0) === 1).length;
    const newArrivalCount = allProducts.filter((p) => Number(p.is_new_arrival || 0) === 1).length;
    const margins = allProducts
        .map((p) => {
            const rt = Number(p.retail_price || 0);
            const ws = Number(p.wholesale_price || 0);
            return rt > 0 && ws > 0 && rt > ws ? ((rt - ws) / rt) * 100 : null;
        })
        .filter((v) => v !== null);
    const avgMarginPct =
        margins.length > 0 ? Math.round((margins.reduce((a, b) => a + b, 0) / margins.length) * 10) / 10 : 0;

    const shippingOrders = allOrders
        .filter(
            (o) =>
                Boolean(o.tracking_number || o.awb_number) ||
                ['packed', 'shipped', 'delivered', 'processing', 'dispatched'].includes(
                    String(o.fulfillment_status || o.order_state || '').toLowerCase()
                )
        )
        .slice(0, 20);

    const waLeads = allCustomers
        .filter((c) => Boolean(c.phone))
        .slice(0, 8)
        .map((c) => ({
            name: c.name || 'Lead',
            phone: c.phone || '',
            inquiry: `${(c.type || 'retail').charAt(0).toUpperCase() + (c.type || 'retail').slice(1)} account • ${Number(c.total_orders || 0)} order(s) • ₹${Number(c.lifetime_spend || 0).toLocaleString('en-IN')}`,
            time: c.created_at ? String(c.created_at).slice(0, 10) : 'Active',
            tag:
                String(c.status || '').toLowerCase() === 'pending'
                    ? 'Pending KYC'
                    : String(c.type || 'Lead').toUpperCase(),
        }));

    const payload = {
        hasOrders: nonCancelledOrders.length > 0,
        gauge: {
            value: totalStockQty,
            target: Math.max(500, totalStockQty),
        },
        sales: salesSeries,
        revenue: {
            labels: revLabels,
            b2b: revB2B,
            b2c: revB2C,
            b2bTotal: Math.round(revB2BTotal * 100) / 100,
            b2cTotal: Math.round(revB2CTotal * 100) / 100,
            total: revWeekTotal,
            prevTotal: Math.round(revPrevWeekTotal * 100) / 100,
            growth: revGrowth,
            range: `${revKeys[0]} – ${revKeys[revKeys.length - 1]}`,
        },
        fast_moving: fastMoving,
        categories: {
            mode: catMode,
            items: catItems,
        },
        orders: mappedOrders,
        products: mappedProducts,
        partners: mappedPartners,
        customers_raw: customersRaw,
        wa_leads: waLeads,
        reviews_list: reviewsList,
        review_counts: {
            total: Number(reviewTotals?.total || reviewsList.length || 0),
            pending: Number(reviewTotals?.pending || 0),
            approved: Number(reviewTotals?.approved || 0),
            rejected: Number(reviewTotals?.rejected || 0),
            avg: Math.round(Number(reviewTotals?.avg_rating || 0) * 10) / 10,
        },
        coupons_list: couponsList,
        users_list: usersList,
        payment_transactions: paymentsList,
        notifications_list: notifTemplatesList,
        brands_list: brandsList,
        hsn_breakdown: hsnRows,
        shipping_orders: shippingOrders,
        kpis: {
            total_sales: Math.round(totalSales * 100) / 100,
            net_revenue: Math.round(netRevenue * 100) / 100,
            gst_collected: Math.round(gstCollected * 100) / 100,
            discount_given: Math.round(discountGiven * 100) / 100,
            pending_payments: Math.round(pendingPayments * 100) / 100,
            pending_pay_count: pendingPayOrders.length,
            paid_orders_count: paidOrdersCount,
            today_sales: Math.round(todaySales * 100) / 100,
            live_orders_today: todayOrders.length,
            new_customers_today: newCustomersToday,
            avg_order_value: avgOrderValue,
            total_orders: allOrders.length,
            total_products: allProducts.length,
            total_categories: allCategories.length,
            total_customers: allCustomers.length,
            total_stock_qty: totalStockQty,
            low_stock_count: lowStockCount,
            in_stock_count: inStockCount,
            ready_stock_pct: allProducts.length > 0 ? Math.round((inStockCount / allProducts.length) * 1000) / 10 : 0,
            featured_count: featuredCount,
            bestseller_count: bestsellerCount,
            new_arrival_count: newArrivalCount,
            avg_margin_pct: avgMarginPct,
            wholesale_count: wholesaleCount,
            reseller_count: resellerCount,
            fulfillment: fulfilMap,
        },
        sidebar_counts: {
            products: allProducts.length,
            categories: allCategories.length,
            orders: allOrders.length,
            wholesale: wholesaleCount,
            resellers: resellerCount,
            customers: allCustomers.length,
            pending_trade: pendingTradeCount,
            reviews_pending: Number(revRes?.cnt || 0),
            notifications_failed: Number(notifFailedRes?.cnt || 0),
            orders_delivered: Number(fulfilMap.delivered || 0),
            returns: Number((await safeFirst("SELECT COUNT(*) AS cnt FROM returns WHERE LOWER(COALESCE(status, '')) NOT IN ('rejected','cancelled','closed')"))?.cnt || 0),
            refunds: Number((await safeFirst('SELECT COUNT(*) AS cnt FROM payment_refunds'))?.cnt || 0),
            media_files: Number(mediaCountRes?.cnt || 0),
            email_outbox: Number(outboxCountRes?.cnt || 0),
        },
        services: getStorageStatus(env),
        categories_list: allCategories.map((c) => ({
            id: Number(c.id),
            name: c.name,
            slug: c.slug,
            description: c.description || '',
            image: c.image || '/assets/images/product1.webp',
            products_count: Number(c.products_count || 0),
        })),
        subcategories_list: allCategories.flatMap((c) =>
            safeParseJsonArray(c.subcategories_json, []).map((s) => ({ category: c.name, name: s }))
        ),
    };
    _adminDashCache = payload;
    _adminDashCacheTs = Date.now();
    return payload;
}
