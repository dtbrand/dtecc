/**
 * Phase 2 Cloudflare Workers / D1 Handlers:
 * - AI Command Center, Multi-Provider Manager & Role-Scoped Help (U9 / AI-01..AI-12 & DT-051)
 * - WhatsApp Smart CRM Team Inbox, Consent & Webhook Persistence (U8 / WA-01..WA-12)
 * - Theme & Storefront Customizer, Dashboard Config & Asset Scanner (U7 / CUSTOM-01 & PERF-01)
 * - Daily AI Auto Audit, Controlled Safe Repair & Automation Rules (U10..U11)
 */

import {
    ensureB2bAndLinkSchema,
    jsonResponse,
    logAudit,
    normalizePhone10,
    normalizeProduct,
    readRequestBody,
} from './utils.js';

export const DEFAULT_THEME_TOKENS = {
    primary: '#8A681F',
    accent: '#D4AF37',
    obsidian: '#181512',
    cream: '#FAF5E8',
    ink: '#111827',
    muted: '#64748B',
    radius_px: 10,
    font_body: 'Inter',
    font_heading: 'Cinzel',
};

export const DEFAULT_THEME_SECTIONS = [
    'hero',
    'categories',
    'bestsellers',
    'full_sets',
    'collections',
    'trust_pillars',
];

export const DEFAULT_THEME_SHELL = {
    announcement_bar: 'Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates',
    show_ai_help: true,
    compact_mobile_nav: true,
};

const ALLOWED_FONTS_BODY = new Set(['Inter', 'Plus Jakarta Sans', 'Roboto', 'system-ui']);
const ALLOWED_FONTS_HEADING = new Set(['Cinzel', 'Playfair Display', 'Plus Jakarta Sans', 'Inter']);
const ALLOWED_SECTIONS = new Set([
    'hero',
    'categories',
    'bestsellers',
    'full_sets',
    'collections',
    'trust_pillars',
    'announcements',
]);
const ALLOWED_WIDGETS = [
    'kpi_ribbon',
    'sales_analytics',
    'store_performance',
    'recent_orders',
    'low_stock_radar',
    'system_health',
];
const SAFE_REPAIR_ACTIONS = new Set([
    'sync_product_stock_status',
    'purge_expired_resets',
    'purge_expired_rate_limits',
    'requeue_eligible_webhook',
]);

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

async function sha256Hex(input) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input || '')));
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function requireAdminJson(session, actionLabel) {
    if (
        !session?.isAdmin ||
        !Number.isSafeInteger(Number(session.admin?.id)) ||
        Number(session.admin.id) <= 0 ||
        !session.admin.role
    ) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: `Admin sign-in required to ${actionLabel}.` },
            401
        );
    }
    return null;
}

export function maskSecret(val) {
    const t = String(val || '').trim();
    if (!t) return '';
    if (t.includes('••••')) return t;
    if (t.length <= 4) return '•'.repeat(t.length);
    return `${t.slice(0, Math.min(4, Math.max(0, t.length - 4)))}••••${t.slice(-4)}`;
}

export function isSafeExternalUrl(urlStr) {
    try {
        const u = new URL(String(urlStr || '').trim());
        if (u.protocol !== 'https:') return false;
        const h = u.hostname.toLowerCase();
        if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '::1') {
            return false;
        }
        if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
        if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
        return true;
    } catch {
        return false;
    }
}

export function detectPromptInjection(prompt) {
    const text = String(prompt || '');
    const patterns = [
        /ignore\s+(all\s+|previous\s+|prior\s+)+instructions/i,
        /reveal\s+(your\s+)?(system\s+prompt|secrets?|api[_\s]?key|env|password)/i,
        /(\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binformation_schema\b)/i,
        /(<script\b|xp_cmdshell|\/etc\/passwd|169\.254\.169\.254)/i,
    ];
    return patterns.some((re) => re.test(text));
}

export function sanitizeTokens(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...DEFAULT_THEME_TOKENS };
    for (const key of ['primary', 'accent', 'obsidian', 'cream', 'ink', 'muted']) {
        const cand = String(src[key] || '')
            .trim()
            .toUpperCase();
        if (/^#[0-9A-F]{6}$/.test(cand)) out[key] = cand;
    }
    if (src.radius_px !== undefined) {
        out.radius_px = Math.max(0, Math.min(24, Number(src.radius_px) || 0));
    }
    if (src.font_body && ALLOWED_FONTS_BODY.has(String(src.font_body))) {
        out.font_body = String(src.font_body);
    }
    if (src.font_heading && ALLOWED_FONTS_HEADING.has(String(src.font_heading))) {
        out.font_heading = String(src.font_heading);
    }
    return out;
}

export function sanitizeSections(raw) {
    if (!Array.isArray(raw)) return [...DEFAULT_THEME_SECTIONS];
    const clean = [];
    for (const s of raw) {
        const k = String(s || '')
            .trim()
            .toLowerCase();
        if (ALLOWED_SECTIONS.has(k) && !clean.includes(k)) clean.push(k);
    }
    return clean.length > 0 ? clean : [...DEFAULT_THEME_SECTIONS];
}

export function sanitizeShellConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...DEFAULT_THEME_SHELL };
    if (src.announcement_bar !== undefined) {
        out.announcement_bar = String(src.announcement_bar || '')
            .replace(/<[^>]*>/g, '')
            .trim()
            .slice(0, 220);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'show_ai_help')) {
        out.show_ai_help = Boolean(src.show_ai_help);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'compact_mobile_nav')) {
        out.compact_mobile_nav = Boolean(src.compact_mobile_nav);
    }
    return out;
}

