# Architecture — DT Brand's & Jai Hanuman Tex

Dual-runtime commerce architecture serving the public storefront, B2B trade portals
(wholesale, reseller, retailer), WhatsApp CRM, admin console, and webhook handlers
across both PHP/MySQL (Hostinger) and Cloudflare Workers/D1 from one canonical contract.

## Directory Topology

```text
/                          # Web root
├── index.php / shop.php / product.php / wholesale.php / reseller.php / retailer.php
├── account.php / cart.php / checkout.php / wishlist.php
├── admin/                 # Admin console (guarded by admin/includes/adminguard.php + CSRF)
├── api/                   # REST endpoints & webhooks (guarded by api/_guard.php)
├── src/                   # PSR-4 domain managers (DTBrand\ & DT\Services\ engines)
├── cloudflare/            # Cloudflare Workers + D1 parity layer
│   ├── worker.js          # Edge router, SSR hydration & anti-FOUC shell
│   ├── prepare-assets.mjs # All-in-one HTML/CSS/JS/Admin/sw.js minifier (`npm run build`)
│   ├── lib/
│   │   ├── ai-service.js      # Reusable AI prompts, provider allowlist & LLM caller
│   │   ├── theme-sanitize.js  # Theme tokens, sections & CSS sanitizer
│   │   ├── invoice-pdf.js     # Zero-dep PDF-1.4 GST Tax Invoice generator
│   │   ├── api-handlers.js    # Canonical D1 REST router & CSRF guard
│   │   ├── phase2-handlers.js # AI Command Center & Grounded Help (re-exports split modules)
│   │   ├── direct-upi.js      # Strict bank-match Direct UPI engine
│   │   ├── storage.js / utils.js / admin-data.js
│   │   └── routes/            # Domain routes (auth, orders, payments, b2b-portal, system, integrations, whatsapp, whatsapp-admin, customizer, support, auto-audit, etc.)
│   ├── admin-edge-bridge.js / admin-live-hydrator.js / admin-modules/
│   ├── schema.sql         # D1 SQLite schema & approved base lookup data
│   └── export-*.php       # Admin/storefront Edge export generators
├── Shared/                # Shared storefront & checkout partials
├── includes/              # Storefront layout helpers
├── config/                # Configuration & .env loaders
├── database/
│   ├── migrations/        # Sequential SQL migrations (ledger + SHA-256 checksums)
│   ├── seeds/             # Opt-in demo fixtures (demo_fixtures.sql, kept off prod migrations)
│   ├── seeders/           # DatabaseSeeder.php (lookup/categories/CMS defaults)
│   └── migrate.php        # Lock-protected fail-fast migration runner
├── tests/                 # PHPUnit + isolated SQLite security/parity test suites & Playwright E2E
├── scripts/               # Lint & packaging utilities
├── docs/audit/            # Owner decisions, finding ledger, fix evidence, action registry
├── assets/                # Public CSS / JS / images & hardened upload directory
└── .htaccess              # Canonical rewrites, directory protection & upload script blocks
```

## Multi-Channel Pricing & Access

| Channel   | Source column                              | Gate                                      |
| --------- | ------------------------------------------ | ----------------------------------------- |
| Retail    | `products.retail_price` / `customer_price` | Public; self-signup activates immediately |
| Wholesale | `products.wholesale_price`                 | Active admin-approved `wholesale` account |
| Reseller  | `products.reseller_price`                  | Active admin-approved `reseller` account  |
| Retailer  | `products.retailer_price` / `retail_price` | Active admin-approved `retailer` account  |
| WhatsApp  | Server-resolved channel / concierge        | `OrderManager::resolveChannel()`          |

All tier selection, coupon calculation, stock/Full-Set checks, GST, and shipping
computation happen server-side; client-supplied pricing parameters are ignored.

## Schema & Runtime Parity

- Schema DDL belongs strictly to `database/migrations/` and `cloudflare/schema.sql`
  (no runtime `CREATE TABLE` / `ALTER TABLE` repairs inside request paths).
- Both PHP managers and Cloudflare D1 handlers return honest `REAL_DATA`, `EMPTY`,
  `UNCONFIGURED`, or `UNAVAILABLE` (`503`/`422`) states rather than mock fallback datasets.

## Where to Read Next

- `docs/audit/owner-decisions.md` — binding remediation decisions
- `docs/audit/finding-ledger.csv` — audited finding tracker (`DT-001`–`DT-072`)
- `API.md` / `DATABASE.md` / `DEPLOYMENT.md` / `TESTING.md`
