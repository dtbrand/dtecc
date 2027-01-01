// Typed DTOs matching the exact Cloudflare Worker & PHP API contracts.
// Verified against cloudflare/lib/utils.js (normalizeProduct) and /api/*.php.

enum DtUserRole {
  guest,
  customer,
  reseller,
  retailer,
  wholesale,
  admin;

  static DtUserRole parse(String? raw) {
    switch ((raw ?? '').trim().toLowerCase()) {
      case 'admin':
      case 'super_admin':
      case 'staff':
        return DtUserRole.admin;
      case 'wholesale':
      case 'wholesaler':
        return DtUserRole.wholesale;
      case 'retailer':
        return DtUserRole.retailer;
      case 'reseller':
        return DtUserRole.reseller;
      case 'customer':
      case 'retail':
        return DtUserRole.customer;
      default:
        return DtUserRole.guest;
    }
  }

  bool get canAccessFullSet =>
      this == DtUserRole.retailer ||
      this == DtUserRole.wholesale ||
      this == DtUserRole.admin;

  bool get isStaff => this == DtUserRole.admin;
  bool get isB2b =>
      this == DtUserRole.reseller ||
      this == DtUserRole.retailer ||
      this == DtUserRole.wholesale;
}

class DtProduct {
  const DtProduct({
    required this.id,
    required this.sku,
    required this.title,
    required this.categoryName,
    required this.subcategory,
    required this.fabric,
    required this.weave,
    required this.zariType,
    required this.blousePiece,
    required this.occasion,
    required this.description,
    required this.sellingType,
    required this.price,
    required this.oldPrice,
    required this.mrp,
    required this.discountPercent,
    required this.saveAmount,
    required this.priceLabel,
    required this.showSale,
    required this.isPurchasable,
    required this.inStock,
    required this.primaryImage,
    required this.gallery,
    required this.videos,
    required this.colors,
    required this.sizes,
    required this.moq,
    this.rating,
    this.reviewsCount = 0,
    this.stockQty,
    this.badge = '',
    this.wholesalerMcq = false,
    this.colorHexMap = const {},
  });

  final int id;
  final String sku;
  final String title;
  final String categoryName;
  final String subcategory;
  final String fabric;
  final String weave;
  final String zariType;
  final String blousePiece;
  final String occasion;
  final String description;
  final String sellingType; // 'single_piece' | 'full_set'
  final double price;
  final double oldPrice;
  final double mrp;
  final int discountPercent;
  final double saveAmount;
  final String priceLabel;
  final bool showSale;
  final bool isPurchasable;
  final bool inStock;
  final String primaryImage;
  final List<String> gallery;
  final List<String> videos;
  final List<String> colors;
  final List<String> sizes;
  final int moq;
  final double? rating;
  final int reviewsCount;
  final int? stockQty; // Nullable: never fabricated when omitted by server
  final String badge;
  final bool wholesalerMcq;
  final Map<String, String> colorHexMap;

  bool get isFullSet => sellingType == 'full_set';

