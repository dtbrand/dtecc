<div align="center">

<img src="assets/images/logo.png" alt="DT Brand's & Jai Hanuman Tex Logo" width="88" />

# DT Brand's &amp; Jai Hanuman Tex

**Dual-Runtime B2B, Wholesale &amp; Retail Ethnic Commerce Platform**

[![Live Edge Storefront](https://img.shields.io/badge/Cloudflare%20Workers-Live%20Storefront-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://dt.dt-brands.workers.dev)
[![PHP 8.1+](https://img.shields.io/badge/PHP-%3E%3D8.1-777BB4?style=for-the-badge&logo=php&logoColor=white)](composer.json)
[![Cloudflare D1 & KV](https://img.shields.io/badge/Cloudflare-D1%20SQL%20%2B%20KV-0D9488?style=for-the-badge&logo=cloudflareworkers&logoColor=white)](wrangler.jsonc)
[![CI Workflows](https://img.shields.io/badge/CI-PHPUnit%20%C2%B7%20ESLint%20%C2%B7%20CodeQL-111827?style=for-the-badge&logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

[Architecture](#architecture-at-a-glance) &nbsp;&bull;&nbsp;
[Channels &amp; Pricing](#channels--b2b-access-rules) &nbsp;&bull;&nbsp;
[Cloudflare Edge](#cloudflare-workers-d1--kv) &nbsp;&bull;&nbsp;
[Local Setup](#local-development--verification) &nbsp;&bull;&nbsp;
[Security](#security--fail-closed-guarantees) &nbsp;&bull;&nbsp;
[Documentation](#documentation-index)

</div>

---

Unified commerce codebase powering the **DT Brand's** direct storefront, **Wholesale / Retailer / Reseller** B2B portals, multi-module **Admin Console**, **WhatsApp CRM Inbox**, and signature-verified **payment &amp; logistics webhooks** across both **PHP 8.1+ / MySQL** and **Cloudflare Workers / D1 / KV**.

## Architecture at a Glance

| Layer                         | Purpose                                                                | Key Paths                                                                                                                                                                                                            |
| :---------------------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Storefront &amp; Portals**  | Retail catalogue, PDP, wholesale, reseller &amp; retailer portals      | `index.php`, `shop.php`, `product.php`, `wholesale.php`, `reseller.php`, `retailer.php`, `Shared/compare.php`                                                                                                        |
| **Account, Cart &amp; Track** | Customer dashboard, cart sync, wishlist, checkout &amp; order tracking | `account.php`, `cart.php`, `wishlist.php`, `checkout.php`, `track.php`, `s.php`                                                                                                                                      |
| **Admin Console**             | CSRF- &amp; session-guarded operations suite (`adminguard.php`)        | `admin/`, `admin/includes/adminguard.php`, `cloudflare/admin-edge-bridge.js`                                                                                                                                         |
| **REST &amp; Webhook APIs**   | Fail-closed JSON APIs (`_guard.php`) &amp; signed gateway webhooks     | `api/*.php`, `api/stock_alerts.php`, `api/webhooks/{razorpay,cashfree,delhivery,bluedart,tci,whatsapp}.php`                                                                                                          |
| **Domain Engines**            | Server-side pricing, orders, inventory, AI, WhatsApp &amp; auto-audit  | `src/` (`ProductCatalog`, `OrderManager`, `CustomerManager`, `PricingCalculator`, `DiscountEngine`, `PaymentManager`, `InventoryManager`, `AiManager`, `AutoAuditEngine`, `WhatsAppInboxService`, `ThemeCustomizer`) |
| **Cloudflare Edge**           | Zero-origin Workers SSR, static asset bundle, D1 &amp; KV edge bridge  | `cloudflare/worker.js`, `cloudflare/lib/`, `cloudflare/schema.sql`, `cloudflare/prepare-assets.mjs`, `wrangler.jsonc`                                                                                                |
| **Schema &amp; Migrations**   | Sequenced checksum-verified SQL migrations (`38` files) &amp; seeders  | `database/migrations/*.sql`, `database/migrate.php`, `database/seeders/DatabaseSeeder.php`, `database/seeds/demo_fixtures.sql`                                                                                       |
| **Health Probes**             | Edge &amp; database readiness checks                                   | `_worker/health`, `api/health.php`, `api/db_health.php`                                                                                                                                                              |

---

## Channels &amp; B2B Access Rules

> Pricing tiers, MOQ/MCQ assortment rules, coupon eligibility, GST calculation, and shipping zone rates are **always resolved server-side** from the authenticated session and database records. Client-submitted prices or channels are ignored, and guest responses omit B2B wholesale/reseller rates.

| Channel       | Entry Point                | Pricing Source                | Approval &amp; Access Rule                                                                                          |
| :------------ | :------------------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| **Retail**    | `shop.php` / `product.php` | `retail_price`                | Public browsing; customer registrations activate immediately (`status = 'active'`).                                 |
| **Wholesale** | `wholesale.php`            | `wholesale_price`             | Self-registered B2B accounts enter `status = 'pending'` until approved (`type = 'wholesale'`, `status = 'active'`). |
| **Reseller**  | `reseller.php`             | `reseller_price`              | Approved reseller tier (`type = 'reseller'`, `status = 'active'`) with reseller customer CRM &amp; margin tools.    |
| **Retailer**  | `retailer.php`             | `retail_price` / lot slabs    | Approved retailer tier (`type = 'retailer'`, `status = 'active'`) with MOQ and full-set assortment checks.          |
| **WhatsApp**  | Concierge &amp; CRM Inbox  | Server thread &amp; catalogue | Official helpline `+91 70463 63528` (`917046363528`), managed via `api/whatsapp.php`.                               |

---

## Deployment Runtimes

### Cloudflare Workers, D1 &amp; KV

- **Live Deployment:** [`https://dt.dt-brands.workers.dev`](https://dt.dt-brands.workers.dev)
- **Admin First-Time Setup:** [`https://dt.dt-brands.workers.dev/admin/`](https://dt.dt-brands.workers.dev/admin/) prompts one-time Super Admin initialization (`POST /api/auth.php?action=admin_setup`) when `users` is empty, then locks permanently.
- **Configuration &amp; Schema:** [wrangler.jsonc](wrangler.jsonc) binds `DB` (`dt-brands-db`), `KV`, and `ASSETS`; schema and baseline catalog/zones live in [cloudflare/schema.sql](cloudflare/schema.sql).
- **Manual CI Deploy:** [.github/workflows/deploy-cloudflare.yml](.github/workflows/deploy-cloudflare.yml) provides a `workflow_dispatch` deploy (`dry_run` defaults to `true`) using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets with preflight `lint:worker` and `test_worker_p2_parity.mjs` checks.

```bash
# Rebuild Worker HTML/admin exports and static asset bundle (cloudflare/public/)
php cloudflare/export-pages.php
php cloudflare/export-admin.php
node cloudflare/prepare-assets.mjs

# Set required session signing secret in Cloudflare (never commit secrets)
npx wrangler secret put SESSION_SECRET
```

### Hostinger PHP / MySQL

1. Provision PHP `8.1+` (`8.2` recommended) and MySQL/MariaDB with `.env` copied from `.env.example` (`DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, payment keys, and optional seed credentials).
2. Run sequential migrations with advisory locking and SHA-256 verification:

```bash
php database/migrate.php --run
```

3. Production migrations load schema, permissions, feature flags, and baseline lookup settings only. Keep `database/seeds/demo_fixtures.sql` out of live production databases.

---

## Local Development &amp; Verification

```bash
git clone https://github.com/dtbrand/dtecc.git
cd dtecc
cp .env.example .env
composer install
npm install
```

| Check                 | Command                                                       | Scope                                                                   |
| :-------------------- | :------------------------------------------------------------ | :---------------------------------------------------------------------- |
| **PHP Syntax Lint**   | `php scripts/lint-all.php`                                    | Syntax check across all PHP files                                       |
| **PHPUnit Suite**     | `php vendor/bin/phpunit --configuration phpunit.xml`          | Core domain unit &amp; manager tests                                    |
| **Worker Syntax**     | `npm run lint:worker`                                         | Syntax validation for `cloudflare/` JS modules                          |
| **Worker Parity**     | `node tests/test_worker_p2_parity.mjs`                        | Edge parity for AI, WhatsApp, customizer, quotes &amp; refunds          |
| **V14 Parity Suites** | `php tests/test_v14_commerce_invariants.php`                  | Stock reservations, pricing masking, storefront, admin &amp; B2B checks |
| **JS / CSS / Format** | `npm run lint:js && npm run lint:css && npm run format:check` | ESLint, Stylelint &amp; Prettier checks                                 |

---

## Security &amp; Fail-Closed Guarantees

- **Strict Auth &amp; CSRF:** Admin views (`adminguard.php`) and mutations (`dt_api_require_admin()` + `dt_api_require_csrf()`) verify signed admin sessions and HMAC CSRF tokens.
- **No Synthetic Data:** Missing DB connections or unconfigured integrations fail closed (`HTTP 422` / `503`) or return empty collections (`[]` / `0`) without fabricating orders, metrics, or gateway statuses.
- **Upload &amp; Path Isolation:** `.htaccess` blocks direct web access to `vendor/`, `config/`, `database/`, `src/`, `tests/`, `scripts/`, `docs/`, `.env*`, and PHP execution inside `assets/images/uploads/`.
- **Atomic Stock &amp; Webhook Verification:** Razorpay/Cashfree webhooks require HMAC signatures before payment confirmation or stock settlement, and checkout enforces idempotency keys and inventory reservations.

---

## Documentation Index

<details>
<summary>Open architecture, API, database, security &amp; V14 verification docs</summary>

- [ARCHITECTURE.md](ARCHITECTURE.md) &mdash; System layout &amp; module boundaries
- [API.md](API.md) &mdash; REST &amp; webhook endpoint contracts
- [DATABASE.md](DATABASE.md) &mdash; Relational tables, indexes &amp; migrations
- [DEPLOYMENT.md](DEPLOYMENT.md) &mdash; Dual-runtime Hostinger &amp; Cloudflare runbook
- [DT_BRAND_MASTER_DESIGN_SYSTEM.md](DT_BRAND_MASTER_DESIGN_SYSTEM.md) &mdash; Visual tokens &amp; storefront/admin UI system
- [SECURITY.md](SECURITY.md) &mdash; Security controls &amp; disclosure policy
- [TESTING.md](TESTING.md) &mdash; Unit, integration, parity &amp; Playwright test guides
- [docs/v14/domain-contracts.md](docs/v14/domain-contracts.md) &mdash; V14 parity contracts &amp; test evidence (`docs/v14/evidence/`)

</details>

---

<div align="center">

**Proprietary &mdash; DT Brand's &amp; Jai Hanuman Tex.** Surat Textile Market Hub &bull; All rights reserved.

</div>
