import 'dart:ui';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import '../core/security/role_policy.dart';
import '../core/security/session_storage.dart';
import '../core/services/native_services.dart';
import '../data/repositories/admin_mobile_repository.dart';
import '../data/repositories/auth_repository.dart';
import '../data/repositories/b2b_repository.dart';
import '../data/repositories/cart_repository.dart';
import '../data/repositories/catalog_repository.dart';
import '../data/repositories/content_repository.dart';
import '../data/repositories/order_repository.dart';
import '../data/repositories/support_repository.dart';
import '../domain/models/b2b.dart';
import '../domain/models/cart.dart';
import '../domain/models/content.dart';
import '../domain/models/product.dart';
import '../domain/models/user.dart';

// Core providers
final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());
final sessionStorageProvider = Provider<SessionStorage>((ref) => SessionStorage());

final apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    config: ref.watch(appConfigProvider),
    sessionStorage: ref.watch(sessionStorageProvider),
  );
});

// Repositories
final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    client: ref.watch(apiClientProvider),
    storage: ref.watch(sessionStorageProvider),
  );
});

final catalogRepositoryProvider = Provider<CatalogRepository>((ref) {
  return CatalogRepository(client: ref.watch(apiClientProvider));
});

final cartRepositoryProvider = Provider<CartRepository>((ref) {
  return CartRepository(client: ref.watch(apiClientProvider));
});

final orderRepositoryProvider = Provider<OrderRepository>((ref) {
  return OrderRepository(client: ref.watch(apiClientProvider));
});

final contentRepositoryProvider = Provider<ContentRepository>((ref) {
  return ContentRepository(
    client: ref.watch(apiClientProvider),
    catalog: ref.watch(catalogRepositoryProvider),
  );
});

final b2bRepositoryProvider = Provider<B2bRepository>((ref) {
  return B2bRepository(client: ref.watch(apiClientProvider));
});

final supportRepositoryProvider = Provider<SupportRepository>((ref) {
  return SupportRepository(client: ref.watch(apiClientProvider));
});

final adminMobileRepositoryProvider = Provider<AdminMobileRepository>((ref) {
  return AdminMobileRepository(client: ref.watch(apiClientProvider));
});

// Connectivity
final onlineStatusProvider = StreamProvider<bool>((ref) async* {
  yield await NativeServices.isOnline();
  yield* NativeServices.onlineStream;
});

// Locale preference (en | hi | gu)
class LocaleController extends Notifier<Locale> {
  static const _kLocale = 'dt_locale_code';

  @override
  Locale build() {
    _restore();
    return const Locale('en');
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    final code = prefs.getString(_kLocale);
    if (code != null && ['en', 'hi', 'gu'].contains(code)) {
      state = Locale(code);
    }
  }

  Future<void> setLocale(String code) async {
    if (!['en', 'hi', 'gu'].contains(code)) return;
    state = Locale(code);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kLocale, code);
  }
}

final localeProvider = NotifierProvider<LocaleController, Locale>(LocaleController.new);

// Dark mode toggle
class ThemeModeController extends Notifier<bool> {
  static const _kDark = 'dt_dark_mode';

  @override
  bool build() {
    _restore();
    return false;
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    state = prefs.getBool(_kDark) ?? false;
  }

  Future<void> toggle() async {
    state = !state;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kDark, state);
  }
}

final darkModeProvider = NotifierProvider<ThemeModeController, bool>(ThemeModeController.new);

// Auth session
class AuthController extends AsyncNotifier<AppUser?> {
  @override
  Future<AppUser?> build() async {
    final client = ref.watch(apiClientProvider);
    await client.initPersistentCookies();
    return ref.read(authRepositoryProvider).fetchSession();
  }

  Future<void> refreshSession() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(() => ref.read(authRepositoryProvider).fetchSession());
  }

  Future<AuthResult> login(String identity, String password, {bool asAdmin = false}) async {
    final res = await ref.read(authRepositoryProvider).login(
          identity: identity,
          password: password,
          asAdmin: asAdmin,
        );
    if (res.success && res.user != null) {
      state = AsyncData(res.user);
      // Clear previous role-scoped cache and reload cart/wishlist
      ref.invalidate(homeContentProvider);
      ref.read(cartProvider.notifier).refresh();
      ref.read(wishlistProvider.notifier).refresh();
    }
    return res;
  }

  Future<void> logout() async {
    final isAdmin = state.value?.isAdmin ?? false;
    await ref.read(authRepositoryProvider).logout(isAdmin: isAdmin);
    state = const AsyncData(null);
    ref.invalidate(homeContentProvider);
    ref.read(cartProvider.notifier).resetLocal();
    ref.read(wishlistProvider.notifier).resetLocal();
    ref.read(compareProvider.notifier).clear();
  }

  void setUser(AppUser user) {
    state = AsyncData(user);
  }
}