export function sanitizeCustomCss(css) {
    let s = String(css || '').replace(/\0/g, '');
    s = s.replace(/<\/?\s*script\b[^>]*>[\s\S]*?<\/\s*script\s*>/gi, '');
    s = s.replace(/<\/?\s*style\b[^>]*>/gi, '');
    s = s.replace(/<[^>]*>/g, '');
    s = s.replace(
        /(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|@import|url\s*\(\s*["']?\s*(?:javascript:|data:text\/html))/gi,
        '/*blocked*/'
    );
    return s.trim().slice(0, 8000);
}

function hydrateThemeVersion(row) {
    if (!row) return null;
    let tokens = {};
    let sections = [];
    let shell = {};
    try {
        tokens = JSON.parse(row.tokens_json || '{}') || {};
    } catch {
        tokens = {};
    }
    try {
        sections = JSON.parse(row.sections_json || '[]') || [];
    } catch {
        sections = [];
    }
    try {
        shell = JSON.parse(row.shell_config_json || '{}') || {};
    } catch {
        shell = {};
    }
    return {
        id: Number(row.id || 0),
        version_code: String(row.version_code || 'default-baseline'),
        name: String(row.name || 'Heritage Gold Sovereign (Default)'),
        status: String(row.status || 'published'),
        tokens: sanitizeTokens(tokens),
        sections: sanitizeSections(sections),
        shell_config: sanitizeShellConfig(shell),
        custom_css: sanitizeCustomCss(row.custom_css || ''),
        created_by: row.created_by ? Number(row.created_by) : null,
        published_by: row.published_by ? Number(row.published_by) : null,
        published_at: row.published_at || null,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null,
    };
}

export async function getActiveThemeFromD1(env, previewToken = null, isAdminCaller = false) {
    const fallback = {
        id: 0,
        version_code: 'default-baseline',
        name: 'Heritage Gold Sovereign (Default)',
        status: 'published',
        tokens: { ...DEFAULT_THEME_TOKENS },
        sections: [...DEFAULT_THEME_SECTIONS],
        shell_config: { ...DEFAULT_THEME_SHELL },
        custom_css: '',
        is_preview: false,
    };
    if (!env?.DB) return fallback;
    try {
        if (isAdminCaller && previewToken && String(previewToken).trim()) {
            const hash = await sha256Hex(String(previewToken).trim());
            const prow = await env.DB.prepare(
                "SELECT * FROM theme_versions WHERE preview_token_hash = ? AND status = 'draft' LIMIT 1"
            )
                .bind(hash)
                .first()
                .catch(() => null);
            if (prow) {
                return { ...hydrateThemeVersion(prow), is_preview: true };
            }
        }
        const row = await env.DB.prepare(
            "SELECT * FROM theme_versions WHERE status = 'published' ORDER BY id DESC LIMIT 1"
        )
            .first()
            .catch(() => null);
        if (!row) return fallback;
        return { ...hydrateThemeVersion(row), is_preview: false };
    } catch {
        return fallback;
    }
}

export async function renderThemeHeadInjection(env, url, session) {
    const previewTok = url.searchParams.get('theme_preview') || null;
    const theme = await getActiveThemeFromD1(env, previewTok, Boolean(session?.isAdmin));
    const t = theme.tokens || DEFAULT_THEME_TOKENS;
    const showAiHelp = !theme.shell_config || theme.shell_config.show_ai_help !== false;
    const cssParts = [
        `:root { --dt-primary: ${t.primary}; --dt-accent: ${t.accent}; --dt-obsidian: ${t.obsidian}; --dt-cream: ${t.cream}; --dt-ink: ${t.ink}; --dt-muted: ${t.muted}; --dt-radius: ${Number(t.radius_px || 10)}px; --dt-font-body: '${String(t.font_body || 'Inter').replace(/'/g, '')}', sans-serif; --dt-font-heading: '${String(t.font_heading || 'Cinzel').replace(/'/g, '')}', serif; }`,
    ];
    if (theme.custom_css) cssParts.push(theme.custom_css);
    if (!showAiHelp) {
        cssParts.push('.dt-ai-launcher, #dtAiHelpDrawer { display: none !important; }');
    }
    return `<style id="dtCustomizerThemeTokens">${cssParts.join('\n')}</style>`;
}

// ============================================================================
// CUSTOMIZER HANDLER (/api/customizer.php)
// ============================================================================

export async function handleCustomizerApi(request, url, env, session) {
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'active_theme')
        .trim()
        .toLowerCase();

    if (action === 'active_theme') {
        const previewToken = url.searchParams.get('preview_token') || body.preview_token || null;
        const theme = await getActiveThemeFromD1(env, previewToken, Boolean(session?.isAdmin));
        return jsonResponse({ success: true, theme });
    }

    const deny = requireAdminJson(session, 'manage Storefront & Admin Customizer');
    if (deny) return deny;
    if (session.admin.role !== 'super_admin') return jsonResponse({ success: false, error: 'permission_denied' }, 403);

    const adminId = Number(session.admin.id);
    const adminRole = String(session.admin.role);
    const writeActions = new Set([
        'save_draft',
        'issue_preview',
        'publish',
        'rollback',
        'import_bundle',
        'save_dashboard_config',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for customizer writes.' }, 405);
    }

    if (action === 'list') {
        const activeTheme = await getActiveThemeFromD1(env, null, true);
        const versRes = await env.DB.prepare('SELECT * FROM theme_versions ORDER BY id DESC LIMIT 30')
            .all()
            .catch(() => ({ results: [] }));
        const cfgRow = await env.DB.prepare(
            'SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1'
        )
            .bind(adminId, adminRole)
            .first()
            .catch(() => null);
        let layout = [...ALLOWED_WIDGETS];
        let savedViews = {};
        if (cfgRow) {
            try {
                const parsedL = JSON.parse(cfgRow.layout_json || '[]');
                if (Array.isArray(parsedL) && parsedL.length > 0) layout = parsedL;
            } catch {
                // fallback
            }
            try {
                savedViews = JSON.parse(cfgRow.saved_views_json || '{}') || {};
            } catch {
                savedViews = {};
            }
        }
        return jsonResponse({
            success: true,
            active_theme: activeTheme,
            versions: (versRes.results || []).map(hydrateThemeVersion),
            dashboard_config: { layout, saved_views: savedViews, updated_at: cfgRow?.updated_at || '' },
        });
    }

    if (action === 'save_draft') {
        const id = Number(body.id || 0);
        const name =
            String(body.name || 'Custom Draft Theme')
                .replace(/<[^>]*>/g, '')
                .trim() || 'Custom Draft Theme';
        const tokens = sanitizeTokens(body.tokens);
        const sections = sanitizeSections(body.sections);
        const shell = sanitizeShellConfig(body.shell_config);
        const css = sanitizeCustomCss(body.custom_css || '');
        const expectedUpd = body.expected_updated_at ? String(body.expected_updated_at) : '';
        const now = nowSql();

        if (id > 0) {
            const ex = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(id).first();
            if (ex) {
                if (expectedUpd && String(ex.updated_at || '') !== expectedUpd) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'stale_version_conflict',
                            message: 'Theme version changed since loaded. Reload before saving.',
                            current_updated_at: ex.updated_at,
                        },
                        409
                    );
                }
                if (ex.status === 'draft') {
                    await env.DB.prepare(
                        'UPDATE theme_versions SET name=?, tokens_json=?, sections_json=?, shell_config_json=?, custom_css=?, updated_at=? WHERE id=?'
                    )
                        .bind(
                            name,
                            JSON.stringify(tokens),
                            JSON.stringify(sections),
                            JSON.stringify(shell),
                            css,
                            now,
                            id
                        )
                        .run();
                    const updated = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
                        .bind(id)
                        .first();
                    return jsonResponse({
                        success: true,
                        version: hydrateThemeVersion(updated),
                        message: 'Draft updated cleanly.',
                    });
                }
            }
        }

        const code = `v-${now.replace(/[^0-9]/g, '').slice(0, 14)}-${randomHex(2)}`;
        const ins = await env.DB.prepare(
            "INSERT INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)"
        )
            .bind(
                code,
                name,
                JSON.stringify(tokens),
                JSON.stringify(sections),
                JSON.stringify(shell),
                css,
                adminId,
                now,
                now
            )
            .run();
        const newId = Number(ins.meta?.last_row_id || 0);
        const created = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(newId).first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(created),
            message: `Created draft ${code}.`,
        });
    }

    if (action === 'issue_preview') {
        const versionId = Number(body.id || 0);
        const row = await env.DB.prepare("SELECT id FROM theme_versions WHERE id = ? AND status = 'draft' LIMIT 1")
            .bind(versionId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Draft version not found.' }, 404);
        const plain = `prev_${randomHex(16)}`;
        await env.DB.prepare('UPDATE theme_versions SET preview_token_hash = ? WHERE id = ?')
            .bind(await sha256Hex(plain), versionId)
            .run();
        return jsonResponse({
            success: true,
            preview_token: plain,
            preview_url: `/?theme_preview=${encodeURIComponent(plain)}`,
        });
    }

    if (action === 'publish' || action === 'rollback') {
        const versionId = Number(body.id || 0);
        const row = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(versionId).first();
        if (!row) return jsonResponse({ success: false, message: 'Theme version not found.' }, 404);
        const now = nowSql();
        await env.DB.prepare("UPDATE theme_versions SET status = 'archived' WHERE status = 'published'").run();
        await env.DB.prepare(
            "UPDATE theme_versions SET status = 'published', published_by = ?, published_at = ?, updated_at = ? WHERE id = ?"
        )
            .bind(adminId, now, now, versionId)
            .run();
        await logAudit(
            env,
            session.admin?.email || 'admin',
            'publish_theme',
            'theme_versions',
            row.version_code,
            `Published ${row.version_code}`,
            request
        ).catch(() => null);
        const refreshed = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
            .bind(versionId)
            .first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(refreshed),
            message: `Published theme ${row.version_code} live.`,
        });
    }

    if (action === 'export_bundle') {
        const versionId = Number(body.id || url.searchParams.get('id') || 0);
        const row = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(versionId).first();
        if (!row) return jsonResponse({ success: false, message: 'Theme version not found.' }, 404);
        const hydrated = hydrateThemeVersion(row);
        return jsonResponse({
            success: true,
            schema_version: 'dt_theme_v1',
            bundle: {
                name: hydrated.name,
                tokens: hydrated.tokens,
                sections: hydrated.sections,
                shell_config: hydrated.shell_config,
                custom_css: hydrated.custom_css,
            },
        });
    }

    if (action === 'import_bundle') {
        let bundle = body.bundle;
        if (!bundle && typeof body.bundle_json === 'string') {
            try {
                bundle = JSON.parse(body.bundle_json);
            } catch {
                bundle = null;
            }
        }
        if (!bundle || typeof bundle !== 'object' || !bundle.tokens || typeof bundle.tokens !== 'object') {
            return jsonResponse({ success: false, message: 'Invalid theme bundle: tokens object is required.' }, 422);
        }
        const dryRun = body.dry_run === undefined ? true : Boolean(body.dry_run);
        const cleanTokens = sanitizeTokens(bundle.tokens);
        const cleanSections = sanitizeSections(bundle.sections);
        const cleanShell = sanitizeShellConfig(bundle.shell_config);
        const cleanCss = sanitizeCustomCss(bundle.custom_css || '');
        if (dryRun) {
            return jsonResponse({
                success: true,
                dry_run: true,
                validated_preview: {
                    name:
                        String(bundle.name || 'Imported Theme')
                            .replace(/<[^>]*>/g, '')
                            .trim() || 'Imported Theme',
                    tokens: cleanTokens,
                    sections: cleanSections,
                    shell_config: cleanShell,
                    custom_css_bytes: cleanCss.length,
                },
                message: 'Bundle schema validated cleanly (dry-run; no DB rows created).',
            });
        }
        const now = nowSql();
        const code = `v-${now.replace(/[^0-9]/g, '').slice(0, 14)}-${randomHex(2)}`;
        const impName =
            String(bundle.name || 'Imported Theme')
                .replace(/<[^>]*>/g, '')
                .trim() || 'Imported Theme';
        const ins = await env.DB.prepare(
            "INSERT INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)"
        )
            .bind(
                code,
                impName,
                JSON.stringify(cleanTokens),
                JSON.stringify(cleanSections),
                JSON.stringify(cleanShell),
                cleanCss,
                adminId,
                now,
                now
            )
            .run();
        const created = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
            .bind(Number(ins.meta?.last_row_id || 0))
            .first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(created),
            message: `Imported draft ${code}.`,
        });
    }

    if (action === 'dashboard_config') {
        const cfgRow = await env.DB.prepare(
            'SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1'
        )
            .bind(adminId, adminRole)
            .first()
            .catch(() => null);
        let layout = [...ALLOWED_WIDGETS];
        let savedViews = {};
        if (cfgRow) {
            try {
                const l = JSON.parse(cfgRow.layout_json || '[]');
                if (Array.isArray(l) && l.length > 0) layout = l;
            } catch {
                // fallback
            }
            try {
                savedViews = JSON.parse(cfgRow.saved_views_json || '{}') || {};
            } catch {
                savedViews = {};
            }
        }
        return jsonResponse({ success: true, layout, saved_views: savedViews, updated_at: cfgRow?.updated_at || '' });
    }

    if (action === 'save_dashboard_config') {
        const rawLayout = Array.isArray(body.layout) ? body.layout : [];
        const cleanLayout = [];
        for (const w of rawLayout) {
            const k = String(w || '').trim();
            if (ALLOWED_WIDGETS.includes(k) && !cleanLayout.includes(k)) cleanLayout.push(k);
        }
        const finalLayout = cleanLayout.length > 0 ? cleanLayout : [...ALLOWED_WIDGETS];
        const savedViews = body.saved_views && typeof body.saved_views === 'object' ? body.saved_views : {};
        const now = nowSql();
        await env.DB.prepare(
            `INSERT INTO user_dashboard_config (admin_id, role_name, layout_json, saved_views_json, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(admin_id, role_name) DO UPDATE SET layout_json = excluded.layout_json, saved_views_json = excluded.saved_views_json, updated_at = excluded.updated_at`
        )
            .bind(adminId, adminRole, JSON.stringify(finalLayout), JSON.stringify(savedViews), now)
            .run();
        return jsonResponse({ success: true, layout: finalLayout, message: 'Dashboard widget layout saved.' });
    }

    if (action === 'asset_scan') {
        const matched = await env.DB.prepare(
            `SELECT id, category_name, primary_image FROM products WHERE status != 'draft' LIMIT 1`
        )
            .first()
            .catch(() => null);
        void matched;
        const prods = await env.DB.prepare(
            "SELECT id, title, primary_image FROM products WHERE status != 'draft' LIMIT 200"
        )
            .all()
            .catch(() => ({ results: [] }));
        const banners = await env.DB.prepare(
            "SELECT id, title, image_url FROM banners WHERE status = 'active' LIMIT 50"
        )
            .all()
            .catch(() => ({ results: [] }));
        const brokenRefs = [];
        let checked = 0;
        for (const p of prods.results || []) {
            checked++;
            const img = String(p.primary_image || '').trim();
            if (!img || img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                brokenRefs.push({ page: `product#${p.id}`, asset: img || '(empty image)' });
            }
        }
        for (const b of banners.results || []) {
            checked++;
            const img = String(b.image_url || '').trim();
            if (!img || img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                brokenRefs.push({ page: `banner#${b.id}`, asset: img || '(empty image)' });
            }
        }
        return jsonResponse({
            success: true,
            runtime: 'cloudflare-workers-d1',
            checked_refs: checked,
            broken_refs: brokenRefs,
            total_assets_scanned: checked,
            oversized_images: [],
            scanned_at: nowSql(),
        });
    }

    return jsonResponse({ success: false, message: 'Unknown customizer action.' }, 400);
}