  factory DtProduct.fromJson(Map<String, dynamic> json) {
    List<String> strList(dynamic raw) {
      if (raw is! List) return const [];
      return raw
          .map((e) {
            if (e is String) return e.trim();
            if (e is Map) {
              return (e['url'] ?? e['src'] ?? e['video'] ?? e['name'] ?? '').toString().trim();
            }
            return '';
          })
          .where((s) => s.isNotEmpty)
          .toList();
    }

    double toDouble(dynamic v) {
      if (v is num) return v.toDouble();
      return double.tryParse(v?.toString() ?? '') ?? 0.0;
    }

    int? toNullableInt(dynamic v) {
      if (v == null) return null;
      if (v is num) return v.toInt();
      return int.tryParse(v.toString());
    }

    final rawGallery = strList(json['gallery'] ?? json['images']);
    final primary = (json['primary_image'] ?? json['image'] ?? (rawGallery.isNotEmpty ? rawGallery.first : ''))
        .toString()
        .trim();
    final price = toDouble(json['effective_price'] ?? json['price']);
    final oldPrice = toDouble(json['old_price'] ?? json['base_price']);
    final mrp = toDouble(json['mrp']);
    final showSale = json['show_sale'] == true;
    final save = toDouble(json['save_amount']);
    final disc = (json['discount_percent'] ?? json['discount'] ?? json['discount_pct'] ?? 0);
    final rawRating = json['rating'];

    return DtProduct(
      id: (json['id'] as num?)?.toInt() ?? 0,
      sku: (json['sku'] ?? '').toString(),
      title: (json['title'] ?? json['name'] ?? '').toString(),
      categoryName: (json['category_name'] ?? json['category'] ?? '').toString(),
      subcategory: (json['subcategory'] ?? json['sub_category'] ?? '').toString(),
      fabric: (json['fabric'] ?? '').toString(),
      weave: (json['weave'] ?? '').toString(),
      zariType: (json['zari_type'] ?? '').toString(),
      blousePiece: (json['blouse_piece'] ?? '').toString(),
      occasion: (json['occasion'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      sellingType: (json['selling_type'] ?? 'single_piece').toString().trim() == 'full_set'
          ? 'full_set'
          : 'single_piece',
      price: price,
      oldPrice: oldPrice,
      mrp: mrp,
      discountPercent: disc is num ? disc.round() : (int.tryParse(disc.toString()) ?? 0),
      saveAmount: save > 0 ? save : (showSale && oldPrice > price ? oldPrice - price : 0),
      priceLabel: (json['price_label'] ?? 'Customer Price').toString(),
      showSale: showSale,
      isPurchasable: json['is_purchasable'] != false,
      inStock: json['in_stock'] != false,
      primaryImage: primary,
      gallery: rawGallery.isNotEmpty ? rawGallery : (primary.isNotEmpty ? [primary] : const []),
      videos: strList(json['videos']),
      colors: strList(json['colors']),
      sizes: strList(json['sizes']),
      moq: ((json['moq'] ?? json['moq_single'] ?? 1) as num?)?.toInt() ?? 1,
      rating: rawRating is num && rawRating > 0 ? rawRating.toDouble() : null,
      reviewsCount: (json['reviews_count'] as num?)?.toInt() ?? 0,
      stockQty: toNullableInt(json['stock_qty']),
      badge: (json['badge'] ?? '').toString(),
      wholesalerMcq: json['wholesaler_mcq'] == true,
      colorHexMap: (json['color_hex_map'] is Map)
          ? (json['color_hex_map'] as Map).map(
              (k, v) => MapEntry(k.toString(), v.toString()),
            )
          : const {},
    );
  }

  /// Strict public-only projection (matches V3 dt-storefront-live.js).
  /// Never stores restricted B2B prices or admin stock quantities in public cache.
  Map<String, dynamic> toPublicCacheJson() => {
        'id': id,
        'sku': sku,
        'title': title,
        'category_name': categoryName,
        'subcategory': subcategory,
        'fabric': fabric,
        'selling_type': 'single_piece',
        'price': price,
        'old_price': oldPrice,
        'mrp': mrp,
        'discount_percent': discountPercent,
        'save_amount': saveAmount,
        'show_sale': showSale,
        'in_stock': inStock,
        'primary_image': primaryImage,
        'gallery': gallery.take(4).toList(),
        'rating': rating,
        'reviews_count': reviewsCount,
        'badge': badge,
        'public_v': 2,
      };
}

class DtBanner {
  const DtBanner({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.badge,
    required this.ctaText,
    required this.ctaLink,
    required this.imageUrl,
    required this.imageMobileUrl,
    required this.placement,
  });

  final int id;
  final String title;
  final String subtitle;
  final String badge;
  final String ctaText;
  final String ctaLink;
  final String imageUrl;
  final String imageMobileUrl;
  final String placement;

  bool get isVideoMedia {
    final target = (imageMobileUrl.isNotEmpty ? imageMobileUrl : imageUrl).toLowerCase();
    return target.contains('.mp4') ||
        target.contains('.webm') ||
        target.contains('.mov') ||
        target.contains('.m4v');
  }

  factory DtBanner.fromJson(Map<String, dynamic> json) => DtBanner(
        id: (json['id'] as num?)?.toInt() ?? 0,
        title: (json['title'] ?? '').toString(),
        subtitle: (json['subtitle'] ?? '').toString(),
        badge: (json['badge'] ?? '').toString(),
        ctaText: (json['cta_text'] ?? 'Explore Collection').toString(),
        ctaLink: (json['cta_link'] ?? '/shop').toString(),
        imageUrl: (json['image_url'] ?? json['image'] ?? '').toString(),
        imageMobileUrl: (json['image_mobile_url'] ?? '').toString(),
        placement: (json['placement'] ?? 'hero').toString(),
      );
}

class DtCategory {
  const DtCategory({
    required this.id,
    required this.name,
    required this.slug,
    required this.image,
    required this.productsCount,
    this.description = '',
  });

  final int id;
  final String name;
  final String slug;
  final String image;
  final int productsCount;
  final String description;

  factory DtCategory.fromJson(Map<String, dynamic> json) => DtCategory(
        id: (json['id'] as num?)?.toInt() ?? 0,
        name: (json['name'] ?? '').toString(),
        slug: (json['slug'] ?? '').toString(),
        image: (json['image'] ?? json['banner_image'] ?? '').toString(),
        productsCount: (json['products_count'] as num?)?.toInt() ?? 0,
        description: (json['description'] ?? json['short_desc'] ?? '').toString(),
      );
}

class DtContentPayload {
  const DtContentPayload({
    required this.heroBanners,
    required this.signatureBanners,
    required this.announcements,
    required this.categories,
    required this.publicContact,
  });

  final List<DtBanner> heroBanners;
  final List<DtBanner> signatureBanners;
  final List<String> announcements;
  final List<DtCategory> categories;
  final Map<String, dynamic> publicContact;

  factory DtContentPayload.fromJson(Map<String, dynamic> json) {
    List<DtBanner> bannersOf(String key) {
      final raw = json[key];
      if (raw is! List) return const [];
      return raw
          .whereType<Map<String, dynamic>>()
          .map(DtBanner.fromJson)
          .toList();
    }

    final rawAnn = json['announcements'];
    final anns = <String>[];
    if (rawAnn is List) {
      for (final a in rawAnn) {
        if (a is String && a.trim().isNotEmpty) anns.add(a.trim());
        if (a is Map) {
          final txt = (a['text'] ?? a['message'] ?? a['title'] ?? '').toString().trim();
          if (txt.isNotEmpty) anns.add(txt);
        }
      }
    }

    final rawCats = json['categories'];
    final cats = rawCats is List
        ? rawCats.whereType<Map<String, dynamic>>().map(DtCategory.fromJson).toList()
        : const <DtCategory>[];

    return DtContentPayload(
      heroBanners: bannersOf('hero_banners'),
      signatureBanners: bannersOf('signature_banners'),
      announcements: anns,
      categories: cats,
      publicContact: (json['public_contact'] is Map<String, dynamic>)
          ? json['public_contact'] as Map<String, dynamic>
          : const {},
    );
  }
}

class DtUserSession {
  const DtUserSession({
    required this.authenticated,
    required this.adminAuthenticated,
    required this.role,
    this.csrfToken = '',
    this.userId,
    this.name = '',
    this.phone = '',
    this.email = '',
    this.kycStatus = 'unverified',
    this.accountStatus = 'guest',
  });

  static const DtUserSession guest = DtUserSession(
    authenticated: false,
    adminAuthenticated: false,
    role: DtUserRole.guest,
  );

  final bool authenticated;
  final bool adminAuthenticated;
  final DtUserRole role;
  final String csrfToken;
  final int? userId;
  final String name;
  final String phone;
  final String email;
  final String kycStatus;
  final String accountStatus;

  factory DtUserSession.fromJson(Map<String, dynamic> json) {
    final user = json['user'] is Map<String, dynamic> ? json['user'] as Map<String, dynamic> : null;
    final admin = json['admin'] is Map<String, dynamic> ? json['admin'] as Map<String, dynamic> : null;
    final isAdmin = json['admin_authenticated'] == true && admin != null;
    final isAuth = json['authenticated'] == true && user != null;
    return DtUserSession(
      authenticated: isAuth,
      adminAuthenticated: isAdmin,
      role: isAdmin
          ? DtUserRole.admin
          : (isAuth ? DtUserRole.parse((user['type'] ?? user['role']).toString()) : DtUserRole.guest),
      csrfToken: (json['csrf_token'] ?? '').toString(),
      userId: (user?['id'] ?? admin?['id']) is num ? ((user?['id'] ?? admin?['id']) as num).toInt() : null,
      name: (user?['name'] ?? admin?['name'] ?? '').toString(),
      phone: (user?['phone'] ?? '').toString(),
      email: (user?['email'] ?? admin?['email'] ?? '').toString(),
      kycStatus: (user?['kyc_status'] ?? 'unverified').toString(),
      accountStatus: (user?['status'] ?? (isAuth ? 'active' : 'guest')).toString(),
    );
  }
}

class DtSearchResult {
  const DtSearchResult({
    required this.query,
    required this.total,
    required this.products,
    required this.suggestions,
    required this.trending,
  });

  final String query;
  final int total;
  final List<DtProduct> products;
  final List<String> suggestions;
  final List<String> trending;

  factory DtSearchResult.fromJson(Map<String, dynamic> json) {
    final payload = (json['data'] is Map<String, dynamic>) ? json['data'] as Map<String, dynamic> : json;
    final rawProds = payload['products'] ?? json['products'];
    final list = rawProds is List
        ? rawProds.whereType<Map<String, dynamic>>().map(DtProduct.fromJson).toList()
        : const <DtProduct>[];

    List<String> strList(dynamic raw) =>
        raw is List ? raw.map((e) => e.toString()).where((s) => s.isNotEmpty).toList() : const [];

    return DtSearchResult(
      query: (payload['query'] ?? json['query'] ?? '').toString(),
      total: (payload['total'] ?? json['total'] ?? list.length) is num
          ? ((payload['total'] ?? json['total'] ?? list.length) as num).toInt()
          : list.length,
      products: list,
      suggestions: strList(payload['suggestions'] ?? json['suggestions']),
      trending: strList(payload['trending'] ?? json['trending']),
    );
  }
}

class DtCartItem {
  const DtCartItem({
    required this.productId,
    required this.title,
    required this.image,
    required this.qty,
    required this.unitPrice,
    this.color = '',
    this.size = '',
  });

  final int productId;
  final String title;
  final String image;
  final int qty;
  final double unitPrice;
  final String color;
  final String size;

  double get lineTotal => unitPrice * qty;

  factory DtCartItem.fromJson(Map<String, dynamic> json) => DtCartItem(
        productId: ((json['product_id'] ?? json['id']) as num?)?.toInt() ?? 0,
        title: (json['title'] ?? json['name'] ?? '').toString(),
        image: (json['image'] ?? json['primary_image'] ?? '').toString(),
        qty: ((json['qty'] ?? json['quantity'] ?? 1) as num?)?.toInt() ?? 1,
        unitPrice: ((json['unit_price'] ?? json['price'] ?? 0) as num?)?.toDouble() ?? 0.0,
        color: (json['color'] ?? '').toString(),
        size: (json['size'] ?? '').toString(),
      );
}

/// Truthful Direct UPI state: launching a UPI app NEVER transitions to paid.
enum DtDirectUpiState {
  idle,
  intentReady,
  utrSubmittedPending,
  bankVerifiedPaid,
  rejected,
  expired,
}

class DtDirectUpiStatus {
  const DtDirectUpiStatus({
    required this.orderNumber,
    required this.state,
    required this.upiUri,
    required this.amountInr,
    required this.message,
  });

  final String orderNumber;
  final DtDirectUpiState state;
  final String upiUri;
  final double amountInr;
  final String message;

  bool get isConfirmedPaid => state == DtDirectUpiState.bankVerifiedPaid;

  static DtDirectUpiState _pendingFallback(String status) {
    if (status.contains('pending') || status.contains('review') || status.contains('await')) {
      return DtDirectUpiState.utrSubmittedPending;
    }
    return DtDirectUpiState.idle;
  }

  factory DtDirectUpiStatus.fromJson(Map<String, dynamic> json) {
    final status = (json['payment_status'] ?? json['status'] ?? '').toString().toLowerCase();
    final ledgerMatched = json['ledger_matched'] == true;
    DtDirectUpiState st = _pendingFallback(status);
    if (status == 'paid' && ledgerMatched) {
      st = DtDirectUpiState.bankVerifiedPaid;
    } else if (status == 'rejected' || status == 'failed') {
      st = DtDirectUpiState.rejected;
    } else if (status == 'expired') {
      st = DtDirectUpiState.expired;
    } else if (json['utr'] != null && json['utr'].toString().isNotEmpty) {
      st = DtDirectUpiState.utrSubmittedPending;
    } else if ((json['upi_uri'] ?? '').toString().isNotEmpty) {
      st = DtDirectUpiState.intentReady;
    }
    return DtDirectUpiStatus(
      orderNumber: (json['order_number'] ?? '').toString(),
      state: st,
      upiUri: (json['upi_uri'] ?? '').toString(),
      amountInr: ((json['amount'] ?? 0) as num?)?.toDouble() ?? 0.0,
      message: (json['message'] ?? '').toString(),
    );
  }
}
