import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../data/repositories/catalog_repository.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_original_modals.dart';
import '../../design_system/components/dt_product_card.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/product.dart';

class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({super.key, this.initialCategory, this.initialQuery});

  final String? initialCategory;
  final String? initialQuery;

  @override
  ConsumerState<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends ConsumerState<ShopScreen>
    with AutomaticKeepAliveClientMixin {
  String _category = 'All';
  String? _fabric;
  String? _color;
  String? _size;
  String _sort = 'recommended';
  RangeValues _priceRange = const RangeValues(0, 30000);
  String _searchText = '';
  bool _loading = true;
  String? _error;
  List<Product> _products = const [];
  List<CategoryItem> _categories = const [];

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory ?? 'All';
    _searchText = widget.initialQuery ?? '';
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(catalogRepositoryProvider);
      final results = await Future.wait([
        repo.listProducts(
          ProductQuery(
            category: _category == 'All' ? null : _category,
            search: _searchText.isEmpty ? null : _searchText,
            fabric: _fabric,
            color: _color,
            size: _size,
            minPrice: _priceRange.start > 0 ? _priceRange.start : null,
            maxPrice: _priceRange.end < 30000 ? _priceRange.end : null,
            sort: _sort == 'recommended' ? null : _sort,
            limit: 60,
          ),
        ),
        repo.getCategories(),
      ]);
      if (!mounted) return;
      setState(() {
        _products = results[0] as List<Product>;
        _categories = results[1] as List<CategoryItem>;
        _loading = false;
      });
    } catch (e) {
      final cached = await ref.read(catalogRepositoryProvider).loadCachedProducts();
      if (!mounted) return;
      setState(() {
        if (cached.isNotEmpty) {
          _products = cached;
          _error = null;
        } else {
          _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        }
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final width = MediaQuery.sizeOf(context).width;
    final cols = DtBreakpoints.gridColumns(width);
    final catNames = ['All', ...{..._categories.map((c) => c.name), 'Saree', 'Kurti', 'Lehenga', 'Gown'}];

    return Scaffold(
      drawer: DtOriginalMenuDrawer(
        onOpenReels: () => DtOriginalReelsModal.show(context, _products),
      ),
      body: Builder(
        builder: (scaffoldCtx) => SafeArea(
          bottom: false,
          child: Stack(
            children: [
              Column(
                children: [
                  const DtOriginalTopTicker(),
                  DtOriginalHeader1(
                    showBackButton: true,
                    onMenuTap: () => Scaffold.of(scaffoldCtx).openDrawer(),
                  ),
                  DtOriginalHeader2Subnav(
                    categories: catNames.where((c) => c != 'All').toList(),
                    activeCategory: _category,
                    onSelectCategory: (c) {
                      setState(() => _category = c);
                      _load();
                    },
                    onOpenReels: () => DtOriginalReelsModal.show(context, _products),
                  ),
          // Filter / Sort action ribbon
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: const BoxDecoration(
              color: DtColors.bgCard,
              border: Border.symmetric(horizontal: BorderSide(color: DtColors.softBorder)),
            ),
            child: Row(
              children: [
                Text(
                  '${_products.length} designs',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: DtColors.slateText),
                ),
                const Spacer(),
                TextButton.icon(
                  onPressed: _showSortSheet,
                  icon: const Icon(Icons.sort_rounded, size: 18, color: DtColors.obsidian),
                  label: const Text('Sort', style: TextStyle(color: DtColors.obsidian, fontWeight: FontWeight.w700)),
                ),
                const SizedBox(width: 4),
                TextButton.icon(
                  onPressed: _showFilterSheet,
                  icon: const Icon(Icons.tune_rounded, size: 18, color: DtColors.goldPrimary),
                  label: const Text('Filter', style: TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
          if (_hasActiveFilters)
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(
                children: [
                  if (_fabric != null) _activeChip('Fabric: $_fabric', () => setState(() => _fabric = null)),
                  if (_color != null) _activeChip('Color: $_color', () => setState(() => _color = null)),
                  if (_size != null) _activeChip('Size: $_size', () => setState(() => _size = null)),
                  TextButton(
                    onPressed: () {
                      setState(() {
                        _category = 'All';
                        _fabric = null;
                        _color = null;
                        _size = null;
                        _priceRange = const RangeValues(0, 30000);
                        _searchText = '';
                      });
                      _load();
                    },
                    child: const Text('Clear all', style: TextStyle(fontSize: 12)),
                  ),
                ],
              ),
            ),
          Expanded(
            child: RefreshIndicator(
              color: DtColors.goldPrimary,
              onRefresh: _load,
              child: _loading
                  ? ListView(children: const [DtGridSkeleton(itemCount: 8)])
                  : _error != null
                      ? ListView(
                          children: [
                            const SizedBox(height: 60),
                            DtErrorState(message: _error!, onRetry: _load),
                          ],
                        )
                      : _products.isEmpty
                          ? ListView(
                              children: [
                                const SizedBox(height: 60),
                                DtEmptyState(
                                  icon: Icons.checkroom_outlined,
                                  title: 'No matching designs found',
                                  subtitle: 'Try clearing a filter or exploring another category.',
                                  actionLabel: 'Reset Filters',
                                  onAction: () {
                                    setState(() {
                                      _category = 'All';
                                      _fabric = null;
                                      _color = null;
                                      _size = null;
                                      _priceRange = const RangeValues(0, 30000);
                                      _searchText = '';
                                    });
                                    _load();
                                  },
                                ),
                              ],
                            )
                          : CustomScrollView(
                              slivers: [
                                SliverPadding(
                                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 16),
                                  sliver: SliverGrid(
                                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                      crossAxisCount: cols,
                                      mainAxisSpacing: 12,
                                      crossAxisSpacing: 12,
                                      childAspectRatio: 0.63,
                                    ),
                                    delegate: SliverChildBuilderDelegate(
                                      (context, idx) {
                                        final p = _products[idx];
                                        return DtProductCard(
                                          product: p,
                                          onTap: () => context.push('/product/${p.id}', extra: p),
                                          onAddToCart: () async {
                                            final err = await ref.read(cartProvider.notifier).addItem(
                                                  product: p,
                                                  quantity: p.moqSingle > 0 ? p.moqSingle : 1,
                                                );
                                            if (!context.mounted) return;
                                            ScaffoldMessenger.of(context).showSnackBar(
                                              SnackBar(content: Text(err ?? '${p.title} added to bag.')),
                                            );
                                          },
                                        );
                                      },
                                      childCount: _products.length,
                                    ),
                                  ),
                                ),
                                const SliverToBoxAdapter(child: DtOriginalMasterFooter()),
                              ],
                            ),
            ),
          ),
        ],
      ),
              // Exact Shop Floating Pill Bottom Bar (includes/shopfooter.php)
              // Filter | Sort By | Reels (HOT) | Wishlist | Account
              if (width < 1024)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: DtOriginalFloatingPillNav(
                    onReelsTap: () => DtOriginalReelsModal.show(context, _products),
                    items: [
                      (
                        icon: Icons.tune_rounded,
                        label: 'Filter',
                        active: _hasActiveFilters,
                        badge: 0,
                        onTap: _showFilterSheet,
                      ),
                      (
                        icon: Icons.sort_rounded,
                        label: 'Sort By',
                        active: _sort != 'recommended',
                        badge: 0,
                        onTap: _showSortSheet,
                      ),
                      (
                        icon: Icons.favorite_border_rounded,
                        label: 'Wishlist',
                        active: false,
                        badge: ref.watch(wishlistProvider.select((w) => w.length)),
                        onTap: () => context.push('/wishlist'),
                      ),
                      (
                        icon: Icons.person_outline_rounded,
                        label: 'Account',
                        active: false,
                        badge: 0,
                        onTap: () => context.go('/account'),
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

  bool get _hasActiveFilters =>
      _fabric != null || _color != null || _size != null || _priceRange.start > 0 || _priceRange.end < 30000;

  Widget _activeChip(String label, VoidCallback onRemove) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: Chip(
        label: Text(label, style: const TextStyle(fontSize: 11.5)),
        onDeleted: () {
          onRemove();
          _load();
        },
        backgroundColor: DtColors.goldPale,
        visualDensity: VisualDensity.compact,
      ),
    );
  }

  void _showSortSheet() {
    final options = [
      ('recommended', 'Recommended'),
      ('newest', 'Newest First'),
      ('price_asc', 'Price: Low to High'),
      ('price_desc', 'Price: High to Low'),
    ];
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text('Sort By', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            ),
            for (final o in options)
              ListTile(
                title: Text(o.$2),
                trailing: _sort == o.$1 ? const Icon(Icons.check_rounded, color: DtColors.goldPrimary) : null,
                onTap: () {
                  setState(() => _sort = o.$1);
                  Navigator.pop(ctx);
                  _load();
                },
              ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  void _showFilterSheet() {
    final fabrics = ['Pure Silk', 'Georgette', 'Cotton', 'Chiffon', 'Organza'];
    final colors = ['Navy', 'Maroon', 'Green', 'Pink', 'Yellow', 'Red', 'Orange', 'White'];
    final sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size'];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('Filter Designs', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 16),
                  Text('Price Range: ₹${_priceRange.start.round()} – ₹${_priceRange.end.round()}',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  RangeSlider(
                    values: _priceRange,
                    min: 0,
                    max: 30000,
                    divisions: 30,
                    activeColor: DtColors.goldPrimary,
                    onChanged: (v) => setModalState(() => _priceRange = v),
                  ),
                  const SizedBox(height: 12),
                  const Text('Fabric', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: fabrics
                        .map((f) => ChoiceChip(
                              label: Text(f),
                              selected: _fabric == f,
                              selectedColor: DtColors.goldPale,
                              onSelected: (sel) => setModalState(() => _fabric = sel ? f : null),
                            ))
                        .toList(),
                  ),
                  const SizedBox(height: 14),
                  const Text('Color', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: colors
                        .map((c) => ChoiceChip(
                              label: Text(c),
                              selected: _color == c,
                              selectedColor: DtColors.goldPale,
                              onSelected: (sel) => setModalState(() => _color = sel ? c : null),
                            ))
                        .toList(),
                  ),
                  const SizedBox(height: 14),
                  const Text('Size', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: sizes
                        .map((s) => ChoiceChip(
                              label: Text(s),
                              selected: _size == s,
                              selectedColor: DtColors.goldPale,
                              onSelected: (sel) => setModalState(() => _size = sel ? s : null),
                            ))
                        .toList(),
                  ),
                  const SizedBox(height: 20),
                  DtGoldButton(
                    label: 'Apply Filters',
                    onPressed: () {
                      Navigator.pop(ctx);
                      setState(() {});
                      _load();
                    },
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
