enum StockStatus { inStock, lowStock, outOfStock }

class ProductVariant {
  const ProductVariant({
    required this.id,
    required this.sku,
    required this.color,
    required this.size,
    required this.stockQty,
    this.price,
    this.mrp,
    this.imageUrl,
    this.mcqRatio = 1,
    this.isActive = true,
  });

  final int id;
  final String sku;
  final String color;
  final String size;
  final int stockQty;
  final double? price;
  final double? mrp;
  final String? imageUrl;
  final int mcqRatio;
  final bool isActive;

  factory ProductVariant.fromJson(Map<String, dynamic> json) {
    return ProductVariant(
      id: _toInt(json['id'] ?? json['variant_id']),
      sku: (json['sku'] ?? '').toString(),
      color: (json['color'] ?? json['color_name'] ?? 'Default').toString(),
      size: (json['size'] ?? json['size_name'] ?? 'Free Size').toString(),
      stockQty: _toInt(json['stock_qty'] ?? json['stock'] ?? json['quantity']),
      price: _optDouble(json['price'] ?? json['effective_price'] ?? json['customer_price'] ?? json['retail_price'] ?? json['wholesale_price'] ?? json['reseller_price']),
      mrp: _optDouble(json['mrp']),
      imageUrl: _optStr(json['image_url'] ?? json['image']),
      mcqRatio: _toInt(json['mcq_ratio']) > 0 ? _toInt(json['mcq_ratio']) : 1,
      isActive: json['status'] == null ||
          json['status'].toString().toLowerCase() == 'active' ||
          json['is_active'] == 1 ||
          json['is_active'] == true,
    );
  }

  static int _toInt(dynamic v) =>
      v is int ? v : (v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0);
  static double? _optDouble(dynamic v) =>
      v == null ? null : (v is num ? v.toDouble() : double.tryParse(v.toString()));
  static String? _optStr(dynamic v) {
    final s = v?.toString().trim() ?? '';
    return s.isEmpty ? null : s;
  }
}

class Product {
  const Product({
    required this.id,
    required this.sku,
    required this.slug,
    required this.title,
    required this.category,
    required this.brand,
    required this.fabric,
    required this.description,
    required this.displayPrice,
    required this.mrp,
    required this.stockQty,
    required this.sellingType,
    required this.moqSingle,
    required this.wholesalerMcq,
    required this.moqFullSet,
    required this.rating,
    required this.reviewsCount,
    required this.isFeatured,
    required this.imageUrl,
    required this.gallery,
    required this.colors,
    required this.sizes,
    required this.variants,
    this.videoUrl,
    this.tierPrices = const {},
    this.hasFullSet = false,
    this.fullSetPrice,
    this.gstRate = 5.0,
    this.hsnCode,
    this.dispatchTime,
  });

  final int id;
  final String sku;
  final String slug;
  final String title;
  final String category;
  final String brand;
  final String fabric;
  final String description;
  final double displayPrice;
  final double mrp;
  final int stockQty;
  final String sellingType;
  final int moqSingle;
  final int wholesalerMcq;
  final int moqFullSet;
  final double rating;
  final int reviewsCount;
  final bool isFeatured;
  final String imageUrl;
  final List<String> gallery;
  final List<String> colors;
  final List<String> sizes;
  final List<ProductVariant> variants;
  final String? videoUrl;
  final Map<String, dynamic> tierPrices;
  final bool hasFullSet;
  final double? fullSetPrice;
  final double gstRate;
  final String? hsnCode;
  final String? dispatchTime;

  bool get isFullSetOnly => sellingType.toLowerCase() == 'full_set';

  StockStatus get stockStatus {
    if (stockQty <= 0) return StockStatus.outOfStock;
    if (stockQty <= 5) return StockStatus.lowStock;
    return StockStatus.inStock;
  }

