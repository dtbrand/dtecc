/**
 * Automated Layer Isolation & Lazy-Module Boundary Verification
 * Ensures Storefront, Admin Panel, Static CDN, and API layers stay strictly decoupled.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function walkHtml(dir, out = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkHtml(full, out);
        else if (ent.isFile() && ent.name.endsWith('.html')) out.push(full);
    }
    return out;
}

// 1. Storefront HTML must NEVER load /admin/ JS or CSS
const sfPages = walkHtml(path.join(root, 'cloudflare', 'pages'));
for (const fp of sfPages) {
    const html = fs.readFileSync(fp, 'utf8');
    const adminAsset = html.match(/(?:src|href)=["']\/admin\/[^"']+\.(?:js|css)[^"']*/i);
    assert.equal(adminAsset, null, `Storefront ${path.relative(root, fp)} leaks admin asset: ${adminAsset?.[0]}`);
    const extScript = html.match(/<script[^>]+src=["']https?:\/\/[^"']+/i);
    assert.equal(extScript, null, `Storefront ${path.relative(root, fp)} loads external script: ${extScript?.[0]}`);
}
console.log(`[PASS] Storefront isolation: ${sfPages.length}/${sfPages.length} pages have 0 /admin/ assets & 0 3rd-party JS`);

// 2. Admin HTML must NEVER load storefront /assets/(js|css)/
const admPages = walkHtml(path.join(root, 'cloudflare', 'admin_pages'));
for (const fp of admPages) {
    const html = fs.readFileSync(fp, 'utf8');
    const sfAsset = html.match(/(?:src|href)=["']\/assets\/(?:js|css)\/[^"']+/i);
    assert.equal(sfAsset, null, `Admin ${path.relative(root, fp)} leaks storefront asset: ${sfAsset?.[0]}`);
    const extScript = html.match(/<script[^>]+src=["']https?:\/\/[^"']+/i);
    assert.equal(extScript, null, `Admin ${path.relative(root, fp)} loads external script: ${extScript?.[0]}`);
}
console.log(`[PASS] Admin isolation: ${admPages.length}/${admPages.length} pages have 0 storefront JS/CSS & 0 3rd-party JS`);

// 3. Slimmed admin hydrator core + all 4 lazy modules must exist in source and built public output
const coreBytes = fs.statSync(path.join(root, 'cloudflare', 'admin-live-hydrator.js')).size;
assert.ok(coreBytes < 100 * 1024, `Expected admin-live-hydrator.js core < 100 KB, got ${(coreBytes / 1024).toFixed(1)} KB`);
const expectedMods = ['orders.js', 'products.js', 'catalogue.js', 'extended.js'];
for (const mod of expectedMods) {
    assert.ok(fs.existsSync(path.join(root, 'cloudflare', 'admin-modules', mod)), `Missing source module: ${mod}`);
    assert.ok(
        fs.existsSync(path.join(root, 'cloudflare', 'public', 'admin', 'assets', 'js', 'modules', mod)),
        `Missing built module: ${mod}`
    );
}
console.log(`[PASS] Admin lazy modules: core ${(coreBytes / 1024).toFixed(1)} KB (<100 KB) + 4/4 modules built`);

// 4. _headers file generated with both storefront and admin CDN layers
const headersTxt = fs.readFileSync(path.join(root, 'cloudflare', 'public', '_headers'), 'utf8');
for (const tok of ['/assets/css/*', '/assets/js/*', '/admin/assets/css/*', '/admin/assets/js/*', 'X-DT-Layer: storefront-static-js', 'X-DT-Layer: admin-static-js']) {
    assert.ok(headersTxt.includes(tok), `Missing token in cloudflare/public/_headers: ${tok}`);
}
console.log('[PASS] Static CDN _headers generated with storefront/admin layer isolation');

// 5. wrangler.jsonc run_worker_first bypasses pure static assets
const wranglerRaw = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
for (const pat of ['"!/assets/css/*"', '"!/assets/js/*"', '"!/admin/assets/css/*"', '"!/admin/assets/js/*"']) {
    assert.ok(wranglerRaw.includes(pat), `Missing static bypass in wrangler.jsonc: ${pat}`);
}
console.log('[PASS] wrangler.jsonc run_worker_first bypasses pure static CDN assets');

console.log('ALL_ISOLATION_BOUNDARY_CHECKS_PASS');