final authProvider = AsyncNotifierProvider<AuthController, AppUser?>(AuthController.new);

final userRoleProvider = Provider<UserRole>((ref) {
  final user = ref.watch(authProvider).value;
  if (user == null) return UserRole.guest;
  if (!RolePolicy.isApprovedForChannel(user.role, user.status)) {
    return UserRole.customer;
  }
  return user.role;
});

// Remote mobile config (theme, flags, maintenance)
final mobileConfigProvider = FutureProvider<MobileAppConfig>((ref) {
  return ref.read(contentRepositoryProvider).fetchMobileConfig();
});

// Home content
final homeContentProvider = FutureProvider<HomeContent>((ref) {
  return ref.read(contentRepositoryProvider).fetchHomeContent();
});

// Cart controller with optimistic update & server rollback
class CartController extends Notifier<CartState> {
  @override
  CartState build() {
    Future.microtask(refresh);
    return const CartState();
  }

  Future<void> refresh({String? couponCode}) async {
    state = state.copyWith(isSyncing: true, errorMessage: null);
    try {
      final fetched = await ref
          .read(cartRepositoryProvider)
          .viewCart(couponCode: couponCode ?? state.couponCode);
      state = fetched;
    } catch (e) {
      state = state.copyWith(isSyncing: false, errorMessage: e.toString());
    }
  }

  Future<String?> addItem({
    required Product product,
    required int quantity,
    int? variantId,
    String color = '',
    String size = '',
    String lotType = 'single_piece',
  }) async {
    final role = ref.read(userRoleProvider);
    final policyError = RolePolicy.validateQuantity(
      role: role,
      quantity: quantity,
      moqSingle: product.moqSingle,
      wholesalerMcq: product.wholesalerMcq,
      isFullSet: lotType == 'full_set' || product.isFullSetOnly,
      availableStock: product.stockQty,
    );
    if (policyError != null) return policyError;

    final previous = state;
    final optimistic = List<CartItem>.from(state.items);
    final idx = optimistic.indexWhere(
      (i) => i.productId == product.id && i.variantId == variantId && i.color == color && i.size == size,
    );
    if (idx >= 0) {
      optimistic[idx] = optimistic[idx].copyWith(quantity: optimistic[idx].quantity + quantity);
    } else {
      optimistic.add(
        CartItem(
          productId: product.id,
          variantId: variantId,
          sku: product.sku,
          title: product.title,
          unitPrice: product.displayPrice,
          quantity: quantity,
          imageUrl: product.imageUrl,
          color: color,
          size: size,
          lotType: lotType,
          stockQty: product.stockQty,
        ),
      );
    }
    state = _recomputeLocal(optimistic);

    try {
      final synced = await ref.read(cartRepositoryProvider).addItem(
            productId: product.id,
            variantId: variantId,
            quantity: quantity,
            color: color,
            size: size,
            lotType: lotType,
          );
      if (synced.items.isNotEmpty) {
        state = synced;
      }
      return null;
    } catch (e) {
      state = previous;
      return e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
    }
  }

  Future<String?> updateQty(CartItem item, int newQty) async {
    if (newQty <= 0) return remove(item);
    final previous = state;
    final updated = state.items
        .map((e) => (e.productId == item.productId && e.variantId == item.variantId)
            ? e.copyWith(quantity: newQty)
            : e)
        .toList();
    state = _recomputeLocal(updated);

    try {
      final synced = await ref.read(cartRepositoryProvider).updateItem(
            productId: item.productId,
            variantId: item.variantId,
            quantity: newQty,
            color: item.color,
            size: item.size,
          );
      if (synced.items.isNotEmpty) state = synced;
      return null;
    } catch (e) {
      state = previous;
      return e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
    }
  }

  Future<String?> remove(CartItem item) async {
    final previous = state;
    final updated = state.items
        .where((e) => !(e.productId == item.productId && e.variantId == item.variantId))
        .toList();
    state = _recomputeLocal(updated);
    try {
      final synced = await ref.read(cartRepositoryProvider).removeItem(
            productId: item.productId,
            variantId: item.variantId,
          );
      state = synced.items.isEmpty && updated.isNotEmpty ? _recomputeLocal(updated) : synced;
      return null;
    } catch (e) {
      state = previous;
      return e.toString();
    }
  }

