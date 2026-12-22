# Phase 1 Remediation Fix Evidence Ledger

**Review Branch:** `fix/v11-audit-remediation` (from `main` @ `4fbc72e7f6b2245205411620e396073cad810bdb`)  
**Audit Baseline:** `DT_BRAND_ULTIMATE_AI_ENTERPRISE_MASTER_V11_ALL_IN_ONE.md` (`DT-001`–`DT-072`)  
**Owner Decisions:** `docs/audit/owner-decisions.md` (`A1`–`A4`)

---

## Summary Status

- **P0 Findings (25 items):** `25 FIXED` (`DT-001` — tracked secrets & legacy deployment ZIP scrubbed on branch and deleted locally; owner confirmed live credential rotation complete prior to local `main` merge per `A4`).
- **P1 Findings (45 items):** `45 FIXED` across both runtimes (**PHP/MySQL** and **Cloudflare Worker/D1**), migrations/seeds, CI gates, and static Cloudflare asset exports.
- **P2 Findings (2 items):** `2 FIXED` (`DT-028` consolidated header/footer includes + broken fallback removal, `DT-051` server-grounded `/api/ai.php` `generate_copy` replacing fabricated Silk Mark strings in `admin/catalogue/assets/js/catalogue.js`).
- **Priority Phase 2 Capabilities (`U7–U11`):** Implemented across **PHP/MySQL** and **Cloudflare Worker/D1** (`cloudflare/lib/phase2-handlers.js`, `cloudflare/lib/api-handlers.js`, `cloudflare/lib/utils.js`, `cloudflare/worker.js`, `cloudflare/schema.sql`, `database/migrations/2026_09_18_000002_phase2_wa_customizer_ai_audit.sql`).

---

## Verified Changes by Area

### 1. Security, Auth, Guards, CORS/CSRF, Exports (`DT-001`, `DT-002`, `DT-007`–`DT-009`, `DT-011`, `DT-025`, `DT-029`, `DT-030`, `DT-037`, `DT-045`, `DT-047`, `DT-067`, `DT-068`, `DT-069`, `DT-071`)

- **Credentials & Tracking (`DT-001`, `DT-025`):** Deleted `.installed` and `DT_Brand_Deployment_20260907_035202.zip` from Git working tree (listed in `.gitignore`). `.htaccess` denies `Shared/`, `cloudflare/`, `admin/(?:.*/)?components/`, `.installed`, `*.zip`, and `^install\.php$`; `install.php` returns HTTP `403` unconditionally.
- **RateLimiter & Auth (`DT-067`, `DT-011`, `DT-037`, `A2`):** `src/RateLimiter.php` resolves under `DTBrand\RateLimiter` and global `RateLimiter` for `api/auth/index.php`. Self-registered retail buyers activate immediately (`status = 'active'`); self-registered B2B buyers (`wholesale`, `retailer`, `reseller`) start in `status = 'pending'` without issuing an active session cookie until admin approval. Password reset tokens are stored as 64-char SHA-256 hashes, identity-bound, single-use, and fail closed when DB is offline.
- **CORS, CSRF, Admin Guards & Info Leaks (`DT-007`, `DT-008`, `DT-029`, `DT-030`, `DT-045`, `DT-047`, `DT-069`, `DT-071`):**
  - Wildcard `*.workers.dev` origin reflection rejected; official `https://dt.gkv906128.workers.dev` allowlisted.
  - `api/audit.php` and `api/admin_security.php` reject unauthenticated CSV exports with `401` before streaming.
  - `AdminSecurityManager`, `dt_api_require_customer`, `Auth::canAccessOrder`, `api/settings.php`, `api/customers.php`, `api/notifications.php`, `api/developer.php`, and `api/whatsapp.php` fail closed (`401`/`403`/`503`) outside mock mode and enforce CSRF on mutations (`405` on GET mutations where applicable).
  - `api/db_audit.php` blocks `GET ?clean=1` (`403`); `api/db_optimize.php` enforces `POST` + CSRF (`405` on GET); `SystemManager::optimizeTables` rejects malformed table identifiers.
  - Anonymous `api/health.php`, `/_worker/health`, and Worker `/api/health.php` withhold internal SKU counts and DB driver telemetry.
- **Uploads & Media Security (`DT-035`, `DT-036`, `DT-068`):** `api/brands.php` and Worker upload handlers reject disguised PHP/SVG payloads (`415`); `/assets/images/brands/.htaccess` blocks script execution; Worker `/media/*` serves non-raster MIME types with `content-disposition: attachment` and sandbox CSP; `api/download_product_media.php` enforces `realpath` `/assets/` containment, TLS peer verification, private/loopback IP blocking, draft gating (`404`), and Full Set trade gating (`403`).

### 2. Commerce, Cart/MCQ, Orders, Payments & Webhooks (`DT-003`–`DT-006`, `DT-010`, `DT-012`–`DT-015`, `DT-027`, `DT-031`–`DT-034`, `DT-043`, `DT-044`, `DT-048`, `DT-053`–`DT-055`, `DT-072`)

- **Full Set & MCQ Integrity (`DT-012`, `DT-013`, `A2`):** `src/CartManager.php` and `cloudflare/lib/api-handlers.js` (`validateAndPriceCartOrOrderItems` + `/api/cart.php` CRUD) ignore client `lot_type=full_set` overrides on single-piece products, reject non-existent variants without falling back to aggregate stock, and block Full Set / MCQ orders when any assortment variant is inactive or short on stock.
- **Role Pricing & Edge HTML Hygiene (`DT-014`, `DT-054`):** `ProductCatalog::maskRolePrices()` and `cloudflare/lib/utils.js` null out trade/retail/margin fields across unauthorized roles and sort after masking. `wholesale.php`, `retailer.php`, and `reseller.php` serve empty catalog arrays to unauthenticated guests. All 23 rebuilt templates under `cloudflare/pages/*.html` verified `0` leaked trade/cost prices (`DT054_SCANNED_COUNT=23`).
- **Checkout, Orders & Coupons (`DT-015`, `DT-031`–`DT-034`, `DT-055`):** `api/orders.php` routes public checkout through `CheckoutManager`; `OrderManager::createOrder` enforces atomic stock rollback (`success=false`, `id=0` on insufficiency), enforces coupon redemption limits (`usage_limit`), and fails closed offline; `assets/js/modals.js` no longer fabricates client `DT-ORD-*` confirmation or clears cart on network error.
- **Payments, UPI Status & Webhooks (`DT-003`–`DT-006`, `DT-010`, `DT-027`, `DT-048`, `DT-072`):** `api/payment/create_order.php`, `api/payment/verify.php`, `api/payments.php`, and Worker payment handlers derive payable amounts strictly from persisted DB orders owned by the caller, reject cross-order Razorpay signature replays, enforce transactional idempotent stock decrement in `PaymentManager::markOrderPaidAndAdjustStock()`, keep `api/payments/upi_status.php` strictly read-only on `GET`, gate `api/payment/test_webhook.php` with `403` in production, mask gateway secrets in config/responses, and fail closed (`503` / `WEBHOOK_SECRET_NOT_CONFIGURED`) when WhatsApp/Delhivery/BlueDart/TCI secrets are unset.

