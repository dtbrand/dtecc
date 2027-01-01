import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_bottom_bars.dart';
import '../../shared/chrome/dt_headers.dart';
import '../../shared/overlays/dt_extra_overlays.dart';
import '../../shared/overlays/dt_overlays.dart';
import '../../shared/widgets/dt_product_card.dart';

/// Native port of shop.php with live /api/search.php, category/sort/sale filters,
/// and Shop Smart Mobile Bottom Footer (Filter, Sort By, Reels HOT, Wishlist, Account).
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
  Timer? _debounce;
  CancelToken? _cancelToken;

  late String _category;
  late String _sort;
  late bool _saleOnly;
  bool _loading = false;
  List<DtProduct> _items = const [];
  String _error = '';

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory.isEmpty ? 'All' : widget.initialCategory;
    _sort = widget.initialSort;
    _saleOnly = widget.saleOnly;
    _searchCtrl.text = widget.initialQuery;
    _loadCatalog();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _cancelToken?.cancel();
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

  void _openFilterSheet() {
    showDtOverlaySheet<void>(
      context: context,
      ref: ref,
      overlayId: 'mfOverlay',
      builder: (ctx) {
        final cats = ref.read(dtContentProvider).valueOrNull?.categories.map((c) => c.name).toList() ??
            const ['Saree', 'Lehenga', 'Gown', 'Kurti'];
        return Container(
          padding: const EdgeInsets.all(18),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'FILTER CATALOG',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final c in ['All', ...cats])
                      ChoiceChip(
                        label: Text(c),
                        selected: _category.toLowerCase() == c.toLowerCase(),
                        selectedColor: DtColors.goldPale,
                        onSelected: (_) {
                          setState(() => _category = c);
                          Navigator.pop(ctx);
                          _loadCatalog();
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Sale & Offer Items Only'),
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
        padding: const EdgeInsets.all(16),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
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

  @override
  Widget build(BuildContext context) {
    final wishIds = ref.watch(dtWishlistIdsProvider);
    final width = MediaQuery.sizeOf(context).width;
    final cols = width >= DtBreakpoints.wide
        ? 4
        : width >= DtBreakpoints.tablet
            ? 3
            : 2;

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
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                child: Row(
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
              ),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator(color: DtColors.darkGold))
                    : _error.isNotEmpty
                        ? Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(_error, style: GoogleFonts.inter(color: DtColors.crimson)),
                                const SizedBox(height: 10),
                                DtPaleButton(label: 'Retry', onPressed: _loadCatalog),
                              ],
                            ),
                          )
                        : _items.isEmpty
                            ? Center(
                                child: Text(
                                  'No matching products found.',
                                  style: GoogleFonts.inter(color: DtColors.lightText),
                                ),
                              )
                            : RefreshIndicator(
                                color: DtColors.darkGold,
                                onRefresh: _loadCatalog,
                                child: GridView.builder(
                                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 108),
                                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: cols,
                                    crossAxisSpacing: 10,
                                    mainAxisSpacing: 10,
                                    childAspectRatio: 0.49,
                                  ),
                                  itemCount: _items.length,
                                  itemBuilder: (_, i) {
                                    final p = _items[i];
                                    return DtProductCard(
                                      product: p,
                                      isWishlisted: wishIds.contains(p.id),
                                      actionLabel: 'Add to Bag',
                                      onAddToBag: () async {
                                        final opId = 'shop-atc-${DateTime.now().microsecondsSinceEpoch}-${p.id}';
                                        final res = await ref.read(dtCommerceRepoProvider).addToCart(
                                              productId: p.id,
                                              qty: p.moq > 0 ? p.moq : 1,
                                              operationId: opId,
                                            );
                                        if (!context.mounted) return;
                                        if (res['success'] == true) {
                                          ref.read(dtCartCountProvider.notifier).update((c) => c + (p.moq > 0 ? p.moq : 1));
                                          ScaffoldMessenger.of(context).showSnackBar(
                                            SnackBar(content: Text('Added "${p.title}" to your bag.')),
                                          );
                                        }
                                      },
                                      onTap: () => context.push('/product/${p.id}'),
                                      onQuickView: () => showDtQuickView(context, ref, p),
                                      onToggleWishlist: () {
                                        final set = {...ref.read(dtWishlistIdsProvider)};
                                        final add = !set.contains(p.id);
                                        if (add) {
                                          set.add(p.id);
                                        } else {
                                          set.remove(p.id);
                                        }
                                        ref.read(dtWishlistIdsProvider.notifier).state = set;
                                        ref.read(dtWishlistCountProvider.notifier).state = set.length;
                                        ref
                                            .read(dtCommerceRepoProvider)
                                            .setWishlistItem(productId: p.id, add: add)
                                            .ignore();
                                      },
                                    );
                                  },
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
}
