# DT Brand's Capacitor Exact-UI Android & iOS App Guide

**Branch:** `feat/capacitor-exact-ui-app`
**App ID:** `com.dtbrand.app` | **App Name:** `DT Brand's`
**Canonical API Origin:** `https://dt.dt-brands.workers.dev`

## Why Capacitor Delivers 100% Exact Website UI
Unlike a manual UI rewrite, `capacitor-app/scripts/sync-www.mjs` copies the **exact 23 exported HTML pages** from `cloudflare/pages/`, **all CSS files (byte-for-byte)**, **all JS files (byte-for-byte)**, and **all original images** from `assets/` into `capacitor-app/www/`.
Only a tiny non-visual bridge script (`native-src/dt-native-bridge.js`) is injected to:
- Proxy relative `/api/...` `fetch()` & `XHR` calls to `https://dt.dt-brands.workers.dev` with `credentials: 'include'`.
- Route internal PHP/clean links (`/shop.php`, `/product/1`, `/cart`, `/checkout`, `/account`, `/track`, `/wholesale`, `/reseller`, `/retailer`, etc.) to local bundled HTML pages for instant load & offline UI resilience.
- Hand off `wa.me`, `api.whatsapp.com`, `upi://`, `tel:`, and `mailto:` links to native Android/iOS OS apps.
- Wire 9 real Capacitor 9 native plugins (`app`, `browser`, `camera`, `haptics`, `network`, `preferences`, `share`, `splash-screen`, `status-bar`).

## Rebuild & Install Commands
```bash
cd capacitor-app
npm install
node scripts/sync-www.mjs
node scripts/verify-bundle.mjs
npx cap sync android
cd android && ./gradlew assembleDebug bundleRelease
```

## iOS Build (Requires macOS + Xcode)
```bash
cd capacitor-app
npm install
node scripts/sync-www.mjs
node scripts/verify-bundle.mjs
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphoneos CODE_SIGNING_ALLOWED=NO build
```

## Native Configuration Highlights
- **`CapacitorHttp` & `CapacitorCookies` enabled** in `capacitor-app/capacitor.config.json` so live `/api/*` requests execute via native Kotlin/Swift HTTP and bypass WebView CORS even before deploying Worker CORS updates.
- **`SystemBars` (`insetsHandling: "native"`, `style: "LIGHT"`)** + stripped `viewport-fit=cover` in bundled copies (`scripts/sync-www.mjs`) so all pages (including `product-1..8.html`) respect Android status bar and gesture bar safe areas without overlapping the top ticker.
- **Internal `.php` page link rewriting** in `scripts/sync-www.mjs` (non-API routes across ALL bundled HTML **and** JS files, leaving `/api/*.php` and original `cloudflare/pages/*.html` / `assets/js/*.js` untouched), plus generated `/product.html?id=N` and real server `/logout.html` routers.
- **Live CSRF token hydration** in `scripts/sync-www.mjs` (clears stale baked-in `<meta name="csrf-token">` / `window.DT_CSRF_TOKEN` in bundled copies) + `native-src/dt-native-bridge.js` (hydrates from `/api/auth.php?action=session` and updates both `<meta>` and `window.DT_CSRF_TOKEN` on every `/api/auth*` response).
- **Custom-scheme deep link routing** in `native-src/dt-native-bridge.js` handles `dtbrand://product/1`, `dtbrand://account`, `dtbrand://cart`, `dtbrand://checkout`, `dtbrand://wholesale`, `dtbrand://track`, `dtbrand://wishlist` (`parsed.hostname + parsed.pathname`).
- **`Request` cloning** in `native-src/dt-native-bridge.js` uses `new Request(abs, input)` to preserve `method`, `headers`, and `body`.

## Verified Android Artifacts (Latest Build)
- `capacitor-app/android/app/build/outputs/apk/debug/app-debug.apk` (**22.79 MB**, SHA-256: `C6E127695C78F584FB3BFE60EDB76D3B89ABE0CACD922EAF935F6AB5B02B6B95`)
- `capacitor-app/android/app/build/outputs/bundle/release/app-release.aab` (**15.32 MB**, SHA-256: `82365FEC5E8BC2E75EA6A99DF0E666FE2DACBD16CB441973D1DA33E41355CEA4`)
- `node scripts/verify-bundle.mjs`: **19 PASSED, 0 FAILED** | JS syntax check across all 17 bundled JS files: **0 failures**.

## Upstream Website Defects Preserved (Not Silently Redesigned)
- `cloudflare/pages/cart.html` and `cloudflare/pages/wishlist.html` include the sticky `ADD TO BAG` / `BUY NOW` bar from the original site export (partially overlapping the `Grand Total` row on Cart at mobile height).
- `cloudflare/pages/track.html` displays the Shop-context floating pill (`FILTER` / `SORT BY`) from the original site export.
- Floating `"Help"` pill overlaps right-side cards on several mobile pages (original CSS).
- Header 2 olive-gold horizontal subnav clips the rightmost category tab without a fade hint.

## Pre-Production Checklist
1. Deploy updated `cloudflare/worker.js` and `cloudflare/lib/api-handlers.js` so `https://localhost` / `capacitor://localhost` CORS headers are active for any web/non-native requests.
2. Push branch `feat/capacitor-exact-ui-app` and run `.github/workflows/capacitor-ci.yml` on macOS to produce the iOS `.app`/`.ipa` build (`npx cap sync ios` hits Windows symlink `EPERM`).
3. Sign `app-release.aab` with your authorized Play Store upload keystore (and Apple provisioning profile for iOS).
4. Add `google-services.json` / `GoogleService-Info.plist` for push notifications and `assetlinks.json` / `apple-app-site-association` for verified App Links.