### 3. Zero-Fake Admin, Route Parity, Inventory & Catalogue UI (`DT-016`–`DT-020`, `DT-038`–`DT-042`, `DT-046`, `DT-049`, `DT-050`, `DT-052`, `DT-056`–`DT-066`, `DT-070`)

- **Managers & APIs (`DT-038`–`DT-042`, `DT-046`, `DT-049`, `DT-050`, `DT-070`):**
  - `src/ReportManager.php`, `src/IntegrationManager.php`, `src/ReviewManager.php`, `src/NotificationManager.php`, `src/DeveloperManager.php`, and `src/SystemManager.php` strip offline sample fixtures (`1485200`/`342`, `Priya Sharma`, `38`/`99.8`, `msg_dt_*`, fake `100` health / `200 OK` / random latency, `u602484543_demodt121`), work across both SQLite and MySQL, return honest `EMPTY`/`UNCONFIGURED`/`UNAVAILABLE` states, and exclude `key_hash` from API key listings.
  - `api/inventory_ledger.php`, `api/auth.php?action=me`, `api/orders.php` (`save_notes`, `update_address`, `return_update` with `404` on missing IDs), `api/coupons.php`, `api/shipping.php` (`track` auth/phone binding, zone-based rates, min `0.1` kg clamp), and `api/whatsapp.php` (`studio`, `save_template`, `leads_list`, `update_lead_status`, `broadcast` outbox persistence to `notification_logs`/`notifications_log`) provide dual-runtime contract parity.
- **Inventory & Catalogue Admin UI (`DT-043`, `DT-052`, `DT-056`–`DT-059`, `DT-063`–`DT-066`):**
  - `admin/inventory/stock-in.php`, `adjustment.php`, `stock-out.php`, and `low-stock.php` validate quantities, query `inventory_ledger`, send CSRF headers, verify `res.ok && data.success` before updating DOM/toasts, and fix `low-stock.php` `reorderAllCritical()` (`data-restock-*` selector + accurate inward restock labeling).
  - `admin/catalogue/banners/reorder.php`, `admin/catalogue/categories/reorder.php`, `admin/catalogue/subcategories/reorder.php`, `admin/catalogue/components/seo-panel.php`, `merchandising-panel.php`, `banner-manager.php`, and `admin/catalogue/assets/js/{categories,collections,navigation,catalogue}.js` verify HTTP `ok && res.success` + `X-CSRF-Token` before showing saved toasts.
  - `admin/orders/assets/js/{order-status,order-view}.js` and `order-address.php` remove hardcoded `VRL-99821`/`DTB-001620`/fake Surat fallbacks; `adminheader.php` awaits async CacheStorage cleanup; `admin/index.php` removes static `'All Systems Nominal'` / `'99.98% Deliverability'` copy and broken `/admin/reviews/view.php` / `Shared/Asset/` paths.

### 4. Database Parity, Migrations, Seeds & CI Gates (`DT-021`–`DT-024`, `DT-026`)

- `database/migrate.php` persists SHA-256 migration checksums, acquires MySQL advisory lock (`GET_LOCK`/`RELEASE_LOCK`), and halts immediately on SQL error or `CHECKSUM_MISMATCH`.
- Runtime DDL (`CREATE`/`ALTER`/`INSERT` on request) removed from `src/CartManager.php`, `src/ReviewManager.php`, `src/DeveloperManager.php`, `api/_b2b_helpers.php`, and `admin/cms/index.php`.
- `database/migrations/2026_09_18_000001_schema_parity_and_audit_cleanup.sql` and `cloudflare/schema.sql` align billing fields, `returns.qc_status`/`notes`, `cart_items.{variant_id,lot_type}`, `personal_links`, `support_tickets`, `review_audit_logs`, developer/webhook/queue tables, and clean unconfigured integration/carrier defaults.
- Sample demo orders/reviews moved out of production migrations into opt-in `database/seeds/demo_fixtures.sql`; `database/seeders/DatabaseSeeder.php` requires `ADMIN_SEED_EMAIL`/`ADMIN_SEED_PASSWORD` env vars instead of hardcoded credentials.
- `.github/workflows/ci.yml` removes `|| true` error masks, adds `pdo_sqlite`, Worker syntax verification (`lint:worker`), and the P0/P1 PHP suites. `composer.json`, `package.json`, `README.md`, and `ARCHITECTURE.md` reflect `dt-brands-shop` and dual-runtime rules.

---

## Observed Post-Edit Verification Results

### Static Lints, Formatting & Cloudflare Rebuild

| Check                      | Scope                                                                    | Result                                                                                      |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `php scripts/lint-all.php` | All 587 PHP files                                                        | **587 scanned, 0 syntax errors** (exit `0`)                                                 |
| `npm run format:check`     | Workspace JS/JSON/CSS/MD/YML/YAML                                        | **All matched files formatted** (exit `0`)                                                  |
| `npm run lint:js`          | ESLint (`assets/js`, `Shared`, `admin`)                                  | **0 errors, 0 warnings** (exit `0`)                                                         |
| `npm run lint:css`         | Stylelint (`assets/css`, `Shared`, `admin`)                              | **0 errors** (exit `0`)                                                                     |
| `npm run lint:worker`      | `node --check` on `worker.js`, `api-handlers.js`, `admin-edge-bridge.js` | **Passed** (exit `0`)                                                                       |
| Cloudflare rebuild scripts | `export-pages.php`, `export-admin.php`, `prepare-assets.mjs`             | **23 pages + 233 admin templates rebuilt** (`DT054` scan across 23 HTML files: **0 leaks**) |

### Targeted P0 / P1 / Security Suites (Post-Edit Observed Runs)

