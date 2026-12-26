# DT Brand's Capacitor Exact-UI Android & iOS App Guide

**Branch:** `feat/capacitor-exact-ui-app` ([PR #17](https://github.com/dtbrand/dtecc/pull/17))
**App ID:** `com.dtbrand.app` | **App Name:** `DT Brand's`
**Live Storefront Origin:** `https://dt.dt-brands.workers.dev`

## Architecture (100% Original UI + Live Real Data)
Capacitor runs **`server.url: "https://dt.dt-brands.workers.dev"`** in strict HTTPS same-origin mode:
- **100% original frontend UI** with zero redesign.
- **100% real live D1/R2 data** (products, pricing, `/media/*` photos & videos, login sessions, CSRF tokens, cart, wishlist, checkout, and instant Admin updates without rebuilding).
- **Branded offline fallback** (`native-src/offline.html`) bundled locally via `scripts/sync-www.mjs` alongside the full offline mirror in `capacitor-app/www/`.
- **9 Capacitor 9 native plugins** (`app`, `browser`, `camera`, `haptics`, `network`, `preferences`, `share`, `splash-screen`, `status-bar`).

## Flagship Native Upgrades (Android & iOS Parity)
### Android (`capacitor-app/android/`)
- **Uniform Safe-Area Insets (`MainActivity.java` + `capacitor.config.json`):** `SystemBars.insetsHandling = "disable"` + `applyUniformSafeAreaInsets()` on `decorView` using Capacitor 9's safe `WindowInsetsCompat.Builder` zeroing (never `CONSUMED`), keeping every page — including `/product/*` with `viewport-fit=cover` — cleanly below the status bar & notch.
- **Animated DT Brand Logo Splash (`dt_splash_overlay.xml` + `dt_splash_logo.png`):** Dark velvet radial glow, rotating gold sweep ring, spring-animated real DT Brand logo, shimmer progress bar, instant fade-out (`2.8s` cap).
- **Flipkart-Style Offline Cache & Background Sync (`OfflineCacheEngine.java`):** Atomic disk cache (100 MB cap, skips videos, strict deny-list for auth/cart/orders/payment/admin). Silently downloads `products.php`, `categories.php`, `content.php`, core pages/CSS/JS, up to 80 live product/category images, and every `/product/<id>` visited online.
- **Top Gold Progress Bar & Fullscreen HTML5 Video:** Native 2.5dp loading indicator + immersive fullscreen draping video support (`onShowCustomView` / `onHideCustomView`).
- **Pull-to-Refresh, Downloads, Popups & Shortcuts:** Native downward pull-to-refresh pill with haptic feedback, `DownloadManager` integration for invoices/media/ZIPs, `onCreateWindow` popup routing, Home Screen quick shortcuts (`shortcuts.xml`: Shop, Bag, Track, Account), smart Back + double-tap-to-exit, `onTrimMemory` cleanup, and `network_security_config.xml` (`cleartextTrafficPermitted="false"`).
- **Branded Main-Frame Error Handling:** `onReceivedError` swaps offline navigation failures to `file:///android_asset/public/offline.html`.

### iOS (`capacitor-app/ios/`)
- **Uniform Safe Areas & Animated Velvet-Gold Splash (`App.swift`):** `CapacitorView()` respects notch / Dynamic Island safe areas cleanly; `DtAnimatedSplashOverlay` renders matching dark-velvet radial glow, rotating gold sweep ring, serif `"DT"` monogram, and animated shimmer bar with smooth spring fade-out.
- **Home Screen Quick Actions (`Info.plist` + `SceneDelegate.swift`):** Shop Collection, Shopping Bag, Track Order, and My Account routed into `WKWebView` without conflicting with `App.swift`'s `.onOpenURL`.
- **Strict ATS (`Info.plist`):** `NSAllowsArbitraryLoads: false`.

## Verified Local Android Artifacts (Latest Build)
- `capacitor-app/android/app/build/outputs/apk/debug/app-debug.apk` (**22.79 MB**, SHA-256: `2CAD52F30B944F2876DC5AC9A795AC2B5C47153A8946DF4C4E169A3C0268BD03`)
- `capacitor-app/android/app/build/outputs/bundle/release/app-release.aab` (**15.38 MB**, SHA-256: `54473795445B6450565AB272E8A61A92FDFCE5183E71CCD226B8164098BB4DE2`)

## Rebuild Commands
```bash
cd capacitor-app
npm ci
node scripts/sync-www.mjs
node scripts/verify-bundle.mjs
npx cap sync android
cd android && ./gradlew assembleDebug bundleRelease --no-daemon
```

## iOS Build (macOS CI via `.github/workflows/capacitor-ci.yml`)
```bash
cd capacitor-app
npm ci
node scripts/sync-www.mjs
node scripts/verify-bundle.mjs
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphoneos CODE_SIGNING_ALLOWED=NO build
```

## Pre-Release Store Checklist
1. Sign `app-release.aab` with your Google Play upload keystore.
2. Archive & sign the iOS project with your Apple Developer certificate and provisioning profile.
3. Supply `google-services.json`, `GoogleService-Info.plist`, `assetlinks.json`, and `apple-app-site-association` for push notifications and verified App Links.
