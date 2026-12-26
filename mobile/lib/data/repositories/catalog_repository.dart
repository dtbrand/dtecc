import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/product.dart';

class ProductQuery {
  const ProductQuery({
    this.search,
    this.category,
    this.brand,
    this.fabric,
    this.color,
    this.size,
    this.sellingType,
    this.minPrice,
    this.maxPrice,
    this.sort,
    this.limit = 40,
    this.page = 1,
  });

  final String? search;
  final String? category;
  final String? brand;
  final String? fabric;
  final String? color;
  final String? size;
  final String? sellingType;
  final double? minPrice;
  final double? maxPrice;
  final String? sort;
  final int limit;
  final int page;

  Map<String, dynamic> toQueryMap() => {
        if (search != null && search!.trim().isNotEmpty) 'q': search!.trim(),
        if (category != null && category!.isNotEmpty && category != 'All')
          'category': category,
        if (brand != null && brand!.isNotEmpty) 'brand': brand,
        if (fabric != null && fabric!.isNotEmpty) 'fabric': fabric,
        if (color != null && color!.isNotEmpty) 'color': color,
        if (size != null && size!.isNotEmpty) 'size': size,
        if (sellingType != null && sellingType!.isNotEmpty)
          'selling_type': sellingType,
        if (minPrice != null && minPrice! > 0) 'min_price': minPrice!.round(),
        if (maxPrice != null && maxPrice! > 0) 'max_price': maxPrice!.round(),
        if (sort != null && sort!.isNotEmpty) 'sort': sort,
        'limit': limit,
        'page': page,
      };
}

class SearchResultBundle {
  const SearchResultBundle({
    required this.products,
    required this.categories,
    required this.suggestions,
    required this.total,
  });

  final List<Product> products;
  final List<CategoryItem> categories;
  final List<String> suggestions;
  final int total;
}

class CatalogRepository {
  CatalogRepository({required this.client});

  final ApiClient client;
  static const String _kCatalogCache = 'dt_cached_products_v1';

  Future<List<Product>> listProducts(ProductQuery query, {CancelToken? cancelToken}) async {
    final res = await client.get(
      ApiEndpoints.products,
      query: query.toQueryMap(),
      cancelToken: cancelToken,
    );
    final list = _extractProductsList(res.raw);
    if (query.category == null && query.search == null && query.page == 1 && list.isNotEmpty) {
      _saveCache(list);
    }
    return list.map(Product.fromJson).toList();
  }

  Future<List<Product>> loadCachedProducts() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_kCatalogCache);
      if (raw == null || raw.isEmpty) return const [];
      final decoded = jsonDecode(raw);
      if (decoded is List) {
        return decoded
            .whereType<Map>()
            .map((e) => Product.fromJson(Map<String, dynamic>.from(
                e.map((k, v) => MapEntry(k.toString(), v)))))
            .toList();
      }
    } catch (_) {}
    return const [];
  }

  Future<Product> getProductDetail({int? id, String? sku, String? slug}) async {
    final res = await client.get(
      ApiEndpoints.products,
      query: {
        if (id != null && id > 0) 'id': id,
        if (sku != null && sku.isNotEmpty) 'sku': sku,
        if (slug != null && slug.isNotEmpty) 'slug': slug,
      },
    );
    final map = res.mapAt('product');
    if (map.isNotEmpty) return Product.fromJson(map);
    final data = res.mapAt('data');
    if (data.isNotEmpty) return Product.fromJson(data);
    final list = _extractProductsList(res.raw);
    if (list.isNotEmpty) return Product.fromJson(list.first);
    return Product.fromJson(res.raw);
  }

  Future<SearchResultBundle> search(
    String query, {
    String? category,
    CancelToken? cancelToken,
  }) async {
    final res = await client.get(
      ApiEndpoints.search,
      query: {
        'q': query.trim(),
        if (category != null && category.isNotEmpty && category != 'All')
          'category': category,
      },
      cancelToken: cancelToken,
    );
    final prodMaps = _extractProductsList(res.raw);
    final catMaps = res.listAt('categories');
    final suggRaw = res.raw['suggestions'] ?? res.raw['trending'];
    final suggs = suggRaw is List ? suggRaw.map((e) => e.toString()).toList() : const <String>[];
    return SearchResultBundle(
      products: prodMaps.map(Product.fromJson).toList(),
      categories: catMaps.map(CategoryItem.fromJson).toList(),
      suggestions: suggs,
      total: int.tryParse((res.raw['total'] ?? '${prodMaps.length}').toString()) ?? prodMaps.length,
    );
  }

  /// Calls the visual image search endpoint (uploads image bytes as multipart).
  /// Never simulates matching when backend returns 404/501.
  Future<List<Product>> searchByImage({
    required String filePath,
    required String fileName,
  }) async {
    final form = FormData.fromMap({
      'image': await MultipartFile.fromFile(filePath, filename: fileName),
    });
    final res = await client.post(
      ApiEndpoints.imageSearch,
      body: form,
      options: Options(contentType: 'multipart/form-data'),
    );
    return _extractProductsList(res.raw).map(Product.fromJson).toList();
  }

  Future<List<CategoryItem>> getCategories() async {
    final res = await client.get(ApiEndpoints.categories, throwOnError: false);
    if (!res.success) return const [];
    final list = res.listAt('categories').isNotEmpty
        ? res.listAt('categories')
        : res.listAt('data');
    return list.map(CategoryItem.fromJson).toList();
  }

  Future<List<ReviewItem>> getReviews(int productId) async {
    final res = await client.get(
      ApiEndpoints.reviews,
      query: {'product_id': productId, 'status': 'approved'},
      throwOnError: false,
    );
    if (!res.success) return const [];
    final list = res.listAt('reviews').isNotEmpty
        ? res.listAt('reviews')
        : res.listAt('data');
    return list.map(ReviewItem.fromJson).toList();
  }

  Future<String> submitReview({
    required int productId,
    required String customerName,
    required int rating,
    required String title,
    required String comment,
  }) async {
    final res = await client.post(
      ApiEndpoints.reviews,
      body: {
        'product_id': productId,
        'customer_name': customerName.trim(),
        'rating': rating.clamp(1, 5),
        'review_title': title.trim(),
        'review_text': comment.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Review submitted for moderation.';
  }

  Future<String> subscribeStockAlert({
    required int productId,
    required String contact,
    int? variantId,
  }) async {
    final res = await client.post(
      ApiEndpoints.stockAlerts,
      query: {'action': 'subscribe'},
      body: {
        'action': 'subscribe',
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
        'contact': contact.trim(),
        'phone': contact.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'You will be notified when back in stock.';
  }

  List<Map<String, dynamic>> _extractProductsList(Map<String, dynamic> raw) {
    for (final key in ['products', 'results', 'data', 'items']) {
      final v = raw[key];
      if (v is List) {
        return v
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(
                e.map((k, val) => MapEntry(k.toString(), val))))
            .toList();
      }
      if (v is Map && v['products'] is List) {
        return (v['products'] as List)
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(
                e.map((k, val) => MapEntry(k.toString(), val))))
            .toList();
      }
    }
    return const [];
  }

  Future<void> _saveCache(List<Map<String, dynamic>> list) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kCatalogCache, jsonEncode(list.take(40).toList()));
    } catch (_) {}
  }
}