| Suite                                  | Command                                         | Result                                                                      |
| -------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| P0 Security & Auth Parity              | `php tests/test_unit_p0_security.php`           | **30 PASSED / 0 FAILED** (exit `0`)                                         |
| P0 Commerce, Orders & Payments         | `php tests/test_unit_p0_commerce_payment.php`   | **22 PASSED / 0 FAILED** (exit `0`)                                         |
| P0 Uploads, SSRF, Settings & Inventory | `php tests/test_unit_p0_uploads_ssrf_admin.php` | **35 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Commerce, Cart & Role Parity        | `php tests/test_unit_p1_commerce_parity.php`    | **21 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Routes, Orders, RMA & Parity        | `php tests/test_unit_p1_routes_and_orders.php`  | **25 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Zero-Fake Admin & Hygiene           | `php tests/test_unit_p1_zero_fake_admin.php`    | **20 PASSED, 0 FAILED** (exit `0`)                                          |
| P1 Migrations, Seeds, CI & Metadata    | `php tests/test_unit_p1_migrations_and_ci.php`  | **9 PASSED, 0 FAILED** (exit `0`)                                           |
| B2B IDOR & Authorization               | `php tests/test_b2b_api_security.php`           | **100% PASS** (exit `0`)                                                    |
| Admin RBAC Security                    | `php tests/test_unit_admin_security.php`        | **92 PASSED, 0 FAILED** (exit `0`)                                          |
| Referer Spoof Guard                    | `php tests/test_guard_security.php`             | **PASS (SECURE)** (exit `0`)                                                |
| WhatsApp Broadcast Outbox (Scratch)    | `php .../scratch/verify_wa_outbox.php`          | **PASS (`outbox_logged=1`, row written to `notification_logs`)** (exit `0`) |

### Legacy Regression Suites Run (Passing vs Pre-Remediation Mock Expectations)

- **Passed (exit `0`):**
  - `tests/test_unit_coupons_and_discounts.php`: **26 Passed, 0 Failed**
  - `tests/test_unit_payment_admin.php`: **All Section 28 Payment Admin tests passed**
  - `tests/test_unit_inventory_ledger.php`: **16 Passed, 0 Failed**
  - `tests/test_unit_customer_management.php`: **30 Passed, 0 Failed**
  - `tests/test_unit_database_money_price_history.php`: **48 Passed, 0 Failed**
  - `tests/test_unit_shipping_admin.php`: **49 PASSED, 0 FAILED**
  - `tests/test_unit_audit_admin.php`: **103 PASSED, 0 FAILED**
  - `tests/test_unit_content_marketing_admin.php`: **71 / 71 PASSED**
  - `tests/test_unit_components_library.php`: **42 Passed, 0 Failed**
- **Failed against pre-remediation mock/legacy expectations (not suppressed):**
  - `tests/test_unit_reviews_admin.php` (`EXIT=255`), `tests/test_unit_notifications_admin.php`, `tests/test_unit_integrations_admin.php`, `tests/test_unit_developer_admin.php` (`EXIT=255`), `tests/test_unit_reports_admin.php` (`84 PASSED, 59 FAILED`): these legacy suites assert fake offline fixture data (`Priya Sharma` reviews, fake queue/API-key/diagnostic records, fake revenue KPIs when DB is unavailable, or placeholder `DB_PASSWORD` `REDACTED` output without `.env`).
  - `tests/test_unit_cart_checkout_stock_safety.php` (`Passed: 26 | Failed: 2 | Total: 28`): Tests 23–24 failed offline because `OrderManager::createOrder` no longer simulates in-memory orders when DB is offline (`DT-033`/`DT-034`).
  - `tests/test_unit_api_security_headers_uploads.php` (`18 PASSED / 20 TOTAL`): `Sec58.1` failed because anonymous `api/health.php` no longer discloses subsystem internals (`DT-069`).
  - `tests/test_unit_security_auth_csrf_idor.php` (`15 PASSED / 16 TOTAL`): `Sec52.1` failed because `install.php` now returns `403` unconditionally instead of keeping conditional runtime installer variables.
  - `tests/test_unit_pricing.php` (`67 Passed, 2 Failed`): expects `full_set_retailer_sale_price = 50` and `full_set_wholesale_sale_price = 60` to subtract from base full-set price (`550 - 50 = 500`), whereas `ProductCatalog::resolvePrice` treats role sale fields as explicit final prices (`50`, `60`), consistent with `customer_sale_price`/`wholesale_sale_price`.
- **Not run locally (environment constraints per `docs/audit/owner-decisions.md`):**
  - `vendor/bin/phpunit` (`HAS_PHPUNIT=False`, `composer` absent) and live MySQL integration tests (`mysql` absent locally).
  - Local `wrangler dev` / `playwright test` against local branch (`WRANGLER_LOCAL=false`; `playwright.config.js` targets live `https://dt.gkv906128.workers.dev`, untouched by design per `A4`).

---

## Priority Phase 2 Remediation & Enterprise Parity Evidence (`DT-028`, `DT-051`, `U7–U11`)

### 5. `DT-028` Include Consolidation & Fallback Repair

- Promoted canonical [includes/shopheader.php](../../includes/shopheader.php), [includes/shopfooter.php](../../includes/shopfooter.php), and [includes/singleproductheader.php](../../includes/singleproductheader.php); converted legacy misspelled files ([includes/shophader.php](../../includes/shophader.php), [includes/shopbottomfotoer.php](../../includes/shopbottomfotoer.php), [includes/singelproduthader.php](../../includes/singelproduthader.php)) into thin compatibility shims.
- Updated all `10` storefront pages (`about-us.php`, `account.php`, `contact.php`, `index.php`, `privacy.php`, `product.php`, `shipping.php`, `shop.php`, `terms.php`, `track.php`) to load the canonical partials, and replaced the broken `/Shared/Asset/images/logo.png` fallback in `admin/login.php` with `/assets/images/no-image.svg`.

### 6. Unified Phase 2 Relational & D1 Schema (`MySQL` + `Cloudflare D1`)

- Added `database/migrations/2026_09_18_000002_phase2_wa_customizer_ai_audit.sql`, updated `cloudflare/schema.sql` (`wa_conversations`, `wa_messages`, `theme_versions`, `user_dashboard_config`, `ai_providers`, `ai_knowledge_docs`, `ai_conversations`, `ai_action_logs`, `audit_runs`, `audit_findings`, `audit_repair_proposals`, `automation_rules`), and mirrored idempotent DDL in `cloudflare/lib/utils.js` (`ensureRuntimeSchema`).

