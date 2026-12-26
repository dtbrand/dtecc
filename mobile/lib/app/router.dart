import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../design_system/components/dt_chrome.dart';
import '../domain/models/order.dart';
import '../domain/models/product.dart';
import '../features/account/account_screen.dart';
import '../features/admin/admin_mobile_controls_screen.dart';
import '../features/auth/auth_screen.dart';
import '../features/b2b/b2b_portal_screen.dart';
import '../features/cart/cart_screen.dart';
import '../features/checkout/checkout_screen.dart';
import '../features/compare/compare_screen.dart';
import '../features/home/home_screen.dart';
import '../features/notifications/notifications_screen.dart';
import '../features/orders/order_detail_screen.dart';
import '../features/orders/orders_screen.dart';
import '../features/product/product_detail_screen.dart';
import '../features/search/search_screen.dart';
import '../features/shop/shop_screen.dart';
import '../features/support/ai_help_screen.dart';
import '../features/support/policy_screen.dart';
import '../features/track/track_screen.dart';
import '../features/wishlist/wishlist_screen.dart';

final _rootNavKey = GlobalKey<NavigatorState>(debugLabel: 'root');

GoRouter createAppRouter() {
  return GoRouter(
    navigatorKey: _rootNavKey,
    initialLocation: '/',
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return DtAppShell(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/',
                builder: (_, __) => const HomeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/shop',
                builder: (_, state) => ShopScreen(
                  initialCategory: state.uri.queryParameters['category'],
                  initialQuery: state.uri.queryParameters['q'],
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/b2b',
                builder: (_, __) => const B2bHubScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/cart',
                builder: (_, __) => const CartScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/account',
                builder: (_, __) => const AccountScreen(),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/search',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const SearchScreen(),
      ),
      GoRoute(
        path: '/product/:id',
        parentNavigatorKey: _rootNavKey,
        builder: (_, state) {
          final id = int.tryParse(state.pathParameters['id'] ?? '0') ?? 0;
          final extra = state.extra is Product ? state.extra as Product : null;
          return ProductDetailScreen(productId: id, initialProduct: extra);
        },
      ),
      GoRoute(
        path: '/compare',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const CompareScreen(),
      ),
      GoRoute(
        path: '/wishlist',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const WishlistScreen(),
      ),
      GoRoute(
        path: '/checkout',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const CheckoutScreen(),
      ),
      GoRoute(
        path: '/orders',
        parentNavigatorKey: _rootNavKey,
        builder: (_, _) => const OrdersScreen(),
      ),
      GoRoute(
        path: '/orders/:orderNumber',
        parentNavigatorKey: _rootNavKey,
        builder: (_, state) => OrderDetailScreen(
          orderNumber: state.pathParameters['orderNumber'] ?? '',
          initialOrder: state.extra is OrderRecord ? state.extra as OrderRecord : null,
        ),
      ),
      GoRoute(
        path: '/track',
        parentNavigatorKey: _rootNavKey,
        builder: (_, state) => TrackScreen(
          initialOrderNumber: state.uri.queryParameters['order'],
        ),
      ),
      GoRoute(
        path: '/auth',
        parentNavigatorKey: _rootNavKey,
        builder: (_, state) => AuthScreen(
          initialTab: state.uri.queryParameters['tab'] ?? 'login',
          initialRole: state.uri.queryParameters['role'] ?? 'customer',
        ),
      ),
      GoRoute(
        path: '/wholesale',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const B2bPortalScreen(channel: 'wholesale'),
      ),
      GoRoute(
        path: '/reseller',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const B2bPortalScreen(channel: 'reseller'),
      ),
      GoRoute(
        path: '/retailer',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const B2bPortalScreen(channel: 'retailer'),
      ),
      GoRoute(
        path: '/ai-help',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const AiHelpScreen(),
      ),
      GoRoute(
        path: '/notifications',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const NotificationsScreen(),
      ),
      GoRoute(
        path: '/admin-mobile',
        parentNavigatorKey: _rootNavKey,
        builder: (_, __) => const AdminMobileControlsScreen(),
      ),
      GoRoute(
        path: '/policy/:slug',
        parentNavigatorKey: _rootNavKey,
        builder: (_, state) => PolicyScreen(
          slug: state.pathParameters['slug'] ?? 'terms',
        ),
      ),
    ],
  );
}
