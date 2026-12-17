# Changelog — DT Brand's & Jai Hanuman Tex

All notable changes are documented here. The repo uses
[Release Please](https://github.com/googleapis/release-please) (`.github/workflows/release-please.yml`,
`release-please-config.json`, `.release-please-manifest.json`) with
[Conventional Commits](https://www.conventionalcommits.org/) enforced by
`commitlint.config.js` — commit messages feed this changelog and the releases.

Project started 2026-08-14; **1,229 commits** as of 2026-09-13.

## [1.1.0](https://github.com/dtbrand/dtecc/compare/dtbrand-arniya-v1.0.0...dtbrand-arniya-v1.1.0) (2026-12-17)


### Features

* **admin:** serve real full 231-page Admin Panel on Cloudflare Workers with D1 SQL, KV & email wiring ([15e362b](https://github.com/dtbrand/dtecc/commit/15e362b169f2614746604528021c8d4d68ea535a))
* **catalogue:** wire live D1 taxonomy, collections, banners, SEO and responsive UI ([e0433a7](https://github.com/dtbrand/dtecc/commit/e0433a720fa62d71a0dacd555f8be83e9c77ea1d))
* **categories,ui:** wire real SQL available categories & subcategories with live sync and responsive modal UI ([8916922](https://github.com/dtbrand/dtecc/commit/8916922100544dca9734504ed451f8a4645aa42c))
* **cloudflare:** add Worker edge proxy and Wrangler config ([d830fca](https://github.com/dtbrand/dtecc/commit/d830fca41fa9d56517827a5eba56ef1ffe281f47))
* **cloudflare:** deploy D1 storefront and remove hardcoded domains ([23488a6](https://github.com/dtbrand/dtecc/commit/23488a606968f586a6f6b758558d7c33b7dde972))
* **cloudflare:** map all APIs, D1 SQL, KV storage, email outbox, and admin console ([464173f](https://github.com/dtbrand/dtecc/commit/464173f644b179d288a6807e99aa956ebc18d589))
* **phase2:** deliver U7-U11 AI, WhatsApp Inbox, Customizer, Auto-Audit & DT-028/051 parity ([96689b0](https://github.com/dtbrand/dtecc/commit/96689b056255b3f65d330b89575ead8111e08a9a))
* **phase3:** storefront theme sync, support desk, track pipeline, viewports & Playwright parity ([3ce0fee](https://github.com/dtbrand/dtecc/commit/3ce0feecec0a5f5d181cc63504cc55f4bb5e8fac))
* **portals:** real DB order enrichment, binary PDF billing, zero fakes, live non-refresh sync ([5f45350](https://github.com/dtbrand/dtecc/commit/5f453507762d5a67b5619f5a7970f92dfe61ba0e))
* **products:** wire add-product SQL/D1 option menus, 5-role pricing sync, and responsive mobile UI ([3956823](https://github.com/dtbrand/dtecc/commit/395682389f8e62c870c4137bf9c2fba3e60009e5))
* **products:** wire real D1 APIs, live edge hydrators, and responsive UI across products studio ([295568a](https://github.com/dtbrand/dtecc/commit/295568a361cd16b61a23831a627d26c7f3344eee))
* **tracking,ui:** wire SQL shipments & real-time live sync, fix sidebar clipping & all-viewport responsive tracking UI ([601f613](https://github.com/dtbrand/dtecc/commit/601f613838269346c0136fbfd0ecce9eaa387d3a))
* **v14:** complete parity implementation and Cloudflare Worker deployment ([db222fe](https://github.com/dtbrand/dtecc/commit/db222feba829f26bbf08cf74e182b560cc0e9f4e))


### Bug Fixes

* **admin:** eliminate template-literal quote syntax error and harden /admin UI ([d56a6cb](https://github.com/dtbrand/dtecc/commit/d56a6cb56bc289e06af5b7d9895971cb8b5c087d))
* **admin:** repair duplicate const c in edge bridge and bump asset query version ([4958655](https://github.com/dtbrand/dtecc/commit/49586556455c644caa350695453365804c2c6e7f))
* **api:** persist subcategory and resolve category_id in Admin product create/update ([085da64](https://github.com/dtbrand/dtecc/commit/085da64bfe37e2efcb5a40d802ee0f58cd21dd0b))
* **audit:** complete Phase 1 P0/P1 remediation and parity verification ([3e11378](https://github.com/dtbrand/dtecc/commit/3e11378d09f1f02dca3bcbc6727a4e0c31fd79e5))
* **auth:** raise admin login rate limit to 10 attempts and style login error banners ([d5db8b2](https://github.com/dtbrand/dtecc/commit/d5db8b2fe29846db80e3b93bbadc4d2b6c01f923))
* **catalog:** sync homepage and shop product grids with live D1 SQL ([5dd8cd7](https://github.com/dtbrand/dtecc/commit/5dd8cd7500abb488986a853686b72f81d96e40e7))
* **catalogue:** style navigation device switcher and eliminate mobile grid clipping ([2cc35cd](https://github.com/dtbrand/dtecc/commit/2cc35cd316b242b554faf6f86811dfe7ab71737b))
* **checkout:** upgrade responsive layout, 36-state dropdown, SQL sync, and UPI flow ([9404c7d](https://github.com/dtbrand/dtecc/commit/9404c7d6b3a85a6a5cb2925f8781f39bdb90b81e))
* **cloudflare+admin+storefront:** resolve live E2E bugs across track, quickview, admin exports, reviews, customers, shipping pincode, SVG and assets ([1fee82d](https://github.com/dtbrand/dtecc/commit/1fee82d5c0f1c82688e3608755a9406eff9b3914))
* **cloudflare:** add previews.vars block to wrangler.toml ([e5e03b7](https://github.com/dtbrand/dtecc/commit/e5e03b72a094a7d720e9e6d43f9206f70a0446a9))
* **cloudflare:** inject edge bridge before first head, streamline customer edit hydration, and fix dynamic PDP E2E target ([34ded9a](https://github.com/dtbrand/dtecc/commit/34ded9a9df24c2b535ab259f718933835fcab67d))
* **modals:** ensure Reseller showModal export and active modal visibility fallback ([869edfd](https://github.com/dtbrand/dtecc/commit/869edfdb2b4be770cb2110420ea3ab8d36eebca0))
* **orders,reports,ui:** wire real SQL order/tracking/report filter counts, safe actions, and clean desktop/mobile layout ([d7fabc2](https://github.com/dtbrand/dtecc/commit/d7fabc2702beb0027b6dfa03a63737137d0628d7))
* **orders,ui:** fit 7-col orders table cleanly inside 1366px desktop and normalize In Transit pill & mobile toasts ([05f7668](https://github.com/dtbrand/dtecc/commit/05f7668f58bd43429f9968348e0b5b1de3594dfe))
* **parity:** marketing coupon audit D1 parity, empty state, Quick Jump & release runbook ([8ebca25](https://github.com/dtbrand/dtecc/commit/8ebca2530fbc895aaab2105c3c257db5c4eb69e6))
* **parity:** SQLite driver parity, subcategory delete routing, D1 schema columns & wholesale MCQ cart validation ([a2fdf6e](https://github.com/dtbrand/dtecc/commit/a2fdf6e70cc7b19706fc02c6c8cfe4c62c714a85))
* **products:** align category table columns, row-prod ids for quick edit, and review cell vertical alignment ([a7a95f6](https://github.com/dtbrand/dtecc/commit/a7a95f627a8b70bdbb4db69ffcb7eb073b852b1a))
* **quickview:** wire live SQL variants, real media, size chart, and responsive UI ([b4badff](https://github.com/dtbrand/dtecc/commit/b4badff0b7b9ed38747add83f39c5a0bc284b1c0))
* **shop,home:** populate mobile filter drawer category chips after DOMContentLoaded ([d93dcfc](https://github.com/dtbrand/dtecc/commit/d93dcfc702e46caee3936819f1bd694b2269a711))
* **shop:** wire shop.js & header/mobile filters to live SQL categories and subcategories ([91cbe2c](https://github.com/dtbrand/dtecc/commit/91cbe2c7c94444301b59d965487455618b1bc67f))
* **storefront:** map live category slugs to mobile mega-menu weave subcategories ([2dd2ff5](https://github.com/dtbrand/dtecc/commit/2dd2ff57791c89cd473c8f4bb0f0109a5fbab365))
* **tests:** normalize line endings in P1-1 Worker utils assertion ([ca49f71](https://github.com/dtbrand/dtecc/commit/ca49f71dd4e83de5e5aa1fd0d356203d8783e818))
* **ui:** preserve card-image-wrap aspect ratio, price slider tiles, and sticky B2B sidebar ([301d8db](https://github.com/dtbrand/dtecc/commit/301d8db6b9a64fd9951c84174df2725bf8d844dc))


### Miscellaneous Chores

* **cloudflare:** configure Arniya Worker bindings, CORS, and D1 runtime columns ([43db3cd](https://github.com/dtbrand/dtecc/commit/43db3cd5f85e7e898a16b3bbe5d67cda06148bf4))
* **deps:** remove unused @lhci/cli and resolve all npm audit vulnerabilities ([34c7aff](https://github.com/dtbrand/dtecc/commit/34c7aff3e7bd13f780aabba9a6e10ef4d918ddb5))
* format codebase with Prettier; update e2e test for DB-lite fallback ([d1735f9](https://github.com/dtbrand/dtecc/commit/d1735f9ca99a061766733b4ef572f7a012c256c7))
* **release:** harden deploy sync, package artifact exclusions & CI Worker gates ([5a94f5b](https://github.com/dtbrand/dtecc/commit/5a94f5bee0c83feee39c99aad35ff48423dbc5a6))
* **repo:** anchor initial dtecc repository commit ([11e482f](https://github.com/dtbrand/dtecc/commit/11e482f1a3234dbda2de748090117e1ede239154))

## [Unreleased]

### Added

- Root documentation suite: `ARCHITECTURE.md`, `API.md`, `DATABASE.md`,
  `DEPLOYMENT.md`, `TESTING.md`, `CODE_OF_CONDUCT.md` and this changelog,
  all verified against the working tree (2026-09-13 audit).
- `docs/audits/2026-09-13-master-audit.md` — evidence-based master audit.

### Fixed

- (pending) Known issues logged in the 2026-09-13 master audit:
  `DTBrand\RateLimiter` namespace fatal on the auth API router;
  `api/developer.php` static calls to instance `AuditManager::log()`;
  undefined `$data` in the Cashfree webhook handler; stale README claims.

## [2.0.0] — 2026-09-07

First recorded release in `.release-please-manifest.json` (installer version `2.0.0`,
`.installed` marker). Highlights up to this release, from the commit ledger:

### Added

- **Admin suite sections 25–40:** customer role hubs, inventory ledger + export
  studio, coupons & discount rules, shipping admin, payment admin with webhook
  replay protection, content/marketing admin, reviews admin, notifications with
  DLQ retry, integrations with secret masking + diagnostics, reports & export
  studio, admin users/roles/permissions, enterprise audit log (15 domains,
  secret masking, JSON diffs), system admin (12 sub-pages), developer &
  webhook-queue suite, admin UI component library (24 canonical components),
  database integrity + price history audit ledger.
- **Security sections 34 & 49–61:** admin security matrix, auth hardening,
  rate limiting, credential defense, installer lockdown, CSRF protection,
  IDOR resolution, API security/headers/uploads suite, unauthenticated order
  details now 401 before any DB query.
- **Cart/checkout hardening:** coupon validation wired live in the cart drawer;
  cart, wishlist, checkout, payment idempotency and stock safety suites.
- **B2B portals:** WhatsApp inquiry deep links in wholesale/reseller/retailer,
  unified `dtAdminFetch` with CSRF safety, create-order action + export studio
  link, `Money` engine across admin.
- **Deployment:** dual-target FTP triple-sync (HarmitEthnic + JaiHanumanTex)
  with binary TYPE I; customer portal files registered in the sync list;
  `Database` unified with `config/database.php` fallback.

### Changed

- Replaced raw browser `alert()` dialogs with luxury toast notifications across
  admin modules, checkout, auth and reseller portals.
- Admin sidebar navigation overhaul + full admin files audit with CRUD wire-up.

## Earlier development (2026-08-14 → 2026-09-06)

Foundation phase — initial schema and migrations, storefront pages, four
channel portals, WhatsApp CRM hand-off, payment gateways (Razorpay, Cashfree,
UPI deep links, COD), courier webhooks (Delhivery, BlueDart, TCI), CI/CD
(CodeQL, Trivy, Scorecard, Release Please), Playwright e2e, and the
consolidation of legacy `Frontend/` routes into the single root tree via
canonical 301 redirects. Full history:
`git log --oneline` (1,229 commits).

[Unreleased]: https://github.com/dtbrand/arniya/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/dtbrand/arniya/releases/tag/v2.0.0