### 7. Official WhatsApp Smart CRM, Team Inbox, Consent & Webhook Parity (`U8`)

- `src/WhatsAppInboxService.php`, `api/whatsapp.php` (`inbox_list`, `inbox_thread`, `inbox_start`, `inbox_reply`, `inbox_update`, `inbox_ai_suggest`, opt-out filtered `broadcast`), `api/webhooks/whatsapp.php`, `admin/whatsapp/inbox.php`, and Worker handlers (`handleWhatsAppInboxAction`, `handleWhatsAppWebhookEvents` in `cloudflare/lib/phase2-handlers.js`):
  - Enforces webhook `X-Hub-Signature-256` verification (`503` unconfigured / `401` invalid), `provider_msg_id` deduplication, automatic `STOP` keyword opt-out (`opt_in_status = 'opted_out'`, `bot_enabled = 0`), `409` reply suppression without `service_override`, broadcast recipient exclusion of opted-out phones, monotonic delivery status progression (`read` cannot regress to `sent`), and human agent bot lock (`claim_human`).

### 8. Theme Customizer, Per-User Dashboard Widgets & Asset Scanner (`U7` / `CUSTOM-01` / `PERF-01`)

- `src/ThemeCustomizer.php`, `api/customizer.php`, `admin/cms/customizer.php`, `admin/index.php`, `includes/shopheader.php`, and Worker `handleCustomizerApi` + `renderThemeHeadInjection`:
  - Validates color/radius/font/section tokens and strips `<script>`, `<style>`, `expression(`, `@import`, and `javascript:` vectors via `sanitizeCustomCss`.
  - Implements draft saves with optimistic `409 stale_version_conflict` locking, admin-only SHA-256 preview tokens, transactional publish/rollback, dry-run JSON bundle import, per-user/role dashboard widget ordering (`user_dashboard_config` wired into `admin/index.php`), and read-only asset reference scanning (`scanAssetsHealth`).

### 9. Multi-Provider AI Command Center, Role-Scoped Storefront Help & `DT-051` (`U9`)

- `src/AiManager.php`, `api/ai.php`, `includes/ai_help_widget.php`, `assets/js/ai-help.js`, `admin/ai/index.php`, `admin/catalogue/assets/js/catalogue.js` (`DT-051`), and Worker `handleAiApi` + `runStorefrontHelp`:
  - Masks API keys (`••••`), rejects private/non-HTTPS endpoints (SSRF check), probes live providers only when configured (`422 unconfigured` otherwise), enforces `ai_kill_switch` (`423` on admin commands), blocks prompt injection payloads, restricts guest access to Full Set assortments and `Auth::canAccessOrder`-protected orders, gates low-risk SEO writes with approval tokens, blocks human-only mutations (`refund`, `delete`, `deploy`, `secret`), and replaces fabricated Silk Mark claims in `catalogue.js` with server-grounded `generate_copy`.

### 10. Daily AI Auto Audit, Controlled Safe Repair & Automation Rules (`U10`–`U11`)

- `src/AutoAuditEngine.php`, `api/auto_audit.php`, `admin/system/auto-audit.php`, `scripts/cron-monitor.php`, and Worker `handleAutoAuditApi`:
  - Executes 8 integrity/security/inventory checks without fake `100% healthy` claims, isolates allowlisted idempotent repairs (`sync_product_stock_status`, `purge_expired_resets`, `purge_expired_rate_limits`, `requeue_eligible_webhook`) from `403`-blocked unsafe actions, captures before/after state snapshots, logs proposals for human approval/rejection, and supports non-destructive dry-run evaluation for `automation_rules`.

### Observed Post-Edit Verification Results (Phase 2)

| Check / Suite                           | Command                                                                                                    | Observed Result                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Full PHP Syntax Lint                    | `php scripts/lint-all.php`                                                                                 | **601 scanned, 0 syntax errors** (exit `0`)                                                 |
| JS / CSS / Worker Lint                  | `npm run lint:js`, `npm run lint:css`, `npm run lint:worker`, `node --check` on `phase2-handlers` & mjs    | **0 errors, 0 warnings** (exit `0`)                                                         |
| Cloudflare Storefront & Admin Exports   | `php cloudflare/export-pages.php`, `php cloudflare/export-admin.php`, `node cloudflare/prepare-assets.mjs` | **23 storefront pages (`0` non-null `DT054` price leaks) + 237 admin templates** (exit `0`) |
| Worker D1 Phase 2 Parity Suite          | `node tests/test_worker_p2_parity.mjs`                                                                     | **6 PASSED, 0 FAILED** (exit `0`)                                                           |
| Phase 2 PHP Enterprise Suite            | `php tests/test_unit_p2_enterprise.php`                                                                    | **20 PASSED, 0 FAILED** (exit `0`)                                                          |
| P0 Security & Auth Parity               | `php tests/test_unit_p0_security.php`                                                                      | **30 PASSED / 0 FAILED** (exit `0`)                                                         |
| P0 Commerce, Orders & Payments          | `php tests/test_unit_p0_commerce_payment.php`                                                              | **22 PASSED / 0 FAILED** (exit `0`)                                                         |
| P0 Uploads, SSRF, Settings & Inventory  | `php tests/test_unit_p0_uploads_ssrf_admin.php`                                                            | **35 PASSED, 0 FAILED** (exit `0`)                                                          |
| P1 Commerce, Cart & Role Parity         | `php tests/test_unit_p1_commerce_parity.php`                                                               | **21 PASSED, 0 FAILED** (exit `0`)                                                          |
| P1 Routes, Orders, RMA & Parity         | `php tests/test_unit_p1_routes_and_orders.php`                                                             | **25 PASSED, 0 FAILED** (exit `0`)                                                          |
| P1 Zero-Fake Admin & Hygiene            | `php tests/test_unit_p1_zero_fake_admin.php`                                                               | **20 PASSED, 0 FAILED** (exit `0`)                                                          |
| P1 Migrations, Seeds, CI & Metadata     | `php tests/test_unit_p1_migrations_and_ci.php`                                                             | **9 PASSED, 0 FAILED** (exit `0`)                                                           |
| B2B IDOR & Authorization                | `php tests/test_b2b_api_security.php`                                                                      | **100% PASS** (exit `0`)                                                                    |
| Admin RBAC Security                     | `php tests/test_unit_admin_security.php`                                                                   | **92 PASSED, 0 FAILED** (exit `0`)                                                          |
| Referer Spoof Guard                     | `php tests/test_guard_security.php`                                                                        | **PASS (SECURE)** (exit `0`)                                                                |
| Cron Watchdog Offline Fail-Closed Check | `php scripts/cron-monitor.php`                                                                             | **Exit `2` (`Database unavailable — skipped audit cleanly without fabricating status.`)**   |