  Future<String?> applyCoupon(String code) async {
    final trimmed = code.trim().toUpperCase();
    if (trimmed.isEmpty) return 'Enter a coupon code.';
    try {
      final res = await ref.read(cartRepositoryProvider).validateCoupon(
            code: trimmed,
            subtotal: state.subtotal,
          );
      final disc = double.tryParse((res['discount'] ?? res['discount_amount'] ?? '0').toString()) ?? 0;
      final sub = state.subtotal;
      final gst = state.gstAmount;
      final ship = (sub - disc) >= state.freeShippingThreshold ? 0.0 : (sub > 0 ? 99.0 : 0.0);
      state = state.copyWith(
        couponCode: trimmed,
        discount: disc,
        shipping: ship,
        total: (sub - disc + gst + ship).clamp(0, double.infinity),
        couponMessage: res['message']?.toString() ?? 'Coupon $trimmed applied.',
      );
      return null;
    } catch (e) {
      return e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
    }
  }

  void clearCoupon() {
    state = _recomputeLocal(state.items, clearCoupon: true);
  }

  void resetLocal() {
    state = const CartState();
  }

  CartState _recomputeLocal(List<CartItem> items, {bool clearCoupon = false}) {
    final sub = items.fold<double>(0, (s, i) => s + i.lineTotal);
    final disc = clearCoupon ? 0.0 : state.discount;
    final ship = items.isEmpty
        ? 0.0
        : ((sub - disc) >= state.freeShippingThreshold ? 0.0 : 99.0);
    final total = (sub - disc + state.gstAmount + ship).clamp(0.0, double.infinity);
    return state.copyWith(
      items: items,
      subtotal: sub,
      discount: disc,
      shipping: ship,
      total: total,
      clearCoupon: clearCoupon,
      isSyncing: false,
    );
  }
}

final cartProvider = NotifierProvider<CartController, CartState>(CartController.new);

// Wishlist controller
class WishlistController extends Notifier<List<Product>> {
  @override
  List<Product> build() {
    Future.microtask(refresh);
    return const [];
  }

  Future<void> refresh() async {
    try {
      state = await ref.read(cartRepositoryProvider).getWishlist();
    } catch (_) {}
  }

  bool contains(int productId) => state.any((p) => p.id == productId);

  Future<String?> toggle(Product product) async {
    final prev = state;
    final exists = contains(product.id);
    state = exists
        ? state.where((p) => p.id != product.id).toList()
        : [product, ...state];
    try {
      await ref.read(cartRepositoryProvider).toggleWishlist(product.id);
      return null;
    } catch (e) {
      state = prev;
      return e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
    }
  }

  Future<void> clear() async {
    state = const [];
    await ref.read(cartRepositoryProvider).clearWishlist();
  }

  void resetLocal() => state = const [];
}

final wishlistProvider = NotifierProvider<WishlistController, List<Product>>(WishlistController.new);

// Compare dock (up to 3 products, matching web Shared/compare.php)
class CompareController extends Notifier<List<Product>> {
  @override
  List<Product> build() => const [];

  String? toggle(Product product) {
    if (state.any((p) => p.id == product.id)) {
      state = state.where((p) => p.id != product.id).toList();
      return null;
    }
    if (state.length >= 3) {
      return 'You can compare up to 3 designs at a time.';
    }
    state = [...state, product];
    return null;
  }

  void clear() => state = const [];
}

final compareProvider = NotifierProvider<CompareController, List<Product>>(CompareController.new);

// Recently viewed products (persisted in SharedPreferences, mirrors index.php #section-recently-viewed)
class RecentlyViewedController extends Notifier<List<Product>> {
  static const _kKey = 'dt_recently_viewed_ids_v1';

  @override
  List<Product> build() => const [];

  void record(Product product) {
    final next = [product, ...state.where((p) => p.id != product.id)];
    state = next.take(12).toList();
    _saveIds();
  }

  void clear() {
    state = const [];
    SharedPreferences.getInstance().then((prefs) => prefs.remove(_kKey));
  }

  Future<void> _saveIds() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_kKey, state.map((e) => e.id.toString()).toList());
    } catch (_) {}
  }
}

final recentlyViewedProvider =
    NotifierProvider<RecentlyViewedController, List<Product>>(RecentlyViewedController.new);
