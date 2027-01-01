import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/dt_models.dart';
import '../network/dt_api_client.dart';
import '../../data/cache/dt_public_cache.dart';
import '../../data/repositories/dt_repositories.dart';

final dtApiClientProvider = Provider<DtApiClient>((ref) => DtApiClient());

final dtCatalogRepoProvider = Provider<DtCatalogRepository>(
  (ref) => DtCatalogRepository(ref.watch(dtApiClientProvider)),
);

final dtAuthRepoProvider = Provider<DtAuthRepository>(
  (ref) => DtAuthRepository(ref.watch(dtApiClientProvider)),
);

final dtCommerceRepoProvider = Provider<DtCommerceRepository>(
  (ref) => DtCommerceRepository(ref.watch(dtApiClientProvider)),
);

final dtPortalRepoProvider = Provider<DtPortalRepository>(
  (ref) => DtPortalRepository(ref.watch(dtApiClientProvider)),
);

/// Server-verified session state.
class DtSessionNotifier extends StateNotifier<AsyncValue<DtUserSession>> {
  DtSessionNotifier(this._repo) : super(const AsyncValue.data(DtUserSession.guest)) {
    refresh();
  }

  final DtAuthRepository _repo;

  Future<void> refresh() async {
    try {
      final session = await _repo.fetchSession();
      state = AsyncValue.data(session);
    } catch (_) {
      state = const AsyncValue.data(DtUserSession.guest);
    }
  }

  Future<void> logout() async {
    await _repo.logout();
    state = const AsyncValue.data(DtUserSession.guest);
  }
}

final dtSessionProvider = StateNotifierProvider<DtSessionNotifier, AsyncValue<DtUserSession>>(
  (ref) => DtSessionNotifier(ref.watch(dtAuthRepoProvider)),
);

final dtCurrentRoleProvider = Provider<DtUserRole>(
  (ref) => ref.watch(dtSessionProvider).valueOrNull?.role ?? DtUserRole.guest,
);

/// Live public content with strict public-only offline cache fallback.
final dtContentProvider = FutureProvider<DtContentPayload>((ref) async {
  final repo = ref.watch(dtCatalogRepoProvider);
  try {
    return await repo.fetchContent();
  } catch (_) {
    final cached = await DtPublicCache.loadPublicContent();
    if (cached != null) return cached;
    rethrow;
  }
});

/// Live catalog filtered strictly by verified server role.
final dtCatalogProductsProvider = FutureProvider.family<List<DtProduct>, String>((ref, key) async {
  final repo = ref.watch(dtCatalogRepoProvider);
  final role = ref.watch(dtCurrentRoleProvider);
  try {
    return await repo.fetchProducts(
      category: key == 'ALL' ? null : key,
      role: role,
    );
  } catch (_) {
    if (role == DtUserRole.guest) {
      final cached = await DtPublicCache.loadPublicProducts();
      if (cached.isNotEmpty) return cached;
    }
    rethrow;
  }
});

/// Exact overlay stack coordinator mirroring DT Brand's CSS body classes
/// (`modal-open`, `cart-open`, `wishlist-open`, `reels-open`, `mf-open`, `sort-open`, `menu-open`).
/// Automatically hides floating mobile bottom bars and PDP sticky bar when ANY overlay is open.
class DtOverlayController extends StateNotifier<List<String>> {
  DtOverlayController() : super(const []);

  bool get hasOpenOverlay => state.isNotEmpty;

  void push(String overlayId) {
    if (!state.contains(overlayId)) {
      state = [...state, overlayId];
    }
  }

  void pop([String? overlayId]) {
    if (state.isEmpty) return;
    if (overlayId != null) {
      state = state.where((id) => id != overlayId).toList();
    } else {
      state = state.sublist(0, state.length - 1);
    }
  }

  void clear() => state = const [];
}

final dtOverlayProvider = StateNotifierProvider<DtOverlayController, List<String>>(
  (ref) => DtOverlayController(),
);

final dtWishlistCountProvider = StateProvider<int>((ref) => 0);
final dtCartCountProvider = StateProvider<int>((ref) => 0);
final dtWishlistIdsProvider = StateProvider<Set<int>>((ref) => const {});
final dtCompareIdsProvider = StateProvider<List<int>>((ref) => const []);

/// Live approved storefront reviews from /api/reviews.php?status=approved.
final dtApprovedReviewsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final repo = ref.watch(dtCatalogRepoProvider);
  try {
    return await repo.fetchApprovedReviews(limit: 20);
  } catch (_) {
    return const [];
  }
});
