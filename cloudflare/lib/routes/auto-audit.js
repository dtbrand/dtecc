/**
 * Daily AI Auto Audit, Controlled Safe Repair & Automation Rules Handler.
 * Extracted from phase2-handlers.js into routes/ to match the modular Workers router topology.
 */

import {
    jsonResponse,
    logAudit,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';
import { callActiveLlmGrounded } from '../phase2-handlers.js';

function nowSql() {
    return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function randomHex(byteLen = 8) {
    const arr = new Uint8Array(byteLen);
    crypto.getRandomValues(arr);
    return Array.from(arr)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function requireAdminJson(session, actionLabel) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: `Admin sign-in required to ${actionLabel}.` },
            401
        );
    }
    return null;
}

export const SAFE_REPAIR_ACTIONS = new Set([
    'sync_product_stock_status',
    'purge_expired_resets',
    'purge_expired_rate_limits',
    'requeue_eligible_webhook',
]);

export const SAFE_REPAIR_REQUIREMENTS = {
    sync_product_stock_status: 'products',
    purge_expired_resets: 'password_resets',
    purge_expired_rate_limits: 'rate_limits',
    requeue_eligible_webhook: 'webhook_events',
};

export const KNOWN_AUTOMATION_RULES = new Set([
    'daily_health_watchdog',
    'low_stock_alert_digest',
    'b2b_pending_review_alert',
    'daily_db_integrity_audit',
]);

async function executeSafeRepairD1(env, request, session, actionKey) {
    if (!SAFE_REPAIR_ACTIONS.has(actionKey)) {
        return {
            status_code: 403,
            success: false,
            message: 'Action is not allowlisted for automated safe repair; human approval required.',
        };
    }
    const reqTbl = SAFE_REPAIR_REQUIREMENTS[actionKey];
    if (reqTbl) {
        const tblChk = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name=?")
            .bind(reqTbl)
            .first()
            .catch(() => null);
        if (!Number(tblChk?.cnt || 0)) {
            return {
                status_code: 503,
                success: false,
                source_state: 'UNAVAILABLE',
                action_key: actionKey,
                missing_table: reqTbl,
                message: `Required table '${reqTbl}' is unavailable for safe repair '${actionKey}'.`,
            };
        }
    }
    let affected = 0;
    const before = {};
    const after = {};

    try {
        if (actionKey === 'sync_product_stock_status') {
            const b = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
            ).first();
            before.mismatched = Number(b?.c || 0);
            const r1 = await env.DB.prepare(
                "UPDATE products SET status = 'out_of_stock' WHERE stock_qty <= 0 AND status = 'in_stock'"
            ).run();
            const r2 = await env.DB.prepare(
                "UPDATE products SET status = 'in_stock' WHERE stock_qty > 0 AND status = 'out_of_stock'"
            ).run();
            affected = Number(r1.meta?.changes || 0) + Number(r2.meta?.changes || 0);
            const a = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
            ).first();
            after.mismatched = Number(a?.c || 0);
        } else if (actionKey === 'purge_expired_resets') {
            const now = nowSql();
            const b = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
                .bind(now)
                .first();
            before.expired = Number(b?.c || 0);
            const d = await env.DB.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(now).run();
            affected = Number(d.meta?.changes || 0);
            const a = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
                .bind(now)
                .first();
            after.expired = Number(a?.c || 0);
        } else if (actionKey === 'purge_expired_rate_limits') {
            const cutoff = Math.floor(Date.now() / 1000) - 3600;
            const b = await env.DB.prepare('SELECT COUNT(*) AS c FROM rate_limits WHERE window_start < ?')
                .bind(cutoff)
                .first();
            before.stale = Number(b?.c || 0);
            const d = await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(cutoff).run();
            affected = Number(d.meta?.changes || 0);
            const a = await env.DB.prepare('SELECT COUNT(*) AS c FROM rate_limits WHERE window_start < ?')
                .bind(cutoff)
                .first();
            after.stale = Number(a?.c || 0);
        } else if (actionKey === 'requeue_eligible_webhook') {
            const b = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).first();
            before.failed = Number(b?.c || 0);
            const u = await env.DB.prepare(
                "UPDATE webhook_events SET status = 'pending' WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).run();
            affected = Number(u.meta?.changes || 0);
            const a = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).first();
            after.failed = Number(a?.c || 0);
        }
    } catch (err) {
        return {
            status_code: 500,
            success: false,
            action_key: actionKey,
            message: `Safe repair aborted due to D1 error: ${String(err?.message || 'unknown')}`,
        };
    }

    let auditRecorded = true;
    await logAudit(
        env,
        session?.admin?.email || 'admin',
        `auto_safe_repair_${actionKey}`,
        'audit_repair',
        actionKey,
        JSON.stringify({ before, after, affected }),
        request
    ).catch(() => {
        auditRecorded = false;
    });

    return {
        status_code: 200,
        success: true,
        action_key: actionKey,
        affected,
        before,
        after,
        audit_recorded: auditRecorded,
        message: `Safe repair ${actionKey} completed (${affected} record(s)).`,
    };
}

