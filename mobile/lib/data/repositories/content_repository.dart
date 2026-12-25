import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/content.dart';
import '../../domain/models/product.dart';
import 'catalog_repository.dart';

class ContentRepository {
  ContentRepository({required this.client, required this.catalog});

  final ApiClient client;
  final CatalogRepository catalog;

  static const String _kHomeCacheKey = 'dt_cached_home_v1';

  Future<HomeContent> fetchHomeContent() async {
    try {
      final results = await Future.wait([
        client.get(ApiEndpoints.content, query: {'action': 'homepage'}, throwOnError: false),
        catalog.listProducts(const ProductQuery(limit: 24)),
        catalog.getCategories(),
      ]);

      final contentRes = results[0] as dynamic;
      final products = results[1] as List<Product>;
      final categories = results[2] as List<CategoryItem>;

      final dataMap = (contentRes.raw['data'] is Map)
          ? Map<String, dynamic>.from((contentRes.raw['data'] as Map)
              .map((k, v) => MapEntry(k.toString(), v)))
          : contentRes.raw as Map<String, dynamic>;

      List<Map<String, dynamic>> listOf(String k) {
        final v = dataMap[k];
        if (v is List) {
          return v
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(
                  e.map((key, val) => MapEntry(key.toString(), val))))
              .toList();
        }
        return const [];
      }

      final banners = [...listOf('banners'), ...listOf('sliders')]
          .map(BannerItem.fromJson)
          .where((b) => b.imageUrl.isNotEmpty || b.title.isNotEmpty)
          .toList();
      final announcements = listOf('announcements')
          .map(AnnouncementItem.fromJson)
          .where((a) => a.text.isNotEmpty)
          .toList();
      final collections = listOf('collections')
          .map(CuratedCollection.fromJson)
          .where((c) => c.name.isNotEmpty)
          .toList();

      await _saveHomeCache(dataMap);

      return HomeContent(
        banners: banners,
        announcements: announcements,
        collections: collections,
        categories: categories,
        featuredProducts: products,
      );
    } catch (_) {
      final cachedProducts = await catalog.loadCachedProducts();
      final cachedHome = await _readHomeCache();
      if (cachedProducts.isNotEmpty || cachedHome != null) {
        return HomeContent(
          banners: cachedHome?.banners ?? const [],
          announcements: cachedHome?.announcements ?? const [],
          collections: cachedHome?.collections ?? const [],
          featuredProducts: cachedProducts,
          isFromCache: true,
        );
      }
      rethrow;
    }
  }

  Future<MobileAppConfig> fetchMobileConfig() async {
    try {
      final res = await client.get(ApiEndpoints.mobileConfig, throwOnError: false);
      if (res.success && res.raw.isNotEmpty) {
        return MobileAppConfig.fromJson(res.mapAt('config').isNotEmpty ? res.mapAt('config') : res.raw);
      }
    } catch (_) {}
    try {
      final themeRes = await client.get(
        ApiEndpoints.customizer,
        query: {'action': 'active_theme'},
        throwOnError: false,
      );
      if (themeRes.success) {
        final t = themeRes.mapAt('theme');
        return MobileAppConfig.fromJson(t.isNotEmpty ? t : themeRes.raw);
      }
    } catch (_) {}
    return const MobileAppConfig();
  }

  Future<void> _saveHomeCache(Map<String, dynamic> map) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kHomeCacheKey, jsonEncode(map));
    } catch (_) {}
  }

  Future<HomeContent?> _readHomeCache() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_kHomeCacheKey);
      if (raw == null) return null;
      final data = jsonDecode(raw) as Map<String, dynamic>;
      List<Map<String, dynamic>> listOf(String k) {
        final v = data[k];
        if (v is List) {
          return v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
        return const [];
      }
      return HomeContent(
        banners: listOf('banners').map(BannerItem.fromJson).toList(),
        announcements: listOf('announcements').map(AnnouncementItem.fromJson).toList(),
        collections: listOf('collections').map(CuratedCollection.fromJson).toList(),
        isFromCache: true,
      );
    } catch (_) {
      return null;
    }
  }
}
