# Visual Parity & Release Validation Runbook

**Baseline Commit:** `2227e9bbc1ee0eecb9b7969b134ca778a650ee5f`  
**Branch:** `feat/v6-native-flutter-and-audit` (do NOT merge `main` or deploy without explicit approval)

## 1. Required 20-Viewport Responsive Matrix
Capture original PHP/Worker reference screenshots and native Flutter renders across:
`320, 360, 375, 390, 393, 412, 430, 480, 540, 600, 768, 820, 834, 1024, 1280, 1366, 1440, 1536, 1920, 2560` (logical dp/px).

For each screen & overlay (`Home`, `Shop`, `PDP`, `Cart`, `Wishlist`, `Checkout`, `Account`, `Track`, `Reseller`, `Retailer`, `Wholesale`, `Policy Pages`, `Staff CRM`, `Staff Admin`, plus all 20 mapped overlays):
- Verify zero horizontal overflow, clipped text, overlapping sticky bars, or phantom overlays.
- Verify floating mobile bottom bars & PDP sticky bar auto-hide when any overlay opens.
- Verify Wave 45 frosted price pill + Wave 241 frosted rating pill on product photos.
- Verify `₹` Indian Rupee SVG vector (zero `$` prices, zero emojis in buttons/nav).
- Record reference, native capture, diff image, and any unavoidable OS-level differences (system keyboard, safe areas, font rasterization).

## 2. Flutter Build & Post-Scaffold Checklist
On a machine or CI runner with Flutter 3.24+ and Android SDK (or macOS + Xcode for iOS):
1. `cd mobile`
2. `flutter create . --platforms=android,ios --org=in.jaihanumantex.dtbrands`
3. Merge [AndroidManifest.queries.snippet.xml](../../mobile/android/app/src/main/AndroidManifest.queries.snippet.xml) into `android/app/src/main/AndroidManifest.xml`.
4. Merge [Info.plist.queries.snippet.xml](../../mobile/ios/Runner/Info.plist.queries.snippet.xml) into `ios/Runner/Info.plist`.
5. Register `DtNativeBridgePlugin` in `MainActivity.kt` (Android) and `AppDelegate.swift` (iOS).
6. Run:
   ```sh
   flutter pub get
   dart format --output=none --set-exit-if-changed lib test
   flutter analyze
   flutter test
   flutter build apk --release --dart-define=DT_ENV=staging --dart-define=DT_API_BASE_URL=<STAGING_URL>
   flutter build appbundle --release --dart-define=DT_ENV=staging --dart-define=DT_API_BASE_URL=<STAGING_URL>
   # macOS + Xcode:
   flutter build ios --release --no-codesign --dart-define=DT_ENV=staging --dart-define=DT_API_BASE_URL=<STAGING_URL>
   ```
7. Compute SHA-256 checksums for generated APK/AAB/IPA artifacts and attach test logs.

## 3. Rollback Procedure
- Backend patches (`cloudflare/lib/routes/pricing-reviews.js`, `api/search.php`) are isolated on `feat/v6-native-flutter-and-audit`:
  ```sh
  git apply -R --check /path/to/DT_BRAND_LIVE_FRONTEND_V6_VERIFIED_FIX.patch
  ```
- Revert branch cleanly without touching `main` or production D1/KV.
