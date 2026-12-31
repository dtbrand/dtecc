/**
 * Prepare Cloudflare Workers Static Assets directory (./cloudflare/public)
 * Runs automatically during `wrangler deploy` / `wrangler preview` via [build].
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

let _acorn = null;
try {
    const mod = await import('acorn');
    _acorn = mod.default || mod;
} catch {
    _acorn = null;
}

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'cloudflare', 'public');
const pagesSrcDir = path.join(rootDir, 'cloudflare', 'pages');
const pagesDestDir = path.join(publicDir, '_pages');
const adminPagesSrcDir = path.join(rootDir, 'cloudflare', 'admin_pages');
const adminPagesDestDir = path.join(publicDir, '_admin_pages');
const assetsSrcDir = path.join(rootDir, 'assets');
const assetsDestDir = path.join(publicDir, 'assets');
const adminSrcDir = path.join(rootDir, 'admin');
const adminAssetsDestDir = path.join(publicDir, 'admin');

const STATIC_EXTS = new Set([
    '.css',
    '.js',
    '.png',
    '.jpg',
    '.jpeg',
    '.webp',
    '.svg',
    '.gif',
    '.woff',
    '.woff2',
    '.json',
]);

function minifyCssSafe(css) {
    // Protect quoted strings and url(...) data URIs before stripping comments & whitespace
    const tokens = [];
    const placeholder = (m) => {
        const id = tokens.length;
        tokens.push(m);
        return `__DT_TOK_${id}__`;
    };
    let out = css.replace(/\/\*[\s\S]*?\*\//g, '');
    out = out.replace(/url\((?:[^)"']|"[^"]*"|'[^']*')*\)/gi, placeholder);
    out = out.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, placeholder);
    out = out
        .replace(/\s+/g, ' ')
        .replace(/\s*([{}:;,>~])\s*/g, '$1')
        .replace(/;\}/g, '}')
        // Safe 6-digit to 3-digit hex shortening (e.g. #ffffff -> #fff)
        .replace(/#([0-9a-fA-F])\1([0-9a-fA-F])\2([0-9a-fA-F])\3(?![0-9a-fA-F])/g, '#$1$2$3')
        // Restore required space before open paren in media/supports queries (never touch CSS :not(...) selector)
        .replace(/\band\(/gi, 'and (')
        .replace(/\bor\(/gi, 'or (')
        .replace(/(?<!:)\bnot\(/gi, 'not (');
    out = out.replace(/__DT_TOK_(\d+)__/g, (_, i) => tokens[Number(i)]);
    return out.trim();
}

function minifyCssTree(dir) {
    if (!fs.existsSync(dir)) return { files: 0, before: 0, after: 0 };
    let files = 0,
        before = 0,
        after = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const sub = minifyCssTree(full);
            files += sub.files;
            before += sub.before;
            after += sub.after;
        } else if (entry.isFile() && entry.name.endsWith('.css') && !entry.name.endsWith('.min.css')) {
            const raw = fs.readFileSync(full, 'utf8');
            const min = minifyCssSafe(raw);
            if (min.length < raw.length) {
                fs.writeFileSync(full, min);
                files++;
                before += Buffer.byteLength(raw);
                after += Buffer.byteLength(min);
            }
        }
    }
    return { files, before, after };
}

function compactJsSafe(src, filename) {
    if (!_acorn || !src || src.length < 256) return src;
    try {
        const comments = [];
        const tok = _acorn.tokenizer(src, {
            ecmaVersion: 'latest',
            sourceType: 'script',
            allowHashBang: true,
            onComment(block, _text, start, end) {
                // Keep license/legal banners (/*!) intact
                if (block && src.startsWith('/*!', start)) return;
                comments.push([start, end, block]);
            },
        });
        while (tok.getToken().type !== _acorn.tokTypes.eof) {
            /* drain tokens to collect real comment ranges only */
        }
        // Rebuild source skipping comments (replace block comments with space to avoid token merge)
        let out = '';
        let pos = 0;
        for (const [start, end, isBlock] of comments) {
            if (start < pos) continue;
            out += src.slice(pos, start);
            out += isBlock && src.slice(start, end).includes('\n') ? '\n' : isBlock ? ' ' : '';
            pos = end;
        }
        out += src.slice(pos);
        // Mark lines touched by template literals or multi-line strings so their whitespace is never altered
        const tokCheck = _acorn.tokenizer(out, {
            ecmaVersion: 'latest',
            sourceType: 'script',
            allowHashBang: true,
            locations: true,
        });
        const protectedLines = new Set();
        let t;
        while ((t = tokCheck.getToken()).type !== _acorn.tokTypes.eof) {
            if (
                t.type === _acorn.tokTypes.template ||
                (t.type === _acorn.tokTypes.string && t.loc.start.line !== t.loc.end.line)
            ) {
                for (let ln = t.loc.start.line; ln <= t.loc.end.line; ln++) {
                    protectedLines.add(ln);
                }
            }
        }
        const safeLines = out
            .split('\n')
            .map((line, idx) => (protectedLines.has(idx + 1) ? line : line.trim()))
            .filter((line, idx) => protectedLines.has(idx + 1) || line.length > 0)
            .join('\n');
        if (safeLines.length >= src.length) return src;
        // Strict syntax verification before emitting compacted file
        new vm.Script(safeLines, { filename });
        return safeLines;
    } catch {
        return src;
    }
}

function compactJsTree(dir) {
    if (!_acorn || !fs.existsSync(dir)) return { files: 0, before: 0, after: 0 };
    let files = 0,
        before = 0,
        after = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const sub = compactJsTree(full);
            files += sub.files;
            before += sub.before;
            after += sub.after;
        } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.endsWith('.min.js')) {
            const raw = fs.readFileSync(full, 'utf8');
            const min = compactJsSafe(raw, entry.name);
            if (min.length < raw.length) {
                fs.writeFileSync(full, min);
                files++;
                before += Buffer.byteLength(raw);
                after += Buffer.byteLength(min);
            }
        }
    }
    return { files, before, after };
}

