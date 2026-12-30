/**
 * This Direct UPI integration requires the merchant to match each credit in the receiving account.
 * The single payment row created by checkout is also the review record.
 */
import { hasAdminPermission, jsonResponse, requireAdminPermission } from './utils.js';

const fail = (status, message) => jsonResponse({ success: false, verified: false, message }, status);
const modes = "('direct_upi','upi_direct','upi')";
const pending = "('pending','authorized','awaiting_verification','rejected','failed')";
const utrPattern = /^\d{12}$/;
export const isDirectUpi = (name) => ['direct_upi', 'upi_direct', 'upi'].includes(String(name || '').toLowerCase());
export const ownsPayment = (session, row) =>
    Number(row.customer_id) > 0
        ? Number(row.customer_id) === Number(session.user?.id)
        : Boolean(session.user?.id && row.session_id && session.sid && row.session_id === session.sid);

function paise(input) {
    const parts = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(input ?? '').trim());
    if (!parts) return 0;
    return Number(parts[1]) * 100 + Number((parts[2] || '').padEnd(2, '0'));
}

const activeOrder = `o.payment_status = 'pending' AND lower(o.payment_method) IN ${modes}
    AND coalesce(o.payment_gateway,'') IN ('','upi','upi_direct','direct_upi')
    AND coalesce(o.gateway_payment_id,'') = '' AND coalesce(o.refunded_amount,0) = 0
    AND coalesce(o.cancelled_at,'') = '' AND lower(o.fulfillment_status) NOT IN ('cancelled','canceled','returned')
    AND lower(o.order_state) NOT IN ('cancelled','canceled','returned','expired','refunded')
    AND (o.expires_at IS NULL OR datetime(o.expires_at) > CURRENT_TIMESTAMP)`;

const joinPayment = `FROM orders o LEFT JOIN payment_transactions t ON t.id = (
    SELECT max(x.id) FROM payment_transactions x
    WHERE x.order_id = o.id AND x.order_number = o.order_number AND lower(x.gateway) IN ${modes})`;

async function readOrder(db, number) {
    return db
        .prepare(
            `SELECT o.id, o.order_number, o.customer_id, o.session_id, o.total_amount,
        o.payment_method, o.payment_status, o.payment_gateway, o.gateway_payment_id, o.fulfillment_status,
        o.utr_reference AS order_utr, o.updated_at, o.order_state, o.cancelled_at, (${activeOrder}) AS payable,
        t.id AS tx_id, t.status AS tx_status, t.amount AS tx_amount, t.currency, t.utr_reference AS tx_utr,
        t.gateway_payment_id AS tx_ref
        ${joinPayment} WHERE o.order_number=? LIMIT 1`
        )
        .bind(number)
        .first();
}

function statusFor(row) {
    const direct = isDirectUpi(row.payment_method);
    const closed =
        !!row.cancelled_at ||
        [row.order_state, row.fulfillment_status].some((v) =>
            ['cancelled', 'canceled', 'returned', 'expired', 'refunded'].includes(String(v).toLowerCase())
        );
    const same =
        paise(row.total_amount) > 0 && paise(row.total_amount) === paise(row.tx_amount) && row.currency === 'INR';
    const verified =
        direct &&
        isDirectUpi(row.payment_gateway) &&
        !closed &&
        same &&
        row.payment_status === 'paid' &&
        ['captured', 'paid'].includes(row.tx_status) &&
        utrPattern.test(row.tx_utr) &&
        row.tx_utr === row.order_utr &&
        row.tx_ref === row.gateway_payment_id &&
        row.tx_ref === row.tx_utr;
    let review = 'awaiting_utr';
    if (verified) review = 'confirmed';
    else if (
        !direct ||
        !row.payable ||
        !same ||
        !['pending', 'authorized', 'awaiting_verification', 'rejected', 'failed'].includes(row.tx_status)
    )
        review = 'hold';
    else if (['failed', 'rejected'].includes(row.tx_status)) review = 'rejected';
    else if (row.tx_utr || row.order_utr) review = 'under_review';
    return {
        success: true,
        verified,
        order_number: row.order_number,
        payment_status: row.payment_status,
        review_status: review,
        amount: Number(row.total_amount),
        currency: 'INR',
        gateway: row.payment_gateway || row.payment_method,
        fulfillment_status: row.fulfillment_status,
        updated_at: row.updated_at || '',
        reference: verified ? row.tx_ref : '',
    };
}

