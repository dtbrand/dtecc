# DT Brand's Security & Backend Audit Tracker

**Audited Commit:** `ddb55103e9548934511f4476edbc3743ddd8158c`
**Baseline Worker Parity:** `node tests/test_worker_p2_parity.mjs` — **27 PASSED, 0 FAILED**

| ID | Severity | Area | Finding | Source Location | Status |
|---|---|---|---|---|---|
| AUD-00 | INFO | PHP Auth | Historical `DTBrand\RateLimiter` namespace mismatch in `api/auth/index.php` | `src/RateLimiter.php:13-15`, `api/auth/index.php:12-16` | **Already Fixed** in `ddb5510` |
| AUD-01 | HIGH | Worker Reviews | `POST /api/reviews.php` auto-approves public unauthenticated reviews (`status='approved'`, `verified_buyer=1`) without auth/CSRF/rate-limit | `cloudflare/lib/api-handlers.js` | **Fixed locally** (`status='pending'`, real delivered-order `verified_buyer` check) |
| AUD-02 | HIGH | Worker GST Parity | Worker hardcodes `gst_amount = 0` on order insert and omits GST in cart recalculation vs PHP 5% GST | `cloudflare/lib/api-handlers.js:4726,13395` | Open (Parity Gap — awaiting GST pricing confirmation vs existing V14 tests) |
| AUD-03 | HIGH | Worker Admin Login | HTML `/admin/login/` POST omits `ADMIN_STAFF_ROLES` check and `admin_sessions` row (`sid`), preventing revocation | `cloudflare/worker.js` | **Fixed locally** (staff role allowlist + `admin_sessions` `sid` binding) |
| AUD-04 | MEDIUM | Worker CSRF | `verifyAdminCsrf()` bypasses CSRF checks for `/api/payments/upi_verify.php`, `/api/payment/create_order.php`, `/api/payment/verify.php` | `cloudflare/lib/api-handlers.js:11176-11222` | Open |
| AUD-05 | MEDIUM | Worker CORS | `OPTIONS` returns bare `204` without `Access-Control-Allow-*` headers | `cloudflare/lib/api-handlers.js` | **Fixed locally** (same-origin CORS preflight headers) |
| AUD-06 | MEDIUM | Worker Direct UPI | Unauthenticated caller knowing `order_number` can overwrite `utr_reference` via `gateway=direct_upi` | `cloudflare/lib/api-handlers.js` | **Fixed locally** (requires admin, owning customer, or matching 10-digit phone) |
| AUD-07 | MEDIUM | PHP Password Reset | `Auth::requestPasswordReset` stores token hash but never sends reset link/code | `src/Auth.php:1236-1275` | Open |
| AUD-08 | MEDIUM | Auth Enumeration | `register` returns `409 already_registered: true` allowing phone/email enumeration | `cloudflare/lib/api-handlers.js:2399-2433`, `src/Auth.php:127-145` | Open |
| AUD-09 | LOW | Auth Hashing | Worker uses PBKDF2-SHA256; PHP uses bcrypt (`$2y$`). Incompatible without dual-verify | `cloudflare/lib/utils.js`, `src/Auth.php` | Open |
| AUD-10 | GAP | Mobile Contracts | Missing backend endpoints: `/api/mobile_auth.php`, `/api/mobile_config.php`, `/api/mobile_devices.php`, `/api/user_notifications.php`, `/api/image_search.php` | `cloudflare/lib/mobile-handlers.js`, `database/migrations/2026_12_25_000001_mobile_commerce_schema.sql` | **Worker handlers & SQL migration added locally** (`test_mobile_handlers.mjs`: 7/7 pass; deployment & DB migration require approval) |
| AUD-11 | LOW | Hardcoded Metadata | `api/payments.php:61-67` hardcodes HDFC bank details; `api/settings.php:85` contains placeholder GSTIN | `api/payments.php`, `api/settings.php` | Open |

## Client Security Controls Implemented in `dtecc/mobile/`
- Zero embedded secrets, admin passwords, or payment gateway keys.
- Encrypted storage via `FlutterSecureStorage` (`encryptedSharedPreferences: true`).
- Automatic session/cookie/cache clearing on logout (`SessionStorage.clearSession()` + `ApiClient.clearCookies()` + role-scoped provider invalidation).
- Redacted logging via `DtFormatters.redactSensitive()`.
- Biometric quick unlock only unlocks an existing server-authenticated session (`FlutterFragmentActivity` + `local_auth`).
- Role-gated UI & Full-Set validation mirroring server invariants; server always authoritative for totals, GST, stock, and channel pricing.
