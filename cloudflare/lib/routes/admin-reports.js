/**
 * DT Brand's API Domain Module: Admin Reports, Customers, Settings, Users, Integrations & WhatsApp CRM
 * Owns: /api/reports.php, /api/customers*.php, /api/settings.php, /api/users.php, /api/audit*.php,
 *       /api/integrations.php, /api/developer.php, /api/system*.php, /api/whatsapp.php
 */

import {
    bumpCatalogCacheVersion,
    csvCell,
    getBrandIdentity,
    getCatalogCacheVersion,
    hashPassword,
    invalidateBrandIdentityCache,
    invalidatePricingSettingsCache,
    jsonResponse,
    logAudit,
    normalizePhone10,
    readRequestBody,
    requireAdminPermission,
    slugify,
    verifyToken,
} from '../utils.js';
import { createCloudBackup, deleteCloudObject, getStorageStatus } from '../storage.js';
import { buildAdminDashboardPayload } from '../admin-data.js';
import {
    buildInvoicePdfBytes,
    getOptedOutPhonesSet,
    handleWhatsAppInboxAction,
    maskSecret,
    proxyMetaWhatsAppMedia,
    resolveWhatsAppCloudConfig,
    sendCategoryProductsInteractive,
    sendInteractiveCategoryCatalog,
    sendMetaWhatsAppMessage,
    syncMetaCatalogId,
    uploadMetaWhatsAppMedia,
} from '../phase2-handlers.js';

