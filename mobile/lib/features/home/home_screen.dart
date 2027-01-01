import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../data/cache/dt_public_cache.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../platform/dt_native_bridge.dart';
import '../../shared/chrome/dt_bottom_bars.dart';
import '../../shared/chrome/dt_headers.dart';
import '../../shared/overlays/dt_extra_overlays.dart';
import '../../shared/overlays/dt_overlays.dart';
import '../../shared/widgets/dt_product_card.dart';

/// Exact native port of index.php preserving all 11 original sections in order:
/// 1. coyu-hero-video-section
/// 2. home-quick-access-section
/// 3. section-categories
/// 4. section-trending
/// 5. section-deals (Wave 45 + Wave 241 cards)
/// 6. section-collections
/// 7. section-recommended
/// 8. section-recently-viewed (conditional on viewed history)
/// 9. section-reviews
/// 10. section-reels (hidden when no reel products exist)
/// 11. home-wa-concierge-section
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final contentAsync = ref.watch(dtContentProvider);
    final productsAsync = ref.watch(dtCatalogProductsProvider('ALL'));
    final wishIds = ref.watch(dtWishlistIdsProvider);

    final products = productsAsync.valueOrNull ?? const <DtProduct>[];
    final content = contentAsync.valueOrNull;
    final reelProducts = products.where((p) => p.videos.isNotEmpty).toList();

    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Stack(
        children: [
          Column(
            children: [
              DtMasterHeader(
                isHome: true,
                onReelsTap: () => showDtReelsOverlay(context, ref, products),
                onSearchTap: () => context.push('/shop'),
                onWishlistTap: () => showDtWishlistDrawer(context, ref),
                onCartTap: () => showDtCartDrawer(context, ref),
              ),
              Expanded(
                child: RefreshIndicator(
                  color: DtColors.darkGold,
                  onRefresh: () async {
                    ref.invalidate(dtContentProvider);
                    ref.invalidate(dtCatalogProductsProvider('ALL'));
                  },
                  child: ListView(
                    padding: const EdgeInsets.only(bottom: 108),
                    children: [
                      // 1. Hero Banner (coyu-hero-video-section)
                      _HeroBannerSection(banners: content?.heroBanners ?? const []),
                      // 2. Quick Access (home-quick-access-section)
                      const _QuickAccessSection(),
                      // 3. Shop By Category (section-categories)
                      _CategoriesRailSection(categories: content?.categories ?? const []),
                      // 4. Trending Now (section-trending)
                      _ProductRailSection(
                        tag: 'HOTTEST PICKS',
                        title: 'Trending Now',
                        products: products,
                        isLoading: productsAsync.isLoading,
                        wishIds: wishIds,
                        onToggleWish: (id) => _toggleWish(ref, id),
                        onSeeAll: () => context.push('/shop?sort=trending'),
                      ),
                      // 5. Flash Sale / Deals (section-deals)
                      _ProductRailSection(
                        tag: 'LIMITED OFFERS',
                        title: 'Deals & Handloom Offers',
                        products: products.where((p) => p.discountPercent > 0).toList().isNotEmpty
                            ? products.where((p) => p.discountPercent > 0).toList()
                            : products,
                        isLoading: productsAsync.isLoading,
                        wishIds: wishIds,
                        onToggleWish: (id) => _toggleWish(ref, id),
                        onSeeAll: () => context.push('/shop?sale=1'),
                      ),
                      // 6. Signature Collections (section-collections)
                      if (content != null && content.signatureBanners.isNotEmpty)
                        _SignatureBannerSection(banners: content.signatureBanners),
                      // 7. Recommended For You (section-recommended)
                      _ProductGridSection(
                        tag: 'CURATED FOR YOU',
                        title: 'Recommended For You',
                        products: products,
                        wishIds: wishIds,
                        onToggleWish: (id) => _toggleWish(ref, id),
                      ),
                      // 8. Recently Viewed (section-recently-viewed)
                      _RecentlyViewedSection(allProducts: products),
                      // 9. Luxury Reviews Strip (section-reviews)
                      const _ReviewsBannerSection(),
                      // 10. Shoppable Video Reels (section-reels) — hidden if empty
                      if (reelProducts.isNotEmpty)
                        _ReelsStripSection(
                          reelProducts: reelProducts,
                          onOpenReel: (idx) =>
                              showDtReelsOverlay(context, ref, products, initialIndex: idx),
                        ),
                      // 11. WhatsApp Concierge Section (home-wa-concierge-section)
                      const _WhatsAppConciergeSection(),
                      // Master Footer USP Ribbon (includes/footer.php)
                      const _MasterFooterRibbon(),
                    ],
                  ),
                ),
              ),
            ],
          ),
          // Smart Mobile Bottom Footer (floating pill, auto-hides when any overlay opens)
          Align(
            alignment: Alignment.bottomCenter,
            child: DtHomeSmartBottomFooter(
              activeTab: 'shop',
              onMenuTap: () => showDtHomeMenuDrawer(context, ref),
              onShopTap: () => context.push('/shop'),
              onReelsTap: () => showDtReelsOverlay(context, ref, products),
              onWishlistTap: () => showDtWishlistDrawer(context, ref),
              onAccountTap: () => context.push('/account'),
            ),
          ),
          // AI Help Floating Launcher (dtAiHelpDrawer)
          if (ref.watch(dtOverlayProvider).isEmpty)
            Positioned(
              right: 14,
              bottom: 96,
              child: GestureDetector(
                onTap: () => showDtAiHelpDrawer(context, ref),
                child: Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: DtGradients.darkHeroButton,
                    border: Border.all(color: DtColors.goldRadiant, width: 1.5),
                    boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 12)],
                  ),
                  child: Center(child: DtSvgIcons.sparkles(size: 18, color: DtColors.goldRadiant)),
                ),
              ),
            ),
        ],
      ),
    );
  }

  void _toggleWish(WidgetRef ref, int productId) {
    final current = {...ref.read(dtWishlistIdsProvider)};
    final adding = !current.contains(productId);
    if (adding) {
      current.add(productId);
    } else {
      current.remove(productId);
    }
    ref.read(dtWishlistIdsProvider.notifier).state = current;
    ref.read(dtWishlistCountProvider.notifier).state = current.length;
    ref.read(dtCommerceRepoProvider).setWishlistItem(productId: productId, add: adding).ignore();
  }
}