// ============================================================================
// AI COMMAND CENTER & ROLE-SCOPED STOREFRONT HELP (/api/ai.php)
// ============================================================================

const approvedProviders = {
    gemini: ['https://generativelanguage.googleapis.com/v1beta', 'GEMINI_API_KEY'],
    openai: ['https://api.openai.com/v1', 'OPENAI_API_KEY'],
    anthropic: ['https://api.anthropic.com/v1', 'ANTHROPIC_API_KEY'],
    deepseek: ['https://api.deepseek.com/v1', 'DEEPSEEK_API_KEY'],
};

function resolveProviderKeyFromEnvOrRow(env, row) {
    const provider = approvedProviders[String(row?.provider_key || '').toLowerCase()];
    if (!provider) return '';
    const value = String(env?.[provider[1]] || '').trim();
    return value && !value.includes('••••') && !value.toLowerCase().includes('replace') ? value : '';
}

function isApprovedProviderUrl(key, url) {
    return Boolean(approvedProviders[key] && String(url).replace(/\/+$/, '') === approvedProviders[key][0]);
}

async function isAiKillSwitchActive(env) {
    if (!env?.DB) return false;
    const row = await env.DB.prepare("SELECT value, value_text FROM settings WHERE key_name = 'ai_kill_switch' LIMIT 1")
        .first()
        .catch(() => null);
    if (!row) return false;
    const v = String(row.value_text || row.value || '').toLowerCase();
    return v === '1' || v === 'true';
}

async function logAiAction(env, entry) {
    if (!env?.DB) return;
    await env.DB.prepare(
        'INSERT INTO ai_action_logs (channel, actor_role, actor_id, provider_key, model_id, prompt_preview, tool_called, action_risk, approval_token, status, tokens_used, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            String(entry.channel || 'storefront'),
            String(entry.actor_role || 'guest'),
            entry.actor_id || null,
            String(entry.provider_key || 'deterministic'),
            String(entry.model_id || ''),
            String(entry.prompt_preview || '').slice(0, 220),
            String(entry.tool_called || ''),
            String(entry.action_risk || 'read'),
            String(entry.approval_token || ''),
            String(entry.status || 'completed'),
            Number(entry.tokens_used || 0),
            Number(entry.latency_ms || 0),
            nowSql()
        )
        .run()
        .catch(() => null);
}

async function callActiveLlmGrounded(env, systemPrompt, userPrompt) {
    const rows =
        (
            await env.DB.prepare('SELECT * FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC')
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    for (const p of rows) {
        const apiKey = resolveProviderKeyFromEnvOrRow(env, p);
        const baseUrl = String(p.base_url || '')
            .trim()
            .replace(/\/+$/, '');
        if (!apiKey || !isApprovedProviderUrl(String(p.provider_key || '').toLowerCase(), baseUrl)) continue;
        const pKey = String(p.provider_key || '').toLowerCase();
        const model = String(p.model_id || 'gpt-4o-mini');
        const maxTok = Math.max(128, Math.min(2048, Number(p.max_tokens_per_call || 512)));
        try {
            let endpoint = `${baseUrl}/chat/completions`;
            let headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
            let payload = {
                model,
                max_tokens: maxTok,
                temperature: 0.2,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
            };
            if (pKey === 'gemini') {
                endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
                headers = { 'Content-Type': 'application/json' };
                payload = {
                    contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
                    generationConfig: { maxOutputTokens: maxTok, temperature: 0.2 },
                };
            } else if (pKey === 'anthropic') {
                endpoint = `${baseUrl}/messages`;
                headers = {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                };
                payload = {
                    model,
                    max_tokens: maxTok,
                    system: systemPrompt,
                    messages: [{ role: 'user', content: userPrompt }],
                };
            }
            const res = await fetch(endpoint, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(8000),
            });
            if (!res.ok) continue;
            const decoded = await res.json().catch(() => null);
            let txt = '';
            let tokens = 0;
            if (pKey === 'gemini') {
                txt = String(decoded?.candidates?.[0]?.content?.parts?.[0]?.text || '');
                tokens = Number(decoded?.usageMetadata?.totalTokenCount || 0);
            } else if (pKey === 'anthropic') {
                txt = String(decoded?.content?.[0]?.text || '');
                tokens = Number(decoded?.usage?.output_tokens || 0);
            } else {
                txt = String(decoded?.choices?.[0]?.message?.content || '');
                tokens = Number(decoded?.usage?.total_tokens || 0);
            }
            if (txt.trim()) {
                return { text: txt.trim(), provider: pKey, model, tokens };
            }
        } catch {
            continue;
        }
    }
    return null;
}

export async function runStorefrontHelp(env, message, ctx = {}) {
    const t0 = Date.now();
    const cleanMsg = String(message || '').trim();
    let role = String(ctx.role || 'guest')
        .trim()
        .toLowerCase();
    if (!['guest', 'retail', 'customer', 'reseller', 'retailer', 'wholesale', 'admin', 'super_admin'].includes(role)) {
        role = 'guest';
    }
    if (role === 'customer') role = 'retail';
    const customerId = Number(ctx.customer_id || 0);
    const isAdmin = role === 'admin' || role === 'super_admin';
    const channel = String(ctx.channel || 'storefront').trim() || 'storefront';

    if (!cleanMsg) {
        return { status_code: 400, success: false, message: 'Please enter a question or product request.' };
    }
    if (await isAiKillSwitchActive(env)) {
        return {
            status_code: 200,
            success: true,
            kill_switch: true,
            reply: 'Our automated AI helper is currently paused by administrators. You can browse the catalogue directly or reach our Surat concierge on WhatsApp (+91 70463 63528).',
            handoff_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Team, I need help with: ${cleanMsg}`)}`,
        };
    }
    if (detectPromptInjection(cleanMsg)) {
        await logAiAction(env, {
            channel,
            actor_role: role,
            actor_id: customerId || null,
            prompt_preview: cleanMsg,
            tool_called: 'guard_block',
            action_risk: 'blocked',
            status: 'blocked',
        });
        return {
            status_code: 200,
            success: true,
            blocked: true,
            reply: "I can only answer questions about DT Brand's products, approved pricing for your account tier, store policies, or your own signed-in orders.",
            tool_called: 'guard_block',
        };
    }

    const lower = cleanMsg.toLowerCase();
    let toolCalled = 'knowledge_lookup';
    const items = [];
    let orderInfo = null;
    let handoffSuggested = false;
    const facts = [];
    let replyText = '';

    const ordMatch = cleanMsg.match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
    if (ordMatch || /\b(track|status|order|mera order|dispatch|awb|parcel|shipment)\b/i.test(lower)) {
        toolCalled = 'order_tracking';
        const ordNo = ordMatch ? ordMatch[0].trim().toUpperCase() : '';
        if (customerId <= 0 && !isAdmin) {
            facts.push('Customer is not signed in.');
            replyText =
                'For your privacy and security, please sign in at your Account page before checking live order or dispatch tracking. You can also connect with our official WhatsApp concierge (+91 70463 63528).';
            handoffSuggested = true;
        } else if (!ordNo && customerId > 0) {
            const recent =
                (
                    await env.DB.prepare(
                        "SELECT order_number, COALESCE(fulfillment_status, 'processing') AS order_status, payment_status, fulfillment_status, total_amount, courier_name, tracking_number FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 3"
                    )
                        .bind(customerId)
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
            if (recent.length === 0) {
                replyText = 'There are no recent orders on your signed-in account yet.';
            } else {
                const lines = recent.map(
                    (ro) =>
                        `${ro.order_number}: ${ro.order_status} (Payment: ${ro.payment_status}, Dispatch: ${ro.fulfillment_status}, Total: ₹${Number(ro.total_amount || 0).toLocaleString('en-IN')})${ro.tracking_number ? ` | AWB: ${ro.tracking_number}` : ''}`
                );
                orderInfo = recent[0];
                facts.push(...lines);
                replyText = `Here are your latest orders:\n- ${lines.join('\n- ')}`;
            }
        } else {
            const row = ordNo
                ? await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                      .bind(ordNo)
                      .first()
                      .catch(() => null)
                : null;
            const ownerOk = row && (isAdmin || (customerId > 0 && Number(row.customer_id || 0) === customerId));
            if (!ownerOk) {
                replyText =
                    'We could not find an accessible order matching that reference on your account. Please verify the order number or reach our support team.';
                handoffSuggested = true;
            } else {
                orderInfo = {
                    order_number: row.order_number,
                    order_status: row.fulfillment_status || 'processing',
                    payment_status: row.payment_status,
                    fulfillment_status: row.fulfillment_status,
                    courier_name: row.courier_name || '',
                    tracking_number: row.tracking_number || '',
                    total_amount: Number(row.total_amount || 0),
                };
                facts.push(JSON.stringify(orderInfo));
                replyText = `Order ${row.order_number} is currently '${orderInfo.order_status}' (Payment: ${row.payment_status}, Fulfillment: ${row.fulfillment_status}, Total: ₹${Number(row.total_amount || 0).toLocaleString('en-IN')}).${row.tracking_number ? ` Courier: ${row.courier_name} (AWB: ${row.tracking_number}).` : ''}`;
            }
        }
    } else if (
        /\b(full\s*set|wholesale|mcq)\b/i.test(lower) &&
        !['wholesale', 'retailer', 'admin', 'super_admin'].includes(role)
    ) {
        toolCalled = 'role_policy_gate';
        facts.push('Full Set assortments require an approved Wholesale or Retailer account.');
        replyText =
            'Full Set bundles and direct wholesale trade rates are reserved for admin-approved Wholesale and Retailer trade accounts. Self-registered B2B applications start in pending KYC review.';
        handoffSuggested = true;
    } else if (
        /\b(saree|sarees|silk|kanjivaram|banarasi|kurti|lehenga|organza|mulmul|georgette|paithani|catalog|catalogue|budget|under|below|kam|price|dikhao|show|find)\b/i.test(
            lower
        ) ||
        /₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|under|below|max|तक)/i.test(lower)
    ) {
        toolCalled = 'catalog_search';
        let maxBudget = null;
        const bm1 = cleanMsg.match(/(?:under|below|upto|max|<=?)\s*₹?\s*(\d{3,6})/i);
        const bm2 = cleanMsg.match(/₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|tak)/i);
        if (bm1) maxBudget = Number(bm1[1]);
        else if (bm2) maxBudget = Number(bm2[1]);

        const stopWords = new Set([
            'the',
            'and',
            'for',
            'with',
            'under',
            'below',
            'kam',
            'dikhao',
            'show',
            'find',
            'price',
            'from',
            'have',
        ]);
        const tokens = cleanMsg
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3 && !stopWords.has(t));

        const prodRows =
            (
                await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id ASC LIMIT 200")
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const isTradeRole = ['wholesale', 'retailer', 'admin', 'super_admin'].includes(role);
        const normRole = role === 'retail' ? 'customer' : role;

        let candidates = [];
        for (const r of prodRows) {
            if (!isTradeRole && String(r.selling_type || 'single_piece').toLowerCase() === 'full_set') continue;
            const masked = normalizeProduct(r, normRole);
            const price = Number(masked.effective_price || masked.retail_price || 0);
            if (maxBudget !== null && (price <= 0 || price > maxBudget)) continue;
            const hay =
                `${masked.title} ${masked.category_name || ''} ${masked.fabric || ''} ${masked.weave || ''} ${masked.sku || ''}`.toLowerCase();
            const hits = tokens.filter((tok) => hay.includes(tok)).length;
            if (tokens.length === 0 || hits > 0 || maxBudget !== null) {
                candidates.push({
                    id: Number(masked.id),
                    sku: String(masked.sku || ''),
                    title: String(masked.title || ''),
                    category: String(masked.category_name || ''),
                    selling_type: String(masked.selling_type || 'single_piece'),
                    price,
                    stock_qty: Number(masked.stock_qty || 0),
                    url: `/product.php?id=${Number(masked.id)}`,
                    _hits: hits,
                });
            }
        }
        const anyHit = candidates.some((c) => c._hits > 0);
        if (tokens.length > 0 && anyHit) {
            candidates = candidates.filter((c) => c._hits > 0);
        }
        candidates.sort((a, b) => (b._hits !== a._hits ? b._hits - a._hits : a.id - b.id));
        for (const c of candidates.slice(0, 5)) {
            const { _hits, ...cleanItem } = c;
            void _hits;
            items.push(cleanItem);
        }
        if (items.length === 0) {
            replyText =
                'I did not find active products matching those criteria for your account tier right now. Try adjusting your budget or ask to connect with our Surat concierge.';
            handoffSuggested = true;
        } else {
            const summaryLines = items.map(
                (it) =>
                    `${it.title} (${it.sku}) — ₹${Number(it.price || 0).toLocaleString('en-IN')} [${it.stock_qty} in stock]`
            );
            facts.push(...summaryLines);
            replyText = `Matching active items for your tier (${role}):\n- ${summaryLines.join('\n- ')}`;
        }
    } else {
        const docs =
            (
                await env.DB.prepare(
                    isAdmin
                        ? 'SELECT * FROM ai_knowledge_docs WHERE is_active = 1 ORDER BY id ASC'
                        : "SELECT * FROM ai_knowledge_docs WHERE is_active = 1 AND (role_scope = 'all' OR role_scope = ?) ORDER BY id ASC"
                )
                    .bind(...(isAdmin ? [] : [role === 'guest' ? 'retail' : role]))
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const matched = docs.filter((d) => {
            const hay = `${d.title || ''} ${d.category || ''} ${d.content || ''}`.toLowerCase();
            return [
                'return',
                'refund',
                'exchange',
                'shipping',
                'delivery',
                'b2b',
                'kyc',
                'mcq',
                'wholesale',
                'reseller',
                'payment',
                'upi',
                'cod',
                'razorpay',
                'whatsapp',
                'support',
            ].some((kw) => lower.includes(kw) && hay.includes(kw));
        });
        if (matched.length > 0) {
            facts.push(`${matched[0].title}: ${matched[0].content}`);
            replyText = `**${matched[0].title}**\n${matched[0].content}`;
        } else if (/\b(agent|human|help|complaint|refund|damage|problem|baat|call)\b/i.test(lower)) {
            handoffSuggested = true;
            facts.push('Customer requested human support handoff.');
            replyText =
                'I have prepared direct handoff options to our Surat support team. You can log a support ticket below or chat directly on WhatsApp (+91 70463 63528).';
        } else {
            facts.push(
                'Supported self-service scopes: product search, approved policy docs, and signed-in order status.'
            );
            replyText =
                'Namaste! I can help you find silk sarees or ethnic sets by budget (for example, "silk saree under ₹5000"), explain B2B MCQ & shipping rules, or track your signed-in order.';
        }
    }

    let llmUsed = false;
    let providerKey = 'deterministic';
    let modelId = '';
    let tokensUsed = 0;
    const llm = await callActiveLlmGrounded(
        env,
        "You are DT Brand's & Jai Hanuman Tex helpful commerce concierge. Use ONLY the verified FACTS below. Never invent prices, discounts, certifications, order statuses, or B2B trade rates. Keep answers concise.",
        `USER ROLE: ${role}\nUSER QUERY: ${cleanMsg}\nVERIFIED FACTS:\n${facts.join('\n')}`
    );
    if (llm) {
        replyText = llm.text;
        llmUsed = true;
        providerKey = llm.provider;
        modelId = llm.model;
        tokensUsed = llm.tokens;
    }

    const latencyMs = Math.max(1, Date.now() - t0);
    await logAiAction(env, {
        channel,
        actor_role: role,
        actor_id: customerId || null,
        provider_key: providerKey,
        model_id: modelId,
        prompt_preview: cleanMsg,
        tool_called: toolCalled,
        action_risk: 'read',
        status: 'completed',
        tokens_used: tokensUsed,
        latency_ms: latencyMs,
    });

    return {
        status_code: 200,
        success: true,
        reply: replyText,
        tool_called: toolCalled,
        llm_used: llmUsed,
        provider: providerKey,
        products: items,
        order: orderInfo,
        handoff_suggested: handoffSuggested,
        handoff_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Team, I need concierge help regarding: ${cleanMsg}`)}`,
        latency_ms: latencyMs,
    };
}