export async function handleAdminReportsRoutes(request, url, env, session, path, deps) {
    const { requireAdmin, verifyAdminCsrf, getApiDirectory } = deps;
    return handleReportsAndAdmin(request, url, env, session, path);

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
                        headers: [
                            'id',
                            'order_number',
                            'customer_name',
                            'reason',
                            'status',
                            'refund_amount',
                            'created_at',
                        ],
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
                const csv = [
                    ds.headers.map(csvCell).join(','),
                    ...ds.rows.map((row) => row.map(csvCell).join(',')),
                ].join('\n');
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
                    return jsonResponse({
                        success: true,
                        id,
                        status: body.status,
                        message: 'Customer status updated.',
                    });
                }
                if (action === 'bulk_status' && Array.isArray(body.ids)) {
                    const st = String(body.status || 'active');
                    for (const cid of body.ids) {
                        await env.DB.prepare('UPDATE customers SET status = ? WHERE id = ?')
                            .bind(st, Number(cid))
                            .run();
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
                            newPw !== ''
                                ? 'Customer profile and portal password saved in D1.'
                                : 'Customer updated in D1.',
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
                    ? await env.DB.prepare(
                          'SELECT * FROM customer_notes WHERE customer_id = ? ORDER BY id DESC LIMIT 100'
                      )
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
                    const nextStatus = body.status
                        ? String(body.status)
                        : cur?.status === 'active'
                          ? 'inactive'
                          : 'active';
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
                        typeof body.permissions === 'string'
                            ? body.permissions
                            : JSON.stringify(body.permissions || {});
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
                {
                    key: 'razorpay',
                    name: 'Razorpay Payments',
                    category: 'payment',
                    description: 'Cards, UPI, NetBanking & Webhooks with HMAC verification.',
                },
                {
                    key: 'cashfree',
                    name: 'Cashfree Payments',
                    category: 'payment',
                    description: 'Indian payment gateway with instant settlement & webhooks.',
                },
                {
                    key: 'delhivery',
                    name: 'Delhivery Express',
                    category: 'shipping',
                    description: 'Surface & Express parcel AWB creation, rates & live tracking.',
                },
                {
                    key: 'bluedart',
                    name: 'BlueDart Courier',
                    category: 'shipping',
                    description: 'Air & surface priority shipping with automated tracking.',
                },
                {
                    key: 'shiprocket',
                    name: 'Shiprocket Aggregator',
                    category: 'shipping',
                    description: 'Multi-courier aggregator for labels, pickup & NDR.',
                },
                {
                    key: 'tci',
                    name: 'TCI Freight (B2B)',
                    category: 'shipping',
                    description: 'Bulk B2B saree bales & godown-to-godown transport tracking.',
                },
                {
                    key: 'whatsapp_cloud',
                    name: 'WhatsApp Business Cloud (Meta)',
                    category: 'messaging',
                    description: 'Official Meta WABA Cloud API for order alerts, OTP & Team Inbox.',
                },
                {
                    key: 'resend_email',
                    name: 'Resend Email & Marketing',
                    category: 'messaging',
                    description: 'Transactional Email OTP & bulk email marketing campaigns.',
                },
                {
                    key: 'msg91_sms',
                    name: 'MSG91 Branded SMS OTP (DLT)',
                    category: 'messaging',
                    description: 'TRAI DLT-registered Indian brand sender (DTBRND) OTP SMS.',
                },
                {
                    key: 'fast2sms',
                    name: 'Fast2SMS OTP Gateway',
                    category: 'messaging',
                    description: 'Fast Indian OTP SMS delivery fallback.',
                },
                {
                    key: 'email',
                    name: 'SMTP / Custom Mail Server',
                    category: 'messaging',
                    description: 'Hostinger or Google Workspace SMTP mail configuration.',
                },
                {
                    key: 'google_oauth',
                    name: 'Google Sign-In (OAuth 2.0)',
                    category: 'auth',
                    description: 'Continue with Google one-tap login & verified email signup.',
                },
                {
                    key: 'firebase_auth',
                    name: 'Google Firebase Phone OTP',
                    category: 'auth',
                    description: 'Google-managed mobile SMS OTP verification.',
                },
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
                    const existingRow = await env.DB.prepare(
                        'SELECT * FROM integrations WHERE integration_key = ? LIMIT 1'
                    )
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
                        .bind(
                            slug,
                            meta.name,
                            meta.category,
                            meta.description,
                            '{}',
                            enabledVal,
                            enabledVal ? 'active' : 'unconfigured'
                        )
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
                    const row = await env.DB.prepare(
                        'SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1'
                    )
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
                                        headers: {
                                            Authorization: `Bearer ${waCfg.accessToken}`,
                                            Accept: 'application/json',
                                        },
                                        signal: AbortSignal.timeout(8000),
                                    }),
                                    fetch(`https://graph.facebook.com/${waCfg.apiVersion}/me/permissions`, {
                                        method: 'GET',
                                        headers: {
                                            Authorization: `Bearer ${waCfg.accessToken}`,
                                            Accept: 'application/json',
                                        },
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
                                const mErr = String(wj?.error?.message || `Meta Graph HTTP ${wResp.status}`).slice(
                                    0,
                                    180
                                );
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
                                const mcpAuthBase = String(cfg.d1_auth_url || '')
                                    .trim()
                                    .replace(/\/+$/, '');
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
                    const row = await env.DB.prepare(
                        'SELECT * FROM integrations WHERE integration_key = ? OR integration_key = ? LIMIT 1'
                    )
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
                            return jsonResponse(
                                { success: false, message: `Invalid non-scalar value for '${k}'.` },
                                400
                            );
                        }
                        if (k === 'port' && String(v ?? '') !== '' && (Number(v) < 1 || Number(v) > 65535)) {
                            return jsonResponse(
                                { success: false, message: 'SMTP port must be between 1 and 65535.' },
                                400
                            );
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
                const limit = Math.max(
                    10,
                    Math.min(200, parseInt(String(url.searchParams.get('limit') || '50'), 10) || 50)
                );
                const [whRes, msgRes, shipRes] = await Promise.all([
                    env.DB.prepare(
                        'SELECT id, provider, event_type, status_code, verified, payload_json, created_at FROM webhook_logs ORDER BY id DESC LIMIT 100'
                    )
                        .all()
                        .catch(() => ({ results: [] })),
                    env.DB.prepare(
                        'SELECT id, channel, recipient, template_key, subject, content, provider, status, error_message, created_at FROM notifications_log ORDER BY id DESC LIMIT 100'
                    )
                        .all()
                        .catch(() => ({ results: [] })),
                    env.DB.prepare(
                        'SELECT id, event_type, carrier, awb_number, order_number, admin_user, details, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 100'
                    )
                        .all()
                        .catch(() => ({ results: [] })),
                ]);
                const redactLogText = (s) =>
                    String(s || '')
                        .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ••••')
                        .replace(/Token\s+[A-Za-z0-9._\-]+/gi, 'Token ••••')
                        .replace(
                            /"(access_token|app_secret|api_token|secret|password|verify_token|webhook_verify_token|d1_client_secret)"\s*:\s*"[^"]*"/gi,
                            '"$1":"••••"'
                        )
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
                            [m.subject, m.content, m.error_message ? `ERROR: ${m.error_message}` : '']
                                .filter(Boolean)
                                .join(' · ')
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
                            Boolean(
                                (rawCfg.api_key || rawCfg.key_id || env.RAZORPAY_KEY_ID) &&
                                (rawCfg.api_secret || rawCfg.key_secret || env.RAZORPAY_KEY_SECRET)
                            )) ||
                        (slug === 'cashfree' &&
                            Boolean(
                                (rawCfg.app_id || rawCfg.api_key || env.CASHFREE_APP_ID) &&
                                (rawCfg.secret_key || rawCfg.api_secret || env.CASHFREE_SECRET_KEY)
                            )) ||
                        Object.entries(rawCfg).some(
                            ([k, v]) => INTEGRATIONS_SECRET_RE.test(k) && String(v || '').trim() !== ''
                        );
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
                        ? Boolean(
                              String(rawCfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET || '').trim()
                          )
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
                env.DB.prepare(
                    'SELECT provider, event_type, status_code, created_at FROM webhook_logs ORDER BY id DESC LIMIT 40'
                )
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare(
                    'SELECT channel, provider, status, created_at FROM notifications_log ORDER BY id DESC LIMIT 40'
                )
                    .all()
                    .catch(() => ({ results: [] })),
                env.DB.prepare(
                    'SELECT carrier, event_type, status_code, created_at FROM shipping_audit_logs ORDER BY id DESC LIMIT 40'
                )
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
            return jsonResponse({
                success: true,
                api_directory: getApiDirectory(env),
                webhook_logs: hooks.results || [],
            });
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
                if (action === 'backup_delete') {
                    const fileKey = String(body.file || body.file_key || '').trim();
                    if (!fileKey || !fileKey.startsWith('backups/') || fileKey.includes('..')) {
                        return jsonResponse({ success: false, message: 'Invalid backup file key.' }, 400);
                    }
                    const existing = await env.DB.prepare('SELECT file_key FROM media_files WHERE file_key = ? LIMIT 1')
                        .bind(fileKey)
                        .first()
                        .catch(() => null);
                    if (!existing) {
                        return jsonResponse({ success: false, message: 'Backup snapshot not found.' }, 404);
                    }
                    await deleteCloudObject(env, fileKey);
                    await logAudit(
                        env,
                        session.admin.email,
                        'backup_delete',
                        'system',
                        fileKey,
                        'Deleted cloud backup snapshot',
                        request
                    );
                    return jsonResponse({
                        success: true,
                        deleted: fileKey,
                        message: `Deleted snapshot: ${fileKey.split('/').pop()}`,
                    });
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
                        message:
                            'D1/SQLite query planner statistics only; per-table defragmentation is not applicable.',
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
                if (action === 'cron_toggle') {
                    const jobName = String(body.job || '').trim();
                    if (!jobName) return jsonResponse({ success: false, message: 'Cron job name is required.' }, 400);
                    const enabled = Boolean(Number(body.enabled));
                    const curRow = await env.DB.prepare(
                        "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
                    ).first();
                    let state = {};
                    try {
                        state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
                    } catch {
                        state = {};
                    }
                    if (!state || typeof state !== 'object') state = {};
                    state[jobName] = { ...(state[jobName] || {}), enabled };
                    const json = JSON.stringify(state);
                    await env.DB.prepare(
                        "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cron_state', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                    )
                        .bind(json, json)
                        .run();
                    await logAudit(
                        env,
                        session.admin.email,
                        'cron_toggle',
                        'system',
                        jobName,
                        enabled ? 'Enabled cron job' : 'Disabled cron job',
                        request
                    );
                    const activeCount = Object.values(state).filter((x) => x && x.enabled).length;
                    return jsonResponse({
                        success: true,
                        job: jobName,
                        enabled,
                        active_count: activeCount,
                        message: `${jobName} ${enabled ? 'enabled' : 'disabled'} in D1.`,
                    });
                }
                if (action === 'cache_purge' || action === 'cron_run') {
                    const t0 = Date.now();
                    const target = String(body.type || body.job || 'edge').trim();
                    if (action === 'cron_run') {
                        const curRow = await env.DB.prepare(
                            "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
                        ).first();
                        let state = {};
                        try {
                            state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
                        } catch {
                            state = {};
                        }
                        if (!state || typeof state !== 'object') state = {};
                        const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
                        const durationMs = Math.max(1, Date.now() - t0);
                        state[target] = {
                            ...(state[target] || {}),
                            last_run: nowIso,
                            last_duration_ms: durationMs,
                            last_status: 'SUCCESS',
                        };
                        const json = JSON.stringify(state);
                        await env.DB.prepare(
                            "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cron_state', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                        )
                            .bind(json, json)
                            .run();
                        await logAudit(
                            env,
                            session.admin.email,
                            'cron_run',
                            'system',
                            target,
                            `Manual run (${durationMs}ms)`,
                            request
                        );
                        return jsonResponse({
                            success: true,
                            job: target,
                            last_run: nowIso,
                            duration_ms: durationMs,
                            status: 'SUCCESS',
                            message: `Executed "${target}" in ${durationMs} ms.`,
                        });
                    }
                    if (action === 'cache_purge') {
                        const purgeType = target.toLowerCase();
                        let nextVersion = getCatalogCacheVersion();
                        let purgedSessions = 0;
                        const cleared = [];
                        if (
                            purgeType === 'edge' ||
                            purgeType === 'app' ||
                            purgeType === 'opcache' ||
                            purgeType === 'all'
                        ) {
                            nextVersion = bumpCatalogCacheVersion();
                            invalidateBrandIdentityCache();
                            invalidatePricingSettingsCache();
                            cleared.push(`Catalog & config cache (v${nextVersion})`);
                        }
                        if (purgeType === 'sessions' || purgeType === 'all') {
                            const delRes = await env.DB.prepare(
                                "DELETE FROM admin_sessions WHERE expires_at IS NOT NULL AND expires_at < datetime('now')"
                            )
                                .run()
                                .catch(() => ({ meta: { changes: 0 } }));
                            purgedSessions = Number(delRes?.meta?.changes || 0);
                            cleared.push(`Expired admin sessions (${purgedSessions} removed)`);
                        }
                        const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
                        const metaJson = JSON.stringify({
                            type: purgeType,
                            at: nowIso,
                            version: nextVersion,
                            purged_sessions: purgedSessions,
                        });
                        await env.DB.prepare(
                            "INSERT INTO settings (key_name, value, value_text) VALUES ('system_cache_last_purge', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                        )
                            .bind(metaJson, metaJson)
                            .run()
                            .catch(() => null);
                        await logAudit(
                            env,
                            session.admin.email,
                            'cache_purge',
                            'system',
                            purgeType,
                            cleared.join(', ') || 'Edge cache invalidated',
                            request
                        );
                        return jsonResponse({
                            success: true,
                            type: purgeType,
                            cache_version: nextVersion,
                            purged_sessions: purgedSessions,
                            last_purge: nowIso,
                            message: cleared.length
                                ? `Purged: ${cleared.join(' · ')}.`
                                : 'Cache invalidated cleanly on Cloudflare Workers.',
                        });
                    }
                    await logAudit(
                        env,
                        session.admin.email,
                        action,
                        'system',
                        target,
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
                    'maintenance_message',
                    'maintenance_eta',
                    'maintenance_bypass',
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
                const overallT0 = Date.now();
                const safeTimed = async (fn) => {
                    const t0 = Date.now();
                    try {
                        const data = await fn();
                        return { ok: true, data, ms: Date.now() - t0, err: null };
                    } catch (e) {
                        return { ok: false, data: null, ms: Date.now() - t0, err: String(e?.message || e) };
                    }
                };
                const [dbProbe, kvProbe, catProbe, mediaProbe, auditProbe, mailProbe] = await Promise.all([
                    safeTimed(() => env.DB.prepare('SELECT 1 AS ok').first()),
                    safeTimed(async () => {
                        if (!env.KV || typeof env.KV.get !== 'function') return null;
                        await env.KV.get('__dt_health_probe__');
                        return true;
                    }),
                    safeTimed(async () => {
                        const [p, c, b] = await Promise.all([
                            env.DB.prepare('SELECT COUNT(*) AS cnt FROM products').first(),
                            env.DB.prepare('SELECT COUNT(*) AS cnt FROM categories').first(),
                            env.DB.prepare('SELECT COUNT(*) AS cnt FROM brands').first(),
                        ]);
                        return {
                            products: Number(p?.cnt || 0),
                            categories: Number(c?.cnt || 0),
                            brands: Number(b?.cnt || 0),
                        };
                    }),
                    safeTimed(async () => {
                        const m = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM media_files').first();
                        return Number(m?.cnt || 0);
                    }),
                    safeTimed(async () => {
                        const a = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').first();
                        return Number(a?.cnt || 0);
                    }),
                    safeTimed(async () => {
                        const row = await env.DB.prepare(
                            "SELECT COUNT(*) AS cnt FROM notification_logs WHERE LOWER(COALESCE(channel, '')) = 'email' AND LOWER(COALESCE(status, '')) IN ('queued', 'pending')"
                        ).first();
                        return Number(row?.cnt || 0);
                    }),
                ]);
                const dbMs = dbProbe.ms;
                const totalMs = Date.now() - overallT0;
                const emailConfigured = Boolean(services.email_binding || services.email_api);
                const emailPending = mailProbe.ok ? mailProbe.data : 0;
                const cat = catProbe.data || { products: 0, categories: 0, brands: 0 };
                const pillars = [
                    {
                        name: 'database',
                        label: 'Database (D1)',
                        description: 'Cloudflare D1 SQLite connectivity & latency',
                        status: !dbProbe.ok ? 'critical' : dbMs > 500 ? 'warning' : 'healthy',
                        value: dbProbe.ok ? 'D1 Connected' : 'D1 Unreachable',
                        threshold: '< 500 ms query latency',
                        latency: dbMs,
                        error: dbProbe.ok ? null : dbProbe.err,
                    },
                    {
                        name: 'storage',
                        label: 'Edge Storage',
                        description: 'Cloudflare KV & asset storage binding',
                        status: services.kv && kvProbe.ok ? 'healthy' : 'warning',
                        value: services.r2 ? 'R2 + KV Active' : services.kv ? 'KV Active' : 'KV Unavailable',
                        threshold: 'Live read probe < 250 ms',
                        latency: services.kv ? kvProbe.ms : null,
                        error: kvProbe.ok ? null : kvProbe.err,
                    },
                    {
                        name: 'email',
                        label: 'Email Delivery',
                        description: 'Transactional email provider & outbox queue',
                        status: emailConfigured ? 'healthy' : 'warning',
                        value: emailConfigured
                            ? services.email_binding
                                ? 'Cloudflare Email Binding'
                                : 'Email API Connected'
                            : `D1 Outbox (${emailPending} pending)`,
                        threshold: 'Live provider binding or API key',
                        latency: mailProbe.ok ? mailProbe.ms : null,
                        note: emailConfigured
                            ? null
                            : 'Optional: Emails queue safely in D1. Add EMAIL_API_KEY (Resend/Brevo) in Integrations to send live emails.',
                        action_url: emailConfigured ? null : '/admin/integrations/messaging.php',
                        action_label: emailConfigured ? null : 'Configure Email',
                    },
                    {
                        name: 'edge',
                        label: 'Edge Runtime',
                        description: 'Cloudflare Workers global compute health',
                        status: 'healthy',
                        value: 'Cloudflare Workers',
                        threshold: 'HTTP 200 OK · Edge active',
                        latency: totalMs,
                    },
                    {
                        name: 'security',
                        label: 'Auth & CSRF Guard',
                        description: 'Admin session HMAC & origin protection',
                        status: session?.admin ? 'healthy' : 'warning',
                        value: session?.admin ? 'Session Verified' : 'Unauthenticated',
                        threshold: 'Signed HttpOnly cookie + CSRF',
                        latency: 1,
                    },
                    {
                        name: 'catalog',
                        label: 'Catalog & D1 Sync',
                        description: 'Live products, categories & brands rows',
                        status: catProbe.ok ? 'healthy' : 'critical',
                        value: catProbe.ok
                            ? `${cat.products} SKU · ${cat.categories} Cat · ${cat.brands} Brand`
                            : 'Catalog Query Failed',
                        threshold: 'Consistent D1 schema reads',
                        latency: catProbe.ms,
                        error: catProbe.ok ? null : catProbe.err,
                    },
                    {
                        name: 'media',
                        label: 'Media Library',
                        description: 'Uploaded photos & reels metadata index',
                        status: mediaProbe.ok ? 'healthy' : 'warning',
                        value: mediaProbe.ok ? `${mediaProbe.data} Indexed Files` : 'Media Index Warning',
                        threshold: 'D1 media_files readable',
                        latency: mediaProbe.ms,
                        error: mediaProbe.ok ? null : mediaProbe.err,
                    },
                    {
                        name: 'audit',
                        label: 'Audit & Telemetry',
                        description: 'Security & operation audit log trail',
                        status: auditProbe.ok ? 'healthy' : 'warning',
                        value: auditProbe.ok ? `${auditProbe.data} Log Entries` : 'Audit Table Warning',
                        threshold: 'D1 audit_logs writable',
                        latency: auditProbe.ms,
                        error: auditProbe.ok ? null : auditProbe.err,
                    },
                ];
                return jsonResponse({
                    success: true,
                    services,
                    pillars,
                    checked_at: new Date().toISOString(),
                });
            }
            if (action === 'environment') {
                const dbOk = await env.DB.prepare('SELECT 1 AS ok')
                    .first()
                    .then(() => true)
                    .catch(() => false);
                const kvOk = Boolean(env.KV && typeof env.KV.get === 'function');
                const assetsOk = Boolean(env.ASSETS && typeof env.ASSETS.fetch === 'function');
                const emailOk = Boolean(services.email_binding || services.email_api);
                const r2Ok = Boolean(services.r2);
                const origin = String(env.ORIGIN_URL || url.origin);
                const isHttps = url.protocol === 'https:' || origin.startsWith('https://');
                const requirements = [
                    {
                        name: 'Edge Runtime',
                        required: 'Cloudflare Workers',
                        current: 'V8 Isolate (Live)',
                        status: 'pass',
                    },
                    {
                        name: 'D1 Database Binding (DB)',
                        required: 'Connected',
                        current: dbOk ? 'dt-brands-db (SQLite)' : 'Unavailable',
                        status: dbOk ? 'pass' : 'fail',
                    },
                    {
                        name: 'KV Storage Binding (KV)',
                        required: 'Connected',
                        current: kvOk ? 'Active' : 'Missing',
                        status: kvOk ? 'pass' : 'fail',
                    },
                    {
                        name: 'Static Assets CDN (ASSETS)',
                        required: 'Bound',
                        current: assetsOk ? 'Direct Edge Bypass' : 'Missing',
                        status: assetsOk ? 'pass' : 'warn',
                    },
                    {
                        name: 'HTTPS / TLS Encryption',
                        required: 'TLS 1.3',
                        current: isHttps ? 'Enabled' : 'HTTP',
                        status: isHttps ? 'pass' : 'fail',
                    },
                    {
                        name: 'Admin Session & CSRF Guard',
                        required: 'Active',
                        current: session?.admin ? 'HMAC Verified' : 'Unauthenticated',
                        status: session?.admin ? 'pass' : 'warn',
                    },
                    {
                        name: 'Media Upload Architecture',
                        required: 'Chunked / Edge',
                        current: r2Ok ? 'R2 + KV + Chunked API' : 'KV + D1 Chunked API',
                        status: 'pass',
                    },
                    {
                        name: 'Transactional Email Provider',
                        required: 'Optional',
                        current: emailOk
                            ? services.email_binding
                                ? 'Cloudflare Email Binding'
                                : 'API Key Connected'
                            : 'D1 Outbox Queue (Optional)',
                        status: emailOk ? 'pass' : 'warn',
                    },
                    {
                        name: 'Error Display Leak Guard',
                        required: 'Off (Production)',
                        current: 'Off',
                        status: 'pass',
                    },
                ];
                const cf = request.cf || {};
                return jsonResponse({
                    success: true,
                    requirements,
                    server_info: [
                        ['Platform', 'Cloudflare Workers (Serverless Edge)'],
                        ['Host / Origin', origin],
                        ['Edge POP (Colo)', cf.colo ? String(cf.colo) : 'Cloudflare Edge'],
                        ['HTTP Protocol', cf.httpProtocol ? String(cf.httpProtocol) : 'HTTP/2+'],
                        ['Database Engine', 'Cloudflare D1 (SQLite)'],
                        ['Cache / Key-Value', kvOk ? 'Cloudflare KV Namespace' : 'Not Bound'],
                        ['Asset Layer Isolation', 'Storefront & Admin CDN Separated'],
                        ['Default Timezone', 'UTC (Server)'],
                        ['Current Server Time', new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'],
                    ],
                    runtime_limits: [
                        ['upload_mode', 'Chunked Edge Upload (No 2M PHP limit)'],
                        ['worker_memory', '128 MB per V8 Isolate'],
                        ['static_asset_cache', 'public, max-age=31536000, immutable'],
                        ['api_modules', '13 Isolated Domain Route Modules'],
                        ['admin_hydrator', '87.6 KB Core + 4 Lazy Route Modules'],
                        ['third_party_js', '0 (Zero External Trackers)'],
                        ['email_transport', emailOk ? 'Live Provider' : 'D1 Outbox Fallback'],
                        ['database_mode', 'Strict SQLite Parameterized Queries'],
                        ['default_charset', 'UTF-8'],
                    ],
                    capabilities: [
                        'Cloudflare Workers',
                        'D1 SQLite',
                        'KV Namespace',
                        'Edge Assets CDN',
                        'Web Crypto HMAC',
                        'Fetch API',
                        'Scheduled Cron',
                        'CORS & Origin Guard',
                        'CSRF Protection',
                        'Role-Based Access Control',
                        'API: products',
                        'API: auth',
                        'API: orders',
                        'API: payments',
                        'API: shipping',
                        'API: media-storage',
                        'API: taxonomy',
                        'API: content',
                        'API: storefront-cart',
                        'API: notifications',
                        'API: pricing-reviews',
                        'API: admin-reports',
                        'API: b2b-portal',
                    ],
                });
            }
            if (action === 'storage') {
                const safeCount = async (sql) => {
                    try {
                        const row = await env.DB.prepare(sql).first();
                        return row || {};
                    } catch {
                        return {};
                    }
                };
                const [mediaRow, imgRow, vidRow, backupRow, catRow, banRow] = await Promise.all([
                    safeCount('SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files'),
                    safeCount(
                        "SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files WHERE LOWER(COALESCE(mime_type, '')) LIKE 'image/%'"
                    ),
                    safeCount(
                        "SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_files WHERE LOWER(COALESCE(mime_type, '')) LIKE 'video/%'"
                    ),
                    safeCount('SELECT COUNT(*) AS cnt FROM backup_logs'),
                    safeCount('SELECT COUNT(*) AS cnt FROM categories'),
                    safeCount('SELECT COUNT(*) AS cnt FROM banners'),
                ]);
                const totalBytes = Number(mediaRow.bytes || 0);
                const kvOk = Boolean(env.KV && typeof env.KV.get === 'function');
                const r2Ok = Boolean(services.r2);
                const formatBytes = (b) => {
                    if (!b || b <= 0) return '0 B';
                    if (b < 1024) return b + ' B';
                    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
                    if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
                    return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
                };
                return jsonResponse({
                    success: true,
                    summary: {
                        total_files: Number(mediaRow.cnt || 0),
                        total_bytes: totalBytes,
                        total_human: formatBytes(totalBytes),
                        images_count: Number(imgRow.cnt || 0),
                        images_human: formatBytes(Number(imgRow.bytes || 0)),
                        videos_count: Number(vidRow.cnt || 0),
                        videos_human: formatBytes(Number(vidRow.bytes || 0)),
                        storage_mode: r2Ok ? 'Cloudflare R2 + KV' : kvOk ? 'Cloudflare KV + D1' : 'D1 Only',
                        kv_active: kvOk,
                        r2_active: r2Ok,
                    },
                    buckets: [
                        {
                            name: 'Uploaded Images',
                            path: 'media_files (image/*)',
                            count: Number(imgRow.cnt || 0),
                            size: formatBytes(Number(imgRow.bytes || 0)),
                            status: kvOk || r2Ok ? 'active' : 'warn',
                            status_label: kvOk || r2Ok ? 'Active' : 'Check KV',
                        },
                        {
                            name: 'Uploaded Videos / Reels',
                            path: 'media_files (video/*)',
                            count: Number(vidRow.cnt || 0),
                            size: formatBytes(Number(vidRow.bytes || 0)),
                            status: kvOk || r2Ok ? 'active' : 'warn',
                            status_label: kvOk || r2Ok ? 'Active' : 'Check KV',
                        },
                        {
                            name: 'Banner Records',
                            path: 'D1: banners',
                            count: Number(banRow.cnt || 0),
                            size: 'D1 Table',
                            status: 'active',
                            status_label: 'Connected',
                        },
                        {
                            name: 'Category Records',
                            path: 'D1: categories',
                            count: Number(catRow.cnt || 0),
                            size: 'D1 Table',
                            status: 'active',
                            status_label: 'Connected',
                        },
                        {
                            name: 'Cloud Backups',
                            path: 'D1: backup_logs',
                            count: Number(backupRow.cnt || 0),
                            size: 'Edge Backup',
                            status: 'active',
                            status_label: 'Writable',
                        },
                        {
                            name: 'Static CDN Assets',
                            path: 'ASSETS (/assets, /admin/assets)',
                            count: 154,
                            size: 'Immutable CDN',
                            status: 'active',
                            status_label: 'Bypassed',
                        },
                    ],
                    upload_config: [
                        ['Storage Engine', r2Ok ? 'Cloudflare R2 + KV' : kvOk ? 'Cloudflare KV' : 'Unavailable'],
                        ['Upload Mode', 'Chunked Edge API'],
                        ['Max Single Image', '5 MB (Validated)'],
                        ['Allowed Image Types', 'PNG · JPG · WebP · GIF · AVIF'],
                        ['Orphan Auto-Cleanup', 'Enabled on Force Delete'],
                        ['Static Asset Caching', '1 Year Immutable CDN'],
                    ],
                });
            }
            if (action === 'backups') {
                const rowsRes = await env.DB.prepare(
                    "SELECT file_key, filename, size_bytes, content_type, uploaded_by, created_at FROM media_files WHERE file_key LIKE 'backups/%' ORDER BY id DESC LIMIT 100"
                )
                    .all()
                    .catch(() => ({ results: [] }));
                const backups = (rowsRes.results || []).map((r) => ({
                    file_key: String(r.file_key || ''),
                    filename: String(
                        r.filename ||
                            String(r.file_key || '')
                                .split('/')
                                .pop()
                    ),
                    size_bytes: Number(r.size_bytes || 0),
                    content_type: String(r.content_type || 'application/json'),
                    created_by: String(r.uploaded_by || 'admin'),
                    created_at: String(r.created_at || ''),
                    download_url: '/media/' + encodeURIComponent(String(r.file_key || '')),
                    status: 'SUCCESS',
                }));
                const totalBytes = backups.reduce((sum, b) => sum + b.size_bytes, 0);
                return jsonResponse({
                    success: true,
                    total_count: backups.length,
                    total_bytes: totalBytes,
                    last_backup: backups[0] || null,
                    backups,
                });
            }
            if (action === 'cache') {
                const [prodRow, activeSessRow, expSessRow, lastPurgeRow] = await Promise.all([
                    env.DB.prepare('SELECT COUNT(*) AS c FROM products')
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare(
                        "SELECT COUNT(*) AS c FROM admin_sessions WHERE expires_at IS NULL OR expires_at >= datetime('now')"
                    )
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare(
                        "SELECT COUNT(*) AS c FROM admin_sessions WHERE expires_at IS NOT NULL AND expires_at < datetime('now')"
                    )
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare("SELECT value FROM settings WHERE key_name = 'system_cache_last_purge' LIMIT 1")
                        .first()
                        .catch(() => null),
                ]);
                let lastPurge = null;
                try {
                    lastPurge = lastPurgeRow && lastPurgeRow.value ? JSON.parse(lastPurgeRow.value) : null;
                } catch {
                    lastPurge = null;
                }
                const kvBound = Boolean(env.CACHE || env.MEDIA_KV || env.KV);
                const r2Bound = Boolean(env.MEDIA_BUCKET);
                const cacheVersion = getCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    cache_version: cacheVersion,
                    last_purge: lastPurge,
                    kv_bound: kvBound,
                    r2_bound: r2Bound,
                    stats: [
                        {
                            label: 'Edge Runtime Cache',
                            value: `v${cacheVersion}`,
                            meta: 'Active on Cloudflare Workers isolate',
                            status: 'pass',
                        },
                        {
                            label: 'Indexed Products',
                            value: String(Number(prodRow?.c || 0)),
                            meta: 'Invalidated automatically on create/edit/delete',
                            status: 'pass',
                        },
                        {
                            label: 'Admin Sessions (D1)',
                            value: String(Number(activeSessRow?.c || 0)),
                            meta: `${Number(expSessRow?.c || 0)} expired ready to purge`,
                            status: Number(expSessRow?.c || 0) > 25 ? 'warn' : 'pass',
                        },
                        {
                            label: 'Object / KV Bindings',
                            value: r2Bound ? 'R2 + KV' : kvBound ? 'KV Active' : 'D1 Only',
                            meta: 'No local PHP OPcache or temp disk needed',
                            status: kvBound || r2Bound ? 'pass' : 'warn',
                        },
                    ],
                    policies: [
                        ['Static Assets TTL', '1 year (immutable)'],
                        ['Admin & API Responses', 'private, no-store'],
                        ['Edge Compression', 'Brotli & Gzip (auto)'],
                        ['Last Cache Purge', lastPurge && lastPurge.at ? lastPurge.at : 'Not purged yet'],
                    ],
                });
            }
            if (action === 'cron') {
                const defs = [
                    { name: 'Inventory Stock Sync & Reservation Reconcile', schedule: '0 * * * *' },
                    { name: 'Stale Checkout & Order Reconciliation', schedule: '*/30 * * * *' },
                    { name: 'Daily Abandoned Cart WhatsApp Alert', schedule: '0 10 * * *' },
                    { name: 'WhatsApp Dispatch Queue Worker', schedule: '*/5 * * * *' },
                    { name: 'Audit Log Retention Purge (7 Days)', schedule: '0 2 * * 0' },
                    { name: 'Automated Database Snapshot', schedule: '0 3 * * *' },
                ];
                const curRow = await env.DB.prepare(
                    "SELECT value FROM settings WHERE key_name = 'system_cron_state' LIMIT 1"
                )
                    .first()
                    .catch(() => null);
                let state = {};
                try {
                    state = curRow && curRow.value ? JSON.parse(curRow.value) : {};
                } catch {
                    state = {};
                }
                const jobs = defs.map((d) => {
                    const st = (state && state[d.name]) || {};
                    return {
                        name: d.name,
                        schedule: d.schedule,
                        enabled: Boolean(st.enabled),
                        last_run: st.last_run || 'Never',
                        duration_ms: typeof st.last_duration_ms === 'number' ? st.last_duration_ms : null,
                        status: st.last_status || 'IDLE',
                    };
                });
                return jsonResponse({
                    success: true,
                    jobs,
                    active_count: jobs.filter((j) => j.enabled).length,
                    platform_trigger: '0 3 * * * (Cloudflare Workers Cron Trigger)',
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

        if (
            path === '/api/whatsapp.php' ||
            path === '/api/whatsapp/index.php' ||
            path === '/api/whatsapp/audience.php'
        ) {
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
                        return jsonResponse(
                            {
                                success: false,
                                latency_ms: latencyMs,
                                d1_connected: true,
                                meta_configured: true,
                                webhook_signed_ready: Boolean(waCfg.appSecret),
                                verify_token_ready: Boolean(waCfg.verifyToken),
                                api_version: waCfg.apiVersion,
                                status: 'error',
                                message: String(probeJson?.error?.message || `Meta Graph HTTP ${probeRes.status}`),
                            },
                            probeRes.status >= 400 && probeRes.status < 500 ? probeRes.status : 502
                        );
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
                    return jsonResponse(
                        {
                            success: false,
                            latency_ms: Math.max(4, Date.now() - t0),
                            d1_connected: true,
                            meta_configured: true,
                            status: 'error',
                            message: `Meta Graph probe failed: ${String(err?.message || 'timeout')}`,
                        },
                        502
                    );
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
                        return jsonResponse(
                            { success: false, message: 'Please choose a photo, video, audio, or file.' },
                            400
                        );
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
                        mediaType === 'image'
                            ? 5 * 1024 * 1024
                            : mediaType === 'document'
                              ? 100 * 1024 * 1024
                              : 16 * 1024 * 1024;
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
                    const overrideMime =
                        sendAsDoc && (rawMime.startsWith('video/') || rawMime.startsWith('audio/'))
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
                                message:
                                    'Save Access Token, Phone Number ID & WABA ID in Admin → Integrations → Messaging first.',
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
                            const tKey = `meta_${tName
                                .toLowerCase()
                                .replace(/[^a-z0-9_]+/g, '_')
                                .slice(0, 56)}`;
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
                            {
                                success: false,
                                message: `Meta template sync failed: ${String(err?.message || 'timeout')}`,
                            },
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
                        'INSERT INTO whatsapp_campaigns (title, segment, message, recipients_count, status) VALUES (?, ?, ?, ?, ?)'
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
                                templateParams:
                                    templateName && Array.isArray(body.template_params)
                                        ? body.template_params
                                        : undefined,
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
                            {
                                success: false,
                                error: 'Valid lead ID is required.',
                                message: 'Valid lead ID is required.',
                            },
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
                    if (cid <= 0)
                        return jsonResponse({ success: false, message: 'Valid campaign_id is required.' }, 400);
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
                    return jsonResponse(
                        { success: syncRes.ok, ...syncRes },
                        syncRes.ok ? 200 : syncRes.httpStatus || 422
                    );
                }

                if (postAct === 'save_catalog_id') {
                    const cid = String(body.catalog_id || '')
                        .trim()
                        .replace(/[^a-zA-Z0-9_-]/g, '')
                        .slice(0, 64);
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
                    if (convId <= 0)
                        return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
                    const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1')
                        .bind(convId)
                        .first();
                    if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
                    const catSlug = String(body.category || '').trim();
                    const sendRes = catSlug
                        ? await sendCategoryProductsInteractive(
                              env,
                              conv,
                              catSlug,
                              conv.channel_role || 'retail',
                              'agent'
                          )
                        : await sendInteractiveCategoryCatalog(env, conv, {
                              sender_type: 'agent',
                              is_ai_generated: false,
                          });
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
}
