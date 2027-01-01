import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../core/models/dt_models.dart';

/// Strict public-only offline cache mirroring sw.js & dt-storefront-live.js (V3):
/// - Stamps `public_v: 2`
/// - Caps public products at 120 items, prioritizing recently viewed IDs
/// - NEVER stores auth sessions, private customer/CRM data, payment data, or restricted B2B prices
/// - Purges cleanly on logout or role switch
class DtPublicCache {
  static const int maxProducts = 120;
  static const int cacheVersion = 2;
  static const String _productsKey = 'dt_public_products_v2';
  static const String _contentKey = 'dt_public_content_v2';
  static const String _recentIdsKey = 'dt_recent_product_ids_v2';

  static Future<void> savePublicProducts(
    List<DtProduct> products, {
    List<int> recentlyViewedIds = const [],
  }) async {
    final prefs = await SharedPreferences.getInstance();
    // Filter out Full Set items so restricted trade catalog never enters public cache
    final publicOnly = products.where((p) => !p.isFullSet).toList();
    final recentSet = recentlyViewedIds.toSet();
    publicOnly.sort((a, b) {
      final aRecent = recentSet.contains(a.id) ? 0 : 1;
      final bRecent = recentSet.contains(b.id) ? 0 : 1;
      if (aRecent != bRecent) return aRecent.compareTo(bRecent);
      return b.id.compareTo(a.id);
    });
    final capped = publicOnly.take(maxProducts).map((p) => p.toPublicCacheJson()).toList();
    final payload = jsonEncode({
      'public_v': cacheVersion,
      'saved_at': DateTime.now().toUtc().toIso8601String(),
      'products': capped,
    });
    await prefs.setString(_productsKey, payload);
  }

  static Future<List<DtProduct>> loadPublicProducts() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_productsKey);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic> || decoded['public_v'] != cacheVersion) {
        return const [];
      }
      final list = decoded['products'];
      if (list is! List) return const [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(DtProduct.fromJson)
          .where((p) => !p.isFullSet)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  static Future<void> savePublicContent(Map<String, dynamic> rawContent) async {
    final prefs = await SharedPreferences.getInstance();
    final payload = jsonEncode({
      'public_v': cacheVersion,
      'saved_at': DateTime.now().toUtc().toIso8601String(),
      'content': rawContent,
    });
    await prefs.setString(_contentKey, payload);
  }

  static Future<DtContentPayload?> loadPublicContent() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_contentKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic> || decoded['public_v'] != cacheVersion) {
        return null;
      }
      final c = decoded['content'];
      if (c is Map<String, dynamic>) return DtContentPayload.fromJson(c);
      return null;
    } catch (_) {
      return null;
    }
  }

  static Future<void> recordViewedProduct(int productId) async {
    if (productId <= 0) return;
    final prefs = await SharedPreferences.getInstance();
    final ids = (prefs.getStringList(_recentIdsKey) ?? const [])
        .map(int.tryParse)
        .whereType<int>()
        .toList();
    ids.remove(productId);
    ids.insert(0, productId);
    await prefs.setStringList(
      _recentIdsKey,
      ids.take(30).map((e) => e.toString()).toList(),
    );
  }

  static Future<List<int>> getRecentlyViewedIds() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_recentIdsKey) ?? const [])
        .map(int.tryParse)
        .whereType<int>()
        .toList();
  }

  /// Mandatory purge on logout, account switch, or permission loss.
  static Future<void> purgePrivateAndSessionState() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_productsKey);
    await prefs.remove(_contentKey);
    await prefs.remove(_recentIdsKey);
  }
}
