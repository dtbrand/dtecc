/**
 * Theme & Storefront Customizer, Dashboard Config & Asset Scanner Handler.
 * Extracted from phase2-handlers.js into routes/ to match the modular Workers router topology.
 */

import {
    jsonResponse,
    logAudit,
    readRequestBody,
    requireAdminPermission,
} from '../utils.js';
import {
    DEFAULT_THEME_SECTIONS,
    DEFAULT_THEME_SHELL,
    DEFAULT_THEME_TOKENS,
    hydrateThemeVersion,
    sanitizeCustomCss,
    sanitizeSections,
    sanitizeShellConfig,
    sanitizeTokens,
} from '../theme-sanitize.js';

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
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: `Admin sign-in required to ${actionLabel}.` },
            401
        );
    }
    return null;
}

export const ALLOWED_WIDGETS = [
    'kpi_ribbon',
    'sales_analytics',
    'store_performance',
    'recent_orders',
    'low_stock_radar',
    'system_health',
];

let _activeThemeCache = null;
let _activeThemeCacheTs = 0;
let _activeThemeHeadCache = '';
const ACTIVE_THEME_CACHE_TTL_MS = 30000;

export function invalidateActiveThemeCache() {
    _activeThemeCache = null;
    _activeThemeCacheTs = 0;
    _activeThemeHeadCache = '';
}

export async function getActiveThemeFromD1(env, previewToken = null, isAdminCaller = false) {
    const fallback = {
        id: 0,
        version_code: 'default-baseline',
        name: 'Heritage Gold Sovereign (Default)',
        status: 'static_fallback',
        source_state: 'EMPTY',
        is_persisted: false,
        tokens: { ...DEFAULT_THEME_TOKENS },
        sections: [...DEFAULT_THEME_SECTIONS],
        shell_config: { ...DEFAULT_THEME_SHELL },
        custom_css: '',
        is_preview: false,
    };
    if (!env?.DB) {
        return { ...fallback, source_state: 'UNAVAILABLE' };
    }
    const wantsPreview = Boolean(isAdminCaller && previewToken && String(previewToken).trim());
    if (!wantsPreview) {
        const now = Date.now();
        if (_activeThemeCache && now - _activeThemeCacheTs < ACTIVE_THEME_CACHE_TTL_MS) {
            return _activeThemeCache;
        }
    }
    try {
        if (wantsPreview) {
            const hash = await sha256Hex(String(previewToken).trim());
            const prow = await env.DB.prepare(
                "SELECT * FROM theme_versions WHERE preview_token_hash = ? AND status = 'draft' LIMIT 1"
            )
                .bind(hash)
                .first();
            if (prow) {
                return {
                    ...hydrateThemeVersion(prow),
                    is_preview: true,
                    source_state: 'REAL_DATA',
                    is_persisted: true,
                };
            }
        }
        const row = await env.DB.prepare(
            "SELECT * FROM theme_versions WHERE status = 'published' ORDER BY id DESC LIMIT 1"
        ).first();
        const resolved = row
            ? { ...hydrateThemeVersion(row), is_preview: false, source_state: 'REAL_DATA', is_persisted: true }
            : fallback;
        if (!wantsPreview) {
            _activeThemeCache = resolved;
            _activeThemeCacheTs = Date.now();
            _activeThemeHeadCache = '';
        }
        return resolved;
    } catch {
        return { ...fallback, source_state: 'UNAVAILABLE' };
    }
}

export async function renderThemeHeadInjection(env, url, session) {
    const previewTok = url.searchParams.get('theme_preview') || null;
    const wantsPreview = Boolean(session?.isAdmin && previewTok && String(previewTok).trim());
    if (!wantsPreview && _activeThemeHeadCache && Date.now() - _activeThemeCacheTs < ACTIVE_THEME_CACHE_TTL_MS) {
        return _activeThemeHeadCache;
    }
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
    const tag = `<style id="dtCustomizerThemeTokens">${cssParts.join('\n')}</style>`;
    if (!wantsPreview) {
        _activeThemeHeadCache = tag;
    }
    return tag;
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

    const customizerPermMap = {
        list: 'view',
        widgets: 'view',
        save_draft: 'edit',
        issue_preview: 'edit',
        import_bundle: 'edit',
        save_dashboard_config: 'edit',
        publish: 'publish',
        rollback: 'publish',
    };
    const permAct = customizerPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(env, session, 'customizer', permAct, 'use customizer');
    if (denyPerm) return denyPerm;

    const adminId = Number(session.admin.id);
    const adminRole = String(session.admin.role || '').toLowerCase();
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
        let versRes;
        try {
            versRes = await env.DB.prepare('SELECT * FROM theme_versions ORDER BY id DESC LIMIT 30').all();
        } catch {
            return jsonResponse(
                {
                    success: false,
                    source_state: 'UNAVAILABLE',
                    message: 'theme_versions storage unavailable in D1.',
                },
                503
            );
        }
        const activeTheme = await getActiveThemeFromD1(env, null, true);
        if (activeTheme.source_state === 'UNAVAILABLE') {
            return jsonResponse(
                {
                    success: false,
                    source_state: 'UNAVAILABLE',
                    message: 'Active theme state unavailable in D1.',
                },
                503
            );
        }
        const cfgRow = await env.DB.prepare(
            'SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1'
        )
            .bind(adminId, adminRole)
            .first();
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
        const versions = (versRes.results || []).map(hydrateThemeVersion);
        return jsonResponse({
            success: true,
            source_state: versions.length > 0 ? 'REAL_DATA' : 'EMPTY',
            active_theme: activeTheme,
            versions,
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
        invalidateActiveThemeCache();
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
        const cats = await env.DB.prepare('SELECT id, name, image, banner_image FROM categories LIMIT 100')
            .all()
            .catch(() => ({ results: [] }));
        for (const c of cats.results || []) {
            for (const fld of ['image', 'banner_image']) {
                const img = String(c[fld] || '').trim();
                if (!img) continue;
                checked++;
                if (img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                    brokenRefs.push({ page: `category#${c.id}`, asset: img });
                }
            }
        }
        return jsonResponse({
            success: true,
            runtime: 'cloudflare-workers-d1',
            checked_refs: checked,
            broken_refs: brokenRefs,
            total_assets_scanned: checked,
            oversized_images: [],
            ai_checkup_note:
                brokenRefs.length === 0
                    ? `All ${checked} scanned product, banner, and category image references passed integrity checks.`
                    : `Found ${brokenRefs.length} broken/legacy image reference(s) across ${checked} scanned assets.`,
            scanned_at: nowSql(),
        });
    }

    return jsonResponse({ success: false, message: 'Unknown customizer action.' }, 400);
}
