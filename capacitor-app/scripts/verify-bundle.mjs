/**
 * Automated integrity audit for capacitor-app/www/
 * Verifies every original HTML page, CSS file, JS file, and local asset exists.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');
const wwwDir = path.join(appDir, 'www');
const repoRoot = path.resolve(appDir, '..');

let passed = 0;
let failed = 0;

function assertCheck(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const origPages = fs.readdirSync(path.join(repoRoot, 'cloudflare', 'pages')).filter((f) => f.endsWith('.html'));
assertCheck('All 23 original HTML pages copied', origPages.every((f) => fs.existsSync(path.join(wwwDir, f))), `expected ${origPages.length} pages`);

const origCss = fs.readdirSync(path.join(repoRoot, 'assets', 'css')).filter((f) => f.endsWith('.css'));
assertCheck('All original CSS files copied byte-for-byte', origCss.every((f) => {
  const s = fs.readFileSync(path.join(repoRoot, 'assets', 'css', f));
  const d = fs.readFileSync(path.join(wwwDir, 'assets', 'css', f));
  return Buffer.compare(s, d) === 0;
}));

const origJs = fs.readdirSync(path.join(repoRoot, 'assets', 'js')).filter((f) => f.endsWith('.js'));
assertCheck('All original JS files present in www/assets/js', origJs.every((f) => fs.existsSync(path.join(wwwDir, 'assets', 'js', f))));

assertCheck('Native bridge script injected', fs.existsSync(path.join(wwwDir, 'dt-native-bridge.js')));
assertCheck('Dynamic product router (/product.html) exists', fs.existsSync(path.join(wwwDir, 'product.html')));
assertCheck('Server logout router (/logout.html) exists', fs.existsSync(path.join(wwwDir, 'logout.html')));

// Verify zero leftover local non-API .php page navigation targets in bundled HTML or JS
// (Public share links explicitly using DT_API_ORIGIN are allowed.)
const LOCAL_PHP_RE = /(?<!\/api)\/(index|shop|cart|checkout|wishlist|account|track|wholesale|reseller|retailer|about-us|contact|privacy|shipping|terms|product|logout)\.php\b/g;
const leftoverPhp = [];
for (const [label, dir, ext] of [
  ['html', wwwDir, '.html'],
  ['js', path.join(wwwDir, 'assets', 'js'), '.js'],
]) {
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(ext))) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    let m;
    while ((m = LOCAL_PHP_RE.exec(text)) !== null) {
      const prefix = text.slice(Math.max(0, m.index - 80), m.index);
      if (!prefix.includes('DT_API_ORIGIN')) {
        leftoverPhp.push(`${label}:${file} -> ${m[0]}`);
        break;
      }
    }
    LOCAL_PHP_RE.lastIndex = 0;
  }
}
assertCheck('Zero leftover local non-API .php page links in HTML & JS', leftoverPhp.length === 0, leftoverPhp.slice(0, 10).join(', '));

// Verify product-*.html stripped viewport-fit=cover
const prodPages = origPages.filter((f) => /^product-\d+\.html$/.test(f));
assertCheck('All product-*.html strip viewport-fit=cover for SystemBars', prodPages.every((f) => !/viewport-fit=cover/i.test(fs.readFileSync(path.join(wwwDir, f), 'utf8'))));

// Verify no stale baked-in non-empty CSRF token remains in bundled HTML
const staleCsrf = origPages.filter((f) => /<meta\s+name=["']csrf-token["']\s+content=["'][^"']+["']/i.test(fs.readFileSync(path.join(wwwDir, f), 'utf8')));
assertCheck('Zero stale baked-in CSRF tokens in bundled HTML', staleCsrf.length === 0, staleCsrf.join(', '));

// Check every local /assets/... reference inside all copied HTML files exists
const missingAssets = new Set();
for (const page of origPages) {
  const html = fs.readFileSync(path.join(wwwDir, page), 'utf8');
  const refs = html.matchAll(/(?:href|src)=["'](\/assets\/[^"'?#]+)(?:[?#][^"']*)?["']/gi);
  for (const m of refs) {
    const assetPath = path.join(wwwDir, m[1].replace(/^\/+/, ''));
    if (!fs.existsSync(assetPath)) {
      missingAssets.add(`${page} -> ${m[1]}`);
    }
  }
}
assertCheck('Zero missing local /assets/ references across all HTML pages', missingAssets.size === 0, [...missingAssets].slice(0, 10).join(', '));

// Check clean route aliases exist
for (const r of ['shop', 'cart', 'checkout', 'wishlist', 'account', 'track', 'wholesale', 'reseller', 'retailer']) {
  assertCheck(`Route alias /${r}/index.html exists`, fs.existsSync(path.join(wwwDir, r, 'index.html')));
}

console.log(`\nCapacitor Bundle Audit: ${passed} PASSED, ${failed} FAILED`);
if (failed > 0) process.exit(1);