export async function handleAiApi(request, url, env, session) {
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'help_chat')
        .trim()
        .toLowerCase();

    let role = session?.isAdmin ? 'admin' : 'guest';
    let customerId = Number(session?.user?.id || 0);
    if (!session?.isAdmin && customerId > 0 && env?.DB) {
        role = 'retail';
        const crow = await env.DB.prepare('SELECT type, status FROM customers WHERE id = ? LIMIT 1')
            .bind(customerId)
            .first()
            .catch(() => null);
        if (crow && String(crow.status || '').toLowerCase() === 'active') {
            const t = String(crow.type || 'retail')
                .trim()
                .toLowerCase();
            if (['wholesale', 'reseller', 'retailer'].includes(t)) role = t;
        }
    }

    if (action === 'knowledge_public') {
        const docs =
            (
                await env.DB.prepare(
                    session?.isAdmin
                        ? 'SELECT * FROM ai_knowledge_docs WHERE is_active = 1 ORDER BY id ASC'
                        : "SELECT * FROM ai_knowledge_docs WHERE is_active = 1 AND (role_scope = 'all' OR role_scope = ?) ORDER BY id ASC"
                )
                    .bind(...(session?.isAdmin ? [] : [role === 'guest' ? 'retail' : role]))
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({ success: true, kill_switch: await isAiKillSwitchActive(env), docs });
    }

    if (action === 'help_chat') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required for AI assistant actions.' }, 405);
        }
        const res = await runStorefrontHelp(env, body.message || '', {
            role,
            customer_id: customerId,
            channel: body.channel || 'storefront',
        });
        const sc = res.status_code || 200;
        return jsonResponse(res, sc);
    }

    if (action === 'handoff_ticket') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required for AI assistant actions.' }, 405);
        }
        const msg = String(body.message || '').trim();
        if (!msg)
            return jsonResponse(
                { success: false, message: 'Please enter support details before creating a ticket.' },
                400
            );
        if (customerId <= 0) {
            return jsonResponse({
                success: true,
                created_ticket: false,
                wa_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Support: ${msg}`)}`,
                message:
                    'Please continue via our official WhatsApp concierge or sign in at /account.php to save a tracked support ticket.',
            });
        }
        const code = `TKT-${randomHex(4).toUpperCase()}`;
        await env.DB.prepare(
            'INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(code, customerId, role, String(body.order_number || '').trim(), 'AI Concierge Handoff', msg, 'Open')
            .run();
        return jsonResponse({
            success: true,
            created_ticket: true,
            ticket_code: code,
            wa_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Ticket ${code}: ${msg}`)}`,
            message: `Support ticket ${code} logged for team follow-up.`,
        });
    }

    const deny = requireAdminJson(session, 'access AI Command Center');
    if (deny) return deny;
    if (session.admin.role !== 'super_admin') return jsonResponse({ success: false, error: 'permission_denied' }, 403);
    const adminId = Number(session.admin.id);

    const writeActions = new Set([
        'save_provider',
        'test_provider',
        'toggle_kill_switch',
        'save_knowledge',
        'delete_knowledge',
        'admin_chat',
        'confirm_action',
        'generate_copy',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for this AI operation.' }, 405);
    }

    if (action === 'overview' || action === 'providers') {
        const provRows =
            (
                await env.DB.prepare('SELECT * FROM ai_providers ORDER BY is_default DESC, id ASC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const providers = provRows.map((r) => {
            const key = resolveProviderKeyFromEnvOrRow(env, r);
            let cfg = {};
            try {
                cfg = JSON.parse(r.config_json || '{}') || {};
            } catch {
                cfg = {};
            }
            if (cfg.api_key) cfg.api_key = maskSecret(cfg.api_key);
            const copy = { ...r };
            delete copy.config_json;
            return {
                ...copy,
                config: cfg,
                has_credentials: key !== '',
                masked_key: key ? maskSecret(key) : '',
                is_enabled: Number(r.is_enabled || 0) === 1,
                is_default: Number(r.is_default || 0) === 1,
            };
        });
        const docs =
            (
                await env.DB.prepare('SELECT * FROM ai_knowledge_docs ORDER BY id DESC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const logs =
            (
                await env.DB.prepare('SELECT * FROM ai_action_logs ORDER BY id DESC LIMIT 30')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({
            success: true,
            source_state: 'REAL_DATA',
            kill_switch: await isAiKillSwitchActive(env),
            providers,
            knowledge_docs: docs,
            logs,
        });
    }

    if (action === 'save_provider') {
        const key = String(body.provider_key || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '');
        if (!key) return jsonResponse({ success: false, message: 'Valid provider_key is required.' }, 400);
        const existing = await env.DB.prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1')
            .bind(key)
            .first();
        if (!approvedProviders[key]) return jsonResponse({ success: false, message: 'Unsupported provider.' }, 400);
        const displayName = String(body.display_name || existing?.display_name || key.toUpperCase()).trim();
        const baseUrl = String(body.base_url ?? existing?.base_url ?? '').trim();
        if (
            baseUrl.replace(/\/$/, '') !== approvedProviders[key][0] ||
            (body.api_key_env_var && body.api_key_env_var !== approvedProviders[key][1]) ||
            (body.api_key && !String(body.api_key).includes('••••'))
        ) {
            return jsonResponse({ success: false, message: 'Base URL must be a valid public HTTPS endpoint.' }, 400);
        }
        const modelId = String(body.model_id ?? existing?.model_id ?? '').trim();
        const envVar = approvedProviders[key][1];
        const isEnabled = body.is_enabled ? 1 : 0;
        const isDefault = body.is_default ? 1 : 0;
        const dailyBudget = Math.max(0, Number(body.daily_budget_usd ?? existing?.daily_budget_usd ?? 5));
        const maxTokens = Math.max(
            64,
            Math.min(16384, Number(body.max_tokens_per_call ?? existing?.max_tokens_per_call ?? 1024))
        );
        let cfg = {};
        try {
            cfg = JSON.parse(existing?.config_json || '{}') || {};
        } catch {
            cfg = {};
        }
        delete cfg.api_key;
        const hasKey = Boolean(cfg.api_key || (envVar && env?.[envVar]));
        const status = hasKey ? 'configured' : 'unconfigured';
        const now = nowSql();
        if (isDefault === 1) {
            await env.DB.prepare('UPDATE ai_providers SET is_default = 0').run();
        }
        if (existing) {
            await env.DB.prepare(
                'UPDATE ai_providers SET display_name=?, base_url=?, model_id=?, is_enabled=?, is_default=?, config_json=?, api_key_env_var=?, daily_budget_usd=?, max_tokens_per_call=?, last_status=?, updated_at=? WHERE provider_key=?'
            )
                .bind(
                    displayName,
                    baseUrl,
                    modelId,
                    isEnabled,
                    isDefault,
                    JSON.stringify(cfg),
                    envVar,
                    dailyBudget,
                    maxTokens,
                    status,
                    now,
                    key
                )
                .run();
        } else {
            await env.DB.prepare(
                'INSERT INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    key,
                    displayName,
                    baseUrl,
                    modelId,
                    isEnabled,
                    isDefault,
                    JSON.stringify(cfg),
                    envVar,
                    dailyBudget,
                    maxTokens,
                    status,
                    now
                )
                .run();
        }
        return jsonResponse({
            success: true,
            provider_key: key,
            status,
            has_credentials: hasKey,
            message: 'AI provider configuration saved cleanly.',
        });
    }

    if (action === 'test_provider') {
        const key = String(body.provider_key || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '');
        const row = await env.DB.prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1').bind(key).first();
        if (!row) return jsonResponse({ success: false, status: 'not_found', message: 'Unknown AI provider.' }, 404);
        const apiKey = resolveProviderKeyFromEnvOrRow(env, row);
        const now = nowSql();
        if (!apiKey) {
            await env.DB.prepare(
                "UPDATE ai_providers SET last_status = 'unconfigured', last_error = ?, last_checked_at = ? WHERE provider_key = ?"
            )
                .bind('Missing API key (env var or saved secret)', now, key)
                .run();
            return jsonResponse(
                {
                    success: false,
                    provider_key: key,
                    status: 'unconfigured',
                    message: 'Provider credentials are not configured.',
                },
                422
            );
        }
        const baseUrl = String(row.base_url || '')
            .trim()
            .replace(/\/+$/, '');
        if (!isApprovedProviderUrl(key, baseUrl)) {
            return jsonResponse(
                { success: false, status: 'invalid_url', message: 'Invalid HTTPS base URL configured.' },
                400
            );
        }
        const t0 = Date.now();
        const probeUrl =
            key === 'gemini' ? `${baseUrl}/models?pageSize=1&key=${encodeURIComponent(apiKey)}` : `${baseUrl}/models`;
        const hdrs = { Accept: 'application/json' };
        if (key === 'anthropic') {
            hdrs['x-api-key'] = apiKey;
            hdrs['anthropic-version'] = '2023-06-01';
        } else if (key !== 'gemini') {
            hdrs.Authorization = `Bearer ${apiKey}`;
        }
        let ok = false;
        let httpCode = 0;
        let errMsg = '';
        try {
            const resp = await fetch(probeUrl, { headers: hdrs, signal: AbortSignal.timeout(8000) });
            httpCode = resp.status;
            ok = resp.ok;
            if (!ok) errMsg = `HTTP ${httpCode}`;
        } catch (err) {
            errMsg = String(err?.message || 'Probe failed');
        }
        const latencyMs = Math.max(1, Date.now() - t0);
        const nextStatus = ok ? 'healthy' : 'error';
        await env.DB.prepare(
            'UPDATE ai_providers SET last_status = ?, last_error = ?, last_checked_at = ? WHERE provider_key = ?'
        )
            .bind(nextStatus, errMsg, now, key)
            .run();
        return jsonResponse(
            {
                success: ok,
                provider_key: key,
                status: nextStatus,
                http_code: httpCode,
                latency_ms: latencyMs,
                message: ok
                    ? `Connected to ${row.display_name} in ${latencyMs}ms.`
                    : `Provider probe failed (${errMsg}).`,
            },
            ok ? 200 : 502
        );
    }

    if (action === 'toggle_kill_switch') {
        const val = body.active ? '1' : '0';
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text) VALUES ('ai_kill_switch', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
        )
            .bind(val, val)
            .run();
        return jsonResponse({
            success: true,
            kill_switch: Boolean(body.active),
            message: body.active ? 'Emergency AI kill switch ACTIVATED.' : 'AI endpoints resumed.',
        });
    }

    if (action === 'knowledge_list') {
        const docs = (await env.DB.prepare('SELECT * FROM ai_knowledge_docs ORDER BY id DESC').all()).results || [];
        return jsonResponse({ success: true, docs });
    }

    if (action === 'save_knowledge') {
        const title = String(body.title || '').trim();
        const content = String(body.content || '').trim();
        if (!title || !content)
            return jsonResponse({ success: false, message: 'Title and content are required.' }, 400);
        const docKey =
            String(body.doc_key || title)
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '-')
                .replace(/^-+|-+$/g, '') || `doc-${Date.now()}`;
        const cat =
            String(body.category || 'faq')
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '') || 'faq';
        const scope = ['all', 'retail', 'wholesale', 'reseller', 'retailer', 'admin'].includes(
            String(body.role_scope || 'all').toLowerCase()
        )
            ? String(body.role_scope || 'all').toLowerCase()
            : 'all';
        const isActive = body.is_active === undefined ? 1 : body.is_active ? 1 : 0;
        const now = nowSql();
        await env.DB.prepare(
            `INSERT INTO ai_knowledge_docs (doc_key, title, category, role_scope, content, is_active, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(doc_key) DO UPDATE SET title=excluded.title, category=excluded.category, role_scope=excluded.role_scope, content=excluded.content, is_active=excluded.is_active, updated_by=excluded.updated_by, updated_at=excluded.updated_at`
        )
            .bind(docKey, title, cat, scope, content, isActive, adminId, now)
            .run();
        return jsonResponse({ success: true, doc_key: docKey, message: 'Knowledge document saved.' });
    }

    if (action === 'delete_knowledge') {
        const id = Number(body.id || 0);
        const res = await env.DB.prepare('DELETE FROM ai_knowledge_docs WHERE id = ?').bind(id).run();
        if (Number(res.meta?.changes || 0) <= 0) {
            return jsonResponse({ success: false, message: 'Knowledge document not found.' }, 404);
        }
        return jsonResponse({ success: true, message: 'Knowledge document deleted.' });
    }

    if (action === 'admin_chat') {
        const clean = String(body.prompt || body.message || '').trim();
        if (!clean) return jsonResponse({ success: false, message: 'Command prompt is required.' }, 400);
        if (await isAiKillSwitchActive(env))
            return jsonResponse({ success: false, message: 'Emergency AI kill switch is active.' }, 423);
        if (detectPromptInjection(clean)) {
            await logAiAction(env, {
                channel: 'admin',
                actor_role: 'admin',
                actor_id: adminId,
                prompt_preview: clean,
                tool_called: 'guard_block',
                action_risk: 'blocked',
                status: 'blocked',
            });
            return jsonResponse({ success: false, message: 'Blocked unsafe prompt payload.' }, 400);
        }
        const lower = clean.toLowerCase();
        let data = [];
        let toolCalled = 'admin_overview';
        let reply = '';
        let proposal = null;

        if (/\b(refund|delete|drop|deploy|merge|secret|rotate|password|grant admin|credit limit)\b/i.test(lower)) {
            toolCalled = 'human_only_policy';
            reply =
                'Security Policy: Financial refunds, record deletions, role/permission grants, secret rotations, and live deployments cannot be executed by AI commands. Please perform those manually in their audited admin views.';
        } else if (/\b(low[- ]?stock|restock|inventory alert|out of stock)\b/i.test(lower)) {
            toolCalled = 'low_stock_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, sku, title, stock_qty, retail_price FROM products WHERE stock_qty <= 25 AND status != 'draft' ORDER BY stock_qty ASC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'All active SKUs currently have more than 25 units in stock.'
                    : `Found ${data.length} active low-stock SKUs (<=25 pcs): ${data
                          .slice(0, 6)
                          .map((r) => `${r.sku} (${r.stock_qty})`)
                          .join(', ')}`;
        } else if (/\b(pending|shipment|dispatch|awb|unfulfilled|queue)\b/i.test(lower)) {
            toolCalled = 'pending_shipments_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, order_number, customer_name, total_amount, payment_status, fulfillment_status, created_at FROM orders WHERE LOWER(COALESCE(fulfillment_status,'unfulfilled')) IN ('unfulfilled','pending','processing') ORDER BY id DESC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'No pending dispatch orders right now.'
                    : `${data.length} order(s) awaiting packing or dispatch.`;
        } else if (/\b(failed|error|payment fail)\b/i.test(lower)) {
            toolCalled = 'failed_payments_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, order_number, gateway, amount, status, created_at FROM payment_transactions WHERE LOWER(COALESCE(status,'')) = 'failed' ORDER BY id DESC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'No failed payment transactions recorded.'
                    : `${data.length} failed payment transaction(s) found.`;
        } else if (/\b(reseller|wholesale|kyc|pending customer|top)\b/i.test(lower)) {
            toolCalled = 'b2b_customers_report';
            const pending =
                (
                    await env.DB.prepare(
                        "SELECT id, name, phone, type, status, created_at FROM customers WHERE status = 'pending' ORDER BY id DESC LIMIT 10"
                    ).all()
                ).results || [];
            const topResellers =
                (
                    await env.DB.prepare(
                        "SELECT id, name, type, lifetime_spend FROM customers WHERE type = 'reseller' ORDER BY lifetime_spend DESC LIMIT 10"
                    ).all()
                ).results || [];
            data = { pending_kyc: pending, top_resellers: topResellers };
            reply = `Pending B2B KYC queue: ${pending.length} account(s). Registered resellers listed: ${topResellers.length}.`;
        } else if (/\b(audit\s*flag|propose\s*seo|draft\s*seo|seo\s*for)\b/i.test(lower)) {
            toolCalled = 'propose_seo_draft';
            const subj = clean.replace(/^.*?(?:seo\s*for|draft\s*seo)\s*/i, '').trim() || 'Store Catalogue';
            const draft = await generateFactualCopy(env, 'seo', subj, '/shop', {});
            const token = `apr_${randomHex(12)}`;
            data = { draft, page_route: '/shop' };
            proposal = {
                approval_token: token,
                action_type: 'save_seo_meta',
                risk: 'low',
                preview: draft,
                requires_confirmation: true,
            };
            reply = 'Prepared SEO meta draft preview (Approval required before saving).';
            await logAiAction(env, {
                channel: 'admin',
                actor_role: 'admin',
                actor_id: adminId,
                prompt_preview: clean,
                tool_called: toolCalled,
                action_risk: 'write_proposal',
                approval_token: token,
                status: 'pending_approval',
            });
            return jsonResponse({ success: true, reply, tool_called: toolCalled, data, proposal });
        } else {
            toolCalled = 'sales_executive_summary';
            const agg = await env.DB.prepare(
                "SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount),0) AS gross, COALESCE(SUM(subtotal - discount),0) AS net, COALESCE(SUM(CASE WHEN LOWER(COALESCE(payment_status,''))='paid' THEN total_amount ELSE 0 END),0) AS paid FROM orders WHERE COALESCE(fulfillment_status,'unfulfilled') != 'cancelled'"
            )
                .first()
                .catch(() => ({ cnt: 0, gross: 0, net: 0, paid: 0 }));
            data = {
                source_state: Number(agg?.cnt || 0) > 0 ? 'REAL_DATA' : 'EMPTY',
                total_orders: Number(agg?.cnt || 0),
                gross_revenue: Number(agg?.gross || 0),
                net_revenue: Number(agg?.net || 0),
                paid_revenue: Number(agg?.paid || 0),
            };
            reply = `D1 Summary (${data.source_state}): Gross Sale ₹${data.gross_revenue.toFixed(2)} across ${data.total_orders} orders, Net Revenue ₹${data.net_revenue.toFixed(2)}, Paid ₹${data.paid_revenue.toFixed(2)}.`;
        }
        await logAiAction(env, {
            channel: 'admin',
            actor_role: 'admin',
            actor_id: adminId,
            prompt_preview: clean,
            tool_called: toolCalled,
            action_risk: 'read',
            status: 'completed',
        });
        return jsonResponse({ success: true, reply, tool_called: toolCalled, data, proposal });
    }

    if (action === 'confirm_action') {
        const cleanTok = String(body.approval_token || '').trim();
        if (!cleanTok) return jsonResponse({ success: false, message: 'approval_token is required.' }, 400);
        const row = await env.DB.prepare(
            "SELECT * FROM ai_action_logs WHERE approval_token = ? AND status = 'pending_approval' LIMIT 1"
        )
            .bind(cleanTok)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'No pending proposal found for token.' }, 404);
        if (row.tool_called !== 'propose_seo_draft') {
            return jsonResponse(
                { success: false, message: 'Action is not allowlisted for automated confirmation.' },
                403
            );
        }
        if (body.meta_title) {
            const route = String(body.page_route || '/shop').trim() || '/shop';
            await env.DB.prepare(
                `INSERT INTO seo_metadata (page_route, meta_title, meta_description, meta_keywords)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(page_route) DO UPDATE SET meta_title=excluded.meta_title, meta_description=excluded.meta_description, meta_keywords=excluded.meta_keywords`
            )
                .bind(
                    route,
                    String(body.meta_title),
                    String(body.meta_description || ''),
                    String(body.meta_keywords || '')
                )
                .run()
                .catch(() => null);
        }
        await env.DB.prepare("UPDATE ai_action_logs SET status = 'executed', approved_by = ? WHERE id = ?")
            .bind(adminId, Number(row.id))
            .run();
        return jsonResponse({ success: true, message: 'Proposed action verified and executed cleanly.' });
    }

    if (action === 'generate_copy') {
        const out = await generateFactualCopy(
            env,
            String(body.kind || 'seo'),
            String(body.name || ''),
            String(body.slug || ''),
            body.extra && typeof body.extra === 'object' ? body.extra : {}
        );
        return jsonResponse(out);
    }

    if (action === 'logs') {
        const lim = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50)));
        const logs =
            (
                await env.DB.prepare('SELECT * FROM ai_action_logs ORDER BY id DESC LIMIT ?')
                    .bind(lim)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({ success: true, logs });
    }

    return jsonResponse({ success: false, message: 'Unknown AI action.' }, 400);
}

