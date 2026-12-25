import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/security/role_policy.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/product.dart';

class ProductDetailScreen extends ConsumerStatefulWidget {
  const ProductDetailScreen({super.key, required this.productId, this.initialProduct});

  final int productId;
  final Product? initialProduct;

  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends ConsumerState<ProductDetailScreen> {
  Product? _product;
  List<ReviewItem> _reviews = const [];
  bool _loading = true;
  String? _error;

  final PageController _galleryController = PageController();
  int _galleryIndex = 0;
  String _selectedColor = '';
  String _selectedSize = '';
  String _lotType = 'single_piece';
  int _qty = 1;
  bool _isAdding = false;
  final Map<String, int> _matrixQty = {}; // "color||size" -> qty for wholesale matrix

  // Pincode checker
  final _pinCtrl = TextEditingController();
  PincodeCheckResult? _pinResult;
  bool _pinLoading = false;

  @override
  void initState() {
    super.initState();
    _product = widget.initialProduct;
    if (_product != null) {
      _syncDefaults(_product!);
      Future.microtask(() => ref.read(recentlyViewedProvider.notifier).record(_product!));
    }
    _load();
  }

  @override
  void dispose() {
    _galleryController.dispose();
    _pinCtrl.dispose();
    super.dispose();
  }

  void _syncDefaults(Product p) {
    final role = ref.read(userRoleProvider);
    _selectedColor = p.colors.isNotEmpty ? p.colors.first : '';
    _selectedSize = p.sizes.isNotEmpty ? p.sizes.first : '';
    if (p.isFullSetOnly && role.canViewFullSet) {
      _lotType = 'full_set';
    }
    _qty = role == UserRole.wholesale ? (p.wholesalerMcq > 0 ? p.wholesalerMcq : 1) : (p.moqSingle > 0 ? p.moqSingle : 1);
  }

  Future<void> _load() async {
    setState(() {
      _loading = _product == null;
      _error = null;
    });
    try {
      final repo = ref.read(catalogRepositoryProvider);
      final results = await Future.wait([
        repo.getProductDetail(id: widget.productId),
        repo.getReviews(widget.productId),
      ]);
      if (!mounted) return;
      final fetched = results[0] as Product;
      setState(() {
        _product = fetched;
        _reviews = results[1] as List<ReviewItem>;
        _syncDefaults(fetched);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        if (_product == null) {
          _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        }
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: CircularProgressIndicator(color: DtColors.goldPrimary)),
      );
    }
    if (_error != null || _product == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Product Detail')),
        body: DtErrorState(message: _error ?? 'Product not found.', onRetry: _load),
      );
    }

    final p = _product!;
    final role = ref.watch(userRoleProvider);
    final config = ref.watch(appConfigProvider);
    final isWishlisted = ref.watch(wishlistProvider).any((w) => w.id == p.id);
    final images = p.gallery.isNotEmpty ? p.gallery : (p.imageUrl.isNotEmpty ? [p.imageUrl] : const <String>[]);
    final discount = DtFormatters.discountPercent(p.mrp, p.displayPrice);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Expanded(
              child: ListView(
                padding: EdgeInsets.zero,
                children: [
          // Gallery
          SizedBox(
            height: 360,
            child: Stack(
              fit: StackFit.expand,
              children: [
                images.isEmpty
                    ? Image.asset('assets/images/product1.webp', fit: BoxFit.cover)
                    : PageView.builder(
                        controller: _galleryController,
                        itemCount: images.length,
                        onPageChanged: (i) => setState(() => _galleryIndex = i),
                        itemBuilder: (ctx, i) {
                          final url = config.resolveMediaUrl(images[i]);
                          return GestureDetector(
                            onTap: () => _openLightbox(url),
                            child: CachedNetworkImage(
                              imageUrl: url,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) => Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                            ),
                          );
                        },
                      ),
                if (images.length > 1)
                  Positioned(
                    bottom: 12,
                    right: 12,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xBB14110E),
                        borderRadius: BorderRadius.circular(DtRadius.pill),
                      ),
                      child: Text(
                        '${_galleryIndex + 1} / ${images.length}',
                        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                // Floating Wishlist / Compare / Share action pills on PDP gallery
                Positioned(
                  top: 12,
                  right: 12,
                  child: Column(
                    children: [
                      Material(
                        color: const Color(0xE6FFFFFF),
                        shape: const CircleBorder(),
                        child: IconButton(
                          tooltip: 'Wishlist',
                          onPressed: () async {
                            final err = await ref.read(wishlistProvider.notifier).toggle(p);
                            if (err != null && context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
                            }
                          },
                          icon: Icon(
                            isWishlisted ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                            color: isWishlisted ? DtColors.danger : DtColors.obsidian,
                            size: 20,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Material(
                        color: const Color(0xE6FFFFFF),
                        shape: const CircleBorder(),
                        child: IconButton(
                          tooltip: 'Compare',
                          onPressed: () {
                            final err = ref.read(compareProvider.notifier).toggle(p);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(err ?? 'Updated compare list.')),
                            );
                          },
                          icon: const Icon(Icons.compare_arrows_rounded, color: DtColors.obsidian, size: 20),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Material(
                        color: const Color(0xE6FFFFFF),
                        shape: const CircleBorder(),
                        child: IconButton(
                          tooltip: 'Share Catalogue',
                          onPressed: () => _shareProduct(p, config.apiBaseUrl, images),
                          icon: const Icon(Icons.share_outlined, color: DtColors.obsidian, size: 20),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (images.length > 1)
            SizedBox(
              height: 68,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                itemCount: images.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, idx) {
                  final active = idx == _galleryIndex;
                  return GestureDetector(
                    onTap: () {
                      _galleryController.animateToPage(
                        idx,
                        duration: const Duration(milliseconds: 250),
                        curve: Curves.easeOut,
                      );
                      setState(() => _galleryIndex = idx);
                    },
                    child: Container(
                      width: 56,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: active ? DtColors.goldPrimary : DtColors.softBorder,
                          width: active ? 2 : 1,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: CachedNetworkImage(
                        imageUrl: config.resolveMediaUrl(images[idx]),
                        fit: BoxFit.cover,
                        errorWidget: (_, _, _) => Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                      ),
                    ),
                  );
                },
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    DtStatusPill.gold(p.category.toUpperCase()),
                    if (p.fabric.isNotEmpty) DtStatusPill.info(p.fabric),
                    p.stockStatus == StockStatus.inStock
                        ? DtStatusPill.success('In Stock (${p.stockQty})')
                        : p.stockStatus == StockStatus.lowStock
                            ? DtStatusPill.warning('Low Stock (${p.stockQty} left)')
                            : DtStatusPill.danger('Out of Stock'),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  p.title,
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: DtColors.obsidian),
                ),
                const SizedBox(height: 4),
                Text('SKU: ${p.sku}  •  Brand: ${p.brand}',
                    style: const TextStyle(fontSize: 12, color: DtColors.mutedText)),
                const SizedBox(height: 12),
                // Price card
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: DtColors.goldPale,
                    borderRadius: BorderRadius.circular(DtRadius.md),
                    border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.6)),
                  ),
                  child: Row(
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            role.isB2b ? '${role.label.toUpperCase()} RATE' : 'PRICE (INCL. / +${p.gstRate.round()}% GST)',
                            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: DtColors.goldPrimary),
                          ),
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.baseline,
                            textBaseline: TextBaseline.alphabetic,
                            children: [
                              Text(
                                DtFormatters.inr(p.displayPrice),
                                style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: DtColors.obsidian),
                              ),
                              if (p.mrp > p.displayPrice) ...[
                                const SizedBox(width: 8),
                                Text(
                                  DtFormatters.inr(p.mrp),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    decoration: TextDecoration.lineThrough,
                                    color: DtColors.mutedText,
                                  ),
                                ),
                              ],
                              if (discount.isNotEmpty) ...[
                                const SizedBox(width: 8),
                                DtStatusPill.success(discount),
                              ],
                            ],
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                // Role-gated Full Set vs Single Piece toggle
                if (role.canViewFullSet && p.hasFullSet) ...[
                  const SizedBox(height: 14),
                  const Text('Buying Mode', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      if (!p.isFullSetOnly)
                        Expanded(
                          child: DtPalePillButton(
                            label: 'Single Piece',
                            selected: _lotType == 'single_piece',
                            onPressed: () => setState(() => _lotType = 'single_piece'),
                          ),
                        ),
                      if (!p.isFullSetOnly) const SizedBox(width: 10),
                      Expanded(
                        child: DtPalePillButton(
                          label: 'Full Set Lot (MCQ ${p.wholesalerMcq})',
                          selected: _lotType == 'full_set',
                          onPressed: () => setState(() {
                            _lotType = 'full_set';
                            _qty = p.wholesalerMcq > 0 ? p.wholesalerMcq : 1;
                          }),
                        ),
                      ),
                    ],
                  ),
                ],
                // Colors
                if (p.colors.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text('Select Color', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: p.colors
                        .map((c) => ChoiceChip(
                              label: Text(c),
                              selected: _selectedColor == c,
                              selectedColor: DtColors.goldPale,
                              onSelected: (_) => setState(() => _selectedColor = c),
                            ))
                        .toList(),
                  ),
                ],
                // Sizes + Size Guide
                if (p.sizes.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      const Text('Select Size', style: TextStyle(fontWeight: FontWeight.w800)),
                      const Spacer(),
                      TextButton.icon(
                        onPressed: _showSizeGuideModal,
                        icon: const Icon(Icons.straighten_rounded, size: 16, color: DtColors.goldPrimary),
                        label: const Text('Size Guide',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: DtColors.goldPrimary)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: p.sizes
                        .map((s) => ChoiceChip(
                              label: Text(s),
                              selected: _selectedSize == s,
                              selectedColor: DtColors.goldPale,
                              onSelected: (_) => setState(() => _selectedSize = s),
                            ))
                        .toList(),
                  ),
                ],
                // Wholesale Color x Size Quantity Matrix
                if (role.usesQuantityMatrix && p.colors.isNotEmpty && p.sizes.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  _buildWholesaleMatrix(p),
                ],
                // Quantity stepper
                const SizedBox(height: 16),
                Row(
                  children: [
                    Text(
                      role == UserRole.wholesale ? 'Quantity (Step: ${p.wholesalerMcq})' : 'Quantity',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    const Spacer(),
                    IconButton.outlined(
                      onPressed: () {
                        final step = role == UserRole.wholesale ? (p.wholesalerMcq > 0 ? p.wholesalerMcq : 1) : 1;
                        setState(() => _qty = (_qty - step).clamp(step, 999));
                      },
                      icon: const Icon(Icons.remove_rounded, size: 18),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Text('$_qty', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    ),
                    IconButton.outlined(
                      onPressed: () {
                        final step = role == UserRole.wholesale ? (p.wholesalerMcq > 0 ? p.wholesalerMcq : 1) : 1;
                        setState(() => _qty = (_qty + step).clamp(step, 999));
                      },
                      icon: const Icon(Icons.add_rounded, size: 18),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                // Action buttons
                Row(
                  children: [
                    Expanded(
                      child: DtEmeraldButton(
                        label: 'WhatsApp Order',
                        height: 44,
                        onPressed: () => NativeServices.openWhatsApp(
                          phone: config.whatsappNumber,
                          message:
                              "Hello DT Brand's! I want to enquire about:\n• ${p.title}\n• SKU: ${p.sku}\n• Color: $_selectedColor | Size: $_selectedSize | Qty: $_qty",
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DtDarkButton(
                        label: 'Share Photos',
                        icon: Icons.share_outlined,
                        height: 44,
                        onPressed: () => _shareProduct(p, config.apiBaseUrl, images),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                // Pincode Delivery Checker
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: DtColors.bgCard,
                    borderRadius: BorderRadius.circular(DtRadius.md),
                    border: Border.all(color: DtColors.softBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Check Delivery Availability', style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _pinCtrl,
                              keyboardType: TextInputType.number,
                              maxLength: 6,
                              decoration: const InputDecoration(
                                hintText: 'Enter 6-digit pincode',
                                counterText: '',
                                isDense: true,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          DtDarkButton(
                            label: 'Check',
                            height: 44,
                            expand: false,
                            isLoading: _pinLoading,
                            onPressed: _checkPincode,
                          ),
                        ],
                      ),
                      if (_pinResult != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          _pinResult!.serviceable
                              ? 'Serviceable${_pinResult!.eta.isNotEmpty ? ' • ETA: ${_pinResult!.eta}' : ''}${_pinResult!.codAvailable ? ' • COD Available' : ''}'
                              : _pinResult!.message,
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: _pinResult!.serviceable ? DtColors.success : DtColors.danger,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                // Accordions
                ExpansionTile(
                  initiallyExpanded: true,
                  title: const Text('Product Details', style: TextStyle(fontWeight: FontWeight.w800)),
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: Text(
                          p.description.isNotEmpty
                              ? p.description
                              : 'Premium handloom ethnic design sourced directly from Jai Hanuman Tex, Surat.',
                          style: const TextStyle(color: DtColors.slateText, height: 1.45),
                        ),
                      ),
                    ),
                  ],
                ),
                ExpansionTile(
                  title: const Text('Shipping & 7-Day Exchange', style: TextStyle(fontWeight: FontWeight.w800)),
                  children: const [
                    Padding(
                      padding: EdgeInsets.fromLTRB(16, 0, 16, 12),
                      child: Text(
                        '• Dispatched within 24–48 hrs from Surat, Gujarat\n'
                        '• Pan-India insured delivery in 3–5 business days\n'
                        '• 7-day fast exchange with unboxing video verification\n'
                        '• 5% textile GST invoice available for B2B buyers',
                        style: TextStyle(color: DtColors.slateText, height: 1.5),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                // Reviews section
                Row(
                  children: [
                    Text('Customer Reviews (${_reviews.length})',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    const Spacer(),
                    TextButton(
                      onPressed: () => _showWriteReviewModal(p.id),
                      child: const Text('Write Review', style: TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w700)),
                    ),
                  ],
                ),
                if (_reviews.isEmpty)
                  const Text('No reviews yet. Be the first to review this design!',
                      style: TextStyle(color: DtColors.mutedText, fontSize: 13))
                else
                  for (final r in _reviews)
                    Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Text(r.customerName, style: const TextStyle(fontWeight: FontWeight.w800)),
                                const SizedBox(width: 6),
                                if (r.verifiedBuyer) DtStatusPill.success('Verified'),
                                const Spacer(),
                                Row(
                                  children: List.generate(
                                    r.rating,
                                    (_) => const Icon(Icons.star_rounded, size: 14, color: DtColors.goldRadiant),
                                  ),
                                ),
                              ],
                            ),
                            if (r.title.isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(r.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                            ],
                            const SizedBox(height: 4),
                            Text(r.comment, style: const TextStyle(color: DtColors.slateText, fontSize: 13)),
                          ],
                        ),
                      ),
                    ),
              ],
            ),
          ),
          const DtOriginalMasterFooter(),
        ],
      ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
          decoration: const BoxDecoration(
            color: DtColors.bgCard,
            border: Border(top: BorderSide(color: DtColors.softBorder)),
          ),
          child: p.stockStatus == StockStatus.outOfStock
              ? DtDarkButton(
                  label: 'Notify Me When Back In Stock',
                  icon: Icons.notifications_active_outlined,
                  onPressed: () => _showRestockDialog(p.id),
                )
              : Row(
                  children: [
                    Expanded(
                      child: DtDarkButton(
                        label: 'Add to Bag',
                        icon: Icons.shopping_bag_outlined,
                        isLoading: _isAdding,
                        onPressed: () => _addToCart(p, buyNow: false),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DtGoldButton(
                        label: 'Buy Now',
                        icon: Icons.flash_on_rounded,
                        isLoading: _isAdding,
                        onPressed: () => _addToCart(p, buyNow: true),
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }

  Widget _buildWholesaleMatrix(Product p) {
    final totalMatrixUnits = _matrixQty.values.fold<int>(0, (s, v) => s + v);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: DtColors.goldPale,
        borderRadius: BorderRadius.circular(DtRadius.md),
        border: Border.all(color: DtColors.goldBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('Wholesale Color × Size Matrix',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: DtColors.obsidian)),
              ),
              DtStatusPill.gold('MCQ: ${p.wholesalerMcq}'),
            ],
          ),
          const SizedBox(height: 6),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              columnSpacing: 14,
              headingRowHeight: 34,
              dataRowMinHeight: 40,
              dataRowMaxHeight: 46,
              columns: [
                const DataColumn(label: Text('Color', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12))),
                for (final s in p.sizes)
                  DataColumn(label: Text(s, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12))),
              ],
              rows: [
                for (final c in p.colors)
                  DataRow(
                    cells: [
                      DataCell(Text(c, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12))),
                      for (final s in p.sizes)
                        DataCell(
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              InkWell(
                                onTap: () {
                                  final k = '$c||$s';
                                  final cur = _matrixQty[k] ?? 0;
                                  setState(() => _matrixQty[k] = (cur - 1).clamp(0, 999));
                                },
                                child: const Icon(Icons.remove_circle_outline, size: 18, color: DtColors.obsidian),
                              ),
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6),
                                child: Text('${_matrixQty['$c||$s'] ?? 0}',
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                              ),
                              InkWell(
                                onTap: () {
                                  final k = '$c||$s';
                                  setState(() => _matrixQty[k] = (_matrixQty[k] ?? 0) + 1);
                                },
                                child: const Icon(Icons.add_circle_outline, size: 18, color: DtColors.goldPrimary),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Text('Matrix Total: $totalMatrixUnits pcs',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
              const Spacer(),
              DtDarkButton(
                label: 'Apply Matrix',
                height: 34,
                expand: false,
                onPressed: totalMatrixUnits <= 0
                    ? null
                    : () => setState(() {
                          _qty = totalMatrixUnits;
                          final firstKey = _matrixQty.entries.firstWhere((e) => e.value > 0).key.split('||');
                          _selectedColor = firstKey[0];
                          _selectedSize = firstKey[1];
                        }),
              ),
            ],
          ),
        ],
      ),
    );
  }

  void _showSizeGuideModal() {
    var useCm = false;
    final rows = [
      ('S', '36"', '32"', '38"', '91', '81', '97'),
      ('M', '38"', '34"', '40"', '97', '86', '102'),
      ('L', '40"', '36"', '42"', '102', '91', '107'),
      ('XL', '42"', '38"', '44"', '107', '97', '112'),
      ('XXL', '44"', '40"', '46"', '112', '102', '117'),
    ];
    showModalBottomSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text('Size Guide', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    ),
                    DtPalePillButton(
                      label: useCm ? 'Switch to Inches' : 'Switch to CM',
                      onPressed: () => setModalState(() => useCm = !useCm),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Table(
                  border: TableBorder.all(color: DtColors.softBorder),
                  children: [
                    TableRow(
                      decoration: const BoxDecoration(color: DtColors.goldPale),
                      children: [
                        for (final h in ['Size', 'Bust', 'Waist', 'Hip'])
                          Padding(
                            padding: const EdgeInsets.all(8),
                            child: Text(h, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                          ),
                      ],
                    ),
                    for (final r in rows)
                      TableRow(
                        children: [
                          Padding(padding: const EdgeInsets.all(8), child: Text(r.$1, style: const TextStyle(fontWeight: FontWeight.w700))),
                          Padding(padding: const EdgeInsets.all(8), child: Text(useCm ? '${r.$5} cm' : r.$2)),
                          Padding(padding: const EdgeInsets.all(8), child: Text(useCm ? '${r.$6} cm' : r.$3)),
                          Padding(padding: const EdgeInsets.all(8), child: Text(useCm ? '${r.$7} cm' : r.$4)),
                        ],
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _addToCart(Product p, {required bool buyNow}) async {
    setState(() => _isAdding = true);
    final err = await ref.read(cartProvider.notifier).addItem(
          product: p,
          quantity: _qty,
          color: _selectedColor,
          size: _selectedSize,
          lotType: _lotType,
        );
    if (!mounted) return;
    setState(() => _isAdding = false);
    if (err != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      return;
    }
    if (buyNow) {
      context.push('/checkout');
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('${p.title} added to bag.'),
          action: SnackBarAction(
            label: 'View Bag',
            textColor: DtColors.goldRadiant,
            onPressed: () => context.go('/cart'),
          ),
        ),
      );
    }
  }

  Future<void> _checkPincode() async {
    if (!DtFormatters.isValidPincode(_pinCtrl.text)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a valid 6-digit Indian pincode.')),
      );
      return;
    }
    setState(() => _pinLoading = true);
    try {
      final res = await ref.read(orderRepositoryProvider).checkPincode(_pinCtrl.text);
      if (!mounted) return;
      setState(() {
        _pinResult = res;
        _pinLoading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _pinLoading = false);
    }
  }

  Future<void> _shareProduct(Product p, String baseUrl, List<String> images) async {
    final config = ref.read(appConfigProvider);
    final resolved = images.map((e) => config.resolveMediaUrl(e)).toList();
    final desc = '*${p.title}*\n'
        'SKU: ${p.sku}\n'
        '${p.fabric.isNotEmpty ? 'Fabric: ${p.fabric}\n' : ''}'
        'Price: ${DtFormatters.inr(p.displayPrice)}\n'
        '${p.colors.isNotEmpty ? 'Colors: ${p.colors.join(', ')}\n' : ''}'
        '${p.sizes.isNotEmpty ? 'Sizes: ${p.sizes.join(', ')}\n' : ''}'
        'Ready to dispatch from Surat.';
    final ok = await NativeServices.shareProduct(text: desc, imageUrls: resolved, subject: p.title);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to open share sheet on this device.')),
      );
    }
  }

  void _openLightbox(String url) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Stack(
          children: [
            Center(
              child: InteractiveViewer(
                maxScale: 4,
                child: CachedNetworkImage(imageUrl: url, fit: BoxFit.contain),
              ),
            ),
            Positioned(
              top: 40,
              right: 16,
              child: IconButton(
                icon: const Icon(Icons.close_rounded, color: Colors.white, size: 28),
                onPressed: () => Navigator.pop(ctx),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showRestockDialog(int productId) {
    final ctrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Back-in-Stock Alert'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(hintText: 'Mobile number or email'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              if (ctrl.text.trim().isEmpty) return;
              Navigator.pop(ctx);
              try {
                final msg = await ref.read(catalogRepositoryProvider).subscribeStockAlert(
                      productId: productId,
                      contact: ctrl.text,
                    );
                if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
              } catch (e) {
                if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
              }
            },
            child: const Text('Notify Me'),
          ),
        ],
      ),
    );
  }

  void _showWriteReviewModal(int productId) {
    final nameCtrl = TextEditingController(text: ref.read(authProvider).value?.name ?? '');
    final titleCtrl = TextEditingController();
    final commentCtrl = TextEditingController();
    int rating = 5;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.viewInsetsOf(ctx).bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Write a Review', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                Row(
                  children: List.generate(
                    5,
                    (i) => IconButton(
                      onPressed: () => setModalState(() => rating = i + 1),
                      icon: Icon(
                        i < rating ? Icons.star_rounded : Icons.star_outline_rounded,
                        color: DtColors.goldRadiant,
                        size: 28,
                      ),
                    ),
                  ),
                ),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Your Name')),
                const SizedBox(height: 10),
                TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Title (optional)')),
                const SizedBox(height: 10),
                TextField(
                  controller: commentCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Share your experience'),
                ),
                const SizedBox(height: 16),
                DtGoldButton(
                  label: 'Submit Review',
                  onPressed: () async {
                    if (commentCtrl.text.trim().isEmpty) return;
                    Navigator.pop(ctx);
                    try {
                      final msg = await ref.read(catalogRepositoryProvider).submitReview(
                            productId: productId,
                            customerName: nameCtrl.text.isEmpty ? 'Customer' : nameCtrl.text,
                            rating: rating,
                            title: titleCtrl.text,
                            comment: commentCtrl.text,
                          );
                      if (mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
                        _load();
                      }
                    } catch (e) {
                      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