function minifyHtmlSafe(html, filename) {
    if (!html || html.length < 128) return html;
    const blocks = [];
    const stash = (str) => {
        const id = blocks.length;
        blocks.push(str);
        return `<!--__DT_BLK_${id}__-->`;
    };
    // 1. Single-pass protect & minify <script>, <style>, <pre>, <textarea> (zero nesting ambiguity)
    let out = html.replace(
        /<(script|style|pre|textarea)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
        (full, tag, attrs, inner) => {
            const tLow = String(tag).toLowerCase();
            if (tLow === 'pre' || tLow === 'textarea') return stash(full);
            if (tLow === 'style') return stash(`<${tag}${attrs}>${minifyCssSafe(inner)}</${tag}>`);
            const a = String(attrs || '');
            if (/\bsrc\s*=/i.test(a) || /type\s*=\s*["']?(?:application\/(?:ld\+)?json|module)/i.test(a)) {
                return stash(full);
            }
            const trimmed = inner.trim();
            if (!trimmed) return stash(`<${tag}${attrs}></${tag}>`);
            const compacted = compactJsSafe(trimmed, `${filename}:inline`);
            return stash(`<${tag}${attrs}>${compacted}</${tag}>`);
        }
    );
    // 2. Strip non-conditional HTML comments (before restoring stashed placeholders)
    out = out.replace(/<!--(?!\[if\b|<!\[endif|__DT_BLK_\d+__)[\s\S]*?-->/gi, '');
    // 3. Safely trim line indentation, drop empty lines, and collapse excess spaces between tags
    out = out
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .join('\n')
        .replace(/>\s*\n\s*</g, '><');
    // 4. Restore protected blocks (callback prevents $-pattern interpretation inside JS/HTML)
    out = out.replace(/<!--__DT_BLK_(\d+)__-->/g, (_, i) => blocks[Number(i)]);
    return out.length < html.length ? out : html;
}

function minifyHtmlTree(dir) {
    if (!fs.existsSync(dir)) return { files: 0, before: 0, after: 0 };
    let files = 0,
        before = 0,
        after = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const sub = minifyHtmlTree(full);
            files += sub.files;
            before += sub.before;
            after += sub.after;
        } else if (entry.isFile() && entry.name.endsWith('.html')) {
            const raw = fs.readFileSync(full, 'utf8');
            const min = minifyHtmlSafe(raw, entry.name);
            fs.writeFileSync(full, min);
            files++;
            before += Buffer.byteLength(raw);
            after += Buffer.byteLength(min);
        }
    }
    return { files, before, after };
}

function copyFilteredStaticTree(src, dest) {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const sPath = path.join(src, entry.name);
        const dPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyFilteredStaticTree(sPath, dPath);
        } else if (entry.isFile() && STATIC_EXTS.has(path.extname(entry.name).toLowerCase())) {
            fs.copyFileSync(sPath, dPath);
        }
    }
}

fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(pagesDestDir, { recursive: true });
fs.mkdirSync(adminPagesDestDir, { recursive: true });
fs.mkdirSync(assetsDestDir, { recursive: true });

if (fs.existsSync(assetsSrcDir)) {
    fs.cpSync(assetsSrcDir, assetsDestDir, { recursive: true });
}

if (fs.existsSync(pagesSrcDir)) {
    fs.cpSync(pagesSrcDir, pagesDestDir, { recursive: true });
    const sfStats = minifyHtmlTree(pagesDestDir);
    console.log(
        `Minified ${sfStats.files} storefront/CRM HTML pages (HTML + inline CSS/JS): ${(sfStats.before / 1024).toFixed(1)}KB -> ${(sfStats.after / 1024).toFixed(1)}KB (-${sfStats.before > 0 ? (((sfStats.before - sfStats.after) / sfStats.before) * 100).toFixed(1) : '0.0'}%)`
    );
}