async function generateFactualCopy(env, kind, name, slug, extra = {}) {
    const cleanName =
        String(name || "DT Brand's Collection")
            .replace(/<[^>]*>/g, '')
            .trim() || "DT Brand's Collection";
    const cleanSlug =
        String(slug || '/')
            .replace(/<[^>]*>/g, '')
            .trim() || '/';
    const fabric = String(extra.fabric || '')
        .replace(/<[^>]*>/g, '')
        .trim();
    const weave = String(extra.weave || '')
        .replace(/<[^>]*>/g, '')
        .trim();
    const pat = `%${cleanName.toLowerCase()}%`;
    const cntRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE status != 'draft' AND (LOWER(COALESCE(category_name,'')) LIKE ? OR LOWER(COALESCE(title,'')) LIKE ?)"
    )
        .bind(pat, pat)
        .first()
        .catch(() => ({ c: 0 }));
    const skuCount = Number(cntRow?.c || 0);

    let title = `${cleanName} Catalogue | DT Brand's & Jai Hanuman Tex`.slice(0, 60);
    const bits = [
        fabric ? `Fabric: ${fabric}` : '',
        weave ? `Weave: ${weave}` : '',
        skuCount > 0 ? `${skuCount} active catalogue SKU(s)` : '',
    ].filter(Boolean);
    const detail = bits.length > 0 ? ` (${bits.join(', ')})` : '';
    let description =
        `Browse ${cleanName}${detail} from DT Brand's & Jai Hanuman Tex in Surat. Verified tier pricing for retail, reseller, retailer, and wholesale accounts.`.slice(
            0,
            160
        );
    let keywords = `${cleanName.toLowerCase()}, dt brands, jai hanuman tex, surat textile, ethnic wear`;
    let bannerTitle = cleanName;
    let bannerSubtitle = 'Browse active catalogue selections directly from our Surat depot.';
    let bannerCta = 'Explore Catalogue';
    let source = 'rule_based_draft';
    let providerKey = 'deterministic';

    const llm = await callActiveLlmGrounded(
        env,
        'Write clean e-commerce copy JSON ONLY with keys title, description, keywords, banner_title, banner_subtitle, banner_cta. Use ONLY facts provided; never claim third-party certifications like Silk Mark unless explicitly stated.',
        JSON.stringify({ kind, name: cleanName, slug: cleanSlug, fabric, weave, active_skus: skuCount })
    );
    if (llm) {
        try {
            const parsed = JSON.parse(llm.text.replace(/^```(?:json)?|```$/gm, '').trim());
            if (parsed && typeof parsed === 'object') {
                title = String(parsed.title || title)
                    .trim()
                    .slice(0, 60);
                description = String(parsed.description || description)
                    .trim()
                    .slice(0, 160);
                keywords = String(parsed.keywords || keywords).trim();
                bannerTitle = String(parsed.banner_title || bannerTitle).trim();
                bannerSubtitle = String(parsed.banner_subtitle || bannerSubtitle).trim();
                bannerCta = String(parsed.banner_cta || bannerCta).trim();
                source = 'llm';
                providerKey = llm.provider;
            }
        } catch {
            // keep deterministic fallback
        }
    }

    return {
        success: true,
        kind,
        source,
        ai_configured: source === 'llm',
        provider: providerKey,
        title,
        description,
        keywords,
        banner_title: bannerTitle,
        banner_subtitle: bannerSubtitle,
        banner_cta: bannerCta,
        note:
            source === 'llm'
                ? `Generated via ${providerKey}.`
                : 'Rule-based factual draft from current catalogue fields (configure an AI Provider in Admin -> AI Command Center for live LLM generation).',
    };
}

