# DT Brand's & Jai Hanuman Tex — Final Mobile Development & Verification Report

**Date:** 2026-12-26
**Repository:** `https://github.com/dtbrand/dtecc` (base commit `ddb55103e9548934511f4476edbc3743ddd8158c`)
**Active Branch (local only, not pushed):** `feat/capacitor-exact-ui-app`
**App ID / Name:** `com.dtbrand.app` / `DT Brand's`
**Canonical API Origin:** `https://dt.dt-brands.workers.dev`

---

## 1. Architecture Summary
Per the user's strict V3 requirement (*100% original frontend UI parity, zero redesign*), the primary deliverable is **`dtecc/capacitor-app/`**, bundling all **23 exact original exported HTML pages**, **11 CSS files (byte-for-byte)**, **17 JS files**, and all original images from `assets/`, paired with:
- A non-visual native bridge (`native-src/dt-native-bridge.js`) backed by 9 Capacitor 9 plugins (`app`, `browser`, `camera`, `haptics`, `network`, `preferences`, `share`, `splash-screen`, `status-bar`).
- Native `CapacitorHttp` & `CapacitorCookies` bridging to `https://dt.dt-brands.workers.dev` (zero WebView CORS errors).
- Native Capacitor 9 `SystemBars` safe-area handling (`insetsHandling: "native"`, `style: "LIGHT"`) with `viewport-fit=cover` stripped in bundled copies so Product Detail pages sit cleanly below the Android status bar.
- Safe non-API `.php` → `.html` route rewriting across all bundled HTML & JS (leaving original `cloudflare/pages/`, `assets/`, and all 15 `/api/*.php` endpoints untouched), plus dynamic `/product.html?id=N` and server `/logout.html` routers.
- Live CSRF token hydration (clears stale baked-in export tokens in bundled HTML and syncs `<meta name="csrf-token">` + `window.DT_CSRF_TOKEN` on every `/api/auth*` response).
- Custom-scheme deep links (`dtbrand://...`) and `Request`-preserving `fetch()` proxying.

The earlier Flutter implementation (`dtecc/mobile/`) is preserved intact on disk and on branch `feature/strict-original-ui-mobile-mirror`.

---

## 2. Verified Artifacts
| Platform / App | Artifact | Size | SHA-256 |
| :--- | :--- | :--- | :--- |
| Capacitor Android Debug APK | `capacitor-app/android/app/build/outputs/apk/debug/app-debug.apk` | 22.79 MB | `C6E127695C78F584FB3BFE60EDB76D3B89ABE0CACD922EAF935F6AB5B02B6B95` |
| Capacitor Android Release AAB | `capacitor-app/android/app/build/outputs/bundle/release/app-release.aab` | 15.32 MB | `82365FEC5E8BC2E75EA6A99DF0E666FE2DACBD16CB441973D1DA33E41355CEA4` |
| Capacitor iOS Project | `capacitor-app/ios/App/App.xcodeproj` + `.github/workflows/capacitor-ci.yml` | Pending macOS | Local Windows `npx cap sync ios` hits SPM symlink `EPERM`; CI zips unsigned `App.app` on `macos-latest` |
| Preserved Flutter Android APK | `mobile/build/app/outputs/flutter-apk/app-release.apk` | 62.6 MB | `A4608B57F4E989F2371781C2C46D29E7828EDF1D303C59530524004D6A929401` |
| Preserved Flutter Android AAB | `mobile/build/app/outputs/bundle/release/app-release.aab` | 61.3 MB | `00172E854A7940E2F37AFEA4D9B47F837DD38D484728D80CEF66A394E0C17910` |

---

## 3. Automated Test & Audit Results
| Check | Result |
| :--- | :--- |
| `npm run lint:worker` | **PASS** (0 errors) |
| `node tests/test_worker_p2_parity.mjs` | **27 PASSED, 0 FAILED** |
| `node tests/test_mobile_handlers.mjs` | **7 PASSED, 0 FAILED** |
| `php -l` (5 new PHP endpoints: `mobile_config`, `mobile_devices`, `mobile_auth`, `user_notifications`, `image_search`) | **5 / 5 PASS** (0 syntax errors) |
| `node capacitor-app/scripts/verify-bundle.mjs` | **19 PASSED, 0 FAILED** |
| `node --check` on all 17 bundled JS files + `dt-native-bridge.js` | **0 syntax failures** |
| Gradle `assembleDebug bundleRelease --no-daemon` | **BUILD SUCCESSFUL** (708 tasks) |
| Live Android Emulator QA (`emulator-5554`, `CallRecorder_Pixel_8`) | **17 / 17 screens PASS** (0 crashes, 0 CORS errors, 0 JS exceptions, 0 broken images) |