if (fs.existsSync(adminPagesSrcDir)) {
    fs.cpSync(adminPagesSrcDir, adminPagesDestDir, { recursive: true });
    const admStats = minifyHtmlTree(adminPagesDestDir);
    console.log(
        `Minified ${admStats.files} admin HTML pages (HTML + inline CSS/JS): ${(admStats.before / 1024).toFixed(1)}KB -> ${(admStats.after / 1024).toFixed(1)}KB (-${admStats.before > 0 ? (((admStats.before - admStats.after) / admStats.before) * 100).toFixed(1) : '0.0'}%)`
    );
}

copyFilteredStaticTree(adminSrcDir, adminAssetsDestDir);

const edgeBridgeSrc = path.join(rootDir, 'cloudflare', 'admin-edge-bridge.js');
if (fs.existsSync(edgeBridgeSrc)) {
    fs.mkdirSync(path.join(adminAssetsDestDir, 'assets', 'js'), { recursive: true });
    fs.copyFileSync(edgeBridgeSrc, path.join(adminAssetsDestDir, 'assets', 'js', 'admin-edge-bridge.js'));
}

const liveHydratorSrc = path.join(rootDir, 'cloudflare', 'admin-live-hydrator.js');
if (fs.existsSync(liveHydratorSrc)) {
    fs.mkdirSync(path.join(adminAssetsDestDir, 'assets', 'js'), { recursive: true });
    fs.copyFileSync(liveHydratorSrc, path.join(adminAssetsDestDir, 'assets', 'js', 'admin-live-hydrator.js'));
}

const adminModulesSrc = path.join(rootDir, 'cloudflare', 'admin-modules');
if (fs.existsSync(adminModulesSrc)) {
    const adminModulesDest = path.join(adminAssetsDestDir, 'assets', 'js', 'modules');
    fs.mkdirSync(adminModulesDest, { recursive: true });
    for (const entry of fs.readdirSync(adminModulesSrc)) {
        if (entry.endsWith('.js')) {
            fs.copyFileSync(path.join(adminModulesSrc, entry), path.join(adminModulesDest, entry));
        }
    }
}

// Emit Cloudflare Static Assets _headers for direct 0ms-CPU CDN delivery & layer isolation
const cdnHeaders = [
    '/assets/css/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: storefront-static-css',
    '',
    '/assets/js/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: storefront-static-js',
    '',
    '/assets/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: storefront-static-font',
    '',
    '/assets/images/*.webp',
    '  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: storefront-static-media',
    '',
    '/assets/images/*.svg',
    '  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: storefront-static-media',
    '',
    '/admin/assets/css/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: admin-static-css',
    '',
    '/admin/assets/js/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: admin-static-js',
    '',
    '/admin/*/assets/css/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: admin-module-css',
    '',
    '/admin/*/assets/js/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  X-Content-Type-Options: nosniff',
    '  X-DT-Layer: admin-module-js',
    '',
].join('\n');
fs.writeFileSync(path.join(publicDir, '_headers'), cdnHeaders);

for (const file of ['manifest.json', 'robots.txt', 'sw.js']) {
    const src = path.join(rootDir, file);
    if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(publicDir, file));
    }
}

const jsStats = compactJsTree(assetsDestDir);
const adminJsStats = compactJsTree(adminAssetsDestDir);
const swDest = path.join(publicDir, 'sw.js');
if (fs.existsSync(swDest)) {
    const swRaw = fs.readFileSync(swDest, 'utf8');
    const swMin = compactJsSafe(swRaw, 'sw.js');
    if (swMin.length < swRaw.length) {
        fs.writeFileSync(swDest, swMin);
        jsStats.files += 1;
        jsStats.before += Buffer.byteLength(swRaw);
        jsStats.after += Buffer.byteLength(swMin);
    }
}
const totJsBefore = jsStats.before + adminJsStats.before;
const totJsAfter = jsStats.after + adminJsStats.after;
const jsPctSaved = totJsBefore > 0 ? (((totJsBefore - totJsAfter) / totJsBefore) * 100).toFixed(1) : '0.0';
const cssStats = minifyCssTree(assetsDestDir);
const adminCssStats = minifyCssTree(adminAssetsDestDir);
const totCssBefore = cssStats.before + adminCssStats.before;
const totCssAfter = cssStats.after + adminCssStats.after;
const pctSaved = totCssBefore > 0 ? (((totCssBefore - totCssAfter) / totCssBefore) * 100).toFixed(1) : '0.0';
console.log(
    `Prepared cloudflare/public static assets, storefront pages, and real admin templates/assets. (Minified ${cssStats.files + adminCssStats.files} CSS files: ${(totCssBefore / 1024).toFixed(1)}KB -> ${(totCssAfter / 1024).toFixed(1)}KB, -${pctSaved}% | Compacted ${jsStats.files + adminJsStats.files} JS files: ${(totJsBefore / 1024).toFixed(1)}KB -> ${(totJsAfter / 1024).toFixed(1)}KB, -${jsPctSaved}%)`
);
