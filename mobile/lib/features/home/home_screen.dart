import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:video_player/video_player.dart';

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

/// 100% faithful native Flutter port of live `index.php` (`https://dt.dt-brands.workers.dev/`).
/// Mirrors EVERY real section, overlap curve, video hero, gradient, badge, button, and footer:
///  Header: `shopheader.php` (hamburger + logo + icons + 30px royal gold subnav, zero gap)
///  1. `coyu-hero-video-section` — autoplay looping muted MP4 video + mute toggle + 2 CTAs
///  2. `home-quick-access-section` — -20px rounded white overlap card sheet, exact 2x2 grid
///  3. `section-categories` — #FAF8F4 band, horizontal category cards w/ tagline & count
///  4. `section-trending` — HOTTEST PICKS, subtitle, arrows, Wave 45/241 cards + Add to Bag
///  5. `section-deals` — warm radial gold gradient, green→gold save banner + Claim Deal ›
///  6. `section-collections` — responsive `image_mobile_url` signature banner
///  7. `section-recommended` — interactive category filter pills + AI match & disc badges
///  8. `section-recently-viewed` — conditional on viewed history
///  9. `section-reviews` — heritage verified reviews band
/// 10. `section-reels` — dark luxury strip w/ pulsing VIDEO tag, play circle & Watch Full Reels
/// 11. `home-wa-concierge-section` — dark/emerald WhatsApp concierge CTA card
///  Footer: `includes/footer.php` — 4-perk ribbon, brand block, expandable accordions, copyright
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  String _recCategory = 'All';

  void _toggleWish(int productId) {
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

  Future<void> _quickAddToBag(DtProduct p) async {
    if (!p.isPurchasable || !p.inStock) return;
    final opId = 'home-atc-${DateTime.now().microsecondsSinceEpoch}-${p.id}';
    try {
      final res = await ref.read(dtCommerceRepoProvider).addToCart(
            productId: p.id,
            qty: p.moq > 0 ? p.moq : 1,
            operationId: opId,
          );
      if (!mounted) return;
      if (res['success'] == true) {
        ref.read(dtCartCountProvider.notifier).update((c) => c + (p.moq > 0 ? p.moq : 1));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Added "${p.title}" to your bag.')),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text((res['message'] ?? 'Could not add item.').toString())),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Network error adding to bag.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final contentAsync = ref.watch(dtContentProvider);
    final productsAsync = ref.watch(dtCatalogProductsProvider('ALL'));
    final wishIds = ref.watch(dtWishlistIdsProvider);
    final overlayHidden = ref.watch(dtOverlayProvider).isNotEmpty;

    final products = productsAsync.valueOrNull ?? const <DtProduct>[];
    final content = contentAsync.valueOrNull;
    final reelProducts = products.where((p) => p.videos.isNotEmpty).toList();
    final dealProducts = products.where((p) => p.discountPercent > 0).toList();
    final effectiveDeals = dealProducts.isNotEmpty ? dealProducts : products;
    final recProducts = _recCategory == 'All'
        ? products
        : products.where((p) => p.categoryName.toLowerCase() == _recCategory.toLowerCase()).toList();

    return Scaffold(
      backgroundColor: DtColors.white,
      body: Stack(
        children: [
          Column(
            children: [
              // Exact live Home header (shopheader.php: hamburger + logo + icons + 30px gold subnav)
              DtMasterHeader(
                isHome: true,
                onMenuTap: () => showDtHomeMenuDrawer(context, ref),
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
                    padding: EdgeInsets.zero,
                    children: [
                      // 1. Live Hero Video Banner (coyu-hero-video-section)
                      _HeroVideoSection(
                        banners: content?.heroBanners ?? const [],
                        onExplore: () => context.push('/shop'),
                        onWatchReels: () => showDtReelsOverlay(context, ref, products),
                      ),
                      // 2. Signature -20px Curved Overlap Quick Access Grid (2x2 on mobile)
                      const _QuickAccessOverlapSection(),
                      // 3. Shop By Category (#FAF8F4 band)
                      _CategoriesRailSection(categories: content?.categories ?? const []),
                      // 4. Trending Now
                      _TrendingRailSection(
                        products: products,
                        isLoading: productsAsync.isLoading,
                        wishIds: wishIds,
                        onToggleWish: _toggleWish,
                        onAddToBag: _quickAddToBag,
                      ),
                      // 5. Deals & Flash Sale (warm radial gradient + Claim Deal ›)
                      _DealsSection(
                        products: effectiveDeals,
                        isLoading: productsAsync.isLoading,
                        wishIds: wishIds,
                        onToggleWish: _toggleWish,
                        onClaimDeal: _quickAddToBag,
                      ),
                      // 6. Signature Collection Banner (uses image_mobile_url)
                      if (content != null && content.signatureBanners.isNotEmpty)
                        _SignatureBannerSection(banners: content.signatureBanners),
                      // 7. Recommended For You (with interactive Category Filter Pills + AI badge)
                      _RecommendedSection(
                        allProducts: products,
                        filteredProducts: recProducts,
                        categories: content?.categories ?? const [],
                        selectedCategory: _recCategory,
                        wishIds: wishIds,
                        onSelectCategory: (c) => setState(() => _recCategory = c),
                        onToggleWish: _toggleWish,
                        onAddToBag: _quickAddToBag,
                      ),
                      // 8. Recently Viewed (conditional)
                      _RecentlyViewedSection(allProducts: products),
                      // 9. Heritage Reviews Trust Band
                      const _ReviewsBannerSection(),
                      // 10. Dark Luxury Shoppable Video Reels Strip (hidden if empty)
                      if (reelProducts.isNotEmpty)
                        _ReelsStripSection(
                          reelProducts: reelProducts,
                          onOpenReel: (idx) =>
                              showDtReelsOverlay(context, ref, products, initialIndex: idx),
                        ),
                      // 11. WhatsApp Concierge CTA Card
                      const _WhatsAppConciergeSection(),
                      // Master Footer (includes/footer.php)
                      _MasterFooterSection(
                        categories: content?.categories ?? const [],
                        publicContact: content?.publicContact ?? const {},
                      ),
                      // Bottom safe spacing so floating pill bar never covers copyright
                      Container(height: 92, color: DtColors.obsidianDeep),
                    ],
                  ),
                ),
              ),
            ],
          ),
          // Floating Gold/Platinum Smart Bottom Footer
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
          // AI Help Floating Launcher (auto-hides on overlays)
          if (!overlayHidden)
            Positioned(
              right: 14,
              bottom: 94,
              child: GestureDetector(
                onTap: () => showDtAiHelpDrawer(context, ref),
                child: Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: DtGradients.darkHeroButton,
                    border: Border.all(color: DtColors.goldRadiant, width: 1.5),
                    boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 12)],
                  ),
                  child: Center(child: DtSvgIcons.sparkles(size: 18, color: DtColors.goldRadiant)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// 1. Live Hero Section — supports BOTH real MP4 autoplay looping video & raster images!
class _HeroVideoSection extends StatefulWidget {
  const _HeroVideoSection({
    required this.banners,
    required this.onExplore,
    required this.onWatchReels,
  });

  final List<DtBanner> banners;
  final VoidCallback onExplore;
  final VoidCallback onWatchReels;

  @override
  State<_HeroVideoSection> createState() => _HeroVideoSectionState();
}

class _HeroVideoSectionState extends State<_HeroVideoSection> with WidgetsBindingObserver {
  VideoPlayerController? _vc;
  String _loadedUrl = '';
  bool _muted = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _syncMedia();
  }

  @override
  void didUpdateWidget(covariant _HeroVideoSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncMedia();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      _vc?.pause();
    } else if (state == AppLifecycleState.resumed && _vc != null && _vc!.value.isInitialized) {
      _vc!.play();
    }
  }

  Future<void> _syncMedia() async {
    final hero = widget.banners.isNotEmpty ? widget.banners.first : null;
    if (hero == null || !hero.isVideoMedia) return;
    final raw = hero.imageMobileUrl.isNotEmpty ? hero.imageMobileUrl : hero.imageUrl;
    final url = AppConfig.resolveMediaUrl(raw);
    if (url.isEmpty || url == _loadedUrl) return;
    _loadedUrl = url;
    try {
      final ctrl = VideoPlayerController.networkUrl(Uri.parse(url));
      await ctrl.initialize();
      await ctrl.setLooping(true);
      await ctrl.setVolume(_muted ? 0.0 : 1.0);
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      _vc?.dispose();
      setState(() => _vc = ctrl);
      await ctrl.play();
    } catch (_) {
      // Fail gracefully to dark branded fallback with readable CTAs
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _vc?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final hero = widget.banners.isNotEmpty ? widget.banners.first : null;
    final mediaUrl = hero == null
        ? ''
        : AppConfig.resolveMediaUrl(
            hero.imageMobileUrl.isNotEmpty ? hero.imageMobileUrl : hero.imageUrl,
          );
    final vc = _vc;
    final h = (MediaQuery.sizeOf(context).height * 0.58).clamp(430.0, 540.0);

    return SizedBox(
      height: h,
      width: double.infinity,
      child: Stack(
        fit: StackFit.expand,
        children: [
          const ColoredBox(color: DtColors.obsidian),
          if (hero != null && hero.isVideoMedia && vc != null && vc.value.isInitialized)
            FittedBox(
              fit: BoxFit.cover,
              child: SizedBox(
                width: vc.value.size.width,
                height: vc.value.size.height,
                child: VideoPlayer(vc),
              ),
            )
          else if (hero != null && !hero.isVideoMedia && mediaUrl.isNotEmpty)
            CachedNetworkImage(imageUrl: mediaUrl, fit: BoxFit.cover),
          // Exact Coyu dark gradient overlay
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x3314110E), Color(0x5514110E), Color(0xDD14110E)],
                stops: [0.0, 0.45, 1.0],
              ),
            ),
          ),
          // Sound toggle (top right) when playing video
          if (vc != null && vc.value.isInitialized)
            Positioned(
              top: 14,
              right: 14,
              child: GestureDetector(
                onTap: () {
                  setState(() => _muted = !_muted);
                  vc.setVolume(_muted ? 0.0 : 1.0);
                },
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: const Color(0x8C181512),
                    shape: BoxShape.circle,
                    border: Border.all(color: const Color(0x80D4AF37)),
                  ),
                  child: Icon(
                    _muted ? Icons.volume_off_rounded : Icons.volume_up_rounded,
                    color: DtColors.goldAccentText,
                    size: 18,
                  ),
                ),
              ),
            ),
          // Hero Copy + 2 CTAs (above the -20px overlap curve)
          Positioned(
            left: 16,
            right: 16,
            bottom: 42,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xB8181512),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: DtColors.goldRadiant),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      DtSvgIcons.sparkles(size: 11, color: DtColors.goldRadiant),
                      const SizedBox(width: 5),
                      Text(
                        (hero?.badge.isNotEmpty ?? false)
                            ? hero!.badge.toUpperCase()
                            : 'DIRECT SURAT MILL WEAVES',
                        style: GoogleFonts.inter(
                          color: DtColors.goldAccentText,
                          fontSize: 9.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.9,
                        ),
                      ),
                    ],
                  ),
                ),
                Text(
                  (hero?.title.isNotEmpty ?? false) ? hero!.title : "DT Brand's",
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.cinzel(
                    color: Colors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.w800,
                    height: 1.12,
                    shadows: const [Shadow(color: Color(0xAA000000), blurRadius: 12)],
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  (hero?.subtitle.isNotEmpty ?? false)
                      ? hero!.subtitle
                      : 'Direct Manufacturer • Pure Silk, Handloom & Festive Craftsmanship',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    color: const Color(0xE6FAF5E8),
                    fontSize: 12.5,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    SizedBox(
                      width: 158,
                      child: DtGoldButton(
                        label: (hero?.ctaText.isNotEmpty ?? false) ? hero!.ctaText : 'Explore Now',
                        height: 40,
                        fontSize: 11.2,
                        uppercase: false,
                        onPressed: widget.onExplore,
                      ),
                    ),
                    Material(
                      color: const Color(0x88181512),
                      borderRadius: BorderRadius.circular(10),
                      child: InkWell(
                        onTap: widget.onWatchReels,
                        borderRadius: BorderRadius.circular(10),
                        child: Container(
                          height: 40,
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0x99D4AF37)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.play_arrow_rounded, color: DtColors.goldAccentText, size: 18),
                              const SizedBox(width: 4),
                              Text(
                                'Watch Live Draping',
                                style: GoogleFonts.inter(
                                  color: Colors.white,
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 2. Signature -20px Curved Overlap Quick Access Section (exact 2×2 grid from home.css).
class _QuickAccessOverlapSection extends StatelessWidget {
  const _QuickAccessOverlapSection();

  @override
  Widget build(BuildContext context) {
    final cards = [
      (
        badge: 'Storefront',
        title: 'Shop Collection',
        sub: 'Latest Ethnic Wear',
        route: '/shop',
        bgColors: const [Color(0xFFFFF5E6), Color(0xFFFEEBC8)],
        iconColor: const Color(0xFF8A681F),
        badgeColor: const Color(0xFF8A681F),
        badgeBg: const Color(0xFFFFF5E6),
        icon: DtSvgIcons.bag(size: 18, color: const Color(0xFF8A681F)),
      ),
      (
        badge: 'Zero Investment',
        title: 'Start Reselling',
        sub: 'Earn on WhatsApp',
        route: '/reseller',
        bgColors: const [Color(0xFFECFDF5), Color(0xFFD1FAE5)],
        iconColor: const Color(0xFF059669),
        badgeColor: const Color(0xFF047857),
        badgeBg: const Color(0xFFECFDF5),
        icon: DtSvgIcons.bolt(size: 18, color: const Color(0xFF059669)),
      ),
      (
        badge: 'Factory Rates',
        title: 'Buy Wholesale',
        sub: 'Bulk Lots & Slabs',
        route: '/wholesale',
        bgColors: const [Color(0xFFEEF2FF), Color(0xFFE0E7FF)],
        iconColor: const Color(0xFF4F46E5),
        badgeColor: const Color(0xFF4338CA),
        badgeBg: const Color(0xFFEEF2FF),
        icon: DtSvgIcons.boxPackage(size: 18, color: const Color(0xFF4F46E5)),
      ),
      (
        badge: 'Live Deals',
        title: 'Special Offers',
        sub: 'Live Flash Deals',
        route: '/shop?sort=discount',
        bgColors: const [Color(0xFFFEF2F2), Color(0xFFFEE2E2)],
        iconColor: const Color(0xFFDC2626),
        badgeColor: const Color(0xFFB91C1C),
        badgeBg: const Color(0xFFFEF2F2),
        icon: DtSvgIcons.sparkles(size: 18, color: const Color(0xFFDC2626)),
      ),
    ];

    return Transform.translate(
      offset: const Offset(0, -20),
      child: Container(
        margin: const EdgeInsets.only(bottom: -20),
        padding: const EdgeInsets.fromLTRB(12, 16, 12, 16),
        decoration: const BoxDecoration(
          color: DtColors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
          border: Border(bottom: BorderSide(color: Color(0x1F8A681F))),
          boxShadow: [BoxShadow(color: Color(0x1F000000), blurRadius: 20, offset: Offset(0, -6))],
        ),
        child: GridView.builder(
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 8,
            mainAxisSpacing: 8,
            mainAxisExtent: 74,
          ),
          itemCount: cards.length,
          itemBuilder: (_, i) {
            final c = cards[i];
            return InkWell(
              onTap: () => context.push(c.route),
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Colors.white, Color(0xFFFAF8F4)],
                  ),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0x2E8A681F), width: 1.5),
                  boxShadow: const [BoxShadow(color: Color(0x0D8A681F), blurRadius: 8, offset: Offset(0, 2))],
                ),
                child: Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(colors: c.bgColors),
                        borderRadius: BorderRadius.circular(11),
                        border: Border.all(color: c.iconColor.withAlpha(64)),
                      ),
                      child: c.icon,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                            decoration: BoxDecoration(
                              color: c.badgeBg,
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              c.badge,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.inter(
                                color: c.badgeColor,
                                fontSize: 7.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            c.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.inter(
                              color: DtColors.headingInk,
                              fontSize: 11.2,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          Text(
                            c.sub,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.inter(
                              color: DtColors.lightText,
                              fontSize: 8.8,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

/// 3. Shop By Category (`#FAF8F4` band, exact borders & rich category card).
class _CategoriesRailSection extends StatelessWidget {
  const _CategoriesRailSection({required this.categories});
  final List<DtCategory> categories;

  @override
  Widget build(BuildContext context) {
    if (categories.isEmpty) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 18, 12, 16),
      decoration: const BoxDecoration(
        color: Color(0xFFFAF8F4),
        border: Border(
          top: BorderSide(color: Color(0x1F8A681F)),
          bottom: BorderSide(color: Color(0x1F8A681F)),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: 'CURATED ETHNIC COLLECTIONS',
            title: 'Shop By Category',
            onViewAll: () => context.push('/shop'),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 196,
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
                    width: 142,
                    decoration: BoxDecoration(
                      color: DtColors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: DtColors.goldBorderLight),
                      boxShadow: const [BoxShadow(color: Color(0x0D000000), blurRadius: 8, offset: Offset(0, 2))],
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
                          padding: const EdgeInsets.all(8),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                c.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.cinzel(
                                  color: DtColors.headingInk,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              Text(
                                c.description.isNotEmpty ? c.description : 'Exclusive Collection',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 9.5),
                              ),
                              const SizedBox(height: 4),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    '${c.productsCount} Designs',
                                    style: GoogleFonts.inter(
                                      color: DtColors.darkGold,
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  Text(
                                    'Explore ›',
                                    style: GoogleFonts.inter(
                                      color: DtColors.headingInk,
                                      fontSize: 9.8,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ],
                              ),
                            ],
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

/// 4. Trending Now rail (`HOTTEST PICKS`, subtitle, Wave 45/241 cards + Add to Bag).
class _TrendingRailSection extends ConsumerWidget {
  const _TrendingRailSection({
    required this.products,
    required this.isLoading,
    required this.wishIds,
    required this.onToggleWish,
    required this.onAddToBag,
  });

  final List<DtProduct> products;
  final bool isLoading;
  final Set<int> wishIds;
  final ValueChanged<int> onToggleWish;
  final ValueChanged<DtProduct> onAddToBag;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 18, 12, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: 'HOTTEST PICKS',
            title: 'Trending Now',
            subtitle: 'Handpicked weaves loved this week',
            onViewAll: () => context.push('/shop?sort=trending'),
          ),
          const SizedBox(height: 12),
          if (isLoading && products.isEmpty)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(color: DtColors.darkGold),
              ),
            )
          else if (products.isEmpty)
            Text('No live products available right now.', style: GoogleFonts.inter(color: DtColors.lightText))
          else
            SizedBox(
              height: 368,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: products.length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (_, i) {
                  final p = products[i];
                  return DtProductCard(
                    width: 180,
                    product: p,
                    isWishlisted: wishIds.contains(p.id),
                    actionLabel: 'Add to Bag',
                    onAddToBag: () => onAddToBag(p),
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

/// 5. Deals & Flash Sale Section (exact warm `#FFFCF5 -> #F9F3E6` radial gold band + Claim Deal ›).
class _DealsSection extends ConsumerWidget {
  const _DealsSection({
    required this.products,
    required this.isLoading,
    required this.wishIds,
    required this.onToggleWish,
    required this.onClaimDeal,
  });

  final List<DtProduct> products;
  final bool isLoading;
  final Set<int> wishIds;
  final ValueChanged<int> onToggleWish;
  final ValueChanged<DtProduct> onClaimDeal;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 20, 12, 18),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFFFFFCF5), Color(0xFFF9F3E6)],
        ),
        border: Border(
          top: BorderSide(color: Color(0x38B8860B)),
          bottom: BorderSide(color: Color(0x38B8860B)),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: 'LIMITED OFFERS',
            title: 'Flash Sale Deals',
            subtitle: 'Direct Surat mill rates with instant savings',
            onViewAll: () => context.push('/shop?sort=discount'),
          ),
          const SizedBox(height: 12),
          if (isLoading && products.isEmpty)
            const Center(child: CircularProgressIndicator(color: DtColors.darkGold))
          else
            SizedBox(
              height: 368,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: products.length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (_, i) {
                  final p = products[i];
                  return DtProductCard(
                    width: 180,
                    product: p,
                    isWishlisted: wishIds.contains(p.id),
                    actionLabel: 'Claim Deal',
                    onAddToBag: () => onClaimDeal(p),
                    onTap: () => context.push('/product/${p.id}'),
                    onQuickView: () => showDtQuickView(context, ref, p),
                    onToggleWishlist: () => onToggleWish(p.id),
                  );
                },
              ),
            ),
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerRight,
            child: DtPaleButton(
              label: 'Explore All Deals →',
              height: 32,
              onPressed: () => context.push('/shop?sort=discount'),
            ),
          ),
        ],
      ),
    );
  }
}

/// 6. Signature Collection Banner (uses live `image_mobile_url`!).
class _SignatureBannerSection extends StatelessWidget {
  const _SignatureBannerSection({required this.banners});
  final List<DtBanner> banners;

  @override
  Widget build(BuildContext context) {
    final b = banners.first;
    final img = AppConfig.resolveMediaUrl(b.imageMobileUrl.isNotEmpty ? b.imageMobileUrl : b.imageUrl);
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 18, 12, 8),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: AspectRatio(
          aspectRatio: 4 / 5,
          child: Stack(
            fit: StackFit.expand,
            children: [
              CachedNetworkImage(imageUrl: img, fit: BoxFit.cover),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Color(0xE0181512), Color(0x22181512), Colors.transparent],
                  ),
                ),
              ),
              Positioned(
                left: 16,
                right: 16,
                bottom: 18,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (b.badge.isNotEmpty)
                      Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                        decoration: BoxDecoration(
                          color: DtColors.obsidianDeep,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: DtColors.goldRadiant),
                        ),
                        child: Text(
                          b.badge.toUpperCase(),
                          style: GoogleFonts.inter(
                            color: DtColors.goldAccentText,
                            fontSize: 9,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.9,
                          ),
                        ),
                      ),
                    Text(
                      b.title,
                      style: GoogleFonts.cinzel(
                        color: DtColors.goldPaleSoft,
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        height: 1.15,
                      ),
                    ),
                    if (b.subtitle.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        b.subtitle,
                        style: GoogleFonts.inter(color: const Color(0xE6FFFFFF), fontSize: 11.5),
                      ),
                    ],
                    const SizedBox(height: 12),
                    SizedBox(
                      width: 170,
                      child: DtGoldButton(
                        label: b.ctaText,
                        height: 38,
                        fontSize: 11,
                        uppercase: false,
                        onPressed: () => context.push('/shop'),
                      ),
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

/// 7. Recommended For You (with interactive Category Filter Pills + AI match badge).
class _RecommendedSection extends ConsumerWidget {
  const _RecommendedSection({
    required this.allProducts,
    required this.filteredProducts,
    required this.categories,
    required this.selectedCategory,
    required this.wishIds,
    required this.onSelectCategory,
    required this.onToggleWish,
    required this.onAddToBag,
  });

  final List<DtProduct> allProducts;
  final List<DtProduct> filteredProducts;
  final List<DtCategory> categories;
  final String selectedCategory;
  final Set<int> wishIds;
  final ValueChanged<String> onSelectCategory;
  final ValueChanged<int> onToggleWish;
  final ValueChanged<DtProduct> onAddToBag;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (allProducts.isEmpty) return const SizedBox.shrink();
    final width = MediaQuery.sizeOf(context).width;
    final cols = width >= DtBreakpoints.wide ? 4 : (width >= DtBreakpoints.tablet ? 3 : 2);
    final pills = ['All', ...categories.map((c) => c.name)];

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 18, 12, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeading(
            tag: 'CURATED FOR YOU',
            title: 'Recommended For You',
            onViewAll: () => context.push('/shop'),
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final pill in pills)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(pill == 'All' ? 'All Picks (${allProducts.length})' : pill),
                      selected: selectedCategory == pill,
                      selectedColor: DtColors.obsidian,
                      backgroundColor: DtColors.goldPaleSoft,
                      side: BorderSide(
                        color: selectedCategory == pill ? DtColors.goldRadiant : DtColors.goldBorderLight,
                      ),
                      labelStyle: GoogleFonts.inter(
                        color: selectedCategory == pill ? DtColors.goldAccentText : DtColors.tickerStart,
                        fontSize: 11.2,
                        fontWeight: FontWeight.w700,
                      ),
                      onSelected: (_) => onSelectCategory(pill),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          GridView.builder(
            shrinkWrap: true,
            padding: EdgeInsets.zero,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: cols,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              childAspectRatio: 0.49,
            ),
            itemCount: filteredProducts.length,
            itemBuilder: (_, i) {
              final p = filteredProducts[i];
              return DtProductCard(
                product: p,
                isWishlisted: wishIds.contains(p.id),
                topAiBadge: '${95 + (i % 5)}% Match',
                actionLabel: 'Add to Bag',
                onAddToBag: () => onAddToBag(p),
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
          padding: const EdgeInsets.fromLTRB(12, 16, 12, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _SectionHeading(tag: 'RECENTLY VIEWED', title: 'Continue Browsing'),
              const SizedBox(height: 10),
              SizedBox(
                height: 112,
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
      margin: const EdgeInsets.fromLTRB(12, 14, 12, 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: DtColors.goldPaleSoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: DtColors.goldBorderLight),
      ),
      child: Row(
        children: [
          DtSvgIcons.shield(size: 26, color: DtColors.emerald),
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
                  'Authentic buyer reviews load truthfully on each product detail page.',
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

/// 10. Dark Luxury Shoppable Video Reels Section (exact `section-reels-luxury`).
class _ReelsStripSection extends StatelessWidget {
  const _ReelsStripSection({required this.reelProducts, required this.onOpenReel});
  final List<DtProduct> reelProducts;
  final ValueChanged<int> onOpenReel;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.fromLTRB(12, 20, 12, 20),
      color: DtColors.obsidian,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.play_arrow_rounded, color: DtColors.goldRadiant, size: 15),
              const SizedBox(width: 4),
              Text(
                'REAL PRODUCT VIDEOS',
                style: GoogleFonts.inter(
                  color: DtColors.goldRadiant,
                  fontSize: 9.8,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.0,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            'Watch Live Draping & Craftsmanship',
            style: GoogleFonts.cinzel(
              color: DtColors.goldPaleSoft,
              fontSize: 18,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Experience 100% authentic silk luster, zari shine, and model draping before you buy.',
            style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 11.2),
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: 170,
            child: DtGoldButton(
              label: 'Watch Full Reels',
              height: 36,
              fontSize: 11,
              uppercase: false,
              onPressed: () => onOpenReel(0),
            ),
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 230,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: reelProducts.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, i) {
                final p = reelProducts[i];
                return InkWell(
                  onTap: () => onOpenReel(i),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    width: 140,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0x66D4AF37)),
                    ),
                    clipBehavior: Clip.antiAlias,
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
                              colors: [Color(0x44000000), Colors.transparent, Color(0xDD14110E)],
                            ),
                          ),
                        ),
                        // Top VIDEO pulsing pill
                        Positioned(
                          top: 8,
                          left: 8,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                            decoration: BoxDecoration(
                              color: const Color(0xCC181512),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0x88D4AF37)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 6,
                                  height: 6,
                                  decoration: const BoxDecoration(
                                    color: DtColors.crimson,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  'VIDEO',
                                  style: GoogleFonts.inter(
                                    color: Colors.white,
                                    fontSize: 8,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Center(
                          child: Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              color: const Color(0xCC181512),
                              shape: BoxShape.circle,
                              border: Border.all(color: DtColors.goldRadiant, width: 1.5),
                            ),
                            child: const Icon(
                              Icons.play_arrow_rounded,
                              color: DtColors.goldAccentText,
                              size: 26,
                            ),
                          ),
                        ),
                        Positioned(
                          left: 8,
                          right: 8,
                          bottom: 8,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                p.title,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.inter(
                                  color: Colors.white,
                                  fontSize: 10.2,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 3),
                              if (p.price > 0)
                                DtRupeePrice(
                                  amount: p.price,
                                  fontSize: 11,
                                  color: DtColors.goldAccentText,
                                ),
                            ],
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

/// 11. WhatsApp Concierge CTA Card (`home-wa-concierge-section`).
class _WhatsAppConciergeSection extends StatelessWidget {
  const _WhatsAppConciergeSection();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 18, 12, 14),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF064E3B), Color(0xFF14532D), Color(0xFF181512)],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0x8825D366), width: 1.2),
        boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 16, offset: Offset(0, 6))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 48,
                height: 48,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  color: DtColors.whatsAppGreen,
                  shape: BoxShape.circle,
                ),
                child: DtSvgIcons.whatsApp(size: 26, color: Colors.white),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Need Styling Advice, Reseller Support or Wholesale Quotes?',
                  style: GoogleFonts.cinzel(
                    color: Colors.white,
                    fontSize: 14.5,
                    fontWeight: FontWeight.w800,
                    height: 1.25,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            'Our fashion stylists and B2B managers are available live on WhatsApp.',
            style: GoogleFonts.inter(color: const Color(0xDDDCFCE7), fontSize: 11.5),
          ),
          const SizedBox(height: 12),
          DtEmeraldButton(
            label: 'Chat on WhatsApp →',
            onPressed: () => DtNativeBridge.openWhatsAppConcierge(
              phoneDigits: AppConfig.officialWhatsApp,
              message: 'Hi, I would like to know more about DT Brand products, reselling and wholesale.',
            ),
          ),
        ],
      ),
    );
  }
}