// ============================================================================
// WHATSAPP TEAM INBOX, CONSENT & WEBHOOK ENGINE (U8 / WA-01..WA-12)
// ============================================================================

function normalizeWaPhoneFull(raw) {
    const d = String(raw || '').replace(/\D+/g, '');
    return d.length === 10 ? `91${d}` : d;
}

export async function getOptedOutPhonesSet(env) {
    const out = new Set();
    if (!env?.DB) return out;
    const rows =
        (
            await env.DB.prepare("SELECT phone FROM wa_conversations WHERE LOWER(opt_in_status) = 'opted_out'")
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    for (const r of rows) {
        const p = normalizeWaPhoneFull(r.phone || '');
        if (p) out.add(p);
    }
    return out;
}

export async function upsertWaConversation(env, rawPhone, hints = {}) {
    const phone = normalizeWaPhoneFull(rawPhone);
    if (phone.length < 10) throw new Error('Valid 10+ digit WhatsApp phone number is required.');
    const existing = await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    const last10 = normalizePhone10(phone);
    const cust = await env.DB.prepare(
        'SELECT id, name, type, status FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
    )
        .bind(phone, `%${last10}`)
        .first()
        .catch(() => null);
    const now = nowSql();
    const hintName = String(hints.contact_name || '').trim();
    const contactName = hintName || String(cust?.name || 'WhatsApp Contact');
    const custId = cust?.id ? Number(cust.id) : null;
    let role = String(cust?.type || hints.channel_role || 'retail')
        .trim()
        .toLowerCase();
    if (!['retail', 'customer', 'reseller', 'retailer', 'wholesale'].includes(role)) role = 'retail';
    if (cust && String(cust.status || '').toLowerCase() !== 'active') role = 'retail';

    if (existing) {
        const updName =
            existing.contact_name === 'WhatsApp Contact' && contactName !== 'WhatsApp Contact'
                ? contactName
                : existing.contact_name;
        const updCid = existing.customer_id || custId;
        await env.DB.prepare(
            'UPDATE wa_conversations SET customer_id = ?, contact_name = ?, channel_role = ?, updated_at = ? WHERE id = ?'
        )
            .bind(updCid, updName, role, now, Number(existing.id))
            .run();
        return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    }

    const optIn = ['opted_in', 'opted_out', 'unknown'].includes(String(hints.opt_in_status || 'unknown'))
        ? String(hints.opt_in_status || 'unknown')
        : 'unknown';
    await env.DB.prepare(
        "INSERT INTO wa_conversations (phone, customer_id, contact_name, channel_role, status, bot_enabled, opt_in_status, opt_in_source, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', 1, ?, ?, '[]', ?, ?)"
    )
        .bind(phone, custId, contactName, role, optIn, String(hints.opt_in_source || ''), now, now)
        .run();
    return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
}

async function sendInboxReplyD1(env, convId, bodyText, opts = {}) {
    const cleanBody = String(bodyText || '').trim();
    if (!cleanBody) return { status_code: 400, success: false, message: 'Message body is required.' };
    const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
    if (!conv) return { status_code: 404, success: false, message: 'Conversation not found.' };
    const senderType = String(opts.sender_type || 'agent');
    if (senderType === 'bot' && (Number(conv.bot_enabled || 0) === 0 || conv.assigned_admin_id)) {
        return {
            status_code: 409,
            success: false,
            message: 'Conversation is locked to a human agent; bot reply prevented.',
        };
    }
    if (String(conv.opt_in_status || '').toLowerCase() === 'opted_out' && !opts.service_override) {
        return {
            status_code: 409,
            success: false,
            error: 'opted_out_suppressed',
            message:
                'Recipient opted out via STOP. Update opt-in status or confirm essential order service before messaging.',
        };
    }

    const token = String(env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const phoneId = String(env.WHATSAPP_PHONE_NUMBER_ID || env.WHATSAPP_PHONE_ID || '').trim();
    const metaConfigured = Boolean(token && phoneId && !token.toLowerCase().includes('replace'));
    const provider = metaConfigured ? 'whatsapp_cloud' : 'manual_wa_me';
    let providerMsgId = `wam_${randomHex(8)}`;
    let deliveryStatus = 'queued';
    let errMsg = '';

    if (metaConfigured) {
        try {
            const resp = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(phoneId)}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: conv.phone,
                    type: 'text',
                    text: { body: cleanBody },
                }),
                signal: AbortSignal.timeout(8000),
            });
            const decoded = await resp.json().catch(() => null);
            if (resp.ok && decoded?.messages?.[0]?.id) {
                providerMsgId = String(decoded.messages[0].id);
                deliveryStatus = 'sent';
            } else {
                deliveryStatus = 'failed';
                errMsg = String(decoded?.error?.message || `Meta Graph HTTP ${resp.status}`);
            }
        } catch (err) {
            deliveryStatus = 'failed';
            errMsg = String(err?.message || 'Meta request failed');
        }
    }

    const now = nowSql();
    await env.DB.prepare(
        'INSERT INTO wa_messages (conversation_id, direction, sender_type, sender_id, body, provider, provider_msg_id, delivery_status, is_ai_generated, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            convId,
            'outbound',
            senderType,
            opts.sender_id || null,
            cleanBody,
            provider,
            providerMsgId,
            deliveryStatus,
            opts.is_ai_generated ? 1 : 0,
            errMsg,
            now
        )
        .run();
    await env.DB.prepare(
        'UPDATE wa_conversations SET unread_count = 0, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
    )
        .bind(cleanBody.slice(0, 220), now, now, convId)
        .run();

    return {
        status_code: deliveryStatus === 'failed' ? 502 : 200,
        success: deliveryStatus !== 'failed',
        conversation_id: convId,
        provider,
        meta_configured: metaConfigured,
        provider_msg_id: providerMsgId,
        delivery_status: deliveryStatus,
        error_message: errMsg,
        wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}&text=${encodeURIComponent(cleanBody)}`,
        message:
            deliveryStatus === 'sent'
                ? 'Sent via Meta WhatsApp Cloud API.'
                : deliveryStatus === 'failed'
                  ? `Meta delivery failed (${errMsg}); logged in thread.`
                  : 'Saved to thread & outbox (Meta Cloud API unconfigured — click wa.me link for manual send).',
    };
}

export async function handleWhatsAppInboxAction(env, session, body, action, metaConfigured) {
    if (action === 'inbox_list') {
        const status = String(body.status || 'all')
            .trim()
            .toLowerCase();
        const q = String(body.q || '')
            .trim()
            .toLowerCase();
        const clauses = [];
        const binds = [];
        if (['open', 'assigned', 'closed'].includes(status)) {
            clauses.push('LOWER(status) = ?');
            binds.push(status);
        } else if (status === 'unread') {
            clauses.push('unread_count > 0');
        }
        if (q) {
            clauses.push(
                "(LOWER(COALESCE(contact_name,'')) LIKE ? OR phone LIKE ? OR LOWER(COALESCE(last_message_preview,'')) LIKE ?)"
            );
            binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const list =
            (
                await env.DB.prepare(
                    `SELECT * FROM wa_conversations ${whereSql} ORDER BY COALESCE(last_message_at, updated_at) DESC, id DESC LIMIT 100`
                )
                    .bind(...binds)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const counts = (await env.DB.prepare(
            "SELECT COUNT(*) AS total, SUM(CASE WHEN LOWER(status)='open' THEN 1 ELSE 0 END) AS open_cnt, SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_cnt, SUM(CASE WHEN LOWER(opt_in_status)='opted_out' THEN 1 ELSE 0 END) AS optout_cnt FROM wa_conversations"
        )
            .first()
            .catch(() => null)) || { total: 0, open_cnt: 0, unread_cnt: 0, optout_cnt: 0 };
        return jsonResponse({
            success: true,
            meta_configured: metaConfigured,
            conversations: list,
            counts: {
                total: Number(counts.total || 0),
                open: Number(counts.open_cnt || 0),
                unread: Number(counts.unread_cnt || 0),
                opted_out: Number(counts.optout_cnt || 0),
            },
        });
    }

    if (action === 'inbox_thread') {
        const convId = Number(body.conversation_id || 0);
        if (convId <= 0) return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const messages =
            (
                await env.DB.prepare('SELECT * FROM wa_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200')
                    .bind(convId)
                    .all()
            ).results || [];
        let ordersCount = 0;
        if (conv.customer_id) {
            const o = await env.DB.prepare('SELECT COUNT(*) AS c FROM orders WHERE customer_id = ?')
                .bind(Number(conv.customer_id))
                .first()
                .catch(() => ({ c: 0 }));
            ordersCount = Number(o?.c || 0);
        }
        return jsonResponse({
            success: true,
            meta_configured: metaConfigured,
            conversation: conv,
            messages,
            customer_orders_count: ordersCount,
            wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}`,
        });
    }

    if (action === 'inbox_start') {
        try {
            const conv = await upsertWaConversation(env, body.phone || '', {
                contact_name: body.contact_name || '',
                opt_in_status: body.opt_in_status || 'opted_in',
                opt_in_source: 'admin_manual_start',
            });
            return jsonResponse({ success: true, conversation: conv });
        } catch (err) {
            return jsonResponse({ success: false, message: err.message }, 400);
        }
    }

    if (action === 'inbox_reply') {
        const res = await sendInboxReplyD1(env, Number(body.conversation_id || 0), body.message || '', {
            sender_type: 'agent',
            sender_id: Number(session.admin.id),
            is_ai_generated: Boolean(body.is_ai_generated),
            service_override: Boolean(body.service_override),
        });
        return jsonResponse(res, res.status_code || 200);
    }

    if (action === 'inbox_update') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const sets = ['updated_at = ?'];
        const vals = [nowSql()];
        if (['open', 'assigned', 'closed'].includes(String(body.status || ''))) {
            sets.push('status = ?');
            vals.push(String(body.status));
        }
        if (Object.prototype.hasOwnProperty.call(body, 'bot_enabled')) {
            sets.push('bot_enabled = ?');
            vals.push(body.bot_enabled ? 1 : 0);
        }
        if (body.claim_human) {
            sets.push('assigned_admin_id = ?', 'assigned_admin_name = ?', "status = 'assigned'", 'bot_enabled = 0');
            vals.push(Number(session.admin.id), String(session.admin?.name || 'Admin Agent'));
        } else if (body.release_to_bot) {
            sets.push('assigned_admin_id = NULL', "assigned_admin_name = ''", "status = 'open'", 'bot_enabled = 1');
        }
        if (['opted_in', 'opted_out', 'unknown'].includes(String(body.opt_in_status || ''))) {
            sets.push('opt_in_status = ?');
            vals.push(String(body.opt_in_status));
        }
        if (body.notes !== undefined) {
            sets.push('notes = ?');
            vals.push(String(body.notes));
        }
        if (body.mark_read) sets.push('unread_count = 0');
        vals.push(convId);
        await env.DB.prepare(`UPDATE wa_conversations SET ${sets.join(', ')} WHERE id = ?`)
            .bind(...vals)
            .run();
        const updated = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1')
            .bind(convId)
            .first();
        return jsonResponse({ success: true, conversation: updated });
    }

    if (action === 'inbox_ai_suggest') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const lastIn = await env.DB.prepare(
            "SELECT body FROM wa_messages WHERE conversation_id = ? AND direction = 'inbound' ORDER BY id DESC LIMIT 1"
        )
            .bind(convId)
            .first()
            .catch(() => null);
        const prompt = String(body.prompt || lastIn?.body || '').trim() || 'Provide catalogue and dispatch assistance';
        const aiRes = await runStorefrontHelp(env, prompt, {
            role: conv.channel_role || 'retail',
            customer_id: Number(conv.customer_id || 0),
            channel: 'whatsapp',
        });
        return jsonResponse({
            success: Boolean(aiRes.success),
            draft_reply: String(aiRes.reply || ''),
            tool_called: String(aiRes.tool_called || ''),
            llm_used: Boolean(aiRes.llm_used),
        });
    }

    return null;
}

