import 'product.dart';

class BannerItem {
  const BannerItem({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.imageUrl,
    this.ctaText = 'Shop Now',
    this.targetUrl = '/shop',
    this.badge,
  });

  final int id;
  final String title;
  final String subtitle;
  final String imageUrl;
  final String ctaText;
  final String targetUrl;
  final String? badge;

  factory BannerItem.fromJson(Map<String, dynamic> json) {
    return BannerItem(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      title: (json['title'] ?? json['heading'] ?? '').toString(),
      subtitle: (json['subtitle'] ?? json['description'] ?? '').toString(),
      imageUrl: (json['image_url'] ?? json['image'] ?? json['mobile_image'] ?? '').toString(),
      ctaText: (json['cta_text'] ?? json['button_text'] ?? 'Shop Now').toString(),
      targetUrl: (json['link_url'] ?? json['cta_url'] ?? json['target_url'] ?? '/shop').toString(),
      badge: json['badge']?.toString(),
    );
  }
}

class AnnouncementItem {
  const AnnouncementItem({required this.text, this.linkUrl});

  final String text;
  final String? linkUrl;

  factory AnnouncementItem.fromJson(Map<String, dynamic> json) {
    return AnnouncementItem(
      text: (json['text'] ?? json['message'] ?? json['title'] ?? '').toString(),
      linkUrl: json['link_url']?.toString(),
    );
  }
}

class CuratedCollection {
  const CuratedCollection({
    required this.id,
    required this.name,
    required this.slug,
    this.subtitle = '',
    this.imageUrl,
    this.products = const [],
  });

  final int id;
  final String name;
  final String slug;
  final String subtitle;
  final String? imageUrl;
  final List<Product> products;

  factory CuratedCollection.fromJson(Map<String, dynamic> json) {
    final rawProds = json['products'];
    return CuratedCollection(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      name: (json['name'] ?? json['title'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      subtitle: (json['subtitle'] ?? json['description'] ?? '').toString(),
      imageUrl: json['image_url']?.toString() ?? json['banner_url']?.toString(),
      products: rawProds is List
          ? rawProds
              .whereType<Map>()
              .map((m) => Product.fromJson(Map<String, dynamic>.from(
                  m.map((k, v) => MapEntry(k.toString(), v)))))
              .toList()
          : const [],
    );
  }
}

class HomeContent {
  const HomeContent({
    this.banners = const [],
    this.announcements = const [],
    this.collections = const [],
    this.categories = const [],
    this.featuredProducts = const [],
    this.isFromCache = false,
  });

  final List<BannerItem> banners;
  final List<AnnouncementItem> announcements;
  final List<CuratedCollection> collections;
  final List<CategoryItem> categories;
  final List<Product> featuredProducts;
  final bool isFromCache;
}