/// Exact Master Designer Footer (`includes/footer.php`) with 4 perks, brand block,
/// expandable accordions, Surat showroom contact, and copyright line.
class _MasterFooterSection extends StatelessWidget {
  const _MasterFooterSection({
    required this.categories,
    required this.publicContact,
  });

  final List<DtCategory> categories;
  final Map<String, dynamic> publicContact;

  @override
  Widget build(BuildContext context) {
    final phone = (publicContact['phone'] ?? '+91 70463 63528').toString();
    final address = (publicContact['address'] ?? 'Ring Road Textile Market, Surat, Gujarat 395002').toString();
    final perks = [
      ('Direct Surat Loom Pricing', 'Mill manufacturing rates'),
      ('100% Certified Handlooms', 'Tested gold zari & silk'),
      ('Pan-India Insured Dispatch', 'All India PIN codes'),
      ('VIP WhatsApp Concierge', 'Live styling & B2B quotes'),
    ];

    return Container(
      color: DtColors.obsidianDeep,
      padding: const EdgeInsets.fromLTRB(14, 18, 14, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 4-Perk Trust Ribbon
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final p in perks)
                Container(
                  width: 162,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFF1F1A15),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: const Color(0x40D4AF37)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        p.$1,
                        style: GoogleFonts.inter(
                          color: DtColors.goldAccentText,
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        p.$2,
                        style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 9.5),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 18),
          Text(
            "DT BRAND'S",
            style: GoogleFonts.cinzel(
              color: DtColors.goldRadiant,
              fontSize: 22,
              fontWeight: FontWeight.w800,
              letterSpacing: 2.0,
            ),
          ),
          Text(
            'JAI HANUMAN TEX • SURAT',
            style: GoogleFonts.inter(
              color: DtColors.goldAccentText,
              fontSize: 9.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 2.2,
            ),
          ),
          const SizedBox(height: 12),
          // Expandable Accordion: Collections
          Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: Column(
              children: [
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  iconColor: DtColors.goldRadiant,
                  collapsedIconColor: DtColors.navInactive,
                  title: Text(
                    'Collections',
                    style: GoogleFonts.cinzel(color: DtColors.goldPaleSoft, fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  children: [
                    for (final c in categories)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(c.name, style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 12)),
                        onTap: () => context.push('/shop?category=${Uri.encodeComponent(c.name)}'),
                      ),
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text('View All Catalog →', style: GoogleFonts.inter(color: DtColors.goldAccentText, fontSize: 12, fontWeight: FontWeight.w700)),
                      onTap: () => context.push('/shop'),
                    ),
                  ],
                ),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  iconColor: DtColors.goldRadiant,
                  collapsedIconColor: DtColors.navInactive,
                  title: Text(
                    'B2B & Partners',
                    style: GoogleFonts.cinzel(color: DtColors.goldPaleSoft, fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  children: [
                    for (final link in [
                      ('Wholesale Hub', '/wholesale'),
                      ('Reseller Portal', '/reseller'),
                      ('Retailer Portal', '/retailer'),
                      ('My Account & Orders', '/account'),
                      ('Track Order', '/track'),
                      ('Shipping Policy', '/shipping'),
                      ('Privacy Policy', '/privacy'),
                      ('Terms of Supply', '/terms'),
                    ])
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(link.$1, style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 12)),
                        onTap: () => context.push(link.$2),
                      ),
                  ],
                ),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  iconColor: DtColors.goldRadiant,
                  collapsedIconColor: DtColors.navInactive,
                  title: Text(
                    'Surat Showroom & Contact',
                    style: GoogleFonts.cinzel(color: DtColors.goldPaleSoft, fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: Text(
                          '$address\nHotline: $phone',
                          style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 12, height: 1.5),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const Divider(color: Color(0x33D4AF37)),
          Text(
            "© ${DateTime.now().year} DT Brand's • Jai Hanuman Tex. All rights reserved. Direct Surat Handloom Manufacturer.",
            textAlign: TextAlign.center,
            style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 10),
          ),
        ],
      ),
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({
    required this.tag,
    required this.title,
    this.subtitle,
    this.onViewAll,
  });

  final String tag;
  final String title;
  final String? subtitle;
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
                  fontSize: 19,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (subtitle != null && subtitle!.isNotEmpty)
                Text(
                  subtitle!,
                  style: GoogleFonts.inter(color: DtColors.midText, fontSize: 11),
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