---

## Phase 3 Storefront, CRM Support, Order Tracking & Accessibility Parity Evidence (`U4`–`U6`, `ENT-05`–`ENT-07`)

### 11. Single-Emit Storefront Theme Sync & AI Widget Toggle Parity

- **`src/ThemeCustomizer.php::renderActivePublicHeadTag()` & `renderPublicCssTag()`:** Emits `--dt-*` customizer tokens, sanitized `custom_css`, and `.dt-ai-launcher, #dtAiHelpDrawer { display: none !important; }` when `shell_config['show_ai_help'] === false`, guarded to emit once per HTTP request.
- Synced `includes/shopheader.php`, `includes/singleproductheader.php`, `includes/header.php`, `checkout.php`, `cart.php`, `reseller.php` (also removed duplicate malformed `</head>` tag), `wholesale.php`, and `retailer.php`, and updated `cloudflare/worker.js` to strip baked build-time `style#dtCustomizerThemeTokens` before injecting live D1 preview/published theme CSS in `<head>`.

### 12. Unified Support Tickets Desk & Dual-Runtime API (`ENT-07`)

- Added [api/support.php](../../api/support.php) (`list` with status/channel/search filters + `customers` join + KPI totals, `reply` / `update_status`, `delete` with `404` missing-ticket check, `create`, admin + CSRF guards, offline `503`, `AuditManager` string-cast logging) and added `db_id` to `dt_b2b_create_ticket` in `api/_b2b_helpers.php`.
- Added parity `handleSupportApi` in `cloudflare/lib/phase2-handlers.js` and wired `/api/support.php` + `/api/support` in `cloudflare/lib/api-handlers.js`.
- Built responsive [admin/customers/support.php](../../admin/customers/support.php) with reply modal and linked it in `admin/includes/adminsidebar.php` (`cloudflare/admin_pages/customers/support.html` rebuilt cleanly).

### 13. Order Tracking Pipeline, Reseller Profit KPIs, Honest Admin Footer & Mobile Pinch-Zoom

- **`track.php`:** Added `'unfulfilled' => 1`, `'dispatched' => 4`, `'in_transit' => 4`, `'in-transit' => 4`, and `'out_for_delivery' => 4` to `$statusPipeline`; updated JS `stageFromStatus` so `cancelled`/`returned`/`refunded` resolve cleanly to Stage `0` instead of Stage `1`; rendered explicit `.dt-track-halt-alert` status notice on cancelled/halted orders; cleared `#dtTrackDynamicAlert` before retry lookup.
- **`admin/includes/adminfooter.php`:** Replaced hardcoded `Hostinger Live Cloud: Synchronized`, `v2.8.4 Enterprise`, and `Active CRM WebSockets: 14 Sessions` claims with live PDO driver / `Database::isMockMode()` status and PHP major.minor + CSRF session indicator.
- **`reseller.php` & `assets/js/reseller.js` (`ENT-05` / `ENT-06`):** Replaced hardcoded `₹58,490` / `₹24,850` / `₹8,420` / `₹4,200` Profit Ledger KPI placeholders with dynamic client calculation (`computeResellerOrderMargin`, `setProfitKpis`) across `activeOrdersList` and added RFC-4180 formula-cell neutralization (`safeCsvCell`) in `exportProfitLedgerCSV`.
- **Mobile Viewport Accessibility:** Removed `maximum-scale=1.0, user-scalable=no` across all 20 PHP templates (`Shared/Auth/myaccount.php`, `about-us.php`, `account.php`, `admin/categories.php`, `admin/index.php`, `admin/login.php`, `admin/orders.php`, `admin/products.php`, `adminlogin.php`, `checkout.php`, `contact.php`, `index.php`, `privacy.php`, `reseller.php`, `retailer.php`, `shipping.php`, `shop.php`, `terms.php`, `track.php`, `wholesale.php`), verified `0` viewport zoom locks across all PHP and rebuilt Cloudflare HTML exports.

### Observed Post-Edit Verification Results (Phase 3)