class _HeroBannerSection extends StatelessWidget {
  const _HeroBannerSection({required this.banners});
  final List<DtBanner> banners;

  @override
  Widget build(BuildContext context) {
    final hero = banners.isNotEmpty ? banners.first : null;
    final imgUrl = AppConfig.resolveMediaUrl(
      (hero?.imageMobileUrl.isNotEmpty ?? false) ? hero!.imageMobileUrl : hero?.imageUrl,
    );

    return AspectRatio(
      aspectRatio: 16 / 10,
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (imgUrl.isNotEmpty)
            CachedNetworkImage(imageUrl: imgUrl, fit: BoxFit.cover)
          else
            Container(
              decoration: const BoxDecoration(gradient: DtGradients.darkHeroButton),
            ),
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x2214110E), Color(0xCC14110E)],
              ),
            ),
          ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 16,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if ((hero?.badge ?? '').isNotEmpty)
                  Container(
                    margin: const EdgeInsets.only(bottom: 6),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                    decoration: BoxDecoration(
                      color: DtColors.obsidianDeep,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: DtColors.goldRadiant),
                    ),
                    child: Text(
                      hero!.badge.toUpperCase(),
                      style: GoogleFonts.inter(
                        color: DtColors.goldAccentText,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.0,
                      ),
                    ),
                  ),
                Text(
                  (hero?.title.isNotEmpty ?? false)
                      ? hero!.title
                      : "DT Brand's Pure Handloom Luxury",
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.cinzel(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    height: 1.15,
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: 190,
                  child: DtGoldButton(
                    label: (hero?.ctaText.isNotEmpty ?? false)
                        ? hero!.ctaText
                        : 'Explore Collection',
                    height: 38,
                    fontSize: 11,
                    onPressed: () => context.push('/shop'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickAccessSection extends StatelessWidget {
  const _QuickAccessSection();

  @override
  Widget build(BuildContext context) {
    final tiles = <(String, String, Widget)>[
      ('Shop All', '/shop', DtSvgIcons.shopCanopy(size: 18, color: DtColors.darkGold)),
      ('Sale Offers', '/shop?sale=1', DtSvgIcons.bolt(size: 18, color: DtColors.darkGold)),
      ('Wholesale', '/wholesale', DtSvgIcons.boxPackage(size: 18, color: DtColors.darkGold)),
      ('Reseller', '/reseller', DtSvgIcons.rupee(size: 16, color: DtColors.darkGold)),
      ('Track Order', '/track', DtSvgIcons.truck(size: 18, color: DtColors.darkGold)),
    ];
    return SizedBox(
      height: 82,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
        itemCount: tiles.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) => InkWell(
          onTap: () => context.push(tiles[i].$2),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            width: 82,
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
            decoration: BoxDecoration(
              color: DtColors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: DtColors.goldBorderLight),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                tiles[i].$3,
                const SizedBox(height: 5),
                Text(
                  tiles[i].$1,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    color: DtColors.headingInk,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _CategoriesRailSection extends StatelessWidget {
  const _CategoriesRailSection({required this.categories});
  final List<DtCategory> categories;

  @override
  Widget build(BuildContext context) {
    if (categories.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: 'CURATED ETHNIC COLLECTIONS',
            title: 'Shop By Category',
            onViewAll: () => context.push('/shop'),
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 132,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: categories.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, i) {
                final c = categories[i];
                return InkWell(
                  onTap: () => context.push('/shop?category=${Uri.encodeComponent(c.name)}'),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    width: 120,
                    decoration: BoxDecoration(
                      color: DtColors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: DtColors.softPlatinum),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(
                          child: c.image.isNotEmpty
                              ? CachedNetworkImage(
                                  imageUrl: AppConfig.resolveMediaUrl(c.image),
                                  fit: BoxFit.cover,
                                )
                              : const ColoredBox(color: DtColors.offWhite2),
                        ),
                        Padding(
                          padding: const EdgeInsets.all(7),
                          child: Text(
                            c.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.inter(
                              color: DtColors.headingInk,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _ProductRailSection extends ConsumerWidget {
  const _ProductRailSection({
    required this.tag,
    required this.title,
    required this.products,
    required this.isLoading,
    required this.wishIds,
    required this.onToggleWish,
    required this.onSeeAll,
  });

  final String tag;
  final String title;
  final List<DtProduct> products;
  final bool isLoading;
  final Set<int> wishIds;
  final ValueChanged<int> onToggleWish;
  final VoidCallback onSeeAll;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 16, 12, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(tag: tag, title: title, onViewAll: onSeeAll),
          const SizedBox(height: 10),
          if (isLoading && products.isEmpty)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(color: DtColors.darkGold),
              ),
            )
          else if (products.isEmpty)
            Text(
              'No live products available right now.',
              style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12),
            )
          else
            SizedBox(
              height: 312,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: products.length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (_, i) {
                  final p = products[i];
                  return DtProductCard(
                    width: 172,
                    product: p,
                    isWishlisted: wishIds.contains(p.id),
                    onTap: () => context.push('/product/${p.id}'),
                    onQuickView: () => showDtQuickView(context, ref, p),
                    onToggleWishlist: () => onToggleWish(p.id),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _ProductGridSection extends ConsumerWidget {
  const _ProductGridSection({
    required this.tag,
    required this.title,
    required this.products,
    required this.wishIds,
    required this.onToggleWish,
  });

  final String tag;
  final String title;
  final List<DtProduct> products;
  final Set<int> wishIds;
  final ValueChanged<int> onToggleWish;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (products.isEmpty) return const SizedBox.shrink();
    final width = MediaQuery.sizeOf(context).width;
    final cols = width >= DtBreakpoints.wide
        ? 4
        : width >= DtBreakpoints.tablet
            ? 3
            : 2;

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 16, 12, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: tag,
            title: title,
            onViewAll: () => context.push('/shop'),
          ),
          const SizedBox(height: 10),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: cols,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              childAspectRatio: 0.56,
            ),
            itemCount: products.length,
            itemBuilder: (_, i) {
              final p = products[i];
              return DtProductCard(
                product: p,
                isWishlisted: wishIds.contains(p.id),
                onTap: () => context.push('/product/${p.id}'),
                onQuickView: () => showDtQuickView(context, ref, p),
                onToggleWishlist: () => onToggleWish(p.id),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _SignatureBannerSection extends StatelessWidget {
  const _SignatureBannerSection({required this.banners});
  final List<DtBanner> banners;

  @override
  Widget build(BuildContext context) {
    final b = banners.first;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 16, 12, 6),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              CachedNetworkImage(imageUrl: AppConfig.resolveMediaUrl(b.imageUrl), fit: BoxFit.cover),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Color(0xCC181512), Colors.transparent],
                  ),
                ),
              ),
              Positioned(
                left: 14,
                bottom: 14,
                right: 14,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      b.title,
                      style: GoogleFonts.cinzel(
                        color: DtColors.goldPaleSoft,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 6),
                    DtPaleButton(
                      label: b.ctaText,
                      onPressed: () => context.push('/shop'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RecentlyViewedSection extends StatelessWidget {
  const _RecentlyViewedSection({required this.allProducts});
  final List<DtProduct> allProducts;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<int>>(
      future: DtPublicCache.getRecentlyViewedIds(),
      builder: (ctx, snap) {
        final ids = snap.data ?? const [];
        final map = {for (final p in allProducts) p.id: p};
        final items = ids.map((id) => map[id]).whereType<DtProduct>().toList();
        if (items.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.fromLTRB(12, 16, 12, 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _SectionHeading(tag: 'RECENTLY VIEWED', title: 'Continue Browsing'),
              const SizedBox(height: 10),
              SizedBox(
                height: 110,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 8),
                  itemBuilder: (_, i) {
                    final p = items[i];
                    return InkWell(
                      onTap: () => ctx.push('/product/${p.id}'),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: SizedBox(
                          width: 84,
                          child: CachedNetworkImage(
                            imageUrl: AppConfig.resolveMediaUrl(p.primaryImage),
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _ReviewsBannerSection extends StatelessWidget {
  const _ReviewsBannerSection();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 16, 12, 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: DtColors.goldPaleSoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: DtColors.goldBorderLight),
      ),
      child: Row(
        children: [
          DtSvgIcons.shield(size: 24, color: DtColors.emerald),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Verified Handloom Reviews',
                  style: GoogleFonts.cinzel(
                    color: DtColors.headingInk,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  'Real reviews load on each product detail page from verified buyers.',
                  style: GoogleFonts.inter(color: DtColors.midText, fontSize: 11),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ReelsStripSection extends StatelessWidget {
  const _ReelsStripSection({required this.reelProducts, required this.onOpenReel});
  final List<DtProduct> reelProducts;
  final ValueChanged<int> onOpenReel;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 16, 12, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionHeading(tag: 'SHOPPABLE VIDEO', title: 'DT Brand Reels'),
          const SizedBox(height: 10),
          SizedBox(
            height: 200,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: reelProducts.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, i) {
                final p = reelProducts[i];
                return InkWell(
                  onTap: () => onOpenReel(i),
                  borderRadius: BorderRadius.circular(12),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      width: 126,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          CachedNetworkImage(
                            imageUrl: AppConfig.resolveMediaUrl(p.primaryImage),
                            fit: BoxFit.cover,
                          ),
                          const DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [Colors.transparent, Color(0xCC14110E)],
                              ),
                            ),
                          ),
                          Center(
                            child: Container(
                              width: 42,
                              height: 42,
                              decoration: const BoxDecoration(
                                color: Color(0xCC181512),
                                shape: BoxShape.circle,
                              ),
                              child: Center(
                                child: DtSvgIcons.reelsClapper(
                                  size: 20,
                                  color: DtColors.goldRadiant,
                                ),
                              ),
                            ),
                          ),
                          Positioned(
                            left: 8,
                            right: 8,
                            bottom: 8,
                            child: Text(
                              p.title,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.inter(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _WhatsAppConciergeSection extends StatelessWidget {
  const _WhatsAppConciergeSection();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 18, 12, 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: DtGradients.darkHeroButton,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: DtColors.goldRadiant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'VIP WhatsApp Concierge',
            style: GoogleFonts.cinzel(
              color: DtColors.goldAccentText,
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Live styling advice, custom wholesale quotes & Surat atelier dispatch.',
            style: GoogleFonts.inter(color: DtColors.goldPaleSoft, fontSize: 11.5),
          ),
          const SizedBox(height: 12),
          DtEmeraldButton(
            label: 'Chat on WhatsApp',
            onPressed: () => DtNativeBridge.openWhatsAppConcierge(
              phoneDigits: AppConfig.officialWhatsApp,
              message: "Hello DT Brand's & Jai Hanuman Tex, I would like styling/order help.",
            ),
          ),
        ],
      ),
    );
  }
}

class _MasterFooterRibbon extends StatelessWidget {
  const _MasterFooterRibbon();

  @override
  Widget build(BuildContext context) {
    final perks = [
      ('Direct Surat Loom Pricing', 'Mill rates'),
      ('100% Certified Handlooms', 'Pure zari'),
      ('Pan-India Insured Dispatch', 'All PIN codes'),
      ('VIP WhatsApp Concierge', 'Live support'),
    ];
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
      color: DtColors.obsidianDeep,
      child: Wrap(
        spacing: 12,
        runSpacing: 10,
        children: perks
            .map(
              (perk) => SizedBox(
                width: 160,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      perk.$1,
                      style: GoogleFonts.inter(
                        color: DtColors.goldAccentText,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      perk.$2,
                      style: GoogleFonts.inter(
                        color: DtColors.navInactive,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
              ),
            )
            .toList(),
      ),
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({
    required this.tag,
    required this.title,
    this.onViewAll,
  });

  final String tag;
  final String title;
  final VoidCallback? onViewAll;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                tag,
                style: GoogleFonts.inter(
                  color: DtColors.darkGold,
                  fontSize: 9.8,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.0,
                ),
              ),
              Text(
                title,
                style: GoogleFonts.cinzel(
                  color: DtColors.headingInk,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
        if (onViewAll != null)
          DtPaleButton(label: 'View All', height: 30, onPressed: onViewAll),
      ],
    );
  }
}
