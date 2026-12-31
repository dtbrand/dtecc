/**
 * Customer Support Tickets Desk Handler (/api/support.php).
 * Extracted from phase2-handlers.js into routes/ to match the modular Workers router topology.
 */

import {
    ensureB2bAndLinkSchema,
    jsonResponse,
    logAudit,
    pushNotification,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';

function requireAdminJson(session, actionLabel) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: `Admin sign-in required to ${actionLabel}.` },
            401
        );
    }
    return null;
}

export async function handleSupportApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'manage customer support tickets');
    if (deny) return deny;
    await ensureB2bAndLinkSchema(env);

    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'list')
        .trim()
        .toLowerCase();

    const supPermMap = {
        list: 'view',
        detail: 'view',
        thread: 'view',
        create: 'create',
        reply: 'edit',
        update_status: 'edit',
        archive: 'edit',
        restore: 'edit',
        delete: 'delete',
    };
    const supPermAct = supPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(env, session, 'support', supPermAct, 'manage support tickets');
    if (denyPerm) return denyPerm;

    const writeActions = new Set(['reply', 'update_status', 'delete', 'archive', 'restore', 'create']);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for support ticket mutations.' }, 405);
    }

    const adminId = Number(session.admin?.id || 0);
    const adminName = String(session.admin?.name || session.admin?.email || 'Support Admin').trim() || 'Support Admin';
    const allowedStatuses = ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'];
    const allowedTransitions = {
        'In Progress': ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
        'Awaiting Customer': ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
        Resolved: ['In Progress', 'Resolved', 'Closed'],
        Closed: ['In Progress', 'Closed'],
    };

    if (action === 'list') {
        const filterStatus = String(url.searchParams.get('status') || body.status || 'all').trim();
        const filterChannel = String(url.searchParams.get('channel') || body.channel || 'all')
            .trim()
            .toLowerCase();
        const searchQ = String(url.searchParams.get('q') || body.q || '')
            .trim()
            .toLowerCase();
        const includeArchived = Boolean(url.searchParams.get('include_archived') || body.include_archived);
        const archFilterSql = includeArchived
            ? 't.deleted_at IS NULL'
            : 't.deleted_at IS NULL AND COALESCE(t.is_archived, 0) = 0';

        let res;
        try {
            res = await env.DB.prepare(
                `SELECT t.id, t.ticket_code, t.customer_id, t.assigned_admin_id, t.channel, t.order_number,
                        t.category, t.message, t.status, t.admin_reply, COALESCE(t.version, 1) AS version,
                        COALESCE(t.is_archived, 0) AS is_archived, t.created_at, t.updated_at,
                        COALESCE(c.name, 'Storefront Buyer') AS customer_name,
                        COALESCE(c.phone, '') AS customer_phone,
                        COALESCE(c.email, '') AS customer_email,
                        COALESCE(c.type, t.channel) AS customer_type,
                        (SELECT COUNT(*) FROM support_messages sm WHERE sm.ticket_id = t.id AND COALESCE(sm.is_internal, 0) = 0) AS message_count,
                        (SELECT sm2.sender_role FROM support_messages sm2 WHERE sm2.ticket_id = t.id AND COALESCE(sm2.is_internal, 0) = 0 ORDER BY sm2.id DESC LIMIT 1) AS last_sender_role,
                        (SELECT sm3.created_at FROM support_messages sm3 WHERE sm3.ticket_id = t.id AND COALESCE(sm3.is_internal, 0) = 0 ORDER BY sm3.id DESC LIMIT 1) AS last_message_at
                 FROM support_tickets t
                 LEFT JOIN customers c ON c.id = t.customer_id
                 WHERE ${archFilterSql}
                 ORDER BY t.updated_at DESC, t.id DESC
                 LIMIT 250`
            ).all();
        } catch {
            return jsonResponse(
                { success: false, source_state: 'UNAVAILABLE', message: 'Support storage unavailable.' },
                503
            );
        }
        const allRows = res.results || [];
        let openCount = 0;
        let resolvedCount = 0;
        let aiHandoffCount = 0;
        const tickets = [];

        for (const row of allRows) {
            const stLower = String(row.status || 'In Progress')
                .trim()
                .toLowerCase();
            const chLower = String(row.channel || 'wholesale')
                .trim()
                .toLowerCase();
            const catLower = String(row.category || '')
                .trim()
                .toLowerCase();
            if (stLower === 'resolved' || stLower === 'closed') resolvedCount++;
            else openCount++;
            if (chLower === 'storefront' || catLower.includes('ai') || catLower.includes('handoff')) aiHandoffCount++;

            if (filterStatus && filterStatus.toLowerCase() !== 'all' && stLower !== filterStatus.toLowerCase())
                continue;
            if (filterChannel && filterChannel !== 'all' && chLower !== filterChannel) continue;
            if (searchQ) {
                const hay = [
                    row.ticket_code,
                    row.order_number,
                    row.category,
                    row.message,
                    row.admin_reply,
                    row.customer_name,
                    row.customer_phone,
                    row.customer_email,
                ]
                    .map((v) => String(v || ''))
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(searchQ)) continue;
            }
            tickets.push(row);
        }

        return jsonResponse({
            success: true,
            source_state: allRows.length === 0 ? 'EMPTY' : 'REAL_DATA',
            tickets,
            kpis: {
                total: allRows.length,
                open_count: openCount,
                resolved_count: resolvedCount,
                ai_handoff_count: aiHandoffCount,
            },
        });
    }

    if (action === 'detail' || action === 'thread') {
        const tid = Number(url.searchParams.get('id') || body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const tkt = await env.DB.prepare(
            `SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             WHERE t.id = ? AND t.deleted_at IS NULL LIMIT 1`
        )
            .bind(tid)
            .first();
        if (!tkt) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        const msgsRes = await env.DB.prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC')
            .bind(tid)
            .all()
            .catch(() => ({ results: [] }));
        let messages = msgsRes.results || [];
        if (messages.length === 0 && String(tkt.message || '').trim()) {
            messages = [
                {
                    id: 0,
                    ticket_id: tid,
                    sender_role: 'customer',
                    sender_id: Number(tkt.customer_id || 0),
                    sender_name: String(tkt.customer_name || 'Customer'),
                    message: String(tkt.message),
                    is_internal: 0,
                    delivery_status: 'received',
                    created_at: tkt.created_at || '',
                },
            ];
        }
        return jsonResponse({ success: true, ticket: tkt, messages });
    }

    if (action === 'reply' || action === 'update_status') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT * FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        const currentStatus = String(existing.status || 'In Progress').trim() || 'In Progress';
        const isInternal = Boolean(body.is_internal);
        const replyText = String(body.admin_reply ?? body.reply ?? body.message ?? '').trim();
        if (action === 'reply' && !replyText) {
            return jsonResponse({ success: false, message: 'Reply message is required.' }, 400);
        }

        const rawStatus = body.status !== undefined && body.status !== null ? String(body.status).trim() : '';
        let nextStatus = currentStatus;
        if (rawStatus !== '') {
            if (!allowedStatuses.includes(rawStatus)) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'invalid_status',
                        allowed_statuses: allowedStatuses,
                        message: `Invalid ticket status '${rawStatus}'.`,
                    },
                    400
                );
            }
            nextStatus = rawStatus;
        } else if (action === 'update_status') {
            return jsonResponse({ success: false, error: 'status_required', message: 'Status is required.' }, 400);
        } else if (!isInternal && currentStatus === 'In Progress') {
            nextStatus = 'Awaiting Customer';
        }

        const allowedNext = allowedTransitions[currentStatus] || allowedStatuses;
        if (nextStatus !== currentStatus && !allowedNext.includes(nextStatus)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'invalid_status_transition',
                    current_status: currentStatus,
                    requested_status: nextStatus,
                    message: `Invalid ticket status transition from '${currentStatus}' to '${nextStatus}'.`,
                },
                409
            );
        }

        const curVer = Number(existing.version || 1);
        const expVer =
            body.expected_version !== undefined && body.expected_version !== '' && body.expected_version !== null
                ? Number(body.expected_version)
                : null;
        if (expVer !== null && expVer !== curVer) {
            return jsonResponse(
                {
                    success: false,
                    error: 'version_conflict',
                    current_version: curVer,
                    message: 'Ticket changed concurrently; reload before updating.',
                },
                409
            );
        }

        const finalReply = replyText && !isInternal ? replyText : String(existing.admin_reply || '');
        const assignedId =
            body.assigned_admin_id && Number(body.assigned_admin_id) > 0
                ? Number(body.assigned_admin_id)
                : existing.assigned_admin_id || null;

        const updSql =
            expVer !== null
                ? 'UPDATE support_tickets SET admin_reply = ?, status = ?, assigned_admin_id = ?, version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL AND COALESCE(version, 1) = ?'
                : 'UPDATE support_tickets SET admin_reply = ?, status = ?, assigned_admin_id = ?, version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL';
        const updBinds =
            expVer !== null
                ? [finalReply, nextStatus, assignedId, tid, expVer]
                : [finalReply, nextStatus, assignedId, tid];

        const batchStmts = [env.DB.prepare(updSql).bind(...updBinds)];
        if (replyText) {
            batchStmts.push(
                env.DB.prepare(
                    'INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, ?, ?)'
                ).bind(
                    tid,
                    'admin',
                    adminId,
                    adminName,
                    replyText,
                    isInternal ? 1 : 0,
                    isInternal ? 'internal_note' : 'recorded'
                )
            );
        }
        const batchOut = await env.DB.batch(batchStmts);
        if (Number(batchOut?.[0]?.meta?.changes || 0) !== 1) {
            return jsonResponse(
                { success: false, error: 'version_conflict', message: 'Concurrent ticket modification detected.' },
                409
            );
        }

        await logAudit(
            env,
            session.admin?.email || 'admin',
            isInternal ? 'internal_note_support_ticket' : 'reply_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            JSON.stringify({ status: nextStatus, is_internal: isInternal }),
            request
        );
        if (!isInternal && Number(existing.customer_id || 0) > 0) {
            const notifMsg = replyText
                ? replyText.slice(0, 160)
                : `Ticket status updated to ${nextStatus}.`;
            const targetPath =
                existing.channel === 'wholesale'
                    ? '/wholesale.php?tab=support'
                    : existing.channel === 'retailer'
                      ? '/retailer.php?tab=support'
                      : existing.channel === 'reseller'
                        ? '/reseller.php?tab=support'
                        : '/account.php';
            await pushNotification(env, {
                customer_id: Number(existing.customer_id),
                type: 'support',
                title: `Concierge Reply on #${existing.ticket_code}`,
                message: notifMsg,
                link: targetPath,
            });
        }

        const updated = await env.DB.prepare(
            `SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             WHERE t.id = ? LIMIT 1`
        )
            .bind(tid)
            .first();
        const msgsRes = await env.DB.prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC')
            .bind(tid)
            .all()
            .catch(() => ({ results: [] }));

        return jsonResponse({
            success: true,
            ticket: updated,
            messages: msgsRes.results || [],
            is_internal: isInternal,
            message: `Ticket ${existing.ticket_code} updated cleanly (${nextStatus}).`,
        });
    }

    if (action === 'archive') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT id, ticket_code FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        await env.DB.prepare(
            'UPDATE support_tickets SET is_archived = 1, archived_at = CURRENT_TIMESTAMP, archived_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(adminId, tid)
            .run();
        return jsonResponse({
            success: true,
            archived_id: tid,
            message: `Support ticket ${existing.ticket_code} archived cleanly.`,
        });
    }

    if (action === 'restore') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare('SELECT id, ticket_code FROM support_tickets WHERE id = ? LIMIT 1')
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        await env.DB.prepare(
            'UPDATE support_tickets SET deleted_at = NULL, is_archived = 0, archived_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(tid)
            .run();
        return jsonResponse({
            success: true,
            restored_id: tid,
            message: `Support ticket ${existing.ticket_code} restored.`,
        });
    }

    if (action === 'delete') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT id, ticket_code, order_number, category, status FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        const hardDelete = Boolean(body.hard_delete || body.permanent);
        let deleteMode = 'soft_archive';
        if (hardDelete) {
            const ordNo = String(existing.order_number || '').trim();
            const catLower = String(existing.category || '').toLowerCase();
            let hasOrd = false;
            if (ordNo && ordNo.toLowerCase() !== 'general') {
                const oChk = await env.DB.prepare('SELECT id FROM orders WHERE order_number = ? LIMIT 1')
                    .bind(ordNo)
                    .first();
                hasOrd = Boolean(oChk);
            }
            if (hasOrd || catLower.includes('dispute') || catLower.includes('refund') || catLower.includes('return')) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'dispute_evidence_protected',
                        message:
                            'Dispute/order-linked ticket evidence cannot be permanently deleted; use archive instead.',
                    },
                    409
                );
            }
            await env.DB.prepare('DELETE FROM support_messages WHERE ticket_id = ?').bind(tid).run().catch(() => null);
            await env.DB.prepare('DELETE FROM support_tickets WHERE id = ?').bind(tid).run();
            deleteMode = 'permanent';
        } else {
            await env.DB.prepare(
                'UPDATE support_tickets SET deleted_at = CURRENT_TIMESTAMP, is_archived = 1, archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP), archived_by = COALESCE(archived_by, ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            )
                .bind(adminId, tid)
                .run();
        }
        await logAudit(
            env,
            session.admin?.email || 'admin',
            deleteMode === 'soft_archive' ? 'archive_delete_support_ticket' : 'delete_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            `Removed via ${deleteMode}`,
            request
        );

        return jsonResponse({
            success: true,
            deleted_id: tid,
            mode: deleteMode,
            message:
                deleteMode === 'soft_archive'
                    ? `Support ticket ${existing.ticket_code} archived safely.`
                    : `Support ticket ${existing.ticket_code} deleted.`,
        });
    }

    if (action === 'create') {
        const cid = Number(body.customer_id || 0);
        const channel =
            String(body.channel || 'wholesale')
                .trim()
                .toLowerCase() || 'wholesale';
        const orderNo = String(body.order_number || '').trim() || 'General';
        const category = String(body.category || 'General Query').trim() || 'General Query';
        const message = String(body.message || '').trim();
        if (cid <= 0 || !message) {
            return jsonResponse({ success: false, message: 'Valid customer_id and ticket message are required.' }, 400);
        }
        const tmpCode = `TCK-TMP-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
        const ins = await env.DB.prepare(
            "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status, version) VALUES (?, ?, ?, ?, ?, ?, 'In Progress', 1)"
        )
            .bind(tmpCode, cid, channel, orderNo, category, message)
            .run();
        const tid = Number(ins.meta?.last_row_id || 0);
        const code = `TCK-${1000 + tid}`;
        await env.DB.prepare('UPDATE support_tickets SET ticket_code = ? WHERE id = ?').bind(code, tid).run();
        await env.DB.prepare(
            'INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, 0, ?)'
        )
            .bind(tid, 'customer', cid, `Customer #${cid}`, message, 'received')
            .run()
            .catch(() => null);
        return jsonResponse(
            { success: true, id: code, db_id: tid, message: `Support ticket #${code} created cleanly.` },
            201
        );
    }

    return jsonResponse({ success: false, message: 'Unknown support action.' }, 400);
}