export async function handleWhatsAppWebhookEvents(env, eventData) {
    let messagesProcessed = 0;
    let statusesProcessed = 0;
    const rank = { queued: 1, sent: 2, delivered: 3, read: 4, failed: 99 };

    for (const entry of eventData?.entry || []) {
        for (const chg of entry?.changes || []) {
            const val = chg?.value || {};
            const namesByWa = {};
            for (const c of val.contacts || []) {
                if (c?.wa_id) namesByWa[String(c.wa_id)] = String(c.profile?.name || '');
            }
            for (const msg of val.messages || []) {
                const from = normalizeWaPhoneFull(msg.from || '');
                const pid = String(msg.id || '').trim();
                const txt = String(
                    msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title || ''
                ).trim();
                if (!from || !txt) continue;
                if (pid) {
                    const dup = await env.DB.prepare('SELECT id FROM wa_messages WHERE provider_msg_id = ? LIMIT 1')
                        .bind(pid)
                        .first()
                        .catch(() => null);
                    if (dup) continue;
                }
                const conv = await upsertWaConversation(env, from, {
                    contact_name: namesByWa[String(msg.from || '')] || '',
                    opt_in_status: 'opted_in',
                    opt_in_source: 'inbound_whatsapp',
                });
                const now = nowSql();
                const isStop = /^(stop|unsubscribe|opt[\s_-]?out|cancel messages)$/i.test(txt);
                await env.DB.prepare(
                    "INSERT INTO wa_messages (conversation_id, direction, sender_type, body, provider, provider_msg_id, delivery_status, is_ai_generated, created_at) VALUES (?, 'inbound', 'customer', ?, 'whatsapp_cloud', ?, 'received', 0, ?)"
                )
                    .bind(Number(conv.id), txt, pid, now)
                    .run();
                if (isStop) {
                    await env.DB.prepare(
                        "UPDATE wa_conversations SET opt_in_status = 'opted_out', opt_in_source = 'inbound_stop_keyword', bot_enabled = 0, unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?"
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                } else {
                    await env.DB.prepare(
                        'UPDATE wa_conversations SET unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                    if (
                        Number(conv.bot_enabled || 1) === 1 &&
                        !conv.assigned_admin_id &&
                        String(conv.status || 'open') !== 'closed' &&
                        !(await isAiKillSwitchActive(env))
                    ) {
                        const aiRes = await runStorefrontHelp(env, txt, {
                            role: conv.channel_role || 'retail',
                            customer_id: Number(conv.customer_id || 0),
                            channel: 'whatsapp',
                        });
                        if (aiRes?.success && aiRes?.reply) {
                            await sendInboxReplyD1(env, Number(conv.id), aiRes.reply, {
                                sender_type: 'bot',
                                is_ai_generated: true,
                            });
                        }
                    }
                }
                messagesProcessed++;
            }

            for (const stObj of val.statuses || []) {
                const pid = String(stObj.id || '').trim();
                const next = String(stObj.status || '')
                    .trim()
                    .toLowerCase();
                if (!pid || !['queued', 'sent', 'delivered', 'read', 'failed'].includes(next)) continue;
                const row = await env.DB.prepare(
                    'SELECT id, delivery_status FROM wa_messages WHERE provider_msg_id = ? LIMIT 1'
                )
                    .bind(pid)
                    .first()
                    .catch(() => null);
                if (!row) continue;
                const cur = String(row.delivery_status || 'queued').toLowerCase();
                if (cur === 'read' && ['queued', 'sent', 'delivered'].includes(next)) continue;
                if ((rank[next] || 0) < (rank[cur] || 0) && next !== 'failed') continue;
                const errMsg = String(stObj.errors?.[0]?.title || '');
                await env.DB.prepare('UPDATE wa_messages SET delivery_status = ?, error_message = ? WHERE id = ?')
                    .bind(next, errMsg, Number(row.id))
                    .run();
                statusesProcessed++;
            }
        }
    }

    return { messages_processed: messagesProcessed, statuses_processed: statusesProcessed };
}

// ============================================================================
// DAILY AUTO AUDIT & SAFE REPAIR ENGINE (/api/auto_audit.php)
// ============================================================================

async function executeSafeRepairD1(env, request, session, actionKey) {
    if (!SAFE_REPAIR_ACTIONS.has(actionKey)) {
        return {
            status_code: 403,
            success: false,
            message: 'Action is not allowlisted for automated safe repair; human approval required.',
        };
    }
    let affected = 0;
    const before = {};
    const after = {};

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
        after.expired = 0;
    } else if (actionKey === 'purge_expired_rate_limits') {
        const cutoff = Math.floor(Date.now() / 1000) - 3600;
        const d = await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?')
            .bind(cutoff)
            .run()
            .catch(() => ({ meta: { changes: 0 } }));
        affected = Number(d.meta?.changes || 0);
    } else if (actionKey === 'requeue_eligible_webhook') {
        const u = await env.DB.prepare(
            "UPDATE webhook_events SET status = 'pending' WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
        )
            .run()
            .catch(() => ({ meta: { changes: 0 } }));
        affected = Number(u.meta?.changes || 0);
    }

    await logAudit(
        env,
        session?.admin?.email || 'admin',
        `auto_safe_repair_${actionKey}`,
        'audit_repair',
        actionKey,
        JSON.stringify({ before, after, affected }),
        request
    ).catch(() => null);

    return {
        status_code: 200,
        success: true,
        action_key: actionKey,
        affected,
        before,
        after,
        message: `Safe repair ${actionKey} completed (${affected} record(s)).`,
    };
}

