/**
 * DT Brand's API Domain Module: Orders, Checkout, Returns, Refunds & Fulfillment
 * Owns: /api/orders.php (create, details, status, cancel, return/restock, refund, invoice)
 */

import {
    computeOrderPricing,
    enrichB2bOrders,
    ensureB2bAndLinkSchema,
    escapeHtml,
    getBrandIdentity,
    jsonResponse,
    logAudit,
    normalizePhone10,
    pushNotification,
    readRequestBody,
    requireAdminPermission,
    resolveRegisteredNotificationRecipient,
    safeParseJsonArray,
    sha256Hex,
    syncResellerMarginWalletCredits,
} from '../utils.js';
import { directUpiAdminSummary, directUpiTracking, isDirectUpi, ownsPayment } from '../direct-upi.js';
import {
    completeChunkedUpload,
    getChunkedUploadSession,
    initChunkedUpload,
    putChunkedUploadPart,
    sendSmsMessage,
    sendTransactionalEmail,
    storeCloudObject,
} from '../storage.js';

const RETURN_EVIDENCE_SLOTS = ['parcel_label', 'product_full', 'defect_detail', 'unboxing_video'];
const RETURN_SLOT_LABELS = {
    parcel_label: 'Packed Parcel + Label',
    product_full: 'Full Product Photo',
    defect_detail: 'Damage / Size / Color Photo',
    unboxing_video: 'Opening / Unboxing Video',
};
const RETURN_PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB per photo
const RETURN_VIDEO_MAX_BYTES = 60 * 1024 * 1024; // 60 MB per unboxing video
const RETURN_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks for slow-net mobile video uploads

function detectEvidenceMime(u8, expectVideo) {
    if (!u8 || u8.byteLength < 12) return null;
    if (!expectVideo) {
        // JPEG: FF D8 FF
        if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
            return { mime: 'image/jpeg', ext: 'jpg' };
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
            return { mime: 'image/png', ext: 'png' };
        }
        // WebP: RIFF....WEBP
        if (
            u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
            u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50
        ) {
            return { mime: 'image/webp', ext: 'webp' };
        }
        return null;
    }
    // WebM/MKV: 1A 45 DF A3
    if (u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3) {
        return { mime: 'video/webm', ext: 'webm' };
    }
    // MP4 / MOV: 'ftyp' at offset 4
    if (u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
        const brand = String.fromCharCode(u8[8], u8[9], u8[10], u8[11]).toLowerCase();
        if (brand.startsWith('qt')) return { mime: 'video/quicktime', ext: 'mov' };
        return { mime: 'video/mp4', ext: 'mp4' };
    }
    return null;
}