// The tracking link proves knowledge of an order and phone only. Return the
// same review decision as checkout without the bank reference or buyer profile.
export async function directUpiTracking(db, order) {
    const row = await readOrder(db, order.order_number);
    const consistent =
        row &&
        row.id === (order.db_id || order.id) &&
        row.payment_status === order.payment_status &&
        paise(row.total_amount) === paise(order.total_amount) &&
        isDirectUpi(row.payment_method);
    const review = consistent ? statusFor(row).review_status : 'hold';
    return {
        order_number: order.order_number,
        created_at: order.created_at,
        created_at_display: order.created_at_display,
        payment_method: 'direct_upi',
        payment_status: order.payment_status === 'paid' && review !== 'confirmed' ? 'unverified' : order.payment_status,
        upi_review_status: review,
        total_amount: order.total_amount,
        fulfillment_status: order.fulfillment_status,
        order_state: order.order_state,
        courier_name: order.courier_name,
        tracking_number: order.tracking_number,
        tracking_url: /^https:\/\//i.test(order.tracking_url || '') ? order.tracking_url : '',
        shipment_events: (order.shipment_events || [])
            .filter((e) => e.awb_number)
            .map((e) => ({
                event_type: e.event_type,
                created_at_display: e.created_at_display,
                created_at: e.created_at,
            })),
        items: (order.items || []).map(
            ({ image, product_title, sku, variant_color, variant_size, quantity, unit_price, total_price }) => ({
                image,
                product_title,
                sku,
                variant_color,
                variant_size,
                quantity,
                unit_price,
                total_price,
            })
        ),
    };
}

export async function mayIssueUpiIntent(db, number) {
    const row = await readOrder(db, number);
    if (!row || statusFor(row).review_status !== 'awaiting_utr' || row.tx_status !== 'pending') return false;
    const conflict = await db
        .prepare(
            `SELECT 1 FROM stock_reservations WHERE order_id=? AND status='released'
        UNION ALL SELECT 1 FROM payment_transactions WHERE order_id=? AND (status IN ('captured','paid','refunded','partially_refunded')
        OR coalesce(gateway_order_id,'')<>'' OR coalesce(gateway_payment_id,'')<>'') LIMIT 1`
        )
        .bind(row.id, row.id)
        .first();
    return !conflict;
}

export async function paymentStatus(request, url, env, session) {
    if (request.method !== 'GET') return fail(405, 'Use GET for payment status.');
    const number = (url.searchParams.get('order_number') || '').trim().toUpperCase();
    if (!number) return fail(400, 'Order number required.');
    const row = await readOrder(env.DB, number);
    if (!row || !(ownsPayment(session, row) || (await hasAdminPermission(env, session, 'payments', 'view')))) {
        return fail(404, 'Order unavailable. Sign in with the account used at checkout.');
    }
    return jsonResponse(statusFor(row));
}

export async function mayReview(env, session) {
    return (
        (await hasAdminPermission(env, session, 'payments', 'view')) &&
        (await hasAdminPermission(env, session, 'orders', 'approve'))
    );
}

/**
 * Admin-only read summary for /admin/orders/view.php so the Payment Details card
 * can render exact bank-verification controls without duplicating review logic.
 */
export async function directUpiAdminSummary(env, session, orderNumber) {
    if (!session?.isAdmin) return null;
    const number = String(orderNumber || '').trim().toUpperCase();
    if (!number) return null;
    const row = await readOrder(env.DB, number);
    if (!row) return null;
    const state = statusFor(row);
    const canReview =
        (await mayReview(env, session)) &&
        (await hasAdminPermission(env, session, 'payments', 'refund'));
    const amountMatch =
        paise(row.total_amount) > 0 &&
        paise(row.total_amount) === paise(row.tx_amount) &&
        row.currency === 'INR';
    return {
        transaction_id: Number(row.tx_id || 0),
        tx_status: String(row.tx_status || ''),
        tx_amount: Number(row.tx_amount || 0),
        currency: String(row.currency || 'INR'),
        tx_utr: String(row.tx_utr || ''),
        order_utr: String(row.order_utr || ''),
        utr_reference: String(row.tx_utr || row.order_utr || ''),
        gateway_payment_id: String(row.gateway_payment_id || ''),
        review_status: state.review_status,
        verified: state.verified,
        payable: Boolean(row.payable),
        amount_match: amountMatch,
        can_review: Boolean(canReview),
        updated_at: String(row.updated_at || ''),
    };
}

