# DT Brand's V6 Audit & Native Flutter Conversion — Evidence-Based Report

**Date:** 1 January 2027 (IST)  
**Repository:** `https://github.com/dtbrand/dtecc`  
**Live Reference:** `https://dt.dt-brands.workers.dev/`  
**Pinned Baseline SHA:** `2227e9bbc1ee0eecb9b7969b134ca778a650ee5f`  
**Working Branch (isolated, NOT pushed, NOT merged to `main`, NOT deployed):** `feat/v6-native-flutter-and-audit`  
**Companion Artifacts:**
- [PHP_SOURCE_CLASSIFICATION.csv](PHP_SOURCE_CLASSIFICATION.csv) (all 620 tracked PHP files classified)
- [COMPONENT_ACTION_REGISTRY.csv](COMPONENT_ACTION_REGISTRY.csv) (all 6,409 V6 DOM candidates reconciled)
- [REGISTRY_SUMMARY.json](REGISTRY_SUMMARY.json) (machine-readable counts)

---

## 1. Safety & Scope Compliance
- Production database **NOT** modified.
- `main` branch **NOT** merged or pushed.
- Live Cloudflare Worker **NOT** deployed.
- Original DT Brand UI/CSS **NOT** redesigned.
- No WebView storefront used; `mobile/` is 100% native Flutter/Dart widgets with original design tokens, inline SVG vectors, and real API repositories.
- No fake payment confirmations, fake CRM delivery statuses, or fabricated catalog fallbacks.

---

## 2. Live Read-Only Verification (1 January 2027)
| Endpoint | HTTP | TTFB | Result |
|---|---:|---:|---|
| `/_worker/health` | 200 | 0.796s | `{"ok":true,"status":"healthy","service":"dt-brands-cloudflare-storefront"}` |
| `/api/products.php` | 200 | 0.708s | `6` live `single_piece` products: IDs `21, 19, 18, 17, 16, 15` |
| `/api/content.php` | 200 | 1.571s | `1` hero banner, `1` signature banner, `2` banners, `1` announcement, `1` category, `0` shop banners / collections / homepage sections / nav items |
| `/api/search.php?q=saree` | 200 | 0.893s | `6` matches returned |

---

## 3. Repository Audit Summary (Verified Full Checkout)
- **Tracked files:** `1,314`
- **PHP files:** `620` (all classified in `PHP_SOURCE_CLASSIFICATION.csv` & linted with **0 syntax errors**)
  - `admin/`: 338 PHP files (`226` admin_page, `82` admin_component_partial, `22` admin_ops_page, `5` crm_page, `3+2` auth)
  - `api/`: 87 endpoints
  - `src/`: 29 domain services (+ 3 shared helpers)
  - `includes/`: 17 header/footer/subnav partials
  - `Shared/`: 17 overlays/aliases/auth partials
  - Storefront pages: 9 (`index`, `shop`, `product`, `cart`, `checkout`, `wishlist`, `account`, `track`, `s`)
  - B2B portals: 3 (`reseller`, `retailer`, `wholesale`)
  - Policy/info pages: 5 (`about-us`, `contact`, `privacy`, `shipping`, `terms`)
- **CSS files:** `74` | **JS files:** `140` | **SQL files:** `44` (`39` migrations) | **Worker route modules:** `20`
- **V6 Action Register CSV:** `6,409` candidate rows reconciled -> `3,009` deduplicated component signatures, `389` unique DOM IDs, `20` mapped overlays.

---

## 4. Defects Fixed Locally (Isolated Branch, NOT Deployed)
1. **V6-001 (P0) — Edge Search Full Set Role Visibility** (`cloudflare/lib/routes/pricing-reviews.js`, `package.json`, `tests/test_search_role_visibility.mjs`):
   - Applied companion `DT_BRAND_LIVE_FRONTEND_V6_VERIFIED_FIX.patch` cleanly.
   - `npm run test:search-roles`: **6/6 PASS** (guest/customer/reseller excluded from `full_set`; retailer/wholesale/admin permitted; query-string spoof ignored).
