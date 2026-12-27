# DT Brand's — Decoupled Architecture & Module Isolation

Storefront (customer-facing), Admin CRM, APIs, and Static Assets are strictly isolated so no layer slows down or conflicts with another.

## 1. Layer Separation

| Layer | Paths | How It Is Served | Cross-Layer Coupling |
| --- | --- | --- | --- |
| **Storefront Static** | `/assets/css/*`, `/assets/js/*`, `/assets/fonts/*`, `/assets/images/*.{webp,svg}` | Direct Cloudflare CDN (`run_worker_first` bypassed, **0 ms Worker CPU**, `_headers` immutable cache) | `0` `/admin/` JS/CSS imports, `0` third-party JS trackers |
| **Storefront HTML** | `/`, `/shop`, `/product`, `/cart`, `/checkout`, `/account`, `/reseller`, `/retailer`, `/wholesale`, etc. | Edge Worker injects live D1 products, role-scoped pricing, and stale-demo guard (`no-cache`) | Uses shared cacheable `dt-shared-*.{css,js}` (total HTML cut `10.4 MB -> 3.90 MB`) |
| **Admin Static & Modules** | `/admin/assets/css/*`, `/admin/assets/js/*`, `/admin/*/assets/*` | Direct Cloudflare CDN (`run_worker_first` bypassed, **0 ms Worker CPU**, `_headers` immutable cache) | `0` storefront `/assets/(js|css)/` imports |
| **Admin HTML** | `/admin/*` (230+ templates) | Auth-gated Edge Worker (`302 -> /admin/login/` when unauthenticated) + CSRF token injection | Loads slim **`admin-live-hydrator.js` core (~88 KB, down from 466 KB)** |
| **Admin Lazy Modules** | `/admin/assets/js/modules/{orders,products,catalogue,extended}.js` | Downloaded on-demand **only** on matching `/admin/*` routes | Each module depends only on `window.__dtHydratorCore` |
| **Cloud Media** | `/media/*` | Worker Range (206) streaming + Edge Cache for non-Range images | Decoupled from static bundles |
| **API Layer** | `/api/*.php` | Slim Worker JSON dispatcher (`cloudflare/lib/api-handlers.js`, **1,689 lines** — down from 16,951!) delegating to **13** domain modules under `cloudflare/lib/routes/{products,auth,orders,payments,shipping,media-storage,taxonomy,content,storefront-cart,notifications,pricing-reviews,admin-reports,b2b-portal}.js`, plus `phase2-handlers.js`, `admin-data.js`, `storage.js`, `utils.js` | Strict CSRF + RBAC + D1 schema isolation |

## 2. Admin Lazy Module Map

| Route Prefix | Loaded Module(s) |
| --- | --- |
| `/admin/` (Dashboard) | Core only (~88 KB raw; `-81%` lighter) |
| `/admin/orders*` | Core + `modules/orders.js` (+ `extended.js` on `/returns`, `/refunds`) |
| `/admin/products*` | Core + `modules/products.js` |
| `/admin/catalogue*` | Core + `modules/catalogue.js` |
| `/admin/{payments,reports,pricing,shipping,customers,marketing,notifications,reviews,support,system,audit,integrations,developer,users,whatsapp,ai}*` | Core + `modules/extended.js` |

## 3. Verification

Run:
```bash
node cloudflare/prepare-assets.mjs
node tests/test_isolation_boundaries.mjs
node tests/test_worker_p2_parity.mjs
npm run lint:worker
```
