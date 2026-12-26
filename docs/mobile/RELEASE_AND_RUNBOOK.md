# DT Brand's Mobile — Build, Release & Rollback Runbook

## Environment Configuration
Build flags passed via `--dart-define`:
- `DT_ENV`: `production` | `staging` | `local`
- `DT_API_BASE_URL`: Override canonical origin (defaults to `https://dt.dt-brands.workers.dev`)

Example:
```bash
flutter build apk --release --dart-define=DT_ENV=production
flutter build appbundle --release --dart-define=DT_ENV=production
```

## Android Verification Commands (Windows/Linux/macOS)
```bash
cd mobile
flutter doctor -v
flutter pub get
flutter analyze
flutter test
flutter build apk --release
flutter build appbundle --release
```

## iOS Build Commands (Requires macOS + Xcode + Apple Developer Signing)
> Note: Windows cannot compile Xcode/iOS IPA artifacts. The `ios/` project (`Info.plist`, camera/gallery/Face ID permissions, `dtbrand://` URL scheme, `LSApplicationQueriesSchemes` for WhatsApp/UPI) is pre-configured and ready to build on macOS CI.

```bash
cd mobile
flutter build ios --release --no-codesign
# With valid signing profile / App Store Connect credentials:
flutter build ipa --release
```

## Database Migration & Rollback (Approval Required Before Live Execution)
1. Take a full snapshot/backup of MySQL / Cloudflare D1.
2. Apply `database/migrations/2026_12_25_000001_mobile_commerce_schema.sql` on a disposable staging DB first.
3. Verify schema creation and test mobile endpoints.
4. Rollback command (drops only the newly added additive tables; zero impact on existing storefront tables):
```sql
DROP TABLE IF EXISTS loyalty_ledger, referral_ledger, user_notification_inbox,
  notification_preferences, mobile_config, mobile_sessions, mobile_devices;
```

## Signing & Store Readiness Checklist
- [ ] Replace debug release signing in `android/app/build.gradle.kts` with authorized upload keystore (via CI secrets).
- [ ] Host `/.well-known/assetlinks.json` (Android App Links) and `/.well-known/apple-app-site-association` (iOS Universal Links) on `dt.dt-brands.workers.dev`.
- [ ] Deploy Firebase Cloud Messaging (`google-services.json` / `GoogleService-Info.plist`) and backend push endpoints when authorized.
- [ ] Verify Play Store Data Safety & Apple App Privacy disclosures including self-service account deletion endpoint.