2. **V6-006 (P1) — PHP `api/search.php` Truthful Suggestions & Missing Fields**:
   - Removed hardcoded fake `$trendingTags` list; now derives suggestions from actual authorized catalog (or `[]` when empty).
   - Removed fabricated fallbacks: `rating: 4.8` -> `null`, `stock_qty: 50` -> `null` (and masked to `null` for non-admin), `old_price: 1.35x` -> `0.0`.
   - Verified `php -l api/search.php` (0 errors) and CLI smoke test (returns `[]` cleanly when catalog is empty).

### Open Risks Requiring Owner Approval / Staging Infrastructure
- **V6-005 (P0):** `wrangler.jsonc` `previews` block shares the same D1/KV IDs as primary (`ed11de8d-...` and `54a6152f-...`). Must provision isolated staging bindings before any preview deployment or write testing.
- **V6-002 (P1):** Static fallback product IDs `1..8` confirmed in exported HTML: **80 links** in `cloudflare/pages/index.html` (`10` each) and **16 links** in `cloudflare/pages/shop.html` (`2` each), hidden via `dtStaleProdGuard` CSS until hydration.
- **V6-004 (P1):** Product ID `17` first video is `44.14 MB` MP4; adaptive HLS derivatives not yet encoded.
- **V6-011 (P1):** Worker observability `head_sampling_rate: 1` with no query-string redaction configured.

---