export async function upiQueue(url, env, session) {
    const deny = await requireAdminPermission(env, session, 'payments', 'view');
    if (deny) return deny;
    const term = String(url.searchParams.get('search') || '')
        .trim()
        .toUpperCase()
        .slice(0, 48);
    const rows = await env.DB.prepare(
        `SELECT t.id, o.order_number, o.customer_name, t.gateway,
        t.amount, t.currency, t.status, t.utr_reference, o.total_amount, o.created_at
        ${joinPayment} WHERE ${activeOrder} AND t.status IN ${pending}
        AND (?='' OR instr(o.order_number,?)>0 OR t.utr_reference=?)
        ORDER BY CASE WHEN t.status IN ('authorized','awaiting_verification') THEN 0 ELSE 1 END, t.id DESC LIMIT 101`
    )
        .bind(term, term, term)
        .all();
    return jsonResponse({
        success: true,
        can_review: await mayReview(env, session),
        transactions: rows.results.slice(0, 100),
        more: rows.results.length > 100,
    });
}

export async function changeUpi(request, env, session, body, operation) {
    if (request.method !== 'POST') return fail(405, 'POST required.');
    const submit = operation === 'submit';
    const approve = operation === 'approve';
    const reject = operation === 'reject';
    if (!submit && !approve && !reject) return fail(400, 'Invalid review action.');
    if (!submit && !(await mayReview(env, session))) return fail(403, 'Payment review permission required.');
    const number = String(body.order_number || '')
        .trim()
        .toUpperCase();
    const utr = String(body.utr_reference || body.utr_ref || body.utr || '').trim();
    if (!number || !utrPattern.test(utr)) return fail(400, 'Enter the 12-digit UPI reference for this order.');
    const db = env.DB;
    const row = await readOrder(db, number);
    if (!row || (submit && !ownsPayment(session, row))) return fail(404, 'Order unavailable for this account.');
    const txId = Number(body.transaction_id || body.tx_id || body.id || 0);
    if (!row.tx_id || (!submit && txId !== row.tx_id))
        return fail(409, 'Refresh the payment queue and check this order.');
    if (
        approve &&
        (body.credit_confirmed !== true ||
            !paise(body.credit_amount) ||
            paise(body.credit_amount) !== paise(row.total_amount))
    ) {
        return fail(409, 'Match the exact credit amount and confirm the entry in the receiving account.');
    }
    const state = statusFor(row);
    if (state.verified && !reject && row.tx_utr === utr) return jsonResponse({ ...state, idempotent: true });
    if (state.review_status === 'hold' || !row.payable)
        return fail(409, 'Order or amount changed. Contact support before paying.');
    if (reject && (state.review_status !== 'under_review' || row.tx_utr !== utr))
        return fail(409, 'Review changed. Refresh the queue.');
    if (state.review_status === 'under_review' && (row.tx_utr !== utr || (row.order_utr && row.order_utr !== utr))) {
        return fail(409, 'A different reference is under review. Check the bank entry before proceeding.');
    }
    if (submit && state.review_status === 'under_review' && row.tx_utr === utr && row.order_utr === utr) {
        return jsonResponse({ ...state, idempotent: true });
    }
    if (submit && state.review_status === 'rejected' && row.tx_utr === utr) {
        return fail(409, 'This reference needs correction. Check the UTR or contact support. Do not pay again.');
    }

    // A fresh marker ties every statement to the successful guarded update in THIS D1 batch.
    // A stale read, two reviewers or a duplicate UTR cannot update another order or consume stock.
    const nonce = crypto.randomUUID();
    const next = approve ? 'captured' : reject ? 'rejected' : 'awaiting_verification';
    const actor = submit ? 'customer:' + session.user.id : 'admin:' + session.admin.id;
    const cas = db
        .prepare(
            `UPDATE payment_transactions SET
        utr_reference=?, status=?, gateway_payment_id=?,
        payload_json=json_set(coalesce(nullif(payload_json,''),'{}'),'$.upi_review_id',?)
        WHERE id=? AND order_id=? AND order_number=? AND status=? AND status IN ${pending}
        AND coalesce(utr_reference,'')=? AND currency='INR' AND amount=? AND lower(gateway) IN ${modes}
        AND coalesce(gateway_payment_id,'')='' AND coalesce(gateway_order_id,'')=''
        AND EXISTS (SELECT 1 FROM orders o WHERE o.id=? AND o.order_number=? AND o.total_amount=?
            AND coalesce(o.utr_reference,'')=? AND ${activeOrder})
        AND NOT EXISTS (SELECT 1 FROM payment_transactions x WHERE x.order_id=? AND x.id<>?
            AND (x.status IN ('captured','paid','refunded','partially_refunded') OR coalesce(x.gateway_order_id,'')<>''))
        AND NOT EXISTS (SELECT 1 FROM stock_reservations WHERE order_id=? AND status='released')
        AND (?=1 OR (
            NOT EXISTS (SELECT 1 FROM payment_transactions x WHERE x.id<>? AND (x.utr_reference=? OR x.gateway_payment_id=?)
                AND x.status NOT IN ('rejected','failed'))
            AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.id<>? AND (o.utr_reference=? OR o.gateway_payment_id=?))
        ))`
        )
        .bind(
            utr,
            next,
            approve ? utr : '',
            nonce,
            row.tx_id,
            row.id,
            number,
            row.tx_status,
            row.tx_utr || '',
            row.total_amount,
            row.id,
            number,
            row.total_amount,
            row.order_utr || '',
            row.id,
            row.tx_id,
            row.id,
            reject ? 1 : 0,
            row.tx_id,
            utr,
            utr,
            row.id,
            utr,
            utr
        );
    const guard = `EXISTS (SELECT 1 FROM payment_transactions t WHERE t.id=?
        AND json_extract(t.payload_json,'$.upi_review_id')=?)`;
    const batch = [
        cas,
        db
            .prepare(
                `UPDATE orders SET utr_reference=?, payment_gateway='direct_upi',
            gateway_payment_id=?, payment_status=?, updated_at=CURRENT_TIMESTAMP,
            order_state=CASE WHEN ?=1 AND order_state='awaiting_payment' THEN 'confirmed' ELSE order_state END,
            version=coalesce(version,0)+1 WHERE id=? AND ${guard}`
            )
            .bind(
                reject ? '' : utr,
                approve ? utr : '',
                approve ? 'paid' : 'pending',
                approve ? 1 : 0,
                row.id,
                row.tx_id,
                nonce
            ),
        db
            .prepare(
                `INSERT INTO audit_logs(actor,action,entity_type,entity_id,details,ip_address)
            SELECT ?,?,'order',?,?,? WHERE ${guard}`
            )
            .bind(
                actor,
                'payment_' + operation + '_utr',
                number,
                'Direct UPI / INR ' + Number(row.total_amount).toFixed(2) + ' / UTR ending ' + utr.slice(-4),
                request.headers.get('cf-connecting-ip') || '',
                row.tx_id,
                nonce
            ),
    ];
    if (approve)
        batch.push(
            db
                .prepare(
                    `UPDATE stock_reservations SET status='consumed', consumed_at=CURRENT_TIMESTAMP
        WHERE order_id=? AND status='held' AND ${guard}`
                )
                .bind(row.id, row.tx_id, nonce)
        );
    const [result] = await db.batch(batch);
    const fresh = await readOrder(db, number);
    if (!fresh) return fail(409, 'Order changed. Contact support.');
    const latest = statusFor(fresh);
    if (
        !result.meta.changes &&
        !(
            fresh.tx_utr === utr &&
            ((latest.verified && !reject) ||
                (submit && latest.review_status === 'under_review') ||
                (reject && latest.review_status === 'rejected'))
        )
    ) {
        return fail(409, 'Reference unavailable or payment changed. Check the order and UTR. Do not pay again.');
    }
    return jsonResponse({
        ...latest,
        idempotent: !result.meta.changes,
        message: latest.verified
            ? 'Payment confirmed.'
            : reject
              ? 'Reference returned for correction.'
              : 'Reference received for bank review.',
    });
}
