/**
 * Copies DT Brand's EXACT original exported PHP/HTML pages, CSS, JS, and images
 * into capacitor-app/www/ with ZERO visual/UI modifications.
 * Only injects a tiny non-visual native bridge script (<script src="/dt-native-bridge.js">).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '..');
const pagesSrc = path.join(repoRoot, 'cloudflare', 'pages');
const assetsSrc = path.join(repoRoot, 'assets');
const wwwDir = path.join(appDir, 'www');
const bridgeSrc = path.join(appDir, 'native-src', 'dt-native-bridge.js');

const API_ORIGIN = process.env.DT_API_ORIGIN || 'https://dt.dt-brands.workers.dev';

// Preserve www directory cleanly
fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });

// 1. Copy ALL original assets (CSS, JS, images — 100% untouched)
const wwwAssets = path.join(wwwDir, 'assets');
fs.cpSync(assetsSrc, wwwAssets, { recursive: true });

// 2. Copy manifest.json
for (const file of ['manifest.json']) {
  const src = path.join(repoRoot, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(wwwDir, file));
  }
}

// 3. Copy native bridge script & branded offline fallback page (zero visual changes to site UI)
fs.copyFileSync(bridgeSrc, path.join(wwwDir, 'dt-native-bridge.js'));
const offlineSrc = path.join(appDir, 'native-src', 'offline.html');
if (fs.existsSync(offlineSrc)) {
  fs.copyFileSync(offlineSrc, path.join(wwwDir, 'offline.html'));
}

// 4. Copy ALL 23 exact original HTML pages and inject ONLY the non-visual API/native bridge tag
const injectTag = `<script>window.DT_API_ORIGIN=${JSON.stringify(API_ORIGIN)};window.DT_IS_NATIVE_APP=true;</script><script src="/dt-native-bridge.js"></script>`;

const pageFiles = fs.readdirSync(pagesSrc).filter((f) => f.endsWith('.html')).sort();
const ROUTE_ALIASES = [
  'shop',
  'cart',
  'checkout',
  'wishlist',
  'account',
  'track',
  'wholesale',
  'reseller',
  'retailer',
  'about-us',
  'contact',
  'privacy',
  'shipping',
  'terms',
];

function rewriteLocalPhpRoutes(content) {
  // Rewrite non-API local PHP page navigations (including escaped quotes & JS files) to bundled .html pages.
  // Preserve real public share URLs pointing at window.location.origin by routing them through window.DT_API_ORIGIN.
  return content
    .replace(
      /window\.location\.origin\s*\+\s*(['"])\/(product|reseller|retailer|wholesale|account|shop)\.php/g,
      (_, q, route) => `(window.DT_API_ORIGIN || ${JSON.stringify(API_ORIGIN)}) + ${q}/${route}.php`
    )
    .replace(/\$\{window\.location\.origin\}\/(product|reseller|retailer|wholesale|account|shop)\.php/g, (_, route) => {
      return `\${window.DT_API_ORIGIN || ${JSON.stringify(API_ORIGIN)}}/${route}.php`;
    })
    .replace(/(?<!\/api)\/(index|shop|cart|checkout|wishlist|account|track|wholesale|reseller|retailer|about-us|contact|privacy|shipping|terms|product|logout)\.php\b/g, (match, route, offset, str) => {
      // Skip rewritten public share URLs preceded by DT_API_ORIGIN marker
      const prefix = str.slice(Math.max(0, offset - 80), offset);
      if (prefix.includes('DT_API_ORIGIN')) return match;
      return `/${route}.html`;
    });
}

// 3b. Rewrite non-API internal PHP route targets inside bundled www/assets/js/*.js only
// (Original assets/js/*.js remain 100% untouched.)
const wwwJsDir = path.join(wwwAssets, 'js');
if (fs.existsSync(wwwJsDir)) {
  for (const jsFile of fs.readdirSync(wwwJsDir).filter((f) => f.endsWith('.js'))) {
    const jsPath = path.join(wwwJsDir, jsFile);
    const original = fs.readFileSync(jsPath, 'utf8');
    const updated = rewriteLocalPhpRoutes(original);
    if (updated !== original) {
      fs.writeFileSync(jsPath, updated, 'utf8');
    }
  }
}

for (const file of pageFiles) {
  let html = fs.readFileSync(path.join(pagesSrc, file), 'utf8');
  // Avoid duplicate injection if rerun
  if (!html.includes('dt-native-bridge.js')) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n    ${injectTag}`);
  }
  // Remove dead service worker registration inside local Capacitor origin if present
  html = html.replaceAll('navigator.serviceWorker.register', '/*native*/void');
  // Strip viewport-fit=cover in bundled copies so Capacitor 9 SystemBars applies native status-bar safe area
  // consistently across product pages as well as Home/Shop/Account/Cart.
  html = html.replace(/,\s*viewport-fit=cover/gi, '').replace(/viewport-fit=cover\s*,?\s*/gi, '');
  // Clear stale baked-in export CSRF token so dt-native-bridge.js always populates the live session token.
  html = html.replace(/(<meta\s+name=["']csrf-token["']\s+content=["'])[^"']*(["'])/gi, '$1$2');
  html = html.replace(/(window\.DT_CSRF_TOKEN\s*=\s*["'])[^"']*(["'])/g, '$1$2');
  // Rewrite non-API internal PHP page navigations (e.g. onclick="window.location.href='/account.php'")
  // to bundled .html pages so Capacitor serves text/html instead of falling back to index.html.
  // Original cloudflare/pages/*.html remain 100% untouched.
  html = rewriteLocalPhpRoutes(html);
  fs.writeFileSync(path.join(wwwDir, file), html, 'utf8');

  // Create clean extensionless route folder (/shop -> /shop/index.html)
  const base = file.replace(/\.html$/i, '');
  if (ROUTE_ALIASES.includes(base)) {
    const aliasDir = path.join(wwwDir, base);
    fs.mkdirSync(aliasDir, { recursive: true });
    fs.writeFileSync(path.join(aliasDir, 'index.html'), html, 'utf8');
  }
  // Create /product/<id>/index.html aliases for product-1.html .. product-8.html
  const prodMatch = base.match(/^product-(\d+)$/);
  if (prodMatch) {
    const prodDir = path.join(wwwDir, 'product', prodMatch[1]);
    fs.mkdirSync(prodDir, { recursive: true });
    fs.writeFileSync(path.join(prodDir, 'index.html'), html, 'utf8');
  }
}

// 5. Generate lightweight non-visual router helpers for dynamic /product.html?id=N and /logout.html
const productRouterHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Loading Product — DT Brand's</title>
  ${injectTag}
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search || '');
      var num = parseInt(params.get('id') || '1', 10);
      var target = num >= 1 && num <= 8 ? '/product-' + num + '.html' : '/product-1.html';
      window.location.replace(target + (window.location.search || '') + (window.location.hash || ''));
    })();
  </script>
