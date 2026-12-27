/**
 * Prepare Cloudflare Workers Static Assets directory (./cloudflare/public)
 * Runs automatically during `wrangler deploy` / `wrangler preview` via [build].
 */

import fs from 'node:fs';
import path from 'node:path';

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
        // Restore required space before open paren in media/supports queries & calc operators
        .replace(/\band\(/gi, 'and (')
        .replace(/\bor\(/gi, 'or (')
        .replace(/\bnot\(/gi, 'not (');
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
    let htmlRaw = 0,
        htmlMin = 0;
    for (const entry of fs.readdirSync(pagesSrcDir)) {
        if (entry.endsWith('.html')) {
            const rawHtml = fs.readFileSync(path.join(pagesSrcDir, entry), 'utf8');
            const minHtml = rawHtml.replace(
                /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
                (_, open, css, close) => open + minifyCssSafe(css) + close
            );
            htmlRaw += Buffer.byteLength(rawHtml);
            htmlMin += Buffer.byteLength(minHtml);
            fs.writeFileSync(path.join(pagesDestDir, entry), minHtml);
        }
    }
    console.log(
        `Minified inline <style> in _pages: ${(htmlRaw / 1024).toFixed(1)}KB -> ${(htmlMin / 1024).toFixed(1)}KB (-${htmlRaw > 0 ? (((htmlRaw - htmlMin) / htmlRaw) * 100).toFixed(1) : '0.0'}%)`
    );
}

if (fs.existsSync(adminPagesSrcDir)) {
    fs.cpSync(adminPagesSrcDir, adminPagesDestDir, { recursive: true });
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

for (const file of ['manifest.json', 'robots.txt', 'sw.js']) {
    const src = path.join(rootDir, file);
    if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(publicDir, file));
    }
}

const cssStats = minifyCssTree(assetsDestDir);
const adminCssStats = minifyCssTree(adminAssetsDestDir);
const totCssBefore = cssStats.before + adminCssStats.before;
const totCssAfter = cssStats.after + adminCssStats.after;
const pctSaved = totCssBefore > 0 ? (((totCssBefore - totCssAfter) / totCssBefore) * 100).toFixed(1) : '0.0';
console.log(
    `Prepared cloudflare/public static assets, storefront pages, and real admin templates/assets. (Minified ${cssStats.files + adminCssStats.files} CSS files: ${(totCssBefore / 1024).toFixed(1)}KB -> ${(totCssAfter / 1024).toFixed(1)}KB, -${pctSaved}%)`
);
