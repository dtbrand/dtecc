# DT Brand V14 Domain Contracts, Runtime Boundaries & Feature Flags (F05 / F07 / F08)

## 1. Authoritative Dual-Runtime & Database Boundaries (F05)

- **Primary PHP Origin / MySQL (MariaDB)**: Canonical server-rendered storefront (`/*.php`), JSON APIs (`/api/*.php`), Admin Control Center (`/admin/**/*.php`), PDO transactions & atomic conditional updates (`stock_qty >= ?`), schema managed via `database/migrate.php` (`38` migrations, `91` tables verified on clean MariaDB `13.1.2` staging).
- **Cloudflare Workers Edge / D1 SQLite**: Edge gateway (`cloudflare/worker.js`, `cloudflare/lib/*.js`) serving static exported storefront & admin shells (`cloudflare/export-pages.php`, `cloudflare/export-admin.php`) backed by D1 (`cloudflare/schema.sql`, `69` tables verified on SQLite `3.55.0`). Every core business rule (role visibility, sparse variants, MCQ math, cart, checkout idempotency, payment/order state separation, role masking) MUST maintain strict parity across PHP and Worker.
- **No Uncontrolled Dual-Write / No Silent Mock Mode**: Production must fail closed (`Database::isMockMode() === false` unless explicitly opted in for unit testing). Runtime DDL is deprecated in favor of forward migrations (`database/migrations/` + `cloudflare/schema.sql`).

## 2. Session, Role & Permission Boundaries (F07)

- **Session Hygiene**: `config/session.php` (`DTBRANDS_SESS`, HttpOnly, SameSite=Lax, idle timeout 7200s, absolute timeout 43200s).
- **Role Canonicalization & Trust Boundary**: Only server-side session + live active DB record determine caller role (`guest`, `customer`/`retail`, `reseller`, `retailer`, `wholesale`/`wholesaler`, `admin`/`super_admin`). Client-supplied `role`/`user_type`/`channel` must NEVER escalate privileges for non-admin sessions (`C01`).
- **Admin & Customer API Guards**: `admin/includes/adminguard.php` protects HTML console entry (`302` redirect to `/admin/login/`); `api/_guard.php` enforces JSON `401`/`403` + CSRF validation on mutating requests + active DB customer re-verification.

## 3. Feature Flag Decisions & Provider Readiness (F08 / I01)

- Active core commerce flags (`reseller_portal`, `wholesale_tiers`, `upi_qr_checkout` / `instant_upi_qr`, `cod_doorstep`, `audit_logging`, `advanced_analytics`, `inventory_auto_decrement`) remain enabled within verified rules.
- Unconfigured external providers (Razorpay, Cashfree, Delhivery, BlueDart, TCI, Meta WhatsApp Cloud API, external SMTP/SMS, AI API keys) remain honestly in `unconfigured` / `NotConfigured` state (never fake-active) until real sandbox/owner-approved credentials are supplied.
- Unimplemented/optional external marketplace syncs, automated financial purchasing, or client-asserted payment confirmations remain disabled/gated until verified.