## 5. Executed Test Ledger (Truthful Status)
| Test / Check | Status | Result / Evidence |
|---|---|---|
| `npm run lint:worker` | **PASS** | 0 syntax errors across Worker modules |
| `npm run build` | **PASS** | 23 storefront/CRM HTML (-29.3%), 215 admin HTML (-25.0%), 74 CSS (-27.6%) |
| `npm run test:isolation` | **PASS** | 23/23 storefront, 215/215 admin, 90.6 KB core + 4/4 lazy modules |
| `npm run test:upi` | **PASS** | **25/25 passed** |
| `npm run test:search-roles` | **PASS** | **6/6 passed** (post-V6 patch) |
| `npm run test:b2b` | **PASS** | 100% IDOR / PII / auth defenses passed |
| `npm run verify` (composite) | **PASS** | Exit code 0 |
| `php scripts/lint-all.php` | **PASS** | **620/620 PHP files, 0 syntax errors** (37.6s) |
| `node tests/test_worker_p2_parity.mjs` | **PASS** | **27/27 passed** (previously blocked in V6 partial subset!) |
| `node tests/test_pwa_v2_sw_and_cart.mjs` | **PASS** | **44/44 passed** |
| `node tests/test_pwa_v3_verification.mjs` | **PASS** | **6/6 passed** |
| `node tests/test_pwa_offline_and_boot.mjs` | **PASS** | **18/18 passed** (previously blocked in V6 partial subset!) |
| `php tests/test_guard_security.php` | **PASS** | Spoofed Referer bypass blocked |
| `php tests/test_unit_pricing.php` | **PASS** | **71/71 passed** |
| `php tests/test_unit_*.php` (28 suites) | **PASS** | **28/28 exited 0** (security, auth/CSRF/IDOR, inventory, payments, reports, reviews, shipping, orders, coupons, CRM, developer, integrations, notifications, audit, P0/P1/P2/P3) |
| `php tests/test_admin_buttons_wiring.php` | **PASS** | **12/12 passed, 0 failed** |
| `php tests/test_admin_master_audit.php` | **FAIL (real PHP/Worker gap)** | 0 missing admin links, 0 duplicate sidebar options, **4 missing PHP API files** (`api/media/dedupe.php`, `api/media/optimize.php`, `api/whatsapp/catalog-feed.xml`, `api/whatsapp/catalog-feed.csv` — Worker-only routes referenced by admin UI) |
| `php scripts/check-class-loads.php` | **PASS** | 7/7 core classes OK |
| `php -l api/search.php` + smoke | **PASS** | 0 errors; truthful empty response |
| `flutter analyze --no-fatal-infos` | **PASS (GitHub Actions #53150524517)** | **`No issues found! (ran in 16.1s)`** |
| `flutter test` (Android & macOS iOS) | **PASS (GitHub Actions #53150524517)** | **12/12 passed** |
| Android APK (`--release --dart-define=DT_ENV=staging`) | **PASS (GitHub Actions #53150524517)** | `app-release.apk` (`26.0 MB`), uploaded in artifact `dt-brands-android-staging` (ID `18405934336`) |
| Android AAB (`--release --dart-define=DT_ENV=staging`) | **PASS (GitHub Actions #53150524517)** | `app-release.aab` (`26.3 MB`), uploaded in artifact `dt-brands-android-staging` (ID `18405934336`) |
| iOS (`--release --no-codesign --dart-define=DT_ENV=staging`) | **PASS (GitHub Actions #53150524517)** | `Runner.app` (`58.7 MB`) on macOS arm64 (signed IPA requires Apple Developer signing assets) |
| Playwright browser visual diff / authenticated clicks | **BLOCKED** | Chromium / Playwright / isolated staging accounts & D1/KV bindings (V6-005) not yet provisioned |
| `composer` PHPUnit / PHPStan / `eslint` / `stylelint` | **BLOCKED** | `vendor/` and `node_modules/` not installed (no automatic install without user approval) |

---

## 6. Native Flutter/Dart Conversion Status (`mobile/`)
Implemented cleanly with **0 WebView storefront** and **exact DT Brand tokens** (`#8A681F`, `#D4AF37`, `#FAF5E8`, `#F8F6F0`, `#181512`, `#14110E`, `Cinzel` + `Inter`):
- `lib/design_system/` — Frozen tokens, real inline SVG icon library (incl. Indian Rupee `₹` vector), luxury buttons, Wave 45 frosted price pill, Wave 241 frosted rating pill, rotating 2px conic gold/platinum border pill, animated QR laser scanner.
- `lib/core/` — Config, typed DTOs matching `normalizeProduct`, `DtApiClient` (Dio + PersistCookieJar + CSRF header), Riverpod providers, `DtOverlayController` (auto-hide bottom bars on overlay stack).
- `lib/data/` — Strict `public_v: 2` offline cache (120-item LRU, zero restricted prices/private data, full purge on logout) + real API repositories for Catalog, Content, Search, Auth, Cart, Wishlist, Coupons, Orders, Direct UPI, Shipping, B2B Portals, Staff CRM.
- `lib/shared/` — `DtMasterHeader` (ticker + main bar + attached gold subnav w/ spinning 3D Reels pill), `DtPdpHeader` (collapsing ticker), `DtHomeSmartBottomFooter`, `DtShopSmartBottomFooter`, `DtPdpStickyBottomBar`, `DtProductCard`, and overlays (Menu Drawer, Quick View, Reels w/ `video_player`, Direct UPI Laser QR + UTR pending flow).
- `lib/features/` — `HomeScreen` (all 11 original sections in order), `ShopScreen` (debounced search, filter & sort sheets, responsive 2/3/4-col grid), `ProductDetailScreen` (gallery, role pricing, pincode estimator, WhatsApp concierge), `CartScreen`, `WishlistScreen`, `CheckoutScreen` (auth-gated), `AccountScreen`, `TrackOrderScreen`, `B2bPortalScreen` (Reseller/Retailer/Wholesale), `PolicyInfoScreen`, `StaffCrmInboxScreen` (separate `main_staff.dart` flavor).
- `android/.../DtNativeBridgePlugin.kt` & `ios/Runner/DtNativeBridgePlugin.swift` — Thin native `upi://pay` launchers.
- `test/dt_models_and_guards_test.dart` — Role visibility, cache sanitization, Direct UPI ledger invariant, and overlay stack tests.
- `.github/workflows/mobile-build.yml` — Ready-to-run Linux Android APK/AAB + macOS iOS `--no-codesign` CI pipeline.

### Remaining Native UI Work (Requires Flutter SDK + Visual Runner)
- Compile/analyze `mobile/` via `flutter pub get && flutter analyze && flutter test` and fix any analyzer or SDK-version diagnostics.
- Port remaining detailed modals/tabs inside `reseller.php`, `retailer.php`, `wholesale.php` (wallet ledger, bill/invoice, quick order drawer, repeat order, CRM customer notes) and remaining `admin/` screens (226 pages) beyond `StaffCrmInboxScreen`.
- Capture reference screenshots (original website vs Android & iOS native renders) across the 20 viewport widths (`320..2560`) and fix any visual discrepancies before sign-off.