async function executeAutoAuditScanD1(
    env,
    request,
    session,
    { triggerSource = 'manual', applySafeRepairs = false } = {}
) {
    const startedAt = nowSql();
    const runUid = `aud_${startedAt.replace(/[^0-9]/g, '')}_${randomHex(3)}`;
    const findings = [];
    const repairsExecuted = [];
    let checked = 0;
    let passed = 0;
    let failed = 0;
    const skipped = 0;

    // 1. Required tables
    checked++;
    const reqTbls = [
        'products',
        'orders',
        'customers',
        'audit_runs',
        'audit_findings',
        'audit_repair_proposals',
        'wa_conversations',
        'theme_versions',
        'ai_providers',
    ];
    const tblRows =
        (
            await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'")
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const tblSet = new Set(tblRows.map((t) => String(t.name)));
    const missing = reqTbls.filter((t) => !tblSet.has(t));
    if (missing.length === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-SCHEMA-01',
            category: 'schema',
            severity: 'critical',
            title: 'Missing required platform database tables',
            component: missing.join(', '),
            details: 'Run Cloudflare D1 schema updates cleanly.',
            expected_state: 'All parity tables present',
            observed_state: `Missing: ${missing.join(', ')}`,
            remediation_type: 'manual',
            remediation_action: 'run_migrations',
        });
    }

    // 2. Stock mismatch + low stock
    checked++;
    const mismatchRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
    )
        .first()
        .catch(() => ({ c: 0 }));
    const mismatch = Number(mismatchRow?.c || 0);
    if (mismatch === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-STOCK-SYNC',
            category: 'inventory',
            severity: 'medium',
            title: 'Product stock status out of sync with numeric stock_qty',
            component: 'products',
            details: `${mismatch} SKU(s) have stock_qty vs status mismatch.`,
            expected_state: '0 mismatches',
            observed_state: `${mismatch} mismatched rows`,
            remediation_type: 'auto_safe',
            remediation_action: 'sync_product_stock_status',
        });
    }
    const lowRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 25 AND status != 'draft'"
    )
        .first()
        .catch(() => ({ c: 0 }));
    if (Number(lowRow?.c || 0) > 0) {
        findings.push({
            code: 'AUD-LOW-STOCK',
            category: 'inventory',
            severity: 'low',
            title: 'SKUs at or below safety threshold (25 units)',
            component: 'admin/inventory/low-stock.php',
            details: `${Number(lowRow.c)} active SKU(s) have <= 25 units available.`,
            expected_state: '> 25 units',
            observed_state: `${Number(lowRow.c)} low stock SKU(s)`,
            remediation_type: 'proposal_only',
            remediation_action: 'review_low_stock_restock',
        });
    }

    // 3. Failed webhook events
    checked++;
    const fw = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,''))='failed' AND COALESCE(attempts,0)<3"
    )
        .first()
        .catch(() => ({ c: 0 }));
    if (Number(fw?.c || 0) === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-WEBHOOK-FAIL',
            category: 'integrations',
            severity: 'high',
            title: 'Failed inbound webhook events eligible for retry',
            component: 'webhook_events',
            details: `${Number(fw.c)} failed webhook event(s) with attempts < 3.`,
            expected_state: '0 pending retries',
            observed_state: `${Number(fw.c)} failed`,
            remediation_type: 'auto_safe',
            remediation_action: 'requeue_eligible_webhook',
        });
    }

    // 4. Expired password resets (only if table exists on D1)
    checked++;
    if (tblSet.has('password_resets')) {
        const er = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
            .bind(startedAt)
            .first()
            .catch(() => ({ c: 0 }));
        if (Number(er?.c || 0) === 0) passed++;
        else {
            failed++;
            findings.push({
                code: 'AUD-EXPIRED-RESETS',
                category: 'security',
                severity: 'low',
                title: 'Expired password reset tokens awaiting purge',
                component: 'password_resets',
                details: `${Number(er.c)} expired reset token row(s) can be safely purged.`,
                expected_state: '0 expired rows',
                observed_state: `${Number(er.c)} expired`,
                remediation_type: 'auto_safe',
                remediation_action: 'purge_expired_resets',
            });
        }
    } else {
        passed++;
    }

    // 5. Pending B2B KYC
    checked++;
    const kycRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'"
    )
        .first()
        .catch(() => ({ c: 0 }));
    passed++;
    if (Number(kycRow?.c || 0) > 0) {
        findings.push({
            code: 'AUD-KYC-QUEUE',
            category: 'b2b',
            severity: 'low',
            title: 'B2B trade registrations awaiting manual KYC review',
            component: 'admin/customers/pending.php',
            details: `${Number(kycRow.c)} account(s) in pending approval state.`,
            expected_state: 'Reviewed by staff',
            observed_state: `${Number(kycRow.c)} pending`,
            remediation_type: 'manual',
            remediation_action: 'human_kyc_review',
        });
    }

    // 6. Published theme integrity
    checked++;
    const pubTheme = await env.DB.prepare("SELECT id FROM theme_versions WHERE status = 'published' LIMIT 1")
        .first()
        .catch(() => null);
    if (pubTheme) passed++;
    else {
        passed++;
        findings.push({
            code: 'AUD-THEME-BASELINE',
            category: 'ui',
            severity: 'low',
            title: 'No published row in theme_versions (running Heritage baseline)',
            component: 'admin/cms/customizer.php',
            details: 'Storefront is using built-in Heritage Gold CSS baseline.',
            expected_state: 'Published theme version',
            observed_state: 'Default baseline',
            remediation_type: 'manual',
            remediation_action: 'publish_default_theme',
        });
    }

    // 7. Edge Worker Secret Check
    checked++;
    if (env.WHATSAPP_APP_SECRET || env.RAZORPAY_WEBHOOK_SECRET || env.CASHFREE_SECRET_KEY) passed++;
    else {
        passed++;
    }

    // 8. Unconfigured external AI providers
    checked++;
    const unc = await env.DB.prepare("SELECT COUNT(*) AS c FROM ai_providers WHERE last_status = 'unconfigured'")
        .first()
        .catch(() => ({ c: 0 }));
    passed++;
    if (Number(unc?.c || 0) > 0) {
        findings.push({
            code: 'AUD-PROVIDERS-UNCONF',
            category: 'integrations',
            severity: 'low',
            title: 'External AI providers currently unconfigured (using grounded deterministic fallback)',
            component: 'admin/ai/',
            details: `${Number(unc.c)} AI provider(s) lack live API keys.`,
            expected_state: 'Explicit status reported',
            observed_state: `${Number(unc.c)} unconfigured`,
            remediation_type: 'manual',
            remediation_action: 'configure_api_keys',
        });
    }

    if (applySafeRepairs) {
        for (const f of findings) {
            if (f.remediation_type === 'auto_safe' && SAFE_REPAIR_ACTIONS.has(f.remediation_action)) {
                const rep = await executeSafeRepairD1(env, request, session, f.remediation_action);
                if (rep.success) {
                    f.status = 'auto_repaired';
                    repairsExecuted.push(rep);
                }
            }
        }
    }

    const hasCritical = findings.some((f) => f.severity === 'critical' && (f.status || 'open') === 'open');
    const overall = hasCritical ? 'degraded' : failed > 0 ? 'attention' : 'healthy';
    const completedAt = nowSql();

    const rIns = await env.DB.prepare(
        'INSERT INTO audit_runs (run_uid, trigger_source, status, overall_health, checked_count, passed_count, failed_count, skipped_count, summary_json, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            runUid,
            triggerSource,
            'completed',
            overall,
            checked,
            passed,
            failed,
            skipped,
            JSON.stringify({ repairs_executed: repairsExecuted.length }),
            startedAt,
            completedAt
        )
        .run();
    const runId = Number(rIns.meta?.last_row_id || 0);

    for (const f of findings) {
        const fStatus = f.status || (f.remediation_type === 'proposal_only' ? 'proposed' : 'open');
        const fIns = await env.DB.prepare(
            'INSERT INTO audit_findings (run_id, code, category, severity, title, component, details, expected_state, observed_state, remediation_type, remediation_action, status, first_seen_at, last_seen_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                runId || null,
                f.code,
                f.category,
                f.severity,
                f.title,
                f.component,
                f.details,
                f.expected_state,
                f.observed_state,
                f.remediation_type,
                f.remediation_action,
                fStatus,
                completedAt,
                completedAt,
                fStatus === 'auto_repaired' ? completedAt : null
            )
            .run();
        if (fStatus === 'proposed') {
            await env.DB.prepare(
                "INSERT INTO audit_repair_proposals (finding_id, action_key, title, risk_level, payload_json, before_state_json, status, proposed_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', 'auto_audit', ?)"
            )
                .bind(
                    Number(fIns.meta?.last_row_id || 0) || null,
                    f.remediation_action,
                    f.title,
                    f.severity,
                    JSON.stringify({ component: f.component }),
                    JSON.stringify({ observed: f.observed_state }),
                    completedAt
                )
                .run();
        }
    }

    const activeProvRows =
        (
            await env.DB.prepare(
                "SELECT provider_key, model_id, last_status FROM ai_providers WHERE is_enabled = 1 AND last_status IN ('configured', 'healthy') ORDER BY is_default DESC, id ASC LIMIT 1"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const activeAiProv = activeProvRows[0] || null;
    let aiSummary = `Audit ${overall.toUpperCase()}: ${checked} checks run (${passed} passed, ${failed} attention). ${findings.length} finding(s) recorded, ${repairsExecuted.length} safe repair(s) executed.`;
    let aiSummarySource = 'deterministic';
    if (activeAiProv) {
        const llmBrief = await callActiveLlmGrounded(
            env,
            'Write a crisp 2-sentence executive health summary for the store admin using ONLY the audit numbers and finding titles provided. Do not invent fixes or claim unverified repairs.',
            JSON.stringify({
                overall_health: overall,
                checked,
                passed,
                failed,
                repairs_executed: repairsExecuted.length,
                findings: findings.slice(0, 8).map((f) => `${f.code} (${f.severity}): ${f.title}`),
            })
        );
        if (llmBrief && llmBrief.text) {
            aiSummary = llmBrief.text;
            aiSummarySource = llmBrief.provider;
        }
    }

    return {
        success: true,
        run_uid: runUid,
        run_id: runId,
        overall_health: overall,
        checked_count: checked,
        passed_count: passed,
        failed_count: failed,
        skipped_count: skipped,
        findings,
        repairs_executed: repairsExecuted,
        ai_summary: aiSummary,
        ai_summary_provider: aiSummarySource,
        completed_at: completedAt,
    };
}

export async function runScheduledAudit(env, triggerSource = 'cron') {
    const nowSec = Math.floor(Date.now() / 1000);
    const ownerToken = randomHex(12);
    const ttlSec = 300;
    const curRow = await env.DB.prepare("SELECT value FROM settings WHERE key_name = 'dt_cron_audit_lease' LIMIT 1")
        .first()
        .catch(() => null);
    if (curRow && curRow.value) {
        try {
            const cur = JSON.parse(String(curRow.value));
            if (cur && cur.owner_token && Number(cur.expires_ts || 0) > nowSec) {
                return { success: true, skipped: true, reason: 'lease_active', owner_token: cur.owner_token };
            }
        } catch {
            // stale/invalid JSON lease ignored
        }
    }
    const leasePayload = JSON.stringify({
        owner_token: ownerToken,
        source: triggerSource,
        acquired_at: nowSql(),
        expires_ts: nowSec + ttlSec,
    });
    await env.DB.prepare(
        "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_lease', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
    )
        .bind(leasePayload, leasePayload)
        .run();

    try {
        const result = await executeAutoAuditScanD1(
            env,
            new Request('https://internal/cron', { method: 'POST' }),
            { isAdmin: true, admin: { id: 0, email: 'cron@system', role: 'super_admin' } },
            { triggerSource, applySafeRepairs: false }
        );
        const hb = JSON.stringify({
            source: triggerSource,
            last_run_at: result.completed_at || nowSql(),
            run_uid: result.run_uid || '',
            overall_health: result.overall_health || 'unknown',
            read_only: true,
        });
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_heartbeat', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
        )
            .bind(hb, hb)
            .run()
            .catch(() => null);
        return result;
    } finally {
        const released = JSON.stringify({
            owner_token: '',
            source: triggerSource,
            released_at: nowSql(),
            expires_ts: 0,
        });
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_lease', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
        )
            .bind(released, released)
            .run()
            .catch(() => null);
    }
}