  factory Product.fromJson(Map<String, dynamic> json) {
    final priceVal = _toDouble(
      json['effective_price'] ??
          json['display_price'] ??
          json['sale_price'] ??
          json['customer_sale_price'] ??
          json['customer_price'] ??
          json['retail_price'] ??
          json['reseller_price'] ??
          json['wholesale_price'] ??
          json['price'] ??
          0,
    );
    final mrpVal = _toDouble(json['mrp'] ?? json['compare_at_price'] ?? priceVal);
    final mainImg = (json['image_url'] ??
            json['primary_image'] ??
            json['thumbnail'] ??
            json['image'] ??
            '')
        .toString();

    final galleryRaw = json['gallery'] ?? json['images'] ?? json['media'];
    final galleryList = <String>[];
    if (mainImg.isNotEmpty) galleryList.add(mainImg);
    if (galleryRaw is List) {
      for (final item in galleryRaw) {
        final u = item is Map
            ? (item['url'] ?? item['image_url'] ?? item['file_url'] ?? '').toString()
            : item.toString();
        if (u.isNotEmpty && !galleryList.contains(u)) {
          galleryList.add(u);
        }
      }
    }

    final variantsRaw = json['variants'];
    final variantList = variantsRaw is List
        ? variantsRaw
            .whereType<Map>()
            .map((m) => ProductVariant.fromJson(Map<String, dynamic>.from(
                m.map((k, v) => MapEntry(k.toString(), v)))))
            .toList()
        : const <ProductVariant>[];

    final colors = _extractStrings(json['colors'])
        .ifEmpty(() => variantList.map((v) => v.color).toSet().toList());
    final sizes = _extractStrings(json['sizes'])
        .ifEmpty(() => variantList.map((v) => v.size).toSet().toList());

    final tierMap = json['tier_prices'] is Map
        ? Map<String, dynamic>.from((json['tier_prices'] as Map)
            .map((k, v) => MapEntry(k.toString(), v)))
        : const <String, dynamic>{};

    return Product(
      id: _toInt(json['id']),
      sku: (json['sku'] ?? 'DT-${json['id']}').toString(),
      slug: (json['slug'] ?? '').toString(),
      title: (json['title'] ?? json['name'] ?? 'Ethnic Design').toString(),
      category: (json['category'] ?? json['category_name'] ?? 'Collection').toString(),
      brand: (json['brand'] ?? json['brand_name'] ?? "DT Brand's").toString(),
      fabric: (json['fabric'] ?? '').toString(),
      description: (json['description'] ?? json['short_description'] ?? '').toString(),
      displayPrice: priceVal > 0 ? priceVal : mrpVal,
      mrp: mrpVal > priceVal ? mrpVal : priceVal,
      stockQty: _toInt(json['stock_qty'] ?? json['stock'] ?? json['available_stock']),
      sellingType: (json['selling_type'] ?? 'single_piece').toString(),
      moqSingle: _toInt(json['moq_single']) > 0 ? _toInt(json['moq_single']) : 1,
      wholesalerMcq: _toInt(json['wholesaler_mcq']) > 0
          ? _toInt(json['wholesaler_mcq'])
          : (_toInt(json['mcq']) > 0 ? _toInt(json['mcq']) : 1),
      moqFullSet: _toInt(json['moq_full_set']) > 0 ? _toInt(json['moq_full_set']) : 1,
      rating: _toDouble(json['rating'] ?? json['avg_rating']),
      reviewsCount: _toInt(json['reviews_count'] ?? json['review_count']),
      isFeatured: json['is_featured'] == 1 || json['is_featured'] == true,
      imageUrl: mainImg,
      gallery: galleryList,
      colors: colors,
      sizes: sizes,
      variants: variantList,
      videoUrl: _optStr(json['video_url']),
      tierPrices: tierMap,
      hasFullSet: json['selling_type']?.toString() == 'full_set' ||
          json['full_set_price'] != null ||
          json['full_set_wholesale_price'] != null ||
          json['full_set_retailer_price'] != null,
      fullSetPrice: _optDouble(
        json['full_set_price'] ??
            json['full_set_wholesale_price'] ??
            json['full_set_retailer_price'],
      ),
      gstRate: _toDouble(json['gst_rate']) > 0 ? _toDouble(json['gst_rate']) : 5.0,
      hsnCode: _optStr(json['hsn_code']),
      dispatchTime: _optStr(json['dispatch_time']),
    );
  }

  static int _toInt(dynamic v) =>
      v is int ? v : (v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0);
  static double _toDouble(dynamic v) =>
      v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0.0;
  static double? _optDouble(dynamic v) =>
      v == null ? null : (v is num ? v.toDouble() : double.tryParse(v.toString()));
  static String? _optStr(dynamic v) {
    final s = v?.toString().trim() ?? '';
    return s.isEmpty ? null : s;
  }

  static List<String> _extractStrings(dynamic raw) {
    if (raw is List) {
      return raw
          .map((e) => e is Map ? (e['name'] ?? e['label'] ?? e['value'] ?? '').toString() : e.toString())
          .map((s) => s.trim())
          .where((s) => s.isNotEmpty)
          .toList();
    }
    if (raw is String && raw.trim().isNotEmpty) {
      return raw
          .split(',')
          .map((e) => e.trim())
          .where((e) => e.isNotEmpty)
          .toList();
    }
    return const [];
  }
}

extension _ListFallback<T> on List<T> {
  List<T> ifEmpty(List<T> Function() fallback) => isEmpty ? fallback() : this;
}

class CategoryItem {
  const CategoryItem({
    required this.name,
    required this.slug,
    this.imageUrl,
    this.count = 0,
  });

  final String name;
  final String slug;
  final String? imageUrl;
  final int count;

  factory CategoryItem.fromJson(Map<String, dynamic> json) {
    return CategoryItem(
      name: (json['name'] ?? json['title'] ?? '').toString(),
      slug: (json['slug'] ?? json['name'] ?? '').toString(),
      imageUrl: json['image_url']?.toString() ?? json['image']?.toString(),
      count: int.tryParse((json['product_count'] ?? json['count'] ?? '0').toString()) ?? 0,
    );
  }
}
