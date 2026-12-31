/**
 * DT Brand's — Theme & Storefront Customizer Sanitizer Module
 * Single source of truth for default theme tokens, section allowlists, shell config,
 * and XSS/CSS-injection-safe custom CSS sanitization.
 */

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
    s = s.replace(/\/\*[\s\S]*?\*\//g, '');
    s = s.replace(/@(?:import|font-face|charset|namespace)\b[^;]*(?:;|$)/gi, '/*blocked*/');
    s = s.replace(/(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding\s*:)/gi, '/*blocked*/');
    s = s.replace(/url\s*\(\s*([^)]*)\s*\)/gi, (_m, rawInner) => {
        const inner = String(rawInner || '')
            .replace(/^[\s"']+|[\s"']+$/g, '')
            .trim();
        if (/^\/assets\/[a-zA-Z0-9._\-/]+$/.test(inner) && !inner.includes('..')) {
            return `url('${inner}')`;
        }
        return '/*blocked-url*/';
    });
    return s.trim().slice(0, 8000);
}

export function hydrateThemeVersion(row) {
    if (!row) return null;
    const parseJson = (txt, fallback) => {
        try {
            return JSON.parse(txt || '') || fallback;
        } catch {
            return fallback;
        }
    };
    return {
        id: Number(row.id || 0),
        version_code: String(row.version_code || 'default-baseline'),
        name: String(row.name || 'Heritage Gold Sovereign (Default)'),
        status: String(row.status || 'published'),
        tokens: sanitizeTokens(parseJson(row.tokens_json, {})),
        sections: sanitizeSections(parseJson(row.sections_json, [])),
        shell_config: sanitizeShellConfig(parseJson(row.shell_config_json, {})),
        custom_css: sanitizeCustomCss(row.custom_css || ''),
        created_by: row.created_by ? Number(row.created_by) : null,
        published_by: row.published_by ? Number(row.published_by) : null,
        published_at: row.published_at || null,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null,
    };
}
