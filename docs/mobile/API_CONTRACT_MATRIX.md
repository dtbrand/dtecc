# DT Brand's — Verified PHP & Cloudflare Worker API Contract Matrix

**Pinned SHA:** `2227e9bbc1ee0eecb9b7969b134ca778a650ee5f` (branch `feat/v6-native-flutter-and-audit`)

| Endpoint | Methods | Auth / Role | CSRF | Flutter Repository | Notes / Parity Findings |
|---|---|---|---|---|---|
| `/_worker/health` | GET | Public | No | Health probe | Live `HTTP 200`, read-only |
| `/api/products.php` | GET, POST | GET public (role-filtered); POST admin | POST | `DtCatalogRepository` | `full_set` gated to `retailer`/`wholesale`/`admin` |
| `/api/search.php` | GET | Public (role-filtered) | No | `DtCatalogRepository.search` | **V6-001 fixed locally** in Worker; **V6-006 fixed locally** in PHP |
| `/api/content.php` | GET, POST | GET public; POST admin | POST | `DtCatalogRepository.fetchContent` | Banners, announcements, categories, public_contact |
| `/api/auth.php` | GET, POST | Public / Session / Admin | POST | `DtAuthRepository` | `session`, `login`, `register` (B2B starts `pending`), `admin_login`, `logout` |
| `/api/cart.php` | GET, POST | Guest SID / Authenticated | POST | `DtCommerceRepository` | Worker enforces `expected_qty` optimistic concurrency (`409`) |
| `/api/wishlist.php` | GET, POST | Guest SID / Authenticated | POST | `DtCommerceRepository` | Explicit `add`/`remove` intent (zero toggle replay) |
| `/api/coupons.php` | POST | `validate` public; CRUD admin | POST | `DtCommerceRepository` | Server-authoritative discount calculation |
| `/api/shipping.php` | GET, POST | `check_pincode` public; rest admin | POST | `DtCommerceRepository.checkPincode` | Live bare GET without `pincode` returns `401` (intended guard) |
| `/api/orders.php` | GET, POST | Buyer / Admin (ownership checked) | POST | `DtCommerceRepository` | Idempotent `create`, `track`, returns/refunds |
| `/api/payments/upi_status.php` | GET | Buyer / Admin | No | `DtCommerceRepository.fetchDirectUpiStatus` | Confirmed paid **only** when `payment_status='paid'` AND `ledger_matched=true` |
| `/api/payments/upi_verify.php` | POST | Buyer | POST | `DtCommerceRepository.submitDirectUpiUtr` | Submitting 12-digit UTR keeps payment **pending review** |
| `/api/reviews.php` | GET, POST | GET approved public; submit public; moderate admin | POST | `dt_extra_overlays.dart` | Non-approved reviews gated to admin |
| `/api/ai.php` | GET, POST | Role-scoped public help / Admin | POST | `dt_extra_overlays.dart` | `help_chat`, `knowledge_public`, `handoff_ticket` |
| `/api/reseller.php` | GET, POST | Verified Reseller | POST | `DtPortalRepository` | Returns `is_logged_in: false` for guests; zero PII leak |
| `/api/retailer.php` | GET, POST | Verified Retailer | POST | `DtPortalRepository` | Returns `is_logged_in: false` for guests; zero PII leak |
| `/api/wholesale.php` | GET, POST | Verified Wholesaler | POST | `DtPortalRepository` | Returns `is_logged_in: false` for guests; zero PII leak |
| `/api/whatsapp.php` | GET, POST | Admin Staff | POST | `DtPortalRepository` | `catalog_status`, `media`, `order_invoice_pdf`, inbox actions |
| `/api/whatsapp/audience.php` | GET | Admin Staff | No | `DtPortalRepository` | Active audience preview by role segment |
| `/api/media/dedupe.php` | POST | Admin Staff (`products:edit`) | Yes | Worker-only route | Exists at `cloudflare/lib/routes/media-storage.js:288` (flagged by PHP-only `test_admin_master_audit.php`) |
| `/api/media/optimize.php` | POST | Admin Staff | Yes | Worker-only route | Exists at `cloudflare/lib/routes/media-storage.js:472` (flagged by PHP-only `test_admin_master_audit.php`) |
| `/api/whatsapp/catalog-feed.xml` | GET | Public retail feed | No | Worker-only route | Exists at `cloudflare/lib/api-handlers.js:1609` → `buildMetaCatalogFeedXml` (`whatsapp.js:873`) |
| `/api/whatsapp/catalog-feed.csv` | GET | Public retail feed | No | Worker-only route | Exists at `cloudflare/lib/api-handlers.js:1623` → `buildMetaCatalogFeedCsv` (`whatsapp.js:905`) |
