# DT Brand's Mobile — Screen, Action & API Contract Inventory

**Base Commit:** `ddb55103e9548934511f4476edbc3743ddd8158c` (`feat/flutter-mobile-app`)
**Canonical Staging/Production Origin:** `https://dt.dt-brands.workers.dev`
**Flutter Version:** 3.50.3 / Dart 3.14.3

| Screen / Route | Source File | Backend Endpoint / Contract | Auth / Role | Status |
|---|---|---|---|---|
| Home (`/`) | `mobile/lib/features/home/home_screen.dart` | `GET /api/content.php?action=homepage`, `GET /api/products.php`, `GET /api/categories.php` | Public | Implemented |
| Shop (`/shop`) | `mobile/lib/features/shop/shop_screen.dart` | `GET /api/products.php` (filters, sort, pagination) | Public | Implemented |
| Search & Visual Search (`/search`) | `mobile/lib/features/search/search_screen.dart` | `GET /api/search.php?q=`, `POST /api/image_search.php` (multipart; backend gap noted) | Public | Implemented (text live; image search endpoint missing on backend) |
| Product Detail (`/product/:id`) | `mobile/lib/features/product/product_detail_screen.dart` | `GET /api/products.php?id=`, `GET/POST /api/reviews.php`, `POST /api/stock_alerts.php`, `GET /api/shipping.php?action=check_pincode` | Public / Role-priced | Implemented |
| Compare (`/compare`) | `mobile/lib/features/compare/compare_screen.dart` | Client state (matches web `Shared/compare.php` localStorage model) | Public | Implemented |
| Wishlist (`/wishlist`) | `mobile/lib/features/wishlist/wishlist_screen.dart` | `GET/POST /api/wishlist.php` | Session | Implemented |
| Cart (`/cart`) | `mobile/lib/features/cart/cart_screen.dart` | `GET/POST /api/cart.php`, `POST /api/coupons.php?action=validate` | Session | Implemented |
| Checkout (`/checkout`) | `mobile/lib/features/checkout/checkout_screen.dart` | `POST /api/orders.php` (`idempotency_key`), `GET /api/payment/config.php`, `POST /api/payment/verify.php` | Session / Guest | Implemented |
| Orders (`/orders`) | `mobile/lib/features/orders/orders_screen.dart` | `GET /api/orders.php?action=my_orders`, `POST /api/orders.php?action=cancel` | Authenticated | Implemented |
| Track Order (`/track`) | `mobile/lib/features/track/track_screen.dart` | `GET /api/orders.php?order_number=&phone=` | IDOR-safe (order + phone) | Implemented |
| Auth (`/auth`) | `mobile/lib/features/auth/auth_screen.dart` | `POST /api/auth.php?action={login,register,forgot_password,admin_login,logout}` | Public / Rate-limited | Implemented |
| Account (`/account`) | `mobile/lib/features/account/account_screen.dart` | `GET /api/auth.php?action={session,get_addresses,delete_address}`, `POST /api/mobile_auth.php?action=delete_account` | Authenticated | Implemented (deletion API pending backend deploy) |
| B2B Hub (`/b2b`) | `mobile/lib/features/b2b/b2b_portal_screen.dart` | Navigation & role gating | Public | Implemented |
| Wholesale Portal (`/wholesale`) | `mobile/lib/features/b2b/b2b_portal_screen.dart` | `GET/POST /api/wholesale.php` (`get_dashboard`, `get_orders`, `get_rfqs`, `submit_rfq`, `wallet_*`, `create_ticket`) | `wholesale` (active) / `admin` | Implemented |
| Reseller Portal (`/reseller`) | `mobile/lib/features/b2b/b2b_portal_screen.dart` | `GET/POST /api/reseller.php` (`get_dashboard`, `get_orders`, `get_crm_customers`, `save_crm_customer`, `delete_crm_customer`, `wallet_*`, `create_ticket`) | `reseller` (active) / `admin` | Implemented |
| Retailer Portal (`/retailer`) | `mobile/lib/features/b2b/b2b_portal_screen.dart` | `GET/POST /api/retailer.php` (`get_dashboard`, `get_orders`, `apply_kyc`, `wallet_*`, `create_ticket`) | `retailer` (active) / `admin` | Implemented |
| AI Concierge (`/ai-help`) | `mobile/lib/features/support/ai_help_screen.dart` | `GET/POST /api/ai.php?action={chat_history,help_chat,clear_chat,handoff_ticket}` | Public / Session | Implemented |
| Notifications (`/notifications`) | `mobile/lib/features/notifications/notifications_screen.dart` | `GET/POST /api/user_notifications.php` (backend migration included; endpoint pending deploy) | Authenticated | Implemented |
| Admin Mobile Controls (`/admin-mobile`) | `mobile/lib/features/admin/admin_mobile_controls_screen.dart` | `GET/POST /api/mobile_config.php` (backend migration included; endpoint pending deploy) | `admin` only | Implemented |
| Policies (`/policy/:slug`) | `mobile/lib/features/support/policy_screen.dart` | Native formatted policies matching `about-us`, `shipping`, `privacy`, `terms`, `contact` | Public | Implemented |

## Proposed Additive Database Migration
File: `database/migrations/2026_12_25_000001_mobile_commerce_schema.sql`
- `mobile_devices`, `mobile_sessions`, `mobile_config`, `notification_preferences`, `user_notification_inbox`, `referral_ledger`, `loyalty_ledger`.
- Strictly `CREATE TABLE IF NOT EXISTS`, reversible rollback comment included, **not run against any live database**.