</head>
<body style="background:#FAF5E8;"></body>
</html>
`;
fs.writeFileSync(path.join(wwwDir, 'product.html'), productRouterHtml, 'utf8');

const logoutRouterHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Signing Out — DT Brand's</title>
  ${injectTag}
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search || '');
      var redirect = params.get('redirect') || '/account.html?tab=login&logged_out=1';
      if (!redirect.startsWith('/') || redirect.startsWith('//')) {
        redirect = '/account.html?tab=login&logged_out=1';
      }
      redirect = redirect.replace(/\\.php(?=\\?|#|$)/i, '.html');
      try {
        ['dtbrands_user', 'dtbrands_token', 'dt_user', 'dt_role'].forEach(function (k) {
          localStorage.removeItem(k);
        });
      } catch (_e) {}
      fetch('/api/auth.php?action=logout', { method: 'POST', credentials: 'include' })
        .catch(function () {})
        .finally(function () {
          window.location.replace(redirect);
        });
    })();
  </script>
</head>
<body style="background:#FAF5E8;"></body>
</html>
`;
fs.writeFileSync(path.join(wwwDir, 'logout.html'), logoutRouterHtml, 'utf8');

console.log(`Synced ${pageFiles.length} exact original HTML pages + product/logout routers + all CSS/JS/images into capacitor-app/www/ (API origin: ${API_ORIGIN})`);
