# DT Brand's — PHP / Partial / Overlay → Native Flutter Widget Map

**Pinned Baseline SHA:** `2227e9bbc1ee0eecb9b7969b134ca778a650ee5f`  
**Parity Policy:** Original DT Brand UI frozen (no redesign, no WebView storefront, no default Material AppBar).

| Original Source | Flutter Widget / File | Status |
|---|---|---|
| `includes/header.php` + `includes/subnav.php` | `DtMasterHeader`, `DtAnnouncementTicker`, `DtAttachedSubnav` (`shared/chrome/dt_headers.dart`) | CODE_IMPLEMENTED (compile/visual pending SDK) |
| `includes/shopheader.php` | `DtMasterHeader` (`isHome: false`) + Shop search bar (`features/shop/shop_screen.dart`) | CODE_IMPLEMENTED |
| `includes/singleproductheader.php` | `DtPdpHeader` with scroll-collapsing ticker (`shared/chrome/dt_headers.dart`) | CODE_IMPLEMENTED |
| `includes/homebottomfooter.php` | `DtHomeSmartBottomFooter` (`shared/chrome/dt_bottom_bars.dart`) | CODE_IMPLEMENTED (auto-hide + 2px conic border) |
| `includes/shopfooter.php` | `DtShopSmartBottomFooter` (`shared/chrome/dt_bottom_bars.dart`) | CODE_IMPLEMENTED (auto-hide + 2px conic border) |
| `includes/singleproductbottomfooter.php` | `DtPdpStickyBottomBar` (`shared/chrome/dt_bottom_bars.dart`) | CODE_IMPLEMENTED (auto-hide on overlay stack) |
| `includes/footer.php` | `_MasterFooterRibbon` (`features/home/home_screen.dart`) | CODE_IMPLEMENTED |
| `index.php` (11 ordered sections) | `HomeScreen` (`features/home/home_screen.dart`) | CODE_IMPLEMENTED |
| `shop.php` | `ShopScreen` (`features/shop/shop_screen.dart`) | CODE_IMPLEMENTED |
| `product.php` | `ProductDetailScreen` (`features/product/product_detail_screen.dart`) | CODE_IMPLEMENTED |
| `cart.php` / `Shared/cart.php` | `CartScreen` + `showDtCartDrawer` | CODE_IMPLEMENTED |
| `wishlist.php` / `Shared/wishlist.php` | `WishlistScreen` + `showDtWishlistDrawer` | CODE_IMPLEMENTED |
| `checkout.php` / `Shared/checkout.php` | `CheckoutScreen` (auth-gated) + `showDtDirectUpiOverlay` (laser QR + pending UTR) | CODE_IMPLEMENTED |
| `account.php` / `Shared/account.php` | `AccountScreen` (`features/commerce/commerce_screens.dart`) | CODE_IMPLEMENTED |
| `track.php` | `TrackOrderScreen` (`features/commerce/commerce_screens.dart`) | CODE_IMPLEMENTED |
| `reseller.php` | `B2bPortalScreen(rolePath: 'reseller')` (`Overview`, `Orders`, `Wallet`, `Addresses`, `CRM`) | CODE_IMPLEMENTED |
| `retailer.php` | `B2bPortalScreen(rolePath: 'retailer')` (`Overview`, `Orders`, `Wallet`, `Addresses`) | CODE_IMPLEMENTED |
| `wholesale.php` | `B2bPortalScreen(rolePath: 'wholesale')` (`Overview`, `Orders`, `Wallet`, `Addresses`, `RFQs`) + `DtWholesalerMcqMatrix` | CODE_IMPLEMENTED |
| `about-us.php`, `contact.php`, `privacy.php`, `shipping.php`, `terms.php` | `PolicyInfoScreen` (`features/portals/portal_screens.dart`) | CODE_IMPLEMENTED |
| `Shared/quickview.php` | `showDtQuickView` (`shared/overlays/dt_overlays.dart`) | CODE_IMPLEMENTED |
| `Shared/reels.php` | `showDtReelsOverlay` (`video_player`, single active player) | CODE_IMPLEMENTED |
| `Shared/smartshare.php` | `showDtSmartShareModal` (`shared/overlays/dt_extra_overlays.dart`) | CODE_IMPLEMENTED |
| `Shared/compare.php` | `DtCompareDock` + `showDtCompareModal` (`shared/overlays/dt_extra_overlays.dart`) | CODE_IMPLEMENTED |
| `product.php#pdpSizeChartModal` | `showDtSizeChartModal` | CODE_IMPLEMENTED |
| `product.php#pdpWriteReviewModal` | `showDtWriteReviewModal` | CODE_IMPLEMENTED |
| `product.php#pdpLightboxOverlay` | `showDtLightboxViewer` | CODE_IMPLEMENTED |
| `includes/ai_help_widget.php#dtAiHelpDrawer` | `showDtAiHelpDrawer` | CODE_IMPLEMENTED |
| `admin/whatsapp/{index,inbox,leads,templates,broadcast}.php` | `StaffCrmInboxScreen` (`main_staff.dart` flavor, read-only audience preview) | CODE_IMPLEMENTED |
| All 23 `admin/` module directories (226 pages) | `StaffAdminModulesScreen` (`/staff/admin` auth-gated shell) | SHELL_MAPPED (individual CRUD forms pending) |
| Android UPI bridge | `DtNativeBridgePlugin.kt` | CODE_IMPLEMENTED |
| iOS UPI bridge | `DtNativeBridgePlugin.swift` | CODE_IMPLEMENTED |