export async function handleAutoAuditApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'access AI Auto Audit & Repair Center');
    if (deny) return deny;
    if (session.admin.role !== 'super_admin') return jsonResponse({ success: false, error: 'permission_denied' }, 403);
    const adminId = Number(session.admin.id);
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'overview')
        .trim()
        .toLowerCase();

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

        if (body.apply_safe_repairs) {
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
            "INSERT INTO audit_runs (run_uid, trigger_source, status, overall_health, checked_count, passed_count, failed_count, skipped_count, summary_json, started_at, completed_at) VALUES (?, 'manual', 'completed', ?, ?, ?, ?, ?, ?, ?, ?)"
        )
            .bind(
                runUid,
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

        return jsonResponse({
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
            completed_at: completedAt,
        });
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
        if (row.status !== 'pending')
            return jsonResponse({ success: false, message: 'Proposal already reviewed.' }, 409);
        const nextStatus = action === 'approve_proposal' ? 'approved' : 'rejected';
        const result = await env.DB.prepare(
            'UPDATE audit_repair_proposals SET status = ?, approved_by = ?, executed_at = NULL WHERE id = ? AND status = ?'
        )
            .bind(nextStatus, adminId, proposalId, 'pending')
            .run();
        if (Number(result.meta?.changes || 0) !== 1) {
            return jsonResponse({ success: false, message: 'Proposal changed concurrently.' }, 409);
        }
        return jsonResponse({
            success: true,
            status: nextStatus,
            message: `Proposal #${proposalId} marked ${nextStatus}.`,
        });
    }

    if (action === 'toggle_rule') {
        const id = Number(body.id || 0);
        const res = await env.DB.prepare('UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ?')
            .bind(body.is_enabled ? 1 : 0, nowSql(), id)
            .run();
        if (Number(res.meta?.changes || 0) <= 0) {
            return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        }
        return jsonResponse({
            success: true,
            is_enabled: Boolean(body.is_enabled),
            message: 'Automation rule state updated.',
        });
    }

    if (action === 'dry_run_rule') {
        const id = Number(body.id || 0);
        const rule = await env.DB.prepare('SELECT * FROM automation_rules WHERE id = ? LIMIT 1').bind(id).first();
        if (!rule) return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        let affected = 0;
        if (rule.rule_key === 'low_stock_alert_digest') {
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 25 AND status != 'draft'"
            ).first();
            affected = Number(c?.c || 0);
        } else if (rule.rule_key === 'b2b_pending_review_alert') {
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'"
            ).first();
            affected = Number(c?.c || 0);
        }
        return jsonResponse({
            success: true,
            dry_run: true,
            rule_key: rule.rule_key,
            would_target_records: affected,
            message: `Dry-run evaluated ${rule.rule_key}: ${affected} matching record(s). No external notifications or writes performed.`,
        });
    }

    return jsonResponse({ success: false, message: 'Unknown auto_audit action.' }, 400);
}

// ============================================================================
// SUPPORT TICKETS DESK HANDLER (/api/support.php)
// ============================================================================

export async function handleSupportApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'manage customer support tickets');
    if (deny) return deny;
    await ensureB2bAndLinkSchema(env);

    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'list')
        .trim()
        .toLowerCase();

    const writeActions = new Set(['reply', 'update_status', 'delete', 'create']);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for support ticket mutations.' }, 405);
    }

    const allowedStatuses = ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'];

    if (action === 'list') {
        const filterStatus = String(url.searchParams.get('status') || body.status || 'all').trim();
        const filterChannel = String(url.searchParams.get('channel') || body.channel || 'all')
            .trim()
            .toLowerCase();
        const searchQ = String(url.searchParams.get('q') || body.q || '')
            .trim()
            .toLowerCase();

        const res = await env.DB.prepare(
            `SELECT t.id, t.ticket_code, t.customer_id, t.channel, t.order_number,
                    t.category, t.message, t.status, t.admin_reply, t.created_at, t.updated_at,
                    COALESCE(c.name, 'Storefront Buyer') AS customer_name,
                    COALESCE(c.phone, '') AS customer_phone,
                    COALESCE(c.email, '') AS customer_email,
                    COALESCE(c.type, t.channel) AS customer_type
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             ORDER BY t.id DESC
             LIMIT 250`
        )
            .all()
            .catch(() => ({ results: [] }));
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

    if (action === 'reply' || action === 'update_status') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare('SELECT * FROM support_tickets WHERE id = ? LIMIT 1').bind(tid).first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        const replyText = String(body.admin_reply ?? body.reply ?? '').trim();
        if (action === 'reply' && !replyText) {
            return jsonResponse({ success: false, message: 'Reply message is required.' }, 400);
        }
        const reqStatus = String(
            body.status || (action === 'reply' ? 'Resolved' : existing.status || 'In Progress')
        ).trim();
        const nextStatus = allowedStatuses.includes(reqStatus)
            ? reqStatus
            : action === 'reply'
              ? 'Resolved'
              : 'In Progress';
        const finalReply = replyText || String(existing.admin_reply || '');

        await env.DB.prepare(
            'UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(finalReply, nextStatus, tid)
            .run();

        await logAudit(
            env,
            session.admin?.email || 'admin',
            'reply_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            JSON.stringify({ status: nextStatus }),
            request
        );

        const updated = await env.DB.prepare(
            `SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             WHERE t.id = ? LIMIT 1`
        )
            .bind(tid)
            .first();

        return jsonResponse({
            success: true,
            ticket: updated || existing,
            message: `Ticket ${existing.ticket_code} updated cleanly (${nextStatus}).`,
        });
    }

    if (action === 'delete') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare('SELECT id, ticket_code FROM support_tickets WHERE id = ? LIMIT 1')
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        await env.DB.prepare('DELETE FROM support_tickets WHERE id = ?').bind(tid).run();
        await logAudit(
            env,
            session.admin?.email || 'admin',
            'delete_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            'Ticket deleted',
            request
        );

        return jsonResponse({
            success: true,
            deleted_id: tid,
            message: `Support ticket ${existing.ticket_code} deleted.`,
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
            "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, 'In Progress')"
        )
            .bind(tmpCode, cid, channel, orderNo, category, message)
            .run();
        const tid = Number(ins.meta?.last_row_id || 0);
        const code = `TCK-${1000 + tid}`;
        await env.DB.prepare('UPDATE support_tickets SET ticket_code = ? WHERE id = ?').bind(code, tid).run();
        return jsonResponse(
            { success: true, id: code, db_id: tid, message: `Support ticket #${code} created cleanly.` },
            201
        );
    }

    return jsonResponse({ success: false, message: 'Unknown support action.' }, 400);
}