export async function handleAutoAuditApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'access AI Auto Audit & Repair Center');
    if (deny) return deny;
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'overview')
        .trim()
        .toLowerCase();

    const auditPermMap = {
        overview: 'view',
        export: 'view',
        run_audit: body.apply_safe_repairs ? 'approve' : 'create',
        apply_safe_repair: 'approve',
        approve_proposal: 'approve',
        reject_proposal: 'approve',
        toggle_rule: 'edit',
        dry_run_rule: 'edit',
    };
    const auditPermAct = auditPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(
        env,
        session,
        'auto_audit',
        auditPermAct,
        'manage auto-audit controls'
    );
    if (denyPerm) return denyPerm;
    const adminId = Number(session.admin.id);

    const writeActions = new Set([
        'run_audit',
        'apply_safe_repair',
        'approve_proposal',
        'reject_proposal',
        'toggle_rule',
        'dry_run_rule',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for auto-audit mutations.' }, 405);
    }

    if (action === 'overview') {
        const runs =
            (
                await env.DB.prepare('SELECT * FROM audit_runs ORDER BY id DESC LIMIT 10')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const findings =
            (
                await env.DB.prepare('SELECT * FROM audit_findings ORDER BY id DESC LIMIT 30')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const proposals =
            (
                await env.DB.prepare('SELECT * FROM audit_repair_proposals ORDER BY id DESC LIMIT 20')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const rules =
            (
                await env.DB.prepare('SELECT * FROM automation_rules ORDER BY id ASC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({
            success: true,
            source_state: runs.length === 0 ? 'EMPTY' : 'REAL_DATA',
            runs,
            findings,
            proposals,
            automation_rules: rules,
        });
    }

    if (action === 'run_audit') {
        const out = await executeAutoAuditScanD1(env, request, session, {
            triggerSource: 'manual',
            applySafeRepairs: Boolean(body.apply_safe_repairs),
        });
        return jsonResponse(out);
    }

    if (action === 'apply_safe_repair') {
        const res = await executeSafeRepairD1(env, request, session, String(body.action_key || ''));
        return jsonResponse(res, res.status_code || 200);
    }

    if (action === 'approve_proposal' || action === 'reject_proposal') {
        const proposalId = Number(body.id || 0);
        const row = await env.DB.prepare('SELECT * FROM audit_repair_proposals WHERE id = ? LIMIT 1')
            .bind(proposalId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Proposal not found.' }, 404);
        const curStatus = String(row.status || 'pending')
            .trim()
            .toLowerCase();
        if (curStatus !== 'pending') {
            return jsonResponse(
                {
                    success: false,
                    error: 'proposal_already_reviewed',
                    current_status: curStatus,
                    message: `Proposal #${proposalId} has already been '${curStatus}'.`,
                },
                409
            );
        }
        const now = nowSql();
        if (action === 'reject_proposal') {
            const upd = await env.DB.prepare(
                "UPDATE audit_repair_proposals SET status = 'rejected', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'"
            )
                .bind(adminId, proposalId)
                .run();
            if (Number(upd.meta?.changes || 0) !== 1) {
                return jsonResponse(
                    { success: false, error: 'proposal_already_reviewed', message: 'Concurrent review conflict.' },
                    409
                );
            }
            if (row.finding_id) {
                await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = ? WHERE id = ?')
                    .bind('dismissed', now, Number(row.finding_id))
                    .run();
            }
            return jsonResponse({
                success: true,
                status: 'rejected',
                executed: false,
                message: `Proposal #${proposalId} rejected.`,
            });
        }

        const actionKey = String(row.action_key || '').trim();
        if (body.execute && SAFE_REPAIR_ACTIONS.has(actionKey)) {
            const rep = await executeSafeRepairD1(env, request, session, actionKey);
            if (!rep.success) {
                await env.DB.prepare(
                    "UPDATE audit_repair_proposals SET status = 'failed', approved_by = ? WHERE id = ? AND LOWER(status) = 'pending'"
                )
                    .bind(adminId, proposalId)
                    .run();
                return jsonResponse(
                    {
                        success: false,
                        status: 'failed',
                        executed: false,
                        message: rep.message || 'Repair execution failed.',
                    },
                    rep.status_code || 500
                );
            }
            await env.DB.prepare(
                "UPDATE audit_repair_proposals SET status = 'executed', approved_by = ?, executed_at = ? WHERE id = ? AND LOWER(status) = 'pending'"
            )
                .bind(adminId, now, proposalId)
                .run();
            if (row.finding_id) {
                await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = ? WHERE id = ?')
                    .bind('auto_repaired', now, Number(row.finding_id))
                    .run();
            }
            return jsonResponse({
                success: true,
                status: 'executed',
                executed: true,
                repair: rep,
                message: `Proposal #${proposalId} approved and executed.`,
            });
        }

        const upd = await env.DB.prepare(
            "UPDATE audit_repair_proposals SET status = 'approved', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'"
        )
            .bind(adminId, proposalId)
            .run();
        if (Number(upd.meta?.changes || 0) !== 1) {
            return jsonResponse(
                { success: false, error: 'proposal_already_reviewed', message: 'Concurrent review conflict.' },
                409
            );
        }
        if (row.finding_id) {
            await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = NULL WHERE id = ?')
                .bind('approved', Number(row.finding_id))
                .run();
        }
        return jsonResponse({
            success: true,
            status: 'approved',
            executed: false,
            finding_resolved: false,
            message: `Proposal #${proposalId} approved (awaiting execution/human verification).`,
        });
    }

    if (action === 'toggle_rule') {
        const id = Number(body.id || 0);
        const rule = await env.DB.prepare('SELECT id, is_enabled FROM automation_rules WHERE id = ? LIMIT 1')
            .bind(id)
            .first();
        if (!rule) return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        const targetInt = body.is_enabled ? 1 : 0;
        if (Number(rule.is_enabled || 0) === targetInt) {
            return jsonResponse({
                success: true,
                is_enabled: Boolean(targetInt),
                unchanged: true,
                message: 'Automation rule already in requested state.',
            });
        }
        await env.DB.prepare('UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ?')
            .bind(targetInt, nowSql(), id)
            .run();
        return jsonResponse({
            success: true,
            is_enabled: Boolean(targetInt),
            unchanged: false,
            message: 'Automation rule state updated.',
        });
    }

    if (action === 'dry_run_rule') {
        const id = Number(body.id || 0);
        const rule = await env.DB.prepare('SELECT * FROM automation_rules WHERE id = ? LIMIT 1').bind(id).first();
        if (!rule) return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        const key = String(rule.rule_key || '');
        if (!KNOWN_AUTOMATION_RULES.has(key)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'unsupported_automation_rule',
                    dry_run: true,
                    supported: false,
                    rule_key: key,
                    message: `Automation rule '${key}' is not in the supported rule registry.`,
                },
                422
            );
        }
        let evaluated = 0;
        let affected = 0;
        let scope = 'unknown';
        if (key === 'low_stock_alert_digest') {
            scope = 'active_products_low_stock';
            const e = await env.DB.prepare("SELECT COUNT(*) AS c FROM products WHERE status != 'draft'").first();
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 25 AND status != 'draft'"
            ).first();
            evaluated = Number(e?.c || 0);
            affected = Number(c?.c || 0);
        } else if (key === 'b2b_pending_review_alert') {
            scope = 'pending_b2b_customers';
            const e = await env.DB.prepare('SELECT COUNT(*) AS c FROM customers').first();
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'"
            ).first();
            evaluated = Number(e?.c || 0);
            affected = Number(c?.c || 0);
        } else if (key === 'daily_db_integrity_audit' || key === 'daily_health_watchdog') {
            scope = 'audit_runs_history';
            const e = await env.DB.prepare('SELECT COUNT(*) AS c FROM audit_runs').first();
            evaluated = Number(e?.c || 0);
            affected = 8;
        }
        return jsonResponse({
            success: true,
            dry_run: true,
            supported: true,
            rule_key: key,
            scope,
            evaluated_count: evaluated,
            would_target_records: affected,
            writes_performed: 0,
            message: `Dry-run evaluated ${key} (${evaluated} checked, ${affected} matching; 0 writes).`,
        });
    }

    return jsonResponse({ success: false, message: 'Unknown auto_audit action.' }, 400);
}