function parseEvidenceList(raw) {
    if (Array.isArray(raw)) return raw;
    if (!raw || typeof raw !== 'string') return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function safeOrdFolder(orderNumber) {
    return String(orderNumber || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
}

function randomHex16() {
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function ensureReturnEvidenceColumns(env) {
    await env.DB.prepare("ALTER TABLE returns ADD COLUMN request_type TEXT DEFAULT 'Return'").run().catch(() => null);
    await env.DB.prepare("ALTER TABLE returns ADD COLUMN evidence_json TEXT DEFAULT '[]'").run().catch(() => null);
}

export async function handleOrderRoutes(request, url, env, session, deps) {
    const {
        requireAdmin,
        verifyAdminCsrf,
        evaluateCoupon,
        resolveAttributedLink,
        sendAutoWhatsAppEvent,
        validateAndPriceCartOrOrderItems,
    } = deps;
    return handleOrders(request, url, env, session);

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
            // A telephone match must never expose another account's Direct UPI references.
            const ordersRes = await env.DB.prepare(
                `SELECT * FROM orders WHERE (customer_id = ? OR
                    (coalesce(customer_id,0)=0 AND session_id=? AND session_id<>'' AND lower(payment_method) IN ('direct_upi','upi_direct','upi')) OR
                    (lower(payment_method) NOT IN ('direct_upi','upi_direct','upi') AND customer_phone != '' AND customer_phone LIKE ?))
                    AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled')
                    AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50`
            )
                .bind(session.user.id, session.sid || '', phone10.length === 10 ? `%${phone10}` : null)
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
                (isDirectUpi(ord.payment_method)
                    ? !ownsPayment(session, ord)
                    : Number(ord.customer_id) !== Number(session.user.id) &&
                      (normalizePhone10(session.user.phone).length !== 10 ||
                          normalizePhone10(ord.customer_phone) !== normalizePhone10(session.user.phone)))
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
                primary_image: it.primary_image || it.image || '/assets/images/product1.webp',
                image: it.image || it.primary_image || '/assets/images/product1.webp',
            }));
            const [linkedReturnsRes, linkedTicketsRes, linkedAuditRes, payAuditRes, payTxRes, paymentReview] = await Promise.all([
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
                session.isAdmin
                    ? env.DB.prepare(
                          "SELECT id, action AS event_type, actor AS admin_user, details, created_at FROM audit_logs WHERE entity_type = 'order' AND UPPER(entity_id) = UPPER(?) ORDER BY id DESC LIMIT 20"
                      )
                          .bind(ord.order_number)
                          .all()
                          .catch(() => ({ results: [] }))
                    : Promise.resolve({ results: [] }),
                session.isAdmin
                    ? env.DB.prepare(
                          'SELECT id, gateway, payment_method, status, amount, currency, utr_reference, gateway_payment_id, created_at FROM payment_transactions WHERE order_id = ? OR UPPER(order_number) = UPPER(?) ORDER BY id DESC LIMIT 1'
                      )
                          .bind(ord.id, ord.order_number)
                          .first()
                          .catch(() => null)
                    : Promise.resolve(null),
                session.isAdmin && isDirectUpi(ord.payment_method)
                    ? directUpiAdminSummary(env, session, ord.order_number).catch(() => null)
                    : Promise.resolve(null),
            ]);
            const mergedAuditLogs = [
                ...(linkedAuditRes.results || []),
                ...(payAuditRes.results || []).map((ev) => ({
                    id: ev.id,
                    event_type: ev.event_type,
                    carrier: '',
                    awb_number: '',
                    admin_user: ev.admin_user || '',
                    details: ev.details || '',
                    created_at: ev.created_at || '',
                })),
            ].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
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
                    returns: (linkedReturnsRes.results || []).map((r) => {
                        const ev = parseEvidenceList(r.evidence_json);
                        return { ...r, rma_number: `RMA-${1000 + Number(r.id || 0)}`, evidence: ev, evidence_count: ev.length };
                    }),
                    support_tickets: linkedTicketsRes.results || [],
                    audit_logs: session.isAdmin ? mergedAuditLogs.slice(0, 30) : linkedAuditRes.results || [],
                    ...(session.isAdmin ? { payment_tx: payTxRes || null, payment_review: paymentReview || null } : {}),
                },
            });
        }

        const orderNumber = (url.searchParams.get('order_number') || '').trim().toUpperCase();
        const phone = normalizePhone10(url.searchParams.get('phone') || '');
        const trackOwnUpi = action === 'track_upi';
        if (trackOwnUpi && (!orderNumber || !session.user)) {
            return jsonResponse({ success: false, message: 'Sign in to the buyer account or enter the delivery phone number.' }, 401);
        }
        if (trackOwnUpi || (orderNumber && phone && !session.isAdmin)) {
            const ord = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                .bind(orderNumber)
                .first();
            if (!ord || (trackOwnUpi
                ? !isDirectUpi(ord.payment_method) || !ownsPayment(session, ord)
                : phone.length !== 10 || normalizePhone10(ord.customer_phone) !== phone)) {
                return jsonResponse(
                    { success: false, message: 'No order found for that order number and phone number.' },
                    404
                );
            }
            const enrichedList = await enrichB2bOrders(env, [ord]);
            const tracked = enrichedList[0] || ord;
            return jsonResponse({
                success: true,
                order: isDirectUpi(ord.payment_method) ? await directUpiTracking(env.DB, tracked) : tracked,
            });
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
            const rList = (retRes.results || []).map((rr) => {
                const ev = parseEvidenceList(rr.evidence_json);
                return {
                    ...rr,
                    rma_number: `RMA-${1000 + Number(rr.id || 0)}`,
                    request_type: rr.request_type || (String(rr.reason || '').toLowerCase().startsWith('exchange') ? 'Exchange' : 'Return'),
                    evidence: ev,
                    evidence_count: ev.length,
                };
            });
            const rStats = { total: rList.length, requested: 0, approved: 0, restocked: 0, rejected: 0, completed: 0, pending: 0 };
            for (const rr of rList) {
                const st = String(rr.status || 'requested').toLowerCase();
                if (st === 'approved') rStats.approved++;
                else if (st === 'restocked') rStats.restocked++;
                else if (st === 'rejected') rStats.rejected++;
                else if (st === 'completed') rStats.completed++;
                else {
                    rStats.requested++;
                    rStats.pending++;
                }
            }
            return jsonResponse({ success: true, returns: rList, stats: rStats });
        }

        if (action === 'rfqs_list') {
            const deny = requireAdmin(session, 'view wholesale RFQs');
            if (deny) return deny;
            const qRes = await env.DB.prepare('SELECT * FROM quotations ORDER BY id DESC LIMIT 200')
                .all()
                .catch(() => ({ results: [] }));
            const list = qRes.results || [];
            return jsonResponse({
                success: true,
                quotations: list,
                count: list.length,
                pending_count: list.filter((q) => String(q.status || '').toLowerCase() === 'pending').length,
            });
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
        const ctHeader = String(request.headers.get('content-type') || '').toLowerCase();
        const urlAction = String(url.searchParams.get('action') || '').trim();

        // Real multipart evidence upload for Return & Exchange (handled before readRequestBody consumes stream)
        if (ctHeader.includes('multipart/form-data') && (urlAction === 'return_upload_evidence' || urlAction === 'return_upload_part')) {
            if (!session.isAdmin) {
                if (!session.user) {
                    return jsonResponse({ success: false, error: 'unauthorized', message: 'Sign in required to upload proof.' }, 401);
                }
            }
            let formData;
            try {
                formData = await request.formData();
            } catch {
                return jsonResponse({ success: false, message: 'Invalid multipart upload payload.' }, 400);
            }
            const csrfToken = String(formData.get('csrf_token') || request.headers.get('x-csrf-token') || '').trim();
            if (!session.isAdmin) {
                const clonedReq = new Request(request.url, {
                    method: 'POST',
                    headers: {
                        ...Object.fromEntries(request.headers.entries()),
                        'x-csrf-token': csrfToken,
                    },
                });
                const csrfErr = await verifyAdminCsrf(clonedReq, url, env, session);
                if (csrfErr) return csrfErr;
            }
            const orderKey = String(formData.get('order_id') || formData.get('order_number') || '').trim();
            if (!orderKey) return jsonResponse({ success: false, message: 'Order ID is required.' }, 400);
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(orderKey) || -1, orderKey)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (!session.isAdmin) {
                const uPhone = normalizePhone10(session.user.phone);
                const ownerMatch = isDirectUpi(ord.payment_method)
                    ? ownsPayment(session, ord)
                    : Number(ord.customer_id) === Number(session.user.id) ||
                      (uPhone.length === 10 && normalizePhone10(ord.customer_phone) === uPhone);
                if (!ownerMatch) return jsonResponse({ success: false, message: 'Access denied.' }, 403);
                const curFul = String(ord.fulfillment_status || ord.order_status || '').trim().toLowerCase();
                if (curFul !== 'delivered' && curFul !== 'completed') {
                    return jsonResponse({ success: false, message: 'Proof upload is available only after delivery.' }, 409);
                }
            }
            const ordFolder = safeOrdFolder(ord.order_number);

            if (urlAction === 'return_upload_part') {
                const uploadId = String(formData.get('upload_id') || '').trim();
                const chunkIndex = Number(formData.get('chunk_index'));
                const chunkFile = formData.get('chunk') || formData.get('file');
                if (!uploadId || !Number.isInteger(chunkIndex) || chunkIndex < 0 || !chunkFile || typeof chunkFile.arrayBuffer !== 'function') {
                    return jsonResponse({ success: false, message: 'upload_id, chunk_index and chunk file are required.' }, 400);
                }
                const upSess = await getChunkedUploadSession(env, uploadId);
                if (!upSess) {
                    return jsonResponse({ success: false, message: 'Upload session expired. Please retry.' }, 404);
                }
                if (!String(upSess.fileKey || '').startsWith(`returns/${ordFolder}/`)) {
                    return jsonResponse({ success: false, message: 'Upload session does not match this order.' }, 403);
                }
                if (!session.isAdmin && String(upSess.uploadedBy || '') !== `user:${session.user.id}`) {
                    return jsonResponse({ success: false, message: 'Access denied.' }, 403);
                }
                const chunkBytes = new Uint8Array(await chunkFile.arrayBuffer());
                if (chunkIndex === 0) {
                    const detected = detectEvidenceMime(chunkBytes, true);
                    if (!detected) {
                        return jsonResponse({ success: false, message: 'Invalid video file. Please upload a clear MP4, WebM or MOV video.' }, 415);
                    }
                }
                try {
                    const partRes = await putChunkedUploadPart(env, upSess, chunkIndex, chunkBytes);
                    return jsonResponse({ success: true, ...partRes });
                } catch (err) {
                    return jsonResponse({ success: false, message: err?.message || 'Chunk upload failed.' }, 400);
                }
            }

            // Single-shot upload for photos (<=10MB) and short videos (<=6MB)
            const slot = String(formData.get('slot') || '').trim().toLowerCase();
            if (!RETURN_EVIDENCE_SLOTS.includes(slot)) {
                return jsonResponse({ success: false, message: 'Invalid proof slot.' }, 400);
            }
            const fileObj = formData.get('file');
            if (!fileObj || typeof fileObj.arrayBuffer !== 'function') {
                return jsonResponse({ success: false, message: 'Please attach a photo or video file.' }, 400);
            }
            const expectVideo = slot === 'unboxing_video';
            const maxBytes = expectVideo ? RETURN_VIDEO_MAX_BYTES : RETURN_PHOTO_MAX_BYTES;
            if (Number(fileObj.size || 0) <= 0) {
                return jsonResponse({ success: false, message: 'Selected file is empty.' }, 400);
            }
            if (Number(fileObj.size || 0) > maxBytes) {
                return jsonResponse(
                    {
                        success: false,
                        message: expectVideo
                            ? 'Opening video must be under 60 MB.'
                            : 'Each photo must be under 10 MB.',
                    },
                    413
                );
            }
            const bytes = new Uint8Array(await fileObj.arrayBuffer());
            if (bytes.byteLength > maxBytes) {
                return jsonResponse({ success: false, message: 'File exceeds allowed limit.' }, 413);
            }
            const detected = detectEvidenceMime(bytes, expectVideo);
            if (!detected) {
                return jsonResponse(
                    {
                        success: false,
                        message: expectVideo
                            ? 'Invalid video format. Please select MP4, WebM, or MOV video.'
                            : 'Invalid image format. Please select a clear JPG, PNG, or WebP photo.',
                    },
                    415
                );
            }
            const fileKey = `returns/${ordFolder}/${slot}-${randomHex16()}.${detected.ext}`;
            const origName = String(fileObj.name || `${slot}.${detected.ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
            const stored = await storeCloudObject(env, {
                fileKey,
                filename: origName,
                bytes,
                contentType: detected.mime,
                uploadedBy: session.isAdmin ? `admin:${session.admin?.email || 'admin'}` : `user:${session.user.id}`,
            });
            return jsonResponse({
                success: true,
                slot,
                label: RETURN_SLOT_LABELS[slot],
                file_key: stored.file_key,
                url: stored.url,
                content_type: stored.content_type,
                size_bytes: stored.size_bytes,
                filename: stored.filename,
                storage_backend: stored.storage_backend,
            });
        }

        const body = await readRequestBody(request);
        const action = String(body.action || urlAction || 'create').trim();

        if (action === 'return_upload_init') {
            if (!session.isAdmin) {
                const csrfErr = await verifyAdminCsrf(request, url, env, session);
                if (csrfErr) return csrfErr;
                if (!session.user) {
                    return jsonResponse({ success: false, error: 'unauthorized', message: 'Sign in required.' }, 401);
                }
            }
            const orderKey = String(body.order_id || body.order_number || '').trim();
            const slot = String(body.slot || 'unboxing_video').trim().toLowerCase();
            const totalSize = Number(body.total_size || 0);
            const rawMime = String(body.content_type || 'video/mp4').split(';')[0].trim().toLowerCase();
            if (!orderKey) return jsonResponse({ success: false, message: 'Order ID required.' }, 400);
            if (slot !== 'unboxing_video') return jsonResponse({ success: false, message: 'Chunked upload is for opening video.' }, 400);
            const allowedVideoMimes = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
            const ext = allowedVideoMimes[rawMime];
            if (!ext) {
                return jsonResponse({ success: false, message: 'Please upload MP4, WebM or MOV video.' }, 415);
            }
            if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > RETURN_VIDEO_MAX_BYTES) {
                return jsonResponse({ success: false, message: 'Opening video must be between 1 byte and 60 MB.' }, 413);
            }
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(orderKey) || -1, orderKey)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (!session.isAdmin) {
                const uPhone = normalizePhone10(session.user.phone);
                const ownerMatch = isDirectUpi(ord.payment_method)
                    ? ownsPayment(session, ord)
                    : Number(ord.customer_id) === Number(session.user.id) ||
                      (uPhone.length === 10 && normalizePhone10(ord.customer_phone) === uPhone);
                if (!ownerMatch) return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            const ordFolder = safeOrdFolder(ord.order_number);
            const totalChunks = Math.ceil(totalSize / RETURN_CHUNK_BYTES);
            const fileKey = `returns/${ordFolder}/unboxing_video-${randomHex16()}.${ext}`;
            const origName = String(body.filename || `opening-video.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
            const upSess = await initChunkedUpload(env, {
                fileKey,
                filename: origName,
                contentType: rawMime,
                totalSize,
                totalChunks,
                chunkSize: RETURN_CHUNK_BYTES,
                uploadedBy: session.isAdmin ? `admin:${session.admin?.email || 'admin'}` : `user:${session.user.id}`,
            });
            return jsonResponse({
                success: true,
                upload_id: upSess.uploadId,
                file_key: upSess.fileKey,
                chunk_size: RETURN_CHUNK_BYTES,
                total_chunks: totalChunks,
                storage_backend: upSess.backend,
            });
        }

        if (action === 'return_upload_complete') {
            if (!session.isAdmin) {
                const csrfErr = await verifyAdminCsrf(request, url, env, session);
                if (csrfErr) return csrfErr;
                if (!session.user) {
                    return jsonResponse({ success: false, error: 'unauthorized', message: 'Sign in required.' }, 401);
                }
            }
            const uploadId = String(body.upload_id || '').trim();
            const orderKey = String(body.order_id || body.order_number || '').trim();
            if (!uploadId || !orderKey) {
                return jsonResponse({ success: false, message: 'upload_id and order_id are required.' }, 400);
            }
            const ord = await env.DB.prepare(
                'SELECT * FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
            )
                .bind(Number(orderKey) || -1, orderKey)
                .first();
            if (!ord) return jsonResponse({ success: false, message: 'Order not found.' }, 404);
            if (!session.isAdmin) {
                const uPhone = normalizePhone10(session.user.phone);
                const ownerMatch = isDirectUpi(ord.payment_method)
                    ? ownsPayment(session, ord)
                    : Number(ord.customer_id) === Number(session.user.id) ||
                      (uPhone.length === 10 && normalizePhone10(ord.customer_phone) === uPhone);
                if (!ownerMatch) return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            const upSess = await getChunkedUploadSession(env, uploadId);
            if (!upSess) {
                return jsonResponse({ success: false, message: 'Upload session expired or not found.' }, 404);
            }
            const ordFolder = safeOrdFolder(ord.order_number);
            if (!String(upSess.fileKey || '').startsWith(`returns/${ordFolder}/`)) {
                return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            if (!session.isAdmin && String(upSess.uploadedBy || '') !== `user:${session.user.id}`) {
                return jsonResponse({ success: false, message: 'Access denied.' }, 403);
            }
            try {
                const stored = await completeChunkedUpload(env, upSess);
                return jsonResponse({
                    success: true,
                    slot: 'unboxing_video',
                    label: RETURN_SLOT_LABELS.unboxing_video,
                    ...stored,
                });
            } catch (err) {
                return jsonResponse({ success: false, message: err?.message || 'Could not finalize video upload.' }, 400);
            }
        }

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
            if (isDirectUpi(ord.payment_method) && payStatus && payStatus !== ord.payment_status) {
                return jsonResponse({ success: false, message: 'Match the bank credit in Pending UTR Verification.' }, 409);
            }
            const effCourier = courier || String(ord.courier_name || '').trim();
            const cleanTracking = ['—', '-'].includes(tracking) ? '' : tracking;
            const effAwb = cleanTracking || String(ord.tracking_number || '').trim();
            if (status.toLowerCase() === 'cancelled') {
                // Restore held/consumed stock atomically first (shared across soft & hard cancel).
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
                // Preserve GST/payment/dispute ledger for paid or refunded orders (soft-cancel).
                const admPaySt = String(ord.payment_status || 'pending').toLowerCase();
                if (['paid', 'partially_refunded', 'refunded'].includes(admPaySt)) {
                    await env.DB.prepare(
                        "UPDATE orders SET fulfillment_status = 'cancelled', order_state = 'cancelled', cancelled_at = COALESCE(cancelled_at, CURRENT_TIMESTAMP) WHERE id = ?"
                    )
                        .bind(ord.id)
                        .run();
                    await logAudit(
                        env,
                        session.admin.email,
                        'cancel_paid_order_soft',
                        'order',
                        ord.order_number,
                        `Admin soft-cancelled paid order #${ord.order_number} (payment_status=${admPaySt}); stock restored, financial record preserved.`,
                        request
                    );
                    return jsonResponse({
                        success: true,
                        deleted: false,
                        soft_cancelled: true,
                        refund_required: admPaySt !== 'refunded',
                        order_number: ord.order_number,
                        status: 'cancelled',
                        message:
                            admPaySt !== 'refunded'
                                ? `Order #${ord.order_number} soft-cancelled & stock restored. Issue refund from Payments/Refunds.`
                                : `Order #${ord.order_number} soft-cancelled & stock restored (already refunded).`,
                    });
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
                .bind(status, cleanTracking, courier, isDirectUpi(ord.payment_method) ? null : payStatus, ord.id)
                .run();
            if (
                Number(ord.customer_id || 0) > 0 &&
                ['delivered', 'completed', 'cancelled', 'returned', 'refunded'].includes(status.toLowerCase())
            ) {
                await syncResellerMarginWalletCredits(env, Number(ord.customer_id)).catch(() => null);
            }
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
            const ownerNotif = await resolveRegisteredNotificationRecipient(env, {
                customerId: Number(ord.customer_id || 0),
                orderNumber: ord.order_number,
                fallbackPhone: ord.customer_phone,
                fallbackEmail: ord.customer_email,
                fallbackName: ord.customer_name,
                category: 'transactional',
            });
            const stPretty = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            const notifyStatuses = ['confirmed', 'packed', 'dispatched', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];
            if (notifyStatuses.includes(status)) {
                const trackUrl = `${url.origin}/track.php?order=${encodeURIComponent(ord.order_number)}`;
                if (ownerNotif.email) {
                    await sendTransactionalEmail(env, {
                        to: ownerNotif.email,
                        subject: `Order ${stPretty}: ${ord.order_number}`,
                        html: `<p>Namaste ${escapeHtml(ownerNotif.name)},</p><p>Your order <strong>${escapeHtml(ord.order_number)}</strong> is now <strong>${escapeHtml(stPretty)}</strong>${effCourier ? ` via ${escapeHtml(effCourier)}` : ''}${effAwb ? ` (AWB: ${escapeHtml(effAwb)})` : ''}.</p><p><a href="${escapeHtml(trackUrl)}">Track Order</a></p>`,
                        eventType: `order_${status}`,
                        orderNumber: ord.order_number,
                        customerId: ownerNotif.customer_id,
                        recipientSource: ownerNotif.recipient_source,
                    }).catch(() => null);
                }
                if (ownerNotif.phone) {
                    const statusText = `Namaste ${ownerNotif.name}! Your DT Brand's order #${ord.order_number} is now ${stPretty}${effCourier ? ` via ${effCourier}` : ''}${effAwb ? ` (AWB: ${effAwb})` : ''}. Track: ${trackUrl}`;
                    await sendAutoWhatsAppEvent(env, {
                        to: ownerNotif.phone,
                        subject: `Order ${stPretty} — ${ord.order_number}`,
                        templateKey: `order_${status}`,
                        text: statusText,
                        customerId: ownerNotif.customer_id,
                        orderNumber: ord.order_number,
                        category: 'transactional',
                        recipientSource: ownerNotif.recipient_source,
                    });
                    if (['dispatched', 'shipped', 'delivered', 'cancelled'].includes(status)) {
                        await sendSmsMessage(env, {
                            to: ownerNotif.phone,
                            text: statusText,
                            eventType: `order_${status}`,
                            category: 'transactional',
                            customerId: ownerNotif.customer_id,
                            orderNumber: ord.order_number,
                            recipientSource: ownerNotif.recipient_source,
                        }).catch(() => null);
                    }
                }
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
                const uPhone = normalizePhone10(session.user.phone);
                const ownerMatch = isDirectUpi(ord.payment_method)
                    ? ownsPayment(session, ord)
                    : Number(ord.customer_id) === Number(session.user.id) ||
                      (uPhone.length === 10 && normalizePhone10(ord.customer_phone) === uPhone);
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
            const ordFolder = safeOrdFolder(ord.order_number);
            const rawEvidence = Array.isArray(body.evidence) ? body.evidence : parseEvidenceList(body.evidence_json);
            const cleanEvidence = [];
            const seenSlots = new Set();
            for (const ev of rawEvidence) {
                if (!ev || typeof ev !== 'object') continue;
                const sl = String(ev.slot || '').trim().toLowerCase();
                const fk = String(ev.file_key || '').trim();
                if (!RETURN_EVIDENCE_SLOTS.includes(sl)) continue;
                // Strict IDOR guard: file_key MUST live inside this exact order's private returns/<ORD>/ prefix
                if (
                    !fk ||
                    fk.includes('..') ||
                    !fk.startsWith(`returns/${ordFolder}/`) ||
                    !/^[A-Za-z0-9/_.-]+$/.test(fk)
                ) {
                    return jsonResponse({ success: false, message: 'Invalid evidence file reference.' }, 400);
                }
                if (seenSlots.has(sl)) continue;
                seenSlots.add(sl);
                cleanEvidence.push({
                    slot: sl,
                    label: RETURN_SLOT_LABELS[sl] || sl,
                    file_key: fk,
                    url: `/media/${encodeURIComponent(fk)}`,
                    content_type: String(ev.content_type || (sl === 'unboxing_video' ? 'video/mp4' : 'image/jpeg')).slice(0, 60),
                    size_bytes: Math.max(0, Number(ev.size_bytes || 0)),
                    filename: String(ev.filename || '').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 80),
                });
            }
            if (!session.isAdmin) {
                const missingSlots = RETURN_EVIDENCE_SLOTS.filter((sl) => !seenSlots.has(sl));
                if (missingSlots.length > 0) {
                    const missingLabels = missingSlots.map((sl) => RETURN_SLOT_LABELS[sl]).join(', ');
                    return jsonResponse(
                        {
                            success: false,
                            error: 'missing_evidence',
                            missing_slots: missingSlots,
                            message: `Please upload all required proofs first: ${missingLabels}.`,
                        },
                        400
                    );
                }
            }
            await ensureReturnEvidenceColumns(env);
            const evJson = JSON.stringify(cleanEvidence);
            const evNote = cleanEvidence.length > 0 ? ` [${cleanEvidence.filter((e) => e.slot !== 'unboxing_video').length} Photos + ${cleanEvidence.filter((e) => e.slot === 'unboxing_video').length} Opening Video]` : '';
            const fullReason = `${reqType}: ${reasonRaw}${noteRaw ? ' — ' + noteRaw : ''}`.slice(0, 500);
            const refundAmt = reqType === 'Return' ? Math.max(0, Number(ord.total_amount || 0)) : 0;
            const ins = await env.DB.prepare(
                'INSERT INTO returns (order_number, customer_phone, reason, refund_amount, status, request_type, evidence_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(ord.order_number, String(ord.customer_phone || session.user?.phone || ''), fullReason, refundAmt, 'requested', reqType, evJson)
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
                    .bind(tmpCode, cid, normCh, ord.order_number, `[${rmaNumber}] ${fullReason}${evNote}`)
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
                        .bind(tid, cid, String(session.user?.name || ord.customer_name || 'Partner'), `[${rmaNumber}] ${fullReason}${evNote}`)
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
                `${rmaNumber} for ${ord.order_number}: ${fullReason}${evNote}`,
                request
            );
            await pushNotification(env, {
                type: 'alert',
                title: `New ${reqType} Request (${rmaNumber})`,
                message: `Order #${ord.order_number} (${ord.customer_name || 'Partner'}) — ${fullReason}${evNote}`,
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
                const uPhone = normalizePhone10(session.user.phone);
                const ownerMatch = isDirectUpi(ord.payment_method)
                    ? ownsPayment(session, ord)
                    : Number(ord.customer_id) === Number(session.user.id) ||
                      (uPhone.length === 10 && normalizePhone10(ord.customer_phone) === uPhone);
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
            const cancelPaySt = String(ord.payment_status || 'pending').toLowerCase();
            if (['paid', 'partially_refunded', 'refunded'].includes(cancelPaySt)) {
                await env.DB.prepare(
                    "UPDATE orders SET fulfillment_status = 'cancelled', order_state = 'cancelled', cancelled_at = COALESCE(cancelled_at, CURRENT_TIMESTAMP) WHERE id = ?"
                )
                    .bind(ord.id)
                    .run();
                await logAudit(
                    env,
                    session.isAdmin ? session.admin?.email : session.user?.email || session.user?.phone || 'customer',
                    'cancel_paid_order_soft',
                    'order',
                    ord.order_number,
                    `Soft-cancelled paid order #${ord.order_number} (${reason}); restored ${restoredList.length} reservation(s), preserved GST ledger.`,
                    request
                );
                return jsonResponse({
                    success: true,
                    deleted: false,
                    soft_cancelled: true,
                    refund_required: cancelPaySt !== 'refunded',
                    order_number: ord.order_number,
                    status: 'cancelled',
                    restored_items: restoredList,
                    message:
                        cancelPaySt !== 'refunded'
                            ? `Order #${ord.order_number} cancelled & stock restored. Refund will be processed separately.`
                            : `Order #${ord.order_number} cancelled & stock restored (already refunded).`,
                });
            }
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

        if (action === 'rfq_update') {
            const deny = requireAdmin(session, 'update wholesale RFQ');
            if (deny) return deny;
            const qid = Number(body.id || 0);
            const nextStatus = String(body.status || '').trim().toLowerCase();
            if (qid <= 0 || !['pending', 'quoted', 'approved', 'rejected'].includes(nextStatus)) {
                return jsonResponse({ success: false, message: 'Valid RFQ id and status (pending/quoted/approved/rejected) required.' }, 400);
            }
            const curQ = await env.DB.prepare('SELECT * FROM quotations WHERE id = ? LIMIT 1').bind(qid).first();
            if (!curQ) return jsonResponse({ success: false, message: 'RFQ quotation not found.' }, 404);
            const disc = body.discount_offered != null ? Math.max(0, Number(body.discount_offered)) : Number(curQ.discount_offered || 0);
            const finalAmt =
                body.final_quoted_amount != null
                    ? Math.max(0, Number(body.final_quoted_amount))
                    : Math.max(0, Number(curQ.estimated_total || 0) - disc);
            await env.DB.prepare(
                'UPDATE quotations SET status = ?, discount_offered = ?, final_quoted_amount = ? WHERE id = ?'
            )
                .bind(nextStatus, Math.round(disc * 100) / 100, Math.round(finalAmt * 100) / 100, qid)
                .run();
            await logAudit(
                env,
                session.admin?.email || 'admin',
                'rfq_update',
                'quotation',
                curQ.quote_number || qid,
                `Status -> ${nextStatus}, final=₹${finalAmt.toFixed(2)}`,
                request
            );
            return jsonResponse({
                success: true,
                id: qid,
                status: nextStatus,
                discount_offered: Math.round(disc * 100) / 100,
                final_quoted_amount: Math.round(finalAmt * 100) / 100,
                message: `RFQ ${curQ.quote_number || '#' + qid} updated to ${nextStatus}.`,
            });
        }

        if (action === 'return_update') {
            const deny = requireAdmin(session, 'update return status');
            if (deny) return deny;
            const rawRma = String(body.rma_number || '').replace(/[^0-9]/g, '');
            const rawRmaNum = rawRma ? Number(rawRma) : 0;
            const id = Number(body.id || 0) || (rawRmaNum > 1000 ? rawRmaNum - 1000 : rawRmaNum);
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
                const reqQty = Math.max(1, Number(body.qty || existing.return_qty || oItem?.quantity || 1));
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
                    const pPrev = Number(oItem.product_id || 0) > 0
                        ? await env.DB.prepare('SELECT stock_qty, sku FROM products WHERE id = ? LIMIT 1')
                              .bind(Number(oItem.product_id))
                              .first()
                              .catch(() => null)
                        : null;
                    if (Number(oItem.variant_id || 0) > 0) {
                        await env.DB.prepare('UPDATE product_variants SET stock_qty = stock_qty + ? WHERE id = ?')
                            .bind(reqQty, Number(oItem.variant_id))
                            .run();
                    }
                    if (Number(oItem.product_id || 0) > 0) {
                        await env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?')
                            .bind(reqQty, Number(oItem.product_id))
                            .run();
                        const prevQty = Number(pPrev?.stock_qty || 0);
                        await env.DB.prepare(
                            'INSERT INTO inventory_ledger (product_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                        )
                            .bind(
                                Number(oItem.product_id),
                                String(pPrev?.sku || oItem.sku || ''),
                                reqQty,
                                'return_restock',
                                reqQty,
                                prevQty,
                                prevQty + reqQty,
                                String(body.notes || existing.reason || 'Return restocked'),
                                String(existing.order_number || `RMA-${id}`),
                                String(session.admin?.email || 'Admin')
                            )
                            .run()
                            .catch(() => null);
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
            if (existing.order_number && ['restocked', 'refunded', 'completed'].includes(status.toLowerCase())) {
                const retOrd = await env.DB.prepare(
                    'SELECT customer_id FROM orders WHERE UPPER(order_number) = UPPER(?) LIMIT 1'
                )
                    .bind(existing.order_number)
                    .first()
                    .catch(() => null);
                if (Number(retOrd?.customer_id || 0) > 0) {
                    await syncResellerMarginWalletCredits(env, Number(retOrd.customer_id)).catch(() => null);
                }
            }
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
            const permDeny = await requireAdminPermission(env, session, 'orders', 'approve', 'bulk delete orders');
            if (permDeny) return permDeny;
            let count = 0;
            let skippedPaid = 0;
            for (const rawKey of body.order_ids) {
                const k = String(rawKey).trim();
                const ord = await env.DB.prepare(
                    'SELECT id, order_number, payment_status FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
                )
                    .bind(Number(k) || -1, k)
                    .first();
                if (!ord) continue;
                const pSt = String(ord.payment_status || '').toLowerCase();
                if (['paid', 'partially_refunded', 'refunded'].includes(pSt) && body.force_delete_paid !== true) {
                    skippedPaid++;
                    continue;
                }
                await env.DB.prepare('DELETE FROM stock_reservations WHERE order_id = ?').bind(ord.id).run().catch(() => null);
                await env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(ord.id).run();
                await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(ord.id).run();
                count++;
            }
            await logAudit(
                env,
                session.admin?.email || 'admin',
                'orders_bulk_delete',
                'order',
                0,
                `Bulk deleted ${count} order(s) (skipped ${skippedPaid} paid/refunded)`,
                request
            );
            return jsonResponse({
                success: true,
                deleted_count: count,
                skipped_paid: skippedPaid,
                message: `Deleted ${count} orders.` + (skippedPaid ? ` (${skippedPaid} paid/refunded skipped to preserve GST ledger.)` : ''),
            });
        }

        if (action === 'bulk_status' && Array.isArray(body.order_ids)) {
            const deny = requireAdmin(session, 'bulk update order status');
            if (deny) return deny;
            const permDeny = await requireAdminPermission(env, session, 'orders', 'edit', 'bulk update order status');
            if (permDeny) return permDeny;
            const status = String(body.status || 'processing').trim().toLowerCase();
            const allowedStatuses = new Set(['pending', 'processing', 'packed', 'shipped', 'dispatched', 'delivered', 'unfulfilled']);
            if (!allowedStatuses.has(status)) {
                return jsonResponse(
                    { success: false, message: `Unsupported bulk status '${status}'. Use individual cancel/refund actions for cancelled orders.` },
                    400
                );
            }
            let count = 0;
            let skippedUpi = 0;
            const syncCids = new Set();
            for (const rawKey of body.order_ids) {
                const k = String(rawKey).trim();
                const ord = await env.DB.prepare(
                    'SELECT id, customer_id, payment_method, payment_status FROM orders WHERE id = ? OR UPPER(order_number) = UPPER(?) LIMIT 1'
                )
                    .bind(Number(k) || -1, k)
                    .first();
                if (!ord) continue;
                const pm = String(ord.payment_method || '').toLowerCase();
                if (
                    (pm === 'direct_upi' || pm === 'upi_direct') &&
                    String(ord.payment_status || '').toLowerCase() !== 'paid' &&
                    ['packed', 'shipped', 'dispatched', 'delivered'].includes(status)
                ) {
                    skippedUpi++;
                    continue;
                }
                await env.DB.prepare('UPDATE orders SET fulfillment_status = ? WHERE id = ?')
                    .bind(status, ord.id)
                    .run();
                if (status === 'delivered' && Number(ord.customer_id || 0) > 0) {
                    syncCids.add(Number(ord.customer_id));
                }
                count++;
            }
            for (const sCid of syncCids) {
                await syncResellerMarginWalletCredits(env, sCid).catch(() => null);
            }
            await logAudit(
                env,
                session.admin?.email || 'admin',
                'orders_bulk_status',
                'order',
                0,
                `Bulk status -> ${status} (${count} updated, ${skippedUpi} unverified UPI skipped)`,
                request
            );
            return jsonResponse({
                success: true,
                updated_count: count,
                skipped_unverified_upi: skippedUpi,
                status,
                message: `Updated ${count} orders.` + (skippedUpi ? ` (${skippedUpi} awaiting UPI verification skipped.)` : ''),
            });
        }

        if (action === 'delete') {
            const deny = requireAdmin(session, 'delete orders');
            if (deny) return deny;
            const permDeny = await requireAdminPermission(env, session, 'orders', 'approve', 'delete orders');
            if (permDeny) return permDeny;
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
            if (existingOrd && ownsPayment(session, existingOrd)) {
                if (existingOrd.payment_status !== 'pending' || existingOrd.utr_reference || existingOrd.cancelled_at ||
                    ['cancelled','canceled','returned','expired'].includes(existingOrd.order_state)) {
                    return jsonResponse({ success: false, message: 'Check your existing order before paying again.' }, 409);
                }
                if (isDirectUpi(existingOrd.payment_method) || isDirectUpi(paymentMethod)) {
                    // Preserve the original order amount, UPI reference and stock on a retry.
                    if (!(isDirectUpi(existingOrd.payment_method) && isDirectUpi(paymentMethod))) {
                        return jsonResponse({ success: false, message: 'Payment method changed. Review the existing order first.' }, 409);
                    }
                    return jsonResponse({ success: true, order_number: existingOrd.order_number,
                        order: { id: existingOrd.id, order_number: existingOrd.order_number,
                            total_amount: existingOrd.total_amount, payment_status: 'pending',
                            payment_method: existingOrd.payment_method, reused: true } });
                }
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

        let billingFirm = String(body.billing_firm || '').trim();
        let billingAddress = String(body.billing_address || '').trim();
        let billingGstin = String(body.billing_gstin || '').trim().toUpperCase();
        if (channel === 'reseller' && Number(session.user?.id || 0) > 0) {
            const [resOwner, resAddr] = await Promise.all([
                env.DB.prepare('SELECT id, name, business_name, phone, email, city, state, gstin FROM customers WHERE id = ? LIMIT 1')
                    .bind(Number(session.user.id))
                    .first()
                    .catch(() => null),
                env.DB.prepare(
                    'SELECT address_line1, address_line2, city, state, pincode FROM addresses WHERE customer_id = ? ORDER BY is_billing_default DESC, is_default DESC, id ASC LIMIT 1'
                )
                    .bind(Number(session.user.id))
                    .first()
                    .catch(() => null),
            ]);
            if (resOwner) {
                if (!billingFirm) billingFirm = String(resOwner.business_name || resOwner.name || '').trim();
                if (!billingGstin) billingGstin = String(resOwner.gstin || '').trim().toUpperCase();
                if (!billingAddress) {
                    const parts = resAddr
                        ? [resAddr.address_line1, resAddr.address_line2, resAddr.city, resAddr.state, resAddr.pincode]
                        : [resOwner.city, resOwner.state];
                    const seenA = new Set();
                    billingAddress = parts
                        .flatMap((p) => String(p || '').split(','))
                        .map((s) => s.trim())
                        .filter((s) => {
                            const k = s.toLowerCase().replace(/[^a-z0-9]/g, '');
                            if (!k || seenA.has(k)) return false;
                            seenA.add(k);
                            return true;
                        })
                        .join(', ');
                }
            }
        }
        const ordColsInfo = await env.DB.prepare('PRAGMA table_info(orders)').all().catch(() => ({ results: [] }));
        const hasBillingCols = ['billing_address', 'billing_firm', 'billing_gstin'].every((col) =>
            (ordColsInfo.results || []).some((r) => r.name === col)
        );
        const insCols =
            'order_number, session_id, customer_id, customer_name, customer_phone, customer_email, shipping_address, city, state, pincode' +
            (hasBillingCols ? ', billing_address, billing_firm, billing_gstin' : '') +
            ', channel, subtotal, discount, wallet_discount, taxable_amount, gst_rate, gst_mode, gst_amount, cgst_amount, sgst_amount, igst_amount, shipping_fee, cod_fee, other_charges, total_amount, coupon_code, payment_method, payment_status, fulfillment_status, utr_reference, notes';
        const insBinds = [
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
            ...(hasBillingCols ? [billingAddress, billingFirm, billingGstin] : []),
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
            isDirectUpi(paymentMethod) ? '' : String(body.utr_reference || ''),
            orderNotes,
        ];
        const insPlaceholders =
            '?, ?, ?, ?, ?, ?, ?, ?, ?, ?' +
            (hasBillingCols ? ', ?, ?, ?' : '') +
            ", ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'processing', ?, ?";
        const ins = await env.DB.prepare(`INSERT INTO orders (${insCols}) VALUES (${insPlaceholders})`)
            .bind(...insBinds)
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

        const upiPending = isDirectUpi(paymentMethod);
        await env.DB.prepare(
            'INSERT INTO shipping_audit_logs (event_type, carrier, awb_number, order_number, admin_user, details, status_code) VALUES (?, ?, ?, ?, ?, ?, 200)'
        )
            .bind(
                'order_placed',
                '',
                '',
                orderNumber,
                customerName,
                upiPending ? 'Order received. Awaiting UPI confirmation.' : `Order confirmed (${channel}) — awaiting mill QC & dispatch`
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
            upiPending ? `Order *#${orderNumber}* received. UPI payment confirmation is pending. If debited, do not pay again.`
                : `Namaste ${customerName}! Your *${ordBrand.name}* order *#${orderNumber}* is confirmed.`,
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

        const ordOwnerNotif = await resolveRegisteredNotificationRecipient(env, {
            customerId: Number(session.user?.id || 0),
            orderNumber,
            session,
            fallbackPhone: customerPhone,
            fallbackEmail: customerEmail,
            fallbackName: customerName,
            category: 'transactional',
        });
        if (ordOwnerNotif.email) {
            const emailRows = orderItems
                .slice(0, 20)
                .map(
                    (it) =>
                        `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee;">${escapeHtml(it.product_title)}${it.sku ? ` <small style="color:#64748b;">(${escapeHtml(it.sku)})</small>` : ''}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:center;">${Number(it.quantity || 1)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;">${fmtInr(it.total_price)}</td></tr>`
                )
                .join('');
            await sendTransactionalEmail(env, {
                to: ordOwnerNotif.email,
                subject: upiPending ? `Payment confirmation pending — ${orderNumber}` : `Order Confirmed: ${orderNumber} — ${ordBrand.name}`,
                html: `<div style="font-family:Inter,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e5dec9;border-radius:12px;overflow:hidden;"><div style="background:#181512;color:#f8d67a;padding:16px 20px;font-weight:800;font-size:17px;">${escapeHtml(ordBrand.name)}</div><div style="padding:20px;color:#181512;"><p>Namaste <strong>${escapeHtml(ordOwnerNotif.name)}</strong>,</p>${upiPending ? '<p>UPI payment confirmation is pending. If debited, do not pay again.</p>' : ''}<p>Thank you for your order <strong>${escapeHtml(orderNumber)}</strong> (${escapeHtml(String(paymentMethod || 'COD').toUpperCase())}).</p><table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0;"><thead><tr style="background:#faf5e8;"><th style="padding:7px 8px;text-align:left;">Item</th><th style="padding:7px 8px;text-align:center;">Qty</th><th style="padding:7px 8px;text-align:right;">Amount</th></tr></thead><tbody>${emailRows}</tbody></table><div style="font-size:13px;line-height:1.7;border-top:1px solid #e5dec9;padding-top:10px;"><div>Items Subtotal: <strong>${fmtInr(pricing.subtotal)}</strong></div>${pricing.coupon_discount > 0 ? `<div style="color:#15803d;">Discount: <strong>-${fmtInr(pricing.coupon_discount)}</strong></div>` : ''}<div>Shipping: <strong>${pricing.shipping_fee > 0 ? fmtInr(pricing.shipping_fee) : 'FREE'}</strong></div>${pricing.cod_fee > 0 ? `<div>COD Fee: <strong>${fmtInr(pricing.cod_fee)}</strong></div>` : ''}${pricing.other_charges > 0 ? `<div>Other Charges: <strong>${fmtInr(pricing.other_charges)}</strong></div>` : ''}${pricing.gst_amount > 0 ? `<div style="color:#475569;">${escapeHtml(gstLineText)} (${pricing.gst_mode === 'inclusive' ? 'Included' : 'Added'})</div>` : ''}<div style="font-size:16px;margin-top:6px;">Grand Total: <strong>${fmtInr(pricing.total_amount)}</strong></div></div><p style="margin:16px 0 0;"><a href="${escapeHtml(url.origin)}/track.php?order=${encodeURIComponent(orderNumber)}" style="display:inline-block;background:#181512;color:#f8d67a;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">Track Order</a></p></div></div>`,
                eventType: upiPending ? 'payment_pending' : 'order_confirmation',
                orderNumber,
                customerId: ordOwnerNotif.customer_id,
                recipientSource: ordOwnerNotif.recipient_source,
            });
        }
        if (ordOwnerNotif.phone) {
            await sendAutoWhatsAppEvent(env, {
                to: ordOwnerNotif.phone,
                subject: upiPending ? `UPI pending — ${orderNumber}` : `Order Confirmed — ${orderNumber}`,
                templateKey: upiPending ? 'payment_pending' : 'order_confirmation',
                text: waBreakdown,
                customerId: ordOwnerNotif.customer_id,
                orderNumber,
                category: 'transactional',
                recipientSource: ordOwnerNotif.recipient_source,
            });
            await sendSmsMessage(env, {
                to: ordOwnerNotif.phone,
                text: `DT Brand's: Order #${orderNumber} ${upiPending ? 'received (UPI confirmation pending)' : 'confirmed'} for ${fmtInr(pricing.total_amount)}. Track: ${url.origin}/track.php?order=${encodeURIComponent(orderNumber)}`,
                eventType: upiPending ? 'payment_pending' : 'order_confirmation',
                category: 'transactional',
                customerId: ordOwnerNotif.customer_id,
                orderNumber,
                recipientSource: ordOwnerNotif.recipient_source,
            }).catch(() => null);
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
}