---

## 4. Live Android Screen Verification Matrix (17 / 17)
- **Home** (`dt_home_http.png`) — Header 1, olive-gold Header 2, hero banner, 2×2 cards, floating pill nav.
- **Shop** (`dt_shop_http.png`) — promo carousel, category strip, 2-col product grid (`₹4,899`, `₹8,499`), `FILTER`/`SORT BY` pill nav.
- **Product 1** (`dt_product_ticker_check.png`) — `NILAMBARI SILK SAREE` (`SKU: KLN-SR-111`), ticker cleanly below status bar.
- **Product 2** (`dt_product2_v4.png`) — `ROYAL BANARASI MEENAKARI` (`SKU: BNR-SR-204`, `₹8,499`), ticker cleanly below status bar.
- **Account** (`dt_account_fixed.png`) — `Sign In / Register` (`OFFICIAL MEMBER STUDIO`, trust cards).
- **Cart** (`dt_cart_v2.png`) — `Royal Shopping Bag` empty state & `Order Summary`.
- **Checkout** (`dt_checkout_settled.png`) — `SECURE LUXURY CHECKOUT` stepper, customer info, UPI (`0% FEE`), Cards/NetBanking.
- **Wholesale** (`dt_wholesale_v3.png`) — `WHOLESALER AUTHENTICATION GATE`.
- **Reseller** (`dt_reseller_v4.png`) — `RESELLER AUTHENTICATION GATE`.
- **Retailer** (`dt_retailer_v4.png`) — `RETAILER AUTHENTICATION GATE`.
- **Track Order** (`dt_track_v3.png`) — `Shipment & Order Tracker` form.
- **Wishlist** (`dt_wishlist_v3.png`) — `SAVED MASTERPIECES & WISHLIST` empty state.
- **About Us** (`dt_about_v4.png`) — `About Our Heritage`.
- **Contact** (`dt_contact_v4.png`) — `Manufacturing Atelier` & `Wholesale B2B Mill Desk`.
- **Privacy** (`dt_privacy_v4.png`) — `PRIVACY POLICY` & TOC pills.
- **Shipping** (`dt_shipping_v4.png`) — `SHIPPING & TRANSPORT LOGISTICS`.
- **Terms** (`dt_terms_v4.png`) — `TERMS OF WHOLESALE & SUPPLY`.

---

## 5. Preserved Upstream Website Defects (Not Silently Redesigned)
- `cloudflare/pages/cart.html` & `wishlist.html`: include the sticky `ADD TO BAG` / `BUY NOW` bar from the original export.
- `cloudflare/pages/track.html`: displays Shop-context bottom pill (`FILTER` / `SORT BY`).
- `cloudflare/pages/about-us.html`: article body sections render without horizontal padding.
- `cloudflare/pages/terms.html`: typo `"Lot Lot Allocations"`.
- Floating `"Help"` pill overlaps right-side card edges on mobile; Header 2 clips the rightmost tab with no fade hint.
- B2B gate `"1-Click WhatsApp B2B Verification"` renders as plain blue text slightly right of center.

---

## 6. Pending Items Requiring Authorization or macOS
1. **Commit & push `feat/capacitor-exact-ui-app`** to GitHub and trigger `.github/workflows/capacitor-ci.yml` on macOS to produce the iOS `.app` artifact (`DTBrand-iOS-unsigned.zip`).
2. **Release signing:** provide Play Store upload keystore (Android) and Apple signing/provisioning (iOS).
3. **Backend deployment & DB migration:** authorize deploying `cloudflare/worker.js`, `cloudflare/lib/api-handlers.js`, `cloudflare/lib/mobile-handlers.js`, and applying `database/migrations/2026_12_25_000001_mobile_commerce_schema.sql`.
4. **Open backend audit items** (tracked in `docs/mobile/SECURITY_AND_AUDIT_REPORT.md`): GST parity (`AUD-02`), payment CSRF tightening (`AUD-04`), password reset delivery (`AUD-07`), register enumeration (`AUD-08`), bcrypt/PBKDF2 dual-verify (`AUD-09`), and hardcoded bank/GSTIN fallbacks (`AUD-11`).
5. **Push notifications & verified App Links:** supply `google-services.json`, `GoogleService-Info.plist`, `assetlinks.json`, and `apple-app-site-association`.
