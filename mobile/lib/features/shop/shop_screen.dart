import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_bottom_bars.dart';
import '../../shared/chrome/dt_headers.dart';
import '../../shared/chrome/dt_master_footer.dart';
import '../../shared/overlays/dt_extra_overlays.dart';
import '../../shared/overlays/dt_overlays.dart';
import '../../shared/widgets/dt_product_card.dart';

/// 100% faithful native Flutter port of `shop.php`:
/// - `shopheader.php` header with inline expandable search & gold attached subnav
/// - 3-Slide Hero Promo Banner Slider (`Royal Banarasi & Kanjeevaram`, `Designer Anarkali & Kurtis`, `Velvet & Zardozi Lehengas`)
/// - Round Sub-Category Slider directly under the banner
/// - Active Filter Chips & Result Count Toolbar
/// - Live `/api/search.php` + category/price/sale/sort filtering
/// - `DtProductCard` grid with Wishlist, Quick View, Share & Add to Bag
/// - `DtMasterFooter` (`includes/footer.php`)
/// - `DtShopSmartBottomFooter` (`Filter`, `Sort By`, `Reels HOT`, `Wishlist`, `Account`)
class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({
    super.key,
    this.initialCategory = 'All',
    this.initialQuery = '',
    this.initialSort = '',
    this.saleOnly = false,
  });

  final String initialCategory;
  final String initialQuery;
  final String initialSort;
  final bool saleOnly;

  @override
  ConsumerState<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends ConsumerState<ShopScreen> {
  final _searchCtrl = TextEditingController();
  final _heroPageCtrl = PageController();
  Timer? _debounce;
  Timer? _heroTimer;
  CancelToken? _cancelToken;

  int _heroIdx = 0;
  late String _category;
  late String _sort;
  late bool _saleOnly;
  double? _maxPrice;
  bool _loading = false;
  List<DtProduct> _items = const [];
  String _error = '';

  static const _heroSlides = [
    (
      tag: 'FESTIVE SILK UTSAV',
      title: 'Royal Banarasi & Kanjeevaram',
      desc: 'Flat 25% OFF • Pure Zari Heritage Weaves',
      cta: 'Explore Sarees',
      cat: 'Saree',
      colors: [Color(0xFF2B2114), Color(0xFF6B4E1A)],
      asset: '/assets/images/product1.png',
    ),
    (
      tag: 'NEW SEASON DROP',
      title: 'Designer Anarkali & Kurtis',
      desc: 'From ₹1,499 • Pure Georgette & Cotton',
      cta: 'Shop Kurtis',
      cat: 'Kurti',
      colors: [Color(0xFF162721), Color(0xFF1F4E3D)],
      asset: '/assets/images/product5.png',
    ),
    (
      tag: 'ROYAL BRIDAL COUTURE',
      title: 'Velvet & Zardozi Lehengas',
      desc: 'Complimentary Custom Fit Available',
      cta: 'View Bridal',
      cat: 'Lehenga',
      colors: [Color(0xFF33141C), Color(0xFF6A1F2E)],
      asset: '/assets/images/product6.png',
    ),
  ];

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory.isEmpty ? 'All' : widget.initialCategory;
    _sort = widget.initialSort;
    _saleOnly = widget.saleOnly;
    _searchCtrl.text = widget.initialQuery;
    _heroTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_heroPageCtrl.hasClients) return;
      final next = (_heroIdx + 1) % _heroSlides.length;
      _heroPageCtrl.animateToPage(
        next,
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    });
    _loadCatalog();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _heroTimer?.cancel();
    _cancelToken?.cancel();
    _heroPageCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadCatalog() async {
    _cancelToken?.cancel();
    final token = CancelToken();
    _cancelToken = token;
    final q = _searchCtrl.text.trim();
    final role = ref.read(dtCurrentRoleProvider);

    setState(() {
      _loading = true;
      _error = '';
    });

    try {
      final repo = ref.read(dtCatalogRepoProvider);
      List<DtProduct> result;
      if (q.isNotEmpty) {
        final search = await repo.search(
          query: q,
          category: _category,
          role: role,
          cancelToken: token,
        );
        result = search.products;
      } else {
        result = await repo.fetchProducts(
          category: _category,
          sort: _sort,
          saleOnly: _saleOnly,
          role: role,
          cancelToken: token,
        );
      }
      if (_saleOnly) {
        result = result.where((p) => p.discountPercent > 0).toList();
      }
      if (_maxPrice != null) {
        result = result.where((p) => p.price <= _maxPrice!).toList();
      }
      if (_sort == 'price_asc') {
        result = [...result]..sort((a, b) => a.price.compareTo(b.price));
      } else if (_sort == 'price_desc') {
        result = [...result]..sort((a, b) => b.price.compareTo(a.price));
      } else if (_sort == 'discount') {
        result = [...result]..sort((a, b) => b.discountPercent.compareTo(a.discountPercent));
      }
      if (!mounted) return;
      setState(() => _items = result);
    } catch (e) {
      if (e is DioException && CancelToken.isCancel(e)) return;
      if (mounted) setState(() => _error = 'Could not load catalog. Pull down to retry.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _clearAllFilters() {
    setState(() {
      _category = 'All';
      _sort = '';
      _saleOnly = false;
      _maxPrice = null;
      _searchCtrl.clear();
    });
    _loadCatalog();
  }

  void _openFilterSheet() {
    showDtOverlaySheet<void>(
      context: context,
      ref: ref,
      overlayId: 'mfOverlay',
      builder: (ctx) {
        final cats = ref.read(dtContentProvider).valueOrNull?.categories.map((c) => c.name).toList() ??
            const ['Saree', 'Lehenga', 'Gown', 'Kurti'];
        final pricePresets = <(String, double?)>[
          ('All Prices', null),
          ('Under ₹2,000', 2000),
          ('Under ₹5,000', 5000),
          ('Under ₹10,000', 10000),
        ];
        return Container(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 22),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
            border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Text(
                      'FILTERS',
                      style: GoogleFonts.cinzel(
                        color: DtColors.darkGold,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const Spacer(),
                    TextButton(
                      onPressed: () {
                        Navigator.pop(ctx);
                        _clearAllFilters();
                      },
                      child: Text(
                        'Clear All',
                        style: GoogleFonts.inter(
                          color: DtColors.crimson,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  'CATEGORY',
                  style: GoogleFonts.inter(
                    color: DtColors.lightText,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.7,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final c in ['All', ...cats])
                      ChoiceChip(
                        label: Text(c),
                        selected: _category.toLowerCase() == c.toLowerCase(),
                        selectedColor: DtColors.goldPale,
                        side: BorderSide(
                          color: _category.toLowerCase() == c.toLowerCase()
                              ? DtColors.darkGold
                              : DtColors.softPlatinum,
                        ),
                        labelStyle: GoogleFonts.inter(
                          color: _category.toLowerCase() == c.toLowerCase()
                              ? DtColors.tickerStart
                              : DtColors.darkText,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                        ),
                        onSelected: (_) {
                          setState(() => _category = c);
                          Navigator.pop(ctx);
                          _loadCatalog();
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                Text(
                  'PRICE RANGE',
                  style: GoogleFonts.inter(
                    color: DtColors.lightText,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.7,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final p in pricePresets)
                      ChoiceChip(
                        label: Text(p.$1),
                        selected: _maxPrice == p.$2,
                        selectedColor: DtColors.goldPale,
                        side: BorderSide(
                          color: _maxPrice == p.$2 ? DtColors.darkGold : DtColors.softPlatinum,
                        ),
                        labelStyle: GoogleFonts.inter(
                          color: _maxPrice == p.$2 ? DtColors.tickerStart : DtColors.darkText,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                        ),
                        onSelected: (_) {
                          setState(() => _maxPrice = p.$2);
                          Navigator.pop(ctx);
                          _loadCatalog();
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    'Sale & Offer Items Only',
                    style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  value: _saleOnly,
                  activeColor: DtColors.darkGold,
                  onChanged: (v) {
                    setState(() => _saleOnly = v);
                    Navigator.pop(ctx);
                    _loadCatalog();
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _openSortSheet() {
    final options = <(String, String)>[
      ('', 'Latest Arrivals'),
      ('discount', 'Biggest Discount'),
      ('price_asc', 'Price: Low to High'),
      ('price_desc', 'Price: High to Low'),
    ];
    showDtOverlaySheet<void>(
      context: context,
      ref: ref,
      overlayId: 'sortOverlay',
      builder: (ctx) => Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 18),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                child: Text(
                  'SORT BY',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              for (final opt in options)
                ListTile(
                  title: Text(
                    opt.$2,
                    style: GoogleFonts.inter(
                      fontWeight: _sort == opt.$1 ? FontWeight.w800 : FontWeight.w600,
                      color: _sort == opt.$1 ? DtColors.darkGold : DtColors.headingInk,
                    ),
                  ),
                  trailing: _sort == opt.$1 ? const Icon(Icons.check, color: DtColors.darkGold) : null,
                  onTap: () {
                    setState(() => _sort = opt.$1);
                    Navigator.pop(ctx);
                    _loadCatalog();
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _addToBag(DtProduct p) async {
    final opId = 'shop-atc-${DateTime.now().microsecondsSinceEpoch}-${p.id}';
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
  }

  void _toggleWish(int productId) {
    final set = {...ref.read(dtWishlistIdsProvider)};
    final add = !set.contains(productId);
    if (add) {
      set.add(productId);
    } else {
      set.remove(productId);
    }
    ref.read(dtWishlistIdsProvider.notifier).state = set;
    ref.read(dtWishlistCountProvider.notifier).state = set.length;
    ref.read(dtCommerceRepoProvider).setWishlistItem(productId: productId, add: add).ignore();
  }

  @override
  Widget build(BuildContext context) {
    final content = ref.watch(dtContentProvider).valueOrNull;
    final categories = content?.categories ?? const <DtCategory>[];
    final wishIds = ref.watch(dtWishlistIdsProvider);
    final width = MediaQuery.sizeOf(context).width;
    final cols = width >= DtBreakpoints.wide
        ? 4
        : width >= DtBreakpoints.tablet
            ? 3
            : 2;
    final hasFilters = _category.toLowerCase() != 'all' ||
        _saleOnly ||
        _maxPrice != null ||
        _searchCtrl.text.trim().isNotEmpty;

    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Stack(
        children: [
          Column(
            children: [
              DtMasterHeader(
                isHome: false,
                activeCategory: _category,
                onCategoryTap: (cat) {
                  setState(() => _category = cat);
                  _loadCatalog();
                },
                onReelsTap: () => showDtReelsOverlay(context, ref, _items),
                onWishlistTap: () => showDtWishlistDrawer(context, ref),
                onCartTap: () => showDtCartDrawer(context, ref),
              ),
              Expanded(
                child: RefreshIndicator(
                  color: DtColors.darkGold,
                  onRefresh: _loadCatalog,
                  child: CustomScrollView(
                    slivers: [
                      // 1. Hero Promo Banner Slider (shop.php:121-181)
                      SliverToBoxAdapter(
                        child: _buildHeroPromoSlider(),
                      ),
                      // 2. Round Sub-Category Slider (shop.php:184-188)
                      if (categories.isNotEmpty)
                        SliverToBoxAdapter(
                          child: _buildRoundCategorySlider(categories),
                        ),
                      // 3. Inline Search Bar + Title / Count Toolbar
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      controller: _searchCtrl,
                                      onChanged: (_) {
                                        _debounce?.cancel();
                                        _debounce = Timer(const Duration(milliseconds: 350), _loadCatalog);
                                      },
                                      onSubmitted: (_) => _loadCatalog(),
                                      decoration: InputDecoration(
                                        isDense: true,
                                        filled: true,
                                        fillColor: Colors.white,
                                        hintText: 'Search silk sarees, SKUs, fabrics...',
                                        prefixIcon: Padding(
                                          padding: const EdgeInsets.all(10),
                                          child: DtSvgIcons.search(size: 16, color: DtColors.darkGold),
                                        ),
                                        border: OutlineInputBorder(
                                          borderRadius: BorderRadius.circular(10),
                                          borderSide: const BorderSide(color: DtColors.softPlatinum),
                                        ),
                                        focusedBorder: OutlineInputBorder(
                                          borderRadius: BorderRadius.circular(10),
                                          borderSide: const BorderSide(color: DtColors.goldRadiant, width: 1.8),
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  DtGoldButton(
                                    label: 'Go',
                                    height: 44,
                                    onPressed: _loadCatalog,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      "DT Brand's Ethnic Wear Collection",
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.cinzel(
                                        color: DtColors.headingInk,
                                        fontSize: 13.8,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: DtColors.goldPaleSoft,
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(color: DtColors.goldBorderLight),
                                    ),
                                    child: Text(
                                      '${_items.length} Styles',
                                      style: GoogleFonts.inter(
                                        color: DtColors.tickerStart,
                                        fontSize: 10,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              if (hasFilters) ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: [
                                    if (_category.toLowerCase() != 'all')
                                      _activeFilterChip(_category, () {
                                        setState(() => _category = 'All');
                                        _loadCatalog();
                                      }),
                                    if (_saleOnly)
                                      _activeFilterChip('Sale Only', () {
                                        setState(() => _saleOnly = false);
                                        _loadCatalog();
                                      }),
                                    if (_maxPrice != null)
                                      _activeFilterChip('Under ₹${_maxPrice!.round()}', () {
                                        setState(() => _maxPrice = null);
                                        _loadCatalog();
                                      }),
                                    if (_searchCtrl.text.trim().isNotEmpty)
                                      _activeFilterChip('"${_searchCtrl.text.trim()}"', () {
                                        _searchCtrl.clear();
                                        _loadCatalog();
                                      }),
                                    GestureDetector(
                                      onTap: _clearAllFilters,
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
                                        child: Text(
                                          'Clear All',
                                          style: GoogleFonts.inter(
                                            color: DtColors.crimson,
                                            fontSize: 10.6,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                      // 4. Product Grid / Loading / Error / Empty State
                      if (_loading)
                        const SliverFillRemaining(
                          hasScrollBody: false,
                          child: Center(
                            child: Padding(
                              padding: EdgeInsets.all(32),
                              child: CircularProgressIndicator(color: DtColors.darkGold),
                            ),
                          ),
                        )
                      else if (_error.isNotEmpty)
                        SliverToBoxAdapter(
                          child: Padding(
                            padding: const EdgeInsets.all(28),
                            child: Column(
                              children: [
                                Text(_error, style: GoogleFonts.inter(color: DtColors.crimson)),
                                const SizedBox(height: 10),
                                DtPaleButton(label: 'Retry', onPressed: _loadCatalog),
                              ],
                            ),
                          ),
                        )
                      else if (_items.isEmpty)
                        SliverToBoxAdapter(
                          child: Container(
                            margin: const EdgeInsets.all(16),
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: DtColors.goldBorderLight),
                            ),
                            child: Column(
                              children: [
                                Text(
                                  'No Matching Products',
                                  style: GoogleFonts.cinzel(
                                    color: DtColors.headingInk,
                                    fontSize: 16,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  "We couldn't find any items matching your selected filter criteria.",
                                  textAlign: TextAlign.center,
                                  style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12),
                                ),
                                const SizedBox(height: 14),
                                DtGoldButton(
                                  label: 'Clear All Filters',
                                  onPressed: _clearAllFilters,
                                ),
                              ],
                            ),
                          ),
                        )
                      else
                        SliverPadding(
                          padding: const EdgeInsets.fromLTRB(12, 6, 12, 18),
                          sliver: SliverGrid(
                            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: cols,
                              crossAxisSpacing: 10,
                              mainAxisSpacing: 10,
                              childAspectRatio: 0.49,
                            ),
                            delegate: SliverChildBuilderDelegate(
                              (_, i) {
                                final p = _items[i];
                                return DtProductCard(
                                  product: p,
                                  isWishlisted: wishIds.contains(p.id),
                                  actionLabel: 'Add to Bag',
                                  onAddToBag: () => _addToBag(p),
                                  onShare: () => showDtSmartShareModal(context, ref, p),
                                  onTap: () => context.push('/product/${p.id}'),
                                  onQuickView: () => showDtQuickView(context, ref, p),
                                  onToggleWishlist: () => _toggleWish(p.id),
                                );
                              },
                              childCount: _items.length,
                            ),
                          ),
                        ),
                      // 5. Master Footer (includes/footer.php)
                      SliverToBoxAdapter(
                        child: DtMasterFooter(
                          categories: categories,
                          publicContact: content?.publicContact ?? const {},
                        ),
                      ),
                      SliverToBoxAdapter(
                        child: Container(height: 92, color: DtColors.obsidianDeep),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          Align(
            alignment: Alignment.bottomCenter,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DtCompareDock(catalog: _items),
                DtShopSmartBottomFooter(
                  onFilterTap: _openFilterSheet,
                  onSortTap: _openSortSheet,
                  onReelsTap: () => showDtReelsOverlay(context, ref, _items),
                  onWishlistTap: () => showDtWishlistDrawer(context, ref),
                  onAccountTap: () => context.push('/account'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeroPromoSlider() {
    return Container(
      height: 152,
      margin: const EdgeInsets.fromLTRB(12, 10, 12, 6),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: Stack(
          children: [
            PageView.builder(
              controller: _heroPageCtrl,
              itemCount: _heroSlides.length,
              onPageChanged: (i) => setState(() => _heroIdx = i),
              itemBuilder: (_, i) {
                final s = _heroSlides[i];
                return InkWell(
                  onTap: () {
                    setState(() => _category = s.cat);
                    _loadCatalog();
                  },
                  child: Container(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.centerLeft,
                        end: Alignment.centerRight,
                        colors: s.colors,
                      ),
                      border: Border.all(color: const Color(0x59D4AF37)),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          flex: 3,
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(14, 14, 8, 14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: const Color(0x2BD4AF37),
                                    borderRadius: BorderRadius.circular(4),
                                    border: Border.all(color: const Color(0x66D4AF37)),
                                  ),
                                  child: Text(
                                    s.tag,
                                    style: GoogleFonts.inter(
                                      color: DtColors.goldAccentText,
                                      fontSize: 7.8,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 0.6,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  s.title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.cinzel(
                                    color: Colors.white,
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                    height: 1.15,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  s.desc,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.inter(
                                    color: const Color(0xDDE2E8F0),
                                    fontSize: 10.2,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                  decoration: BoxDecoration(
                                    gradient: DtGradients.goldButton,
                                    borderRadius: BorderRadius.circular(7),
                                  ),
                                  child: Text(
                                    '${s.cta} →',
                                    style: GoogleFonts.inter(
                                      color: DtColors.headingInk,
                                      fontSize: 9.8,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Expanded(
                          flex: 2,
                          child: SizedBox.expand(
                            child: CachedNetworkImage(
                              imageUrl: AppConfig.resolveMediaUrl(s.asset),
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) => const ColoredBox(color: Color(0x22000000)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 7,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  for (var i = 0; i < _heroSlides.length; i++)
                    Container(
                      width: _heroIdx == i ? 16 : 6,
                      height: 6,
                      margin: const EdgeInsets.symmetric(horizontal: 3),
                      decoration: BoxDecoration(
                        color: _heroIdx == i ? DtColors.goldRadiant : const Color(0x80FFFFFF),
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildRoundCategorySlider(List<DtCategory> categories) {
    return SizedBox(
      height: 86,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        itemCount: categories.length + 1,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (_, i) {
          final isAll = i == 0;
          final label = isAll ? 'All' : categories[i - 1].name;
          final img = isAll ? '' : AppConfig.resolveMediaUrl(categories[i - 1].image);
          final active = _category.toLowerCase() == label.toLowerCase();
          return GestureDetector(
            onTap: () {
              setState(() => _category = label);
              _loadCatalog();
            },
            child: SizedBox(
              width: 58,
              child: Column(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: active
                          ? const LinearGradient(colors: [DtColors.goldRadiant, DtColors.darkGold])
                          : null,
                      border: active ? null : Border.all(color: DtColors.goldBorderLight),
                    ),
                    child: ClipOval(
                      child: isAll
                          ? Container(
                              color: DtColors.obsidian,
                              alignment: Alignment.center,
                              child: DtSvgIcons.sparkles(size: 18, color: DtColors.goldRadiant),
                            )
                          : (img.isNotEmpty
                              ? CachedNetworkImage(imageUrl: img, fit: BoxFit.cover)
                              : Container(color: DtColors.goldPaleSoft)),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.inter(
                      color: active ? DtColors.darkGold : DtColors.darkText,
                      fontSize: 9.8,
                      fontWeight: active ? FontWeight.w800 : FontWeight.w600,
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

  Widget _activeFilterChip(String label, VoidCallback onRemove) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: DtColors.goldPaleSoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: DtColors.goldRadiant),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: GoogleFonts.inter(
              color: DtColors.tickerStart,
              fontSize: 10.2,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: onRemove,
            child: DtSvgIcons.close(size: 10, color: DtColors.tickerStart),
          ),
        ],
      ),
    );
  }
}