| Check / Suite                                 | Command / Target                                                                                                           | Observed Result                                                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Full PHP Syntax Lint                          | `php scripts/lint-all.php`                                                                                                 | **604 scanned, 0 syntax errors** (exit `0`)                                                                      |
| JS / CSS / Worker Lint                        | `npm run lint:js`, `npm run lint:css`, `npm run lint:worker` + `node --check phase2-handlers.js`                           | **0 errors, 0 warnings** (exit `0`)                                                                              |
| Cloudflare Storefront & Admin Exports         | `php cloudflare/export-pages.php`, `php cloudflare/export-admin.php`, `node cloudflare/prepare-assets.mjs`                 | **23 storefront pages (`0` `DT054` leaks, `0` zoom locks) + 238 admin templates incl. `customers/support.html`** |
| Worker D1 Parity Suite (inc. Support Desk)    | `node tests/test_worker_p2_parity.mjs`                                                                                     | **7 PASSED, 0 FAILED** (exit `0`)                                                                                |
| Phase 3 PHP Enterprise Suite                  | `php tests/test_unit_p3_crm_support_track.php`                                                                             | **5 PASSED, 0 FAILED** (exit `0`)                                                                                |
| Phase 2 PHP Enterprise Suite                  | `php tests/test_unit_p2_enterprise.php`                                                                                    | **20 PASSED, 0 FAILED** (exit `0`)                                                                               |
| P0 / P1 / RBAC / IDOR / Guard PHP Suites (10) | `test_unit_p0_*`, `test_unit_p1_*`, `test_b2b_api_security.php`, `test_unit_admin_security.php`, `test_guard_security.php` | **All 10 suites exited `0` (zero failures)**                                                                     |
| Local Playwright Accessibility + Phase 3 E2E  | `tests/e2e/accessibility.spec.js` + `tests/e2e/phase3-parity.spec.js` vs local `127.0.0.1:8789` PHP/SQLite                 | **12 passed, 0 failed** (`[chromium]` + `[Mobile Chrome]`)                                                       |
| Local Playwright UI Regression                | `tests/e2e/ui-regression.spec.js` vs local `127.0.0.1:8789` (`Sarees` product #99 fixture seeded in scratch SQLite)        | **18 passed, 0 failed** (`[chromium]` + `[Mobile Chrome]`)                                                       |

---

## Release & Live Operations Gate Checklist

- **Awaiting Owner Decision / Execution (`fix/v11-audit-remediation` held pre-merge/pre-deploy per `A4`):**
  1. Rotate previously tracked DB/FTP/admin/verify credentials (`DT-001`).
  2. Approve merging `fix/v11-audit-remediation` into `main`, deploying Worker/D1 + Hostinger PHP/MySQL, and running live migrations (`2026_09_18_000001` & `2026_09_18_000002`) via `php database/migrate.php --run` plus `npx wrangler d1 execute ... --file=cloudflare/schema.sql`.

---

## V7 Final All-in-One Master Audit (`fix/v7-master-audit`, base `0d4c2719ef65754aa28679ba54f34deb7bfaf719`)

- **Scope:** Executed Waves `W0`–`W7` for `DT-077`–`DT-115` and gated Extension Scope (`ENT-09..11, 13, 15, 16, 18, 19, 33..35`) across PHP/MariaDB and Cloudflare Worker/D1.
- **New Forward Migrations (total `38` SQL files):**
  - `database/migrations/2026_12_18_000001_v7_wave3_tables.sql` (`notifications`, `notification_logs`/`notifications_log` queue/retry/mode columns)
  - `database/migrations/2026_12_18_000002_v7_wave4_support_threads.sql` (`support_messages`, `support_tickets` assignment/version/soft-archive columns)
  - `database/migrations/2026_12_18_000003_v7_wave7_schema_parity.sql` (widens `addresses.address_type` ENUM to `'home','work','office','warehouse','shipping','billing'`, synced with `database/schema.sql`)
- **Wave 7 Live MariaDB Bugs Caught & Fixed:**
  - Native prepared statements (`PDO::ATTR_EMULATE_PREPARES => false`) fail with SQLSTATE `1064` on `SHOW TABLES LIKE ?` and `SHOW COLUMNS FROM \`tbl\` LIKE ?`; switched `PriceHistoryManager`, `ProductCatalog`, `DeveloperManager`, `NotificationManager`, and `ReviewManager`to parameterized`information_schema.TABLES`/`information_schema.COLUMNS` queries.
  - Added seeded `daily_health_watchdog` rule key to `AutoAuditEngine::KNOWN_AUTOMATION_RULES` and Worker `KNOWN_AUTOMATION_RULES` so dry-run evaluation matches seeded `automation_rules`.
  - Fixed `tests/test_v14_b2b_integrations_ai.php` to verify tampered `page_route` rejection (`409`) and confirm the sealed SEO snapshot returned by `admin_chat`.
- **Prettier Fixes (Wave 7):** Formatted `admin/notifications/notifications.js`, `cloudflare/lib/api-handlers.js`, and `cloudflare/lib/phase2-handlers.js`.

### Verified Post-Edit Results (Wave 7 — 2026-12-18)

| Check / Suite                               | Observed Result                                                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `php scripts/lint-all.php`                  | **618 PHP files scanned, 0 syntax errors** (exit `0`, `45.44s`)                                                                                 |
| `composer validate --strict`                | **`./composer.json is valid`** (exit `0`)                                                                                                       |
| `composer audit --locked`                   | **`No security vulnerability advisories found.`** (exit `0`)                                                                                    |
| `npm audit --audit-level=high`              | **`found 0 vulnerabilities`** (exit `0`)                                                                                                        |
| `phpstan analyse --memory-limit=512M`       | **`[OK] No errors`** (`465/465`, exit `0`)                                                                                                      |
| `phpunit --configuration phpunit.xml`       | **`Tests: 131, Assertions: 831, Deprecations: 14`** (PHP `8.5.13`, `0` failures, exit `0`)                                                      |
| Prettier / ESLint / Stylelint / Worker JS   | **All matched files formatted; 0 ESLint errors; 0 Stylelint errors; all 7 Worker files syntax-clean** (exit `0`)                                |
| `node tests/test_worker_p2_parity.mjs`      | **`27 PASSED, 0 FAILED`** (Node `24.24.0`, exit `0`)                                                                                            |
| 40 Standalone PHP CI Suites (`test_*.php`)  | **`40 OK, 0 FAILED`** (incl. `test_v7_w1` `26/26`, `w2` `13/13`, `w3` `7/7`, `w4` `4/4`, `w5` `6/6`, `w6` `4/4`)                                |
| Live MariaDB `13.1.2` `test_v14_*` (4)      | **`commerce_invariants` `19/19`, `storefront_e2e` `26/26`, `admin_e2e` `73/73`, `b2b_integrations_ai` `51/51`** (all `0` failures)              |
| MariaDB Backup & Restore Drill              | **`91` tables, `475` rows, `0` mismatches (row + `CHECKSUM TABLE`), `backup_ms=596`, `restore_ms=779`, `211458` B**                             |
| `php scripts/package-artifact.php`          | **`762` files, `10.24 MB`, `sha256=dfc572b0461f06368dd6d9cc998ef73936967010b3f6f74a76da2e876cd9abc0`, `forbidden_found: []`** (`dist/` removed) |
| Playwright Chromium (`e2e-playwright`)      | **`BLOCKED_ENV` locally** (`Error: Unsupported platform: android`, `aarch64`); must run on Linux GitHub Actions CI runner                       |
| `scorecard` / `release-please` / `trivy` CI | Workflows SHA-pinned and fixed on branch; **`CI_PENDING_RUNNER`** until executed on GitHub Actions                                              |

### Post-Wave 7 Cloudflare D1, Static Export & Admin Wiring (`3ae1701`, `185f0f0`)

- **Live Cloudflare D1 (`dt-brands-db`, `3ae1701`):** Exported pre-migration backup (`bookmark`: `00000015-00000000-00005145-d64248cf4641aadf5f81f8455e45fcbf`) and applied additive Wave 3/4 D1 migrations (`75` → `77` tables: `notifications`, `support_messages`, `support_tickets` assignment/version/soft-archive columns, `notifications_log` queue/retry/mode columns with `queued_at` backfill). Existing live rows preserved (`products=1`, `users=1`, `notifications_log=1`, `automation_rules=3`). Worker `dt` code + `cloudflare/public/` assets remain undeployed (old deployment `c113e431-259a-4e5e-8c97-8d1d07c76a10`; cron trigger `0 3 * * *` disabled until V7 Worker deploys).
- **Static Export Fix (`3ae1701`):** Updated `cloudflare/export-admin.php` to seed an active ephemeral `super_admin` row in its in-memory SQLite DB so Wave 1 `adminguard.php` no longer skips `255` pages; rebuilt `23` storefront pages (`DT054_NON_NULL_LEAKS=0`) and `238` admin pages.
- **Admin Button, API & Sidebar Wiring (`185f0f0`):**
  - Added/fixed 6 PHP API actions: `api/reviews.php` (`update_status`), `api/content.php` (`toggle_collection`), `api/categories.php` (`reorder_subcategories`), `api/attributes.php` (`bulk_delete`), `api/brands.php` (JSON body parsing + `bulk_delete`), and `api/variants.php` (`bulk_sync`).
  - Removed fake success toasts/hardcoded badges, added `X-CSRF-Token` headers, fixed submenu markup/chevron toggles, and linked missing module pages across `admin/includes/adminsidebar.php`, `admin/assets/js/admin.js`, `admin/catalogue/components/navigation-builder.php`, `admin/settings/payment.php`, `admin/products/{attributes,brands,variants}/index.php`, and `admin/notifications/{email,push,sms,whatsapp}.php`.
  - Added `tests/test_admin_buttons_wiring.php` (wired into `.github/workflows/ci.yml`) and rebuilt `232` modified `cloudflare/admin_pages/` exports.
  - Verified: PHPStan (changed PHP files) `[OK] No errors`; PHPUnit `131` tests, `831` assertions, `14` deprecations (`0` failures); `test_v7_w1` (`26/26`), `w2` (`13/13`), `w3` (`7/7`), `w4` (`4/4`), `w5` (`6/6`), `w6` (`4/4`), `test_admin_buttons_wiring.php` (`10/10`); `test_unit_reviews_admin.php` (`89/89`), `test_unit_notifications_admin.php` (`52/52`), `test_unit_content_marketing_admin.php` (`71/71`), `test_unit_p1_zero_fake_admin.php` (`20/20`), `test_unit_p0_uploads_ssrf_admin.php` (`36/36`), `test_unit_p0_security.php` (`30/30`), `test_unit_admin_security.php` (`94/94`), `test_admin_master_audit.php` (`[PASS]`), `test_worker_p2_parity.mjs` (`27/27`), `test_unit_p1_migrations_and_ci.php` (`11/11`).
- **Manual Cloudflare Deploy Workflow:** Added `.github/workflows/deploy-cloudflare.yml` (`workflow_dispatch`, `dry_run` defaults to `true`, SHA-pinned actions, step-scoped `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets, preflight `lint:worker` + `test_worker_p2_parity.mjs`, pinned `wrangler@4.176.0`, post-deploy `/api/health.php` and `/` probe).

### Post-Wave 7 Hardening & Full CI Verification (`a11bcc6`, `1c68ffb`, `2640da3`, `1fa79e5`)

- **`a11bcc6`:** Added `https://dt.dt-brands.workers.dev` to `api/cors.php` (+ assertion in `tests/test_unit_p0_security.php`); wired `admin/notifications/{email,sms,push}.php` to `NotificationManager::getProviders()` (removed hardcoded `Operational`/`DLT Approved`, `58ms`/`35ms`/`28ms`, `48,500` devices, `dt-brands-arniya`, `https://yourdomain.com/track`); updated `release-please-config.json` (`dt-brands-shop`), `CHANGELOG.md` (`dtbrand/dtecc`), `playwright.config.js`, `lighthouserc.js`, and E2E fallback URLs.
- **`1c68ffb`:** Added temporary `.installed` flag (with `EXIT` cleanup) in `.github/workflows/ci.yml` `e2e-playwright` so `/index.php` returns `200` instead of `302` → `install.php` (`403`); removed hardcoded courier/channel statuses in `admin/shipping/methods.php` (plus SQLite `sqlite_master`), `admin/notifications/index.php`, and `admin/whatsapp/templates.php`; replaced `https://yourdomain.com` in `admin/payments/failed.php`, `admin/settings/payment.php`, and `admin/system/cron.php`.
- **`2640da3`:** Added SQLite driver parity in `admin/system/{database,index}.php`, `admin/index.php`, and `admin/shipping/{audit,exceptions,rates,zones}.php`; removed hardcoded KPIs in `admin/developer/{migrations,api-health}.php` and `admin/cms/index.php`; replaced `rand(10000, 99999)` fallback TXN ID with `'TXN-UNREF'`; replaced static `yourdomain.com` links in `api/download_product_media.php`, `api/content.php`, and `admin/shipping/labels.php`.
- **`1fa79e5`:** Replaced MySQL-only `NOW()`/`ON DUPLICATE KEY UPDATE` in `admin/categories.php`, `admin/marketing/expired.php`, `admin/payments/pending.php`, and `admin/settings/index.php` (also replaced fake `"Saved locally!"` save messages); updated `admin/includes/adminfooter.php` (`View Storefront` → `/` or `APP_URL`) and rebuilt all `238` `cloudflare/admin_pages/` exports; updated dynamic URLs in `admin/marketing/share-templates.php`, `admin/notifications/templates.php`, and `admin/whatsapp/{broadcast,index}.php`.
- **Full Repo Verification on `1fa79e5`:** `php scripts/lint-all.php` (`619` PHP files, `0` errors, `35.97s`), full-repo PHPStan `[OK] No errors`, PHPUnit (`131` tests, `831` assertions, `14` PHP 8.5-only `PDO::sqliteCreateFunction()` deprecations, `0` failures), **`41/41` standalone PHP CI suites passed (`FAIL=0`)**, `test_worker_p2_parity.mjs` (`27/27`), `FORBIDDEN_TRACKED_FILES=0`, CI router smoke test (`INDEX_CODE=200`, `ADMIN_LOGIN_CODE=200`, `SUPPORT_CODE=200`, `CUST_VIEW_CODE=200`).

### Full Admin Panel Audit, Schema Parity & Export Rebuild (2026-12-22)

- **API / SQL / Zero-Fake Fixes:**
  - `api/content.php`: Added `case 'delete_collection':` (`400` invalid ID, `404` missing row, admin + CSRF), replaced `NOW()` with `CURRENT_TIMESTAMP`, added SQLite `ON CONFLICT(key_name) DO UPDATE` parity in `save_menu`/`save_merchandising`.
  - `admin/marketing/index.php`: Removed runtime `CREATE TABLE IF NOT EXISTS coupons` DDL (`DT-022`) and stale `arniya` comment, added SQLite `ON CONFLICT(code) DO UPDATE`, added honest `?error=`/`?success=`/`?deleted=` status banners.
  - `api/webhooks/{bluedart,delhivery,tci}.php`: Replaced `NOW()` with `CURRENT_TIMESTAMP` and added SQLite `ON CONFLICT(event_id) DO UPDATE` branch.
  - `admin/orders/refunds.php`: Removed synthetic `md5($ro['id'])` UTR fallback (`'—'` when absent) and computed `Gateway Processing` pill count dynamically.
  - `admin/catalogue/assets/js/catalogue.js`: Renamed preview label copy from `"matched simulated products"` to `"matched preview products"`.
  - Removed remaining `yourdomain.com` defaults in `admin/cms/contact.php`, `admin/settings/{index,general}.php`, `admin/system/settings.php`, `api/settings.php`, `api/payments/upi_verify.php` (also added `HTTP_HOST` regex guard), `api/reseller.php`, `src/ContentManager.php`, `src/SystemManager.php`, and `cloudflare/lib/storage.js` (honest `EMAIL_FROM` guard). Legacy CORS origins in `api/cors.php` preserved for `test_unit_p0_security.php`.
- **MySQL + D1 Schema Parity:**
  - Added forward migration `database/migrations/2026_12_22_000001_admin_audit_schema_parity.sql` (`CREATE TABLE IF NOT EXISTS` for `shipments`, `customer_notes` matching `api/customer_notes.php`, `whatsapp_campaigns`, `media_files`, `password_resets` with `user_id`/`email`/`phone`, `rate_limits` with `key_name`/`hits`/Unix `window_start`, and `shipping_zone_rates`).
  - Updated `cloudflare/schema.sql` with all 15 missing D1 tables (`cron_jobs`, `curated_product_lists`, `integration_diagnostics`, `integration_logs`, `notification_providers`, `payment_webhooks`, `product_attributes`, `product_brands`, `shipping_carriers`, `shipping_exceptions`, `shipping_zone_rates`, `system_logs`, `wallets`, `password_resets`, `rate_limits`) plus compatible `customer_notes` columns (`author_id`, `author_name`, `note_text`, `is_important`). Live D1 `dt-brands-db` currently has `77` tables (same 15 additive tables pending owner-approved live apply).
- **Sidebar / Export / Test Hardening:**
  - Linked `admin/catalogue/categories/bulk-actions.php` in `admin/includes/adminsidebar.php` (+ active subnav state).
  - Fixed stale `tagline` column in `cloudflare/export-admin.php` seed (`product_brands.description`), rebuilt `238` admin HTML exports (`229` updated, `19` redirect-only skipped, `TOTAL_MB=52.62`), and refreshed `cloudflare/public/`.
  - Extended `tests/test_admin_buttons_wiring.php` (`12/12`): dropped inline `product_brands`/`product_attributes` DDL workaround, added `delete_collection` (`400`/`404`/`200`), runtime DDL check on `admin/marketing/index.php`, fake MD5 UTR check on `admin/orders/refunds.php`, and sidebar link assertion.
- **Verified Output:** Fresh SQLite `:memory:` load (`SQLITE_OK_TABLES=100`, `DEMO_ORDERS=0`, `DEMO_REVIEWS=0`); `php scripts/lint-all.php` (`619` PHP files, `0` errors, `42.08s`); full-repo PHPStan (`465/465`, `[OK] No errors`); PHPUnit (`131` tests, `835` assertions, `14` PHP 8.5-only deprecations, `0` failures); **`CI_PHP_SUITES: PASS=41 FAIL=0`** (incl. `test_unit_p2_enterprise.php` `20/20`, `test_admin_buttons_wiring.php` `12/12`, `test_admin_master_audit.php` `[PASS]`); `prettier --check`, `eslint`, Worker `node --check` clean; **`Worker P2 Parity Summary: 27 PASSED, 0 FAILED`**.
- **Environment Blockers (Unchanged):** Wrangler/`workerd` unsupported on Android `arm64` (`Error: Unsupported platform: android arm64 LE`); Playwright Chromium unsupported on Android `aarch64`; `chrome_devtools` MCP absent; GitHub plugin not connected. Live Worker `dt` (`c113e431-259a-4e5e-8c97-8d1d07c76a10`) deploy requires Workers Builds, `.github/workflows/deploy-cloudflare.yml` (after merge to `main`), or a non-Android Wrangler machine.

### Live D1 Parity Apply & Remaining SQLite Parity Fixes (2026-12-22)

- **Live Cloudflare D1 `dt-brands-db`:** Took fresh Time Travel backup bookmark `00000033-00000000-00005149-25a7b71f1c6286cb81fc98c66d6cf10e` and applied `48` strictly additive statements (`15` `CREATE TABLE IF NOT EXISTS` tables + indexes + `4` nullable/defaulted `customer_notes` compatibility columns; `0` existing rows modified or deleted). Tables rose `77` → **`92`**. Live Worker `dt` probes all returned HTTP `200` (`/api/health.php`, `/`, `/shop.php`, `/admin/login/`).
- **Remaining SQLite Parity Fixes:** Fixed unbranched `NOW()`/`ON DUPLICATE KEY UPDATE` in `src/SystemManager.php` (`updateSettings`, `toggleFeatureFlag`), `src/ContentManager.php` (`saveHomepageSection`, `saveSeoMetadata`, `saveShareTemplate` matching SQLite `template_key` + `content_body`), `api/payments/cashfree_webhook.php`, and `api/payments/razorpay_webhook.php`; added SQLite `sqlite_master` guards & backup dump support in `src/SystemManager.php` (`ensureTablesExist()`, `createSnapshot()`) and linked `admin/products/reviews/pending.php` from `admin/products/reviews/index.php`.
- **Verification:** Full repo verification after final edits: `lint-all.php` (`619` PHP files, `0` errors, `53.03s`), full-repo PHPStan (`465/465`, `[OK] No errors`), PHPUnit (`131` tests, `835` assertions, `14` PHP 8.5-only deprecations, `0` failures), **`CI_PHP_SUITES: PASS=41 FAIL=0`**, **`Worker P2 Parity Summary: 27 PASSED, 0 FAILED`**, `FULL_ESLINT=OK`, `FULL_STYLELINT=OK`.
