import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/config/app_config.dart';
import '../features/admin/admin_shell_screens.dart';
import '../features/commerce/commerce_screens.dart';
import '../features/home/home_screen.dart';
import '../features/portals/portal_screens.dart';
import '../features/product/product_detail_screen.dart';
import '../features/shop/shop_screen.dart';

/// Complete declarative route map mirroring every public, B2B, and gated staff route.
GoRouter createDtRouter({bool staffFlavor = AppConfig.isStaffFlavor}) {
  return GoRouter(
    initialLocation: staffFlavor ? '/staff/crm' : '/',
    routes: [
      GoRoute(path: '/', builder: (_, __) => const HomeScreen()),
      GoRoute(
        path: '/shop',
        builder: (_, state) => ShopScreen(
          initialCategory: state.uri.queryParameters['category'] ?? 'All',
          initialQuery: state.uri.queryParameters['q'] ?? '',
          initialSort: state.uri.queryParameters['sort'] ?? '',
          saleOnly: state.uri.queryParameters['sale'] == '1',
        ),
      ),
      GoRoute(
        path: '/product/:id',
        builder: (_, state) => ProductDetailScreen(
          productId: int.tryParse(state.pathParameters['id'] ?? '') ?? 0,
        ),
      ),
      GoRoute(path: '/cart', builder: (_, __) => const CartScreen()),
      GoRoute(path: '/wishlist', builder: (_, __) => const WishlistScreen()),
      GoRoute(path: '/checkout', builder: (_, __) => const CheckoutScreen()),
      GoRoute(path: '/account', builder: (_, __) => const AccountScreen()),
      GoRoute(path: '/track', builder: (_, __) => const TrackOrderScreen()),
      GoRoute(
        path: '/reseller',
        builder: (_, __) => const B2bPortalScreen(
          rolePath: 'reseller',
          title: 'Reseller B2B Dashboard',
        ),
      ),
      GoRoute(
        path: '/retailer',
        builder: (_, __) => const B2bPortalScreen(
          rolePath: 'retailer',
          title: 'Retailer B2B Dashboard',
        ),
      ),
      GoRoute(
        path: '/wholesale',
        builder: (_, __) => const B2bPortalScreen(
          rolePath: 'wholesale',
          title: 'Wholesaler B2B Dashboard',
        ),
      ),
      GoRoute(
        path: '/about-us',
        builder: (_, __) => const PolicyInfoScreen(
          title: "About DT Brand's & Jai Hanuman Tex",
          summary: 'Direct Surat handloom atelier crafting pure silk sarees, lehengas, kurtis, '
              'and B2B wholesale collections.',
        ),
      ),
      GoRoute(
        path: '/contact',
        builder: (_, __) => const PolicyInfoScreen(
          title: 'Contact Atelier & Concierge',
          summary: 'Ring Road, Surat Textile Market, Surat, Gujarat 395002.\nWhatsApp: +91 70463 63528',
        ),
      ),
      GoRoute(
        path: '/privacy',
        builder: (_, __) => const PolicyInfoScreen(
          title: 'Privacy Policy',
          summary: 'Session credentials and order records remain server-authoritative. Public offline '
              'caches store only sanitized non-personal catalog data.',
        ),
      ),
      GoRoute(
        path: '/shipping',
        builder: (_, __) => const PolicyInfoScreen(
          title: 'Shipping & Logistics Policy',
          summary: 'Pan-India insured dispatch from Surat. Live PIN code serviceability is verified '
              'directly via /api/shipping.php.',
        ),
      ),
      GoRoute(
        path: '/terms',
        builder: (_, __) => const PolicyInfoScreen(
          title: 'Terms of Wholesale & Supply',
          summary: 'Full Set wholesale lots are restricted to verified Retailer and Wholesale partners. '
              'Direct UPI payments require server-verified bank settlement before confirmation.',
        ),
      ),
      GoRoute(
        path: '/staff/crm',
        builder: (_, __) => const StaffCrmInboxScreen(),
      ),
      GoRoute(
        path: '/staff/admin',
        builder: (_, __) => const StaffAdminModulesScreen(),
      ),
    ],
  );
}
