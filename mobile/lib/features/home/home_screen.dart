import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_original_modals.dart';
import '../../design_system/components/dt_product_card.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/content.dart';
import '../../domain/models/product.dart';

/// Native storefront home mirroring dtecc/index.php section by section.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen>
    with AutomaticKeepAliveClientMixin {
  final PageController _heroController = PageController();
  int _heroIndex = 0;
  Timer? _heroTimer;
  Timer? _dealTimer;
  Duration _dealRemaining = const Duration(hours: 6, minutes: 42, seconds: 19);
  String _reviewTab = 'All';

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _heroTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_heroController.hasClients) return;
      final next = (_heroIndex + 1) % 2;
      _heroController.animateToPage(
        next,
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeOutCubic,
      );
    });
    _dealTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {
        if (_dealRemaining.inSeconds > 0) {
          _dealRemaining -= const Duration(seconds: 1);
        } else {
          _dealRemaining = const Duration(hours: 12);
        }
      });
    });
  }

  @override
  void dispose() {
    _heroTimer?.cancel();
    _dealTimer?.cancel();
    _heroController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final loc = AppLocalizations.of(context);
    final homeAsync = ref.watch(homeContentProvider);
    final recentlyViewed = ref.watch(recentlyViewedProvider);
    final onlineAsync = ref.watch(onlineStatusProvider);
    final config = ref.watch(appConfigProvider);
    final isOffline = onlineAsync.value == false;
    final subnavCats = homeAsync.value?.categories.map((c) => c.name).toList() ?? const ['Saree', 'Lehenga', 'Gown', 'Kurti'];

    return Scaffold(
      drawer: DtOriginalMenuDrawer(
        onOpenReels: () => DtOriginalReelsModal.show(
          context,
          homeAsync.value?.featuredProducts ?? const [],
        ),
      ),
      body: Builder(
        builder: (scaffoldCtx) => SafeArea(
          bottom: false,
          child: Column(
            children: [
              // Original Header 1: Top Ticker + Master Header
              DtOriginalTopTicker(
                announcements: homeAsync.value?.announcements
                        .map((e) => e.text)
                        .where((e) => e.isNotEmpty)
                        .toList() ??
                    const [],
              ),
              DtOriginalHeader1(
                onMenuTap: () => Scaffold.of(scaffoldCtx).openDrawer(),
              ),
              // Original Header 2: Attached Gold Subnav
              DtOriginalHeader2Subnav(
                categories: subnavCats,
                activeCategory: 'All',
                onSelectCategory: (cat) => context.go(
                  cat == 'All' ? '/shop' : '/shop?category=${Uri.encodeComponent(cat)}',
                ),
                onOpenReels: () => DtOriginalReelsModal.show(
                  context,
                  homeAsync.value?.featuredProducts ?? const [],
                ),
              ),
              if (isOffline || (homeAsync.value?.isFromCache ?? false))
                DtOfflineBanner(
                  message: loc.tr('offline_banner'),
                  onRetry: () => ref.invalidate(homeContentProvider),
                ),
            Expanded(
              child: RefreshIndicator(
                color: DtColors.goldPrimary,
                onRefresh: () async {
                  ref.invalidate(homeContentProvider);
                  await ref.read(homeContentProvider.future);
                },
                child: homeAsync.when(
                  loading: () => ListView(
                    children: const [
                      SizedBox(height: 12),
                      DtGridSkeleton(itemCount: 6),
                    ],
                  ),
                  error: (err, _) => ListView(
                    children: [
                      const SizedBox(height: 60),
                      DtErrorState(
                        message: err.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''),
                        onRetry: () => ref.invalidate(homeContentProvider),
                      ),
                    ],
                  ),
                  data: (home) => CustomScrollView(
                    slivers: [
                      SliverToBoxAdapter(child: _buildHeroSlider(context, home, config.apiBaseUrl)),
                      const SliverToBoxAdapter(child: SizedBox(height: 14)),
                      SliverToBoxAdapter(child: _buildQuickAccessRow(context)),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      SliverToBoxAdapter(
                        child: DtSectionHeader(
                          tag: 'CURATED WEAVES',
                          title: loc.tr('shop_by_category'),
                          actionLabel: loc.tr('view_all'),
                          onAction: () => context.go('/shop'),
                        ),
                      ),
                      const SliverToBoxAdapter(child: SizedBox(height: 10)),
                      SliverToBoxAdapter(child: _buildCategoryRail(context, home.categories)),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      SliverToBoxAdapter(
                        child: DtSectionHeader(
                          tag: 'MOST LOVED',
                          title: loc.tr('trending_now'),
                          actionLabel: loc.tr('view_all'),
                          onAction: () => context.go('/shop'),
                        ),
                      ),
                      const SliverToBoxAdapter(child: SizedBox(height: 10)),
                      SliverToBoxAdapter(
                        child: _buildHorizontalProductRail(
                          context,
                          home.featuredProducts.take(10).toList(),
                        ),
                      ),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      SliverToBoxAdapter(child: _buildDealOfDay(context, home.featuredProducts)),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      SliverToBoxAdapter(child: _buildSignatureCollections(context)),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      SliverToBoxAdapter(
                        child: DtSectionHeader(
                          tag: 'RECOMMENDED FOR YOU',
                          title: loc.tr('new_arrivals'),
                          actionLabel: loc.tr('view_all'),
                          onAction: () => context.go('/shop'),
                        ),
                      ),
                      const SliverToBoxAdapter(child: SizedBox(height: 10)),
                      _buildFeaturedGrid(context, home.featuredProducts),
                      const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      if (recentlyViewed.isNotEmpty) ...[
                        SliverToBoxAdapter(
                          child: DtSectionHeader(
                            tag: 'YOUR HISTORY',
                            title: 'Recently Viewed',
                            actionLabel: 'Clear',
                            onAction: () => ref.read(recentlyViewedProvider.notifier).clear(),
                          ),
                        ),
                        const SliverToBoxAdapter(child: SizedBox(height: 10)),
                        SliverToBoxAdapter(
                          child: _buildHorizontalProductRail(context, recentlyViewed),
                        ),
                        const SliverToBoxAdapter(child: SizedBox(height: 22)),
                      ],
                      SliverToBoxAdapter(child: _buildUspStrip()),
                      const SliverToBoxAdapter(child: SizedBox(height: 18)),
                      SliverToBoxAdapter(child: _buildVerifiedFeedbackSection(context)),
                      const SliverToBoxAdapter(child: SizedBox(height: 18)),
                      SliverToBoxAdapter(child: _buildReelsPreviewRail(context, home.featuredProducts)),
                      const SliverToBoxAdapter(child: SizedBox(height: 18)),
                      SliverToBoxAdapter(child: _buildWhatsAppConcierge(context, config.whatsappNumber)),
                      const SliverToBoxAdapter(child: SizedBox(height: 24)),
                      const SliverToBoxAdapter(child: DtOriginalMasterFooter()),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      ),
    );
  }

  Widget _buildVerifiedFeedbackSection(BuildContext context) {
    final tabs = ['All', 'Retailer', 'Reseller', 'Wholesale'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const DtSectionHeader(
          tag: 'REAL VOICES',
          title: 'Verified Buyer Feedback',
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 40,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            itemCount: tabs.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (_, i) => DtPalePillButton(
              label: tabs[i],
              selected: _reviewTab == tabs[i],
              onPressed: () => setState(() => _reviewTab = tabs[i]),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Container(
          margin: const EdgeInsets.symmetric(horizontal: 14),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: DtColors.bgCard,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.45)),
          ),
          child: Row(
            children: [
              const Icon(Icons.verified_rounded, color: DtColors.success, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  _reviewTab == 'All'
                      ? 'Verified reviews appear here once approved on our server. Open any product to read or submit a review.'
                      : '$_reviewTab feedback loads from approved server reviews for this trade channel.',
                  style: const TextStyle(fontSize: 12.5, color: DtColors.slateText),
                ),
              ),
              TextButton(
                onPressed: () => context.go('/shop'),
                child: const Text('Browse', style: TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildReelsPreviewRail(BuildContext context, List<Product> products) {
    if (products.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DtSectionHeader(
          tag: 'VIDEO LOOKBOOK',
          title: 'Reels & Video Feed',
          actionLabel: 'Watch All',
          onAction: () => DtOriginalReelsModal.show(context, products),
        ),
        const SizedBox(height: 10),
        SizedBox(
          height: 200,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            itemCount: products.take(8).length,
            separatorBuilder: (_, _) => const SizedBox(width: 10),
            itemBuilder: (ctx, i) {
              final p = products[i];
              return GestureDetector(
                onTap: () => DtOriginalReelsModal.show(ctx, products, initialIndex: i),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: SizedBox(
                    width: 122,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Image.asset('assets/images/product${(i % 8) + 1}.webp', fit: BoxFit.cover),
                        Container(
                          decoration: const BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [Colors.transparent, Color(0xCC14110E)],
                            ),
                          ),
                        ),
                        const Center(
                          child: CircleAvatar(
                            radius: 18,
                            backgroundColor: Color(0xAA14110E),
                            child: Icon(Icons.play_arrow_rounded, color: Color(0xFFD4AF37), size: 22),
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
                            style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w700),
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
    );
  }

  Widget _buildHeroSlider(BuildContext context, HomeContent home, String baseUrl) {
    final slides = home.banners.isNotEmpty
        ? home.banners
        : const [
            BannerItem(
              id: 1,
              title: 'Curated. Fresh.\nAlways on Trend.',
              subtitle: 'Handpicked Surat Silk Sarees, Kurtis & Festive Lehengas',
              imageUrl: '',
              ctaText: 'Shop Collection',
              targetUrl: '/shop',
              badge: 'NEW 2026 EDIT',
            ),
            BannerItem(
              id: 2,
              title: 'Surat Factory Rates.\nZero Middlemen.',
              subtitle: 'Direct Mill Pricing for Wholesalers, Retailers & Resellers',
              imageUrl: '',
              ctaText: 'Explore Wholesale',
              targetUrl: '/wholesale',
              badge: 'MILL DIRECT B2B',
            ),
          ];

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
      child: SizedBox(
        height: 220,
        child: Stack(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(DtRadius.lg),
              child: PageView.builder(
                controller: _heroController,
                itemCount: slides.length,
                onPageChanged: (i) => setState(() => _heroIndex = i),
                itemBuilder: (context, index) {
                  final slide = slides[index];
                  final assetFallback = index.isEven
                      ? 'assets/images/hero-banner-mobile.png'
                      : 'assets/images/banner-wholesale.png';
                  final remoteUrl = slide.imageUrl.startsWith('http')
                      ? slide.imageUrl
                      : (slide.imageUrl.isNotEmpty ? '$baseUrl${slide.imageUrl.startsWith('/') ? '' : '/'}${slide.imageUrl}' : '');

                  return Stack(
                    fit: StackFit.expand,
                    children: [
                      remoteUrl.isNotEmpty
                          ? CachedNetworkImage(
                              imageUrl: remoteUrl,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) => Image.asset(assetFallback, fit: BoxFit.cover),
                            )
                          : Image.asset(assetFallback, fit: BoxFit.cover),
                      Container(
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.centerLeft,
                            end: Alignment.centerRight,
                            colors: [Color(0xD914110E), Color(0x8014110E), Color(0x2014110E)],
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            if (slide.badge != null && slide.badge!.isNotEmpty)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: DtColors.goldRadiant,
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  slide.badge!,
                                  style: const TextStyle(
                                    fontSize: 9.5,
                                    fontWeight: FontWeight.w900,
                                    color: DtColors.obsidianDeep,
                                    letterSpacing: 0.7,
                                  ),
                                ),
                              ),
                            const SizedBox(height: 8),
                            Text(
                              slide.title,
                              maxLines: 2,
                              style: const TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                height: 1.12,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              slide.subtitle,
                              maxLines: 2,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFFEAE3D5),
                              ),
                            ),
                            const SizedBox(height: 12),
                            DtGoldButton(
                              label: slide.ctaText,
                              height: 36,
                              expand: false,
                              onPressed: () {
                                if (slide.targetUrl.contains('wholesale')) {
                                  context.push('/wholesale');
                                } else if (slide.targetUrl.contains('reseller')) {
                                  context.push('/reseller');
                                } else {
                                  context.go('/shop');
                                }
                              },
                            ),
                          ],
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
            Positioned(
              bottom: 10,
              right: 14,
              child: Row(
                children: List.generate(
                  slides.length,
                  (i) => AnimatedContainer(
                    duration: const Duration(milliseconds: 250),
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    width: i == _heroIndex ? 20 : 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: i == _heroIndex ? DtColors.goldRadiant : Colors.white54,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickAccessRow(BuildContext context) {
    final items = [
      (title: 'Shop\nCollection', icon: Icons.storefront_rounded, route: '/shop', go: true),
      (title: 'Start\nReselling', icon: Icons.trending_up_rounded, route: '/reseller', go: false),
      (title: 'Buy\nWholesale', icon: Icons.inventory_2_outlined, route: '/wholesale', go: false),
      (title: 'Track\nOrder', icon: Icons.local_shipping_outlined, route: '/track', go: false),
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: Row(
        children: items
            .map(
              (item) => Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: InkWell(
                    onTap: () => item.go ? context.go(item.route) : context.push(item.route),
                    borderRadius: BorderRadius.circular(DtRadius.md),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
                      decoration: BoxDecoration(
                        color: DtColors.bgCard,
                        borderRadius: BorderRadius.circular(DtRadius.md),
                        border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.4)),
                      ),
                      child: Column(
                        children: [
                          Container(
                            width: 36,
                            height: 36,
                            decoration: const BoxDecoration(
                              color: DtColors.goldPale,
                              shape: BoxShape.circle,
                            ),
                            child: Icon(item.icon, size: 19, color: DtColors.goldPrimary),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            item.title,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                              color: DtColors.obsidian,
                              height: 1.15,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            )
            .toList(),
      ),
    );
  }

  Widget _buildCategoryRail(BuildContext context, List<CategoryItem> cats) {
    final fallbackCats = [
      const CategoryItem(name: 'Sarees', slug: 'Saree'),
      const CategoryItem(name: 'Kurtis', slug: 'Kurti'),
      const CategoryItem(name: 'Lehengas', slug: 'Lehenga'),
      const CategoryItem(name: 'Gowns', slug: 'Gown'),
      const CategoryItem(name: 'Silk Sets', slug: 'Silk'),
      const CategoryItem(name: 'Bridal', slug: 'Bridal'),
    ];
    final items = cats.isNotEmpty ? cats : fallbackCats;

    return SizedBox(
      height: 104,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        itemCount: items.length,
        separatorBuilder: (_, __) => const SizedBox(width: 14),
        itemBuilder: (context, idx) {
          final cat = items[idx];
          final assetImg = 'assets/images/product${(idx % 8) + 1}.webp';
          return InkWell(
            onTap: () => context.go('/shop?category=${Uri.encodeComponent(cat.name)}'),
            borderRadius: BorderRadius.circular(DtRadius.md),
            child: SizedBox(
              width: 72,
              child: Column(
                children: [
                  Container(
                    width: 66,
                    height: 66,
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: DtColors.goldGradient,
                    ),
                    child: ClipOval(
                      child: Image.asset(assetImg, fit: BoxFit.cover),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    cat.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      color: DtColors.obsidian,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildHorizontalProductRail(BuildContext context, List<Product> products) {
    if (products.isEmpty) {
      return const Padding(
        padding: EdgeInsets.symmetric(horizontal: 16),
        child: Text('New designs arriving shortly.', style: TextStyle(color: DtColors.mutedText)),
      );
    }
    return SizedBox(
      height: 272,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        itemCount: products.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (context, idx) {
          final p = products[idx];
          return SizedBox(
            width: 170,
            child: DtProductCard(
              product: p,
              onTap: () => context.push('/product/${p.id}', extra: p),
              onAddToCart: () => _quickAdd(context, p),
            ),
          );
        },
      ),
    );
  }

  Widget _buildDealOfDay(BuildContext context, List<Product> products) {
    final hrs = _dealRemaining.inHours.toString().padLeft(2, '0');
    final mins = (_dealRemaining.inMinutes % 60).toString().padLeft(2, '0');
    final secs = (_dealRemaining.inSeconds % 60).toString().padLeft(2, '0');

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: DtColors.obsidianGoldGradient,
        borderRadius: BorderRadius.circular(DtRadius.lg),
        border: Border.all(color: DtColors.goldPrimary, width: 1.2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'FLASH OFFER',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        color: DtColors.goldRadiant,
                        letterSpacing: 1.1,
                      ),
                    ),
                    Text(
                      'Deal of the Day',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
              ),
              _timeBox(hrs),
              const Text(' : ', style: TextStyle(color: DtColors.goldRadiant, fontWeight: FontWeight.w800)),
              _timeBox(mins),
              const Text(' : ', style: TextStyle(color: DtColors.goldRadiant, fontWeight: FontWeight.w800)),
              _timeBox(secs),
            ],
          ),
          const SizedBox(height: 12),
          if (products.isNotEmpty)
            SizedBox(
              height: 92,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: products.take(6).length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (context, idx) {
                  final p = products[idx];
                  return InkWell(
                    onTap: () => context.push('/product/${p.id}', extra: p),
                    borderRadius: BorderRadius.circular(DtRadius.sm),
                    child: Container(
                      width: 220,
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: DtColors.darkCard,
                        borderRadius: BorderRadius.circular(DtRadius.sm),
                        border: Border.all(color: DtColors.goldPrimary.withValues(alpha: 0.4)),
                      ),
                      child: Row(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: Image.asset(
                              'assets/images/product${(idx % 8) + 1}.webp',
                              width: 68,
                              height: 76,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  p.title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  DtFormatters.inr(p.displayPrice),
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w800,
                                    color: DtColors.goldLight,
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
        ],
      ),
    );
  }

  Widget _timeBox(String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
      decoration: BoxDecoration(
        color: DtColors.goldRadiant,
        borderRadius: BorderRadius.circular(5),
      ),
      child: Text(
        value,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w900,
          color: DtColors.obsidianDeep,
        ),
      ),
    );
  }

  Widget _buildSignatureCollections(BuildContext context) {
    final cards = [
      (title: 'Bridal Heritage', subtitle: 'Zardozi & Velvet Lehengas', img: 'assets/images/product4.webp', q: 'Lehenga'),
      (title: 'Festive Silks', subtitle: 'Banarasi & Kanjivaram Weaves', img: 'assets/images/product6.webp', q: 'Silk'),
      (title: 'Party Wear', subtitle: 'Organza & Designer Kurtis', img: 'assets/images/product8.webp', q: 'Kurti'),
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: Row(
        children: cards
            .map(
              (c) => Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: InkWell(
                    onTap: () => context.go('/shop?q=${Uri.encodeComponent(c.q)}'),
                    borderRadius: BorderRadius.circular(DtRadius.md),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(DtRadius.md),
                      child: SizedBox(
                        height: 148,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Image.asset(c.img, fit: BoxFit.cover),
                            Container(
                              decoration: const BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [Colors.transparent, Color(0xDD14110E)],
                                ),
                              ),
                            ),
                            Positioned(
                              left: 8,
                              right: 8,
                              bottom: 10,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    c.title,
                                    style: const TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w800,
                                      color: Colors.white,
                                    ),
                                  ),
                                  Text(
                                    c.subtitle,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 9.5,
                                      color: DtColors.goldPale,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            )
            .toList(),
      ),
    );
  }

  Widget _buildFeaturedGrid(BuildContext context, List<Product> products) {
    final width = MediaQuery.sizeOf(context).width;
    final cols = DtBreakpoints.gridColumns(width);
    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      sliver: SliverGrid(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: cols,
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: 0.63,
        ),
        delegate: SliverChildBuilderDelegate(
          (context, index) {
            final p = products[index];
            return DtProductCard(
              product: p,
              onTap: () => context.push('/product/${p.id}', extra: p),
              onAddToCart: () => _quickAdd(context, p),
            );
          },
          childCount: products.length.clamp(0, 12),
        ),
      ),
    );
  }

  Widget _buildUspStrip() {
    final usps = [
      (Icons.verified_outlined, '100% Authentic\nHandlooms'),
      (Icons.factory_outlined, 'Direct Surat\nLoom Pricing'),
      (Icons.local_shipping_outlined, 'Pan-India\nInsured Dispatch'),
      (Icons.support_agent_rounded, 'VIP WhatsApp\nConcierge'),
    ];
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: DtColors.goldPale,
        borderRadius: BorderRadius.circular(DtRadius.md),
        border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.5)),
      ),
      child: Row(
        children: usps
            .map(
              (u) => Expanded(
                child: Column(
                  children: [
                    Icon(u.$1, size: 22, color: DtColors.goldPrimary),
                    const SizedBox(height: 4),
                    Text(
                      u.$2,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        color: DtColors.obsidian,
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

  Widget _buildWhatsAppConcierge(BuildContext context, String waPhone) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: DtColors.bgCard,
        borderRadius: BorderRadius.circular(DtRadius.lg),
        border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.5)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              DtStatusPill.success('LIVE CONCIERGE'),
              const Spacer(),
              const Text(
                '10 AM – 8 PM IST',
                style: TextStyle(fontSize: 11, color: DtColors.mutedText),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Text(
            'Need Bulk Rates or Styling Help?',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: DtColors.obsidian),
          ),
          const SizedBox(height: 4),
          const Text(
            'Connect directly with our Surat master desk on WhatsApp or ask DT AI Assistant.',
            style: TextStyle(fontSize: 12.5, color: DtColors.slateText),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: DtEmeraldButton(
                  label: 'WhatsApp Us',
                  height: 40,
                  onPressed: () => NativeServices.openWhatsApp(
                    phone: waPhone,
                    message: "Hello DT Brand's! I would like assistance with your catalogue.",
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: DtDarkButton(
                  label: 'AI Assistant',
                  icon: Icons.auto_awesome_rounded,
                  height: 40,
                  onPressed: () => context.push('/ai-help'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _quickAdd(BuildContext context, Product p) async {
    final err = await ref.read(cartProvider.notifier).addItem(
          product: p,
          quantity: p.moqSingle > 0 ? p.moqSingle : 1,
        );
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(err ?? '${p.title} added to bag.'),
        action: err == null
            ? SnackBarAction(
                label: 'View Bag',
                textColor: DtColors.goldRadiant,
                onPressed: () => context.go('/cart'),
              )
            : null,
      ),
    );
  }
}
