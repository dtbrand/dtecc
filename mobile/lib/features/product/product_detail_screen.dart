import 'package:cached_network_image/cached_network_image.dart';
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
import '../../platform/dt_native_bridge.dart';
import '../../shared/chrome/dt_bottom_bars.dart';
import '../../shared/chrome/dt_headers.dart';
import '../../shared/chrome/dt_master_footer.dart';
import '../../shared/overlays/dt_extra_overlays.dart';
import '../../shared/overlays/dt_overlays.dart';
import '../../shared/widgets/dt_product_card.dart';
import '../portals/b2b_widgets.dart';

/// Native port of product.php (PDP) with:
/// - DtPdpHeader collapsing ticker on scroll
/// - Swipeable gallery & video trigger
/// - Role-aware pricing & Full Set trade-only gate
/// - Live pincode estimator (/api/shipping.php?action=check_pincode)
/// - WhatsApp order concierge modal
/// - Sticky Add to Bag + Buy Now bar auto-hiding on overlays
class ProductDetailScreen extends ConsumerStatefulWidget {
  const ProductDetailScreen({super.key, required this.productId});
  final int productId;

  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends ConsumerState<ProductDetailScreen> {
  final _scrollCtrl = ScrollController();
  final _pincodeCtrl = TextEditingController();
  bool _tickerCollapsed = false;
  bool _adding = false;
  int _galleryIdx = 0;
  String _selectedColor = '';
  String _selectedSize = '';
  int _qty = 1;
  String _pincodeMsg = '';
  bool _pincodeOk = false;

  DtProduct? _product;
  bool _loading = true;
  bool _notFound = false;

  @override
  void initState() {
    super.initState();
    _scrollCtrl.addListener(() {
      final collapse = _scrollCtrl.offset > 36;
      if (collapse != _tickerCollapsed) setState(() => _tickerCollapsed = collapse);
    });
    _load();
  }

  @override
  void dispose() {
    _scrollCtrl.dispose();
    _pincodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _notFound = false;
    });
    try {
      final role = ref.read(dtCurrentRoleProvider);
      final p = await ref.read(dtCatalogRepoProvider).fetchProductById(widget.productId, role: role);
      if (!mounted) return;
      if (p == null) {
        setState(() {
          _notFound = true;
          _loading = false;
        });
        return;
      }
      setState(() {
        _product = p;
        _selectedColor = p.colors.isNotEmpty ? p.colors.first : '';
        _selectedSize = p.sizes.isNotEmpty ? p.sizes.first : '';
        _qty = p.moq > 0 ? p.moq : 1;
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _notFound = true;
          _loading = false;
        });
      }
    }
  }

  Future<void> _checkPincode() async {
    final pin = _pincodeCtrl.text.trim();
    if (!RegExp(r'^[1-9][0-9]{5}$').hasMatch(pin)) {
      setState(() {
        _pincodeOk = false;
        _pincodeMsg = 'Enter a valid 6-digit Indian PIN code.';
      });
      return;
    }
    try {
      final res = await ref.read(dtCommerceRepoProvider).checkPincode(pin);
      if (!mounted) return;
      setState(() {
        _pincodeOk = res['success'] == true;
        _pincodeMsg = (res['message'] ?? res['zone'] ?? 'Serviceable').toString();
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _pincodeOk = false;
          _pincodeMsg = 'Unable to verify delivery right now.';
        });
      }
    }
  }

  Future<void> _addToBag({bool goCheckout = false}) async {
    final p = _product;
    if (p == null || !p.isPurchasable || !p.inStock) return;
    setState(() => _adding = true);
    try {
      final opId = 'mob-${DateTime.now().microsecondsSinceEpoch}-${p.id}';
      final res = await ref.read(dtCommerceRepoProvider).addToCart(
            productId: p.id,
            qty: _qty,
            color: _selectedColor,
            size: _selectedSize,
            operationId: opId,
          );
      if (!mounted) return;
      if (res['success'] == true) {
        ref.read(dtCartCountProvider.notifier).update((c) => c + _qty);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Added "${p.title}" to your bag.')),
        );
        if (goCheckout) context.push('/checkout');
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text((res['message'] ?? 'Could not add item.').toString())),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Network error while adding to bag.')),
        );
      }
    } finally {
      if (mounted) setState(() => _adding = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = _product;
    return Scaffold(
      backgroundColor: DtColors.creamBg,
      body: Stack(
        children: [
          Column(
            children: [
              DtPdpHeader(
                collapsedTicker: _tickerCollapsed,
                onWishlistTap: () => showDtWishlistDrawer(context, ref),
                onCartTap: () => showDtCartDrawer(context, ref),
                onShareTap: p == null ? null : () => showDtSmartShareModal(context, ref, p),
              ),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator(color: DtColors.darkGold))
                    : _notFound || p == null
                        ? Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  'Product not found or restricted for current role.',
                                  style: GoogleFonts.inter(color: DtColors.midText),
                                ),
                                const SizedBox(height: 12),
                                DtGoldButton(
                                  label: 'Back to Shop',
                                  onPressed: () => context.go('/shop'),
                                ),
                              ],
                            ),
                          )
                        : ListView(
                            controller: _scrollCtrl,
                            padding: const EdgeInsets.only(bottom: 100),
                            children: [
                              AspectRatio(
                                aspectRatio: 3 / 4,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    PageView.builder(
                                      itemCount: p.gallery.length,
                                      onPageChanged: (i) => setState(() => _galleryIdx = i),
                                      itemBuilder: (_, i) => GestureDetector(
                                        onTap: () => showDtLightboxViewer(
                                          context: context,
                                          ref: ref,
                                          images: p.gallery,
                                          initialIndex: i,
                                        ),
                                        child: CachedNetworkImage(
                                          imageUrl: AppConfig.resolveMediaUrl(p.gallery[i]),
                                          fit: BoxFit.cover,
                                        ),
                                      ),
                                    ),
                                    if (p.rating != null && p.rating! > 0)
                                      Positioned(
                                        right: 12,
                                        bottom: 12,
                                        child: DtFrostedRatingPill(rating: p.rating!),
                                      ),
                                    if (p.videos.isNotEmpty)
                                      Positioned(
                                        left: 12,
                                        bottom: 12,
                                        child: DtDarkButton(
                                          label: 'Watch Video (${p.videos.length})',
                                          height: 34,
                                          fontSize: 11,
                                          icon: DtSvgIcons.reelsClapper(
                                            size: 14,
                                            color: DtColors.goldRadiant,
                                          ),
                                          onPressed: () =>
                                              showDtReelsOverlay(context, ref, [p]),
                                        ),
                                      ),
                                    Positioned(
                                      top: 12,
                                      right: 12,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: const Color(0xB8181512),
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: Text(
                                          '${_galleryIdx + 1}/${p.gallery.length}',
                                          style: GoogleFonts.inter(
                                            color: Colors.white,
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${p.categoryName} • SKU ${p.sku}',
                                      style: GoogleFonts.inter(
                                        color: DtColors.darkGold,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        letterSpacing: 0.5,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      p.title,
                                      style: GoogleFonts.cinzel(
                                        color: DtColors.headingInk,
                                        fontSize: 19,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                    const SizedBox(height: 10),
                                    if (p.isPurchasable && p.price > 0)
                                      Row(
                                        children: [
                                          DtRupeePrice(amount: p.price, fontSize: 24),
                                          const SizedBox(width: 8),
                                          if (p.oldPrice > p.price)
                                            DtRupeePrice(
                                              amount: p.oldPrice,
                                              fontSize: 15,
                                              color: DtColors.lightText,
                                              strikeThrough: true,
                                            ),
                                          const SizedBox(width: 8),
                                          Text(
                                            p.priceLabel,
                                            style: GoogleFonts.inter(
                                              color: DtColors.emerald,
                                              fontSize: 11,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ],
                                      )
                                    else
                                      Container(
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: DtColors.amberBg,
                                          borderRadius: BorderRadius.circular(10),
                                          border: Border.all(color: DtColors.amber),
                                        ),
                                        child: Text(
                                          'Full Set lots are available exclusively to verified Retailer & Wholesale partners.',
                                          style: GoogleFonts.inter(
                                            color: DtColors.amber,
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    if (p.colors.isNotEmpty) ...[
                                      const SizedBox(height: 14),
                                      Text(
                                        'Color: $_selectedColor',
                                        style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 12.5),
                                      ),
                                      const SizedBox(height: 8),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          for (final c in p.colors)
                                            _ColorSwatchChip(
                                              name: c,
                                              hex: p.colorHexMap[c],
                                              selected: _selectedColor == c,
                                              onTap: () => setState(() => _selectedColor = c),
                                            ),
                                        ],
                                      ),
                                    ],
                                    if (p.sizes.isNotEmpty) ...[
                                      const SizedBox(height: 12),
                                      Text('Size', style: GoogleFonts.inter(fontWeight: FontWeight.w800)),
                                      const SizedBox(height: 6),
                                      Wrap(
                                        spacing: 8,
                                        children: [
                                          for (final s in p.sizes)
                                            ChoiceChip(
                                              label: Text(s),
                                              selected: _selectedSize == s,
                                              selectedColor: DtColors.goldPale,
                                              onSelected: (_) => setState(() => _selectedSize = s),
                                            ),
                                        ],
                                      ),
                                    ],
                                    if (p.wholesalerMcq &&
                                        p.colors.isNotEmpty &&
                                        p.sizes.isNotEmpty &&
                                        ref.read(dtCurrentRoleProvider) == DtUserRole.wholesale) ...[
                                      const SizedBox(height: 14),
                                      DtWholesalerMcqMatrix(
                                        colors: p.colors,
                                        sizes: p.sizes,
                                        unitPrice: p.price,
                                        minMcq: p.moq > 1 ? p.moq : 6,
                                        onChanged: (map) {
                                          final sum = map.values.fold<int>(0, (a, b) => a + b);
                                          if (sum > 0) setState(() => _qty = sum);
                                        },
                                      ),
                                    ],
                                    const SizedBox(height: 14),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        DtPaleButton(
                                          label: 'Size Guide',
                                          onPressed: () => showDtSizeChartModal(context, ref),
                                        ),
                                        DtPaleButton(
                                          label: ref.watch(dtCompareIdsProvider).contains(p.id)
                                              ? 'Comparing'
                                              : 'Compare',
                                          onPressed: () {
                                            final list = [...ref.read(dtCompareIdsProvider)];
                                            if (list.contains(p.id)) {
                                              list.remove(p.id);
                                            } else if (list.length < 3) {
                                              list.add(p.id);
                                            } else {
                                              ScaffoldMessenger.of(context).showSnackBar(
                                                const SnackBar(content: Text('Maximum 3 products can be compared.')),
                                              );
                                              return;
                                            }
                                            ref.read(dtCompareIdsProvider.notifier).state = list;
                                          },
                                        ),
                                        DtPaleButton(
                                          label: 'Write Review',
                                          onPressed: () => showDtWriteReviewModal(context, ref, p.id),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    // Live Pincode Estimator
                                    Row(
                                      children: [
                                        Expanded(
                                          child: TextField(
                                            controller: _pincodeCtrl,
                                            keyboardType: TextInputType.number,
                                            maxLength: 6,
                                            decoration: InputDecoration(
                                              isDense: true,
                                              counterText: '',
                                              labelText: 'Check Delivery PIN Code',
                                              border: OutlineInputBorder(
                                                borderRadius: BorderRadius.circular(10),
                                              ),
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        DtPaleButton(label: 'Check', height: 42, onPressed: _checkPincode),
                                      ],
                                    ),
                                    if (_pincodeMsg.isNotEmpty)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 6),
                                        child: Text(
                                          _pincodeMsg,
                                          style: GoogleFonts.inter(
                                            color: _pincodeOk ? DtColors.emerald : DtColors.crimson,
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    const SizedBox(height: 16),
                                    // Dual Luxury Trust Strip (product.php:531-558)
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: DtColors.goldPaleSoft,
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(color: DtColors.goldBorderLight),
                                            ),
                                            child: Row(
                                              children: [
                                                Container(
                                                  width: 32,
                                                  height: 32,
                                                  alignment: Alignment.center,
                                                  decoration: BoxDecoration(
                                                    color: const Color(0x33D4AF37),
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: DtSvgIcons.sparkles(size: 15, color: DtColors.darkGold),
                                                ),
                                                const SizedBox(width: 8),
                                                Expanded(
                                                  child: Column(
                                                    crossAxisAlignment: CrossAxisAlignment.start,
                                                    children: [
                                                      Text(
                                                        '100% Quality',
                                                        style: GoogleFonts.inter(
                                                          color: DtColors.headingInk,
                                                          fontSize: 11,
                                                          fontWeight: FontWeight.w800,
                                                        ),
                                                      ),
                                                      Text(
                                                        p.fabric.isNotEmpty ? p.fabric : 'Authentic Fabric',
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: GoogleFonts.inter(color: DtColors.midText, fontSize: 9.8),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          child: Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFFECFDF5),
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(color: const Color(0x4D15803D)),
                                            ),
                                            child: Row(
                                              children: [
                                                Container(
                                                  width: 32,
                                                  height: 32,
                                                  alignment: Alignment.center,
                                                  decoration: BoxDecoration(
                                                    color: const Color(0x2615803D),
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: DtSvgIcons.truck(size: 15, color: DtColors.emerald),
                                                ),
                                                const SizedBox(width: 8),
                                                Expanded(
                                                  child: Column(
                                                    crossAxisAlignment: CrossAxisAlignment.start,
                                                    children: [
                                                      Text(
                                                        'Fast Delivery',
                                                        style: GoogleFonts.inter(
                                                          color: DtColors.headingInk,
                                                          fontSize: 11,
                                                          fontWeight: FontWeight.w800,
                                                        ),
                                                      ),
                                                      Text(
                                                        'Dispatch in 24–48h',
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: GoogleFonts.inter(color: DtColors.emerald, fontSize: 9.8, fontWeight: FontWeight.w600),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 14),
                                    DtEmeraldButton(
                                      label: 'Instant Order via WhatsApp',
                                      onPressed: () => DtNativeBridge.openWhatsAppConcierge(
                                        phoneDigits: AppConfig.officialWhatsApp,
                                        message: 'Inquiry for ${p.title} (SKU: ${p.sku}) '
                                            'Color: $_selectedColor Size: $_selectedSize Qty: $_qty',
                                      ),
                                    ),
                                    const SizedBox(height: 14),
                                    // Exact 3 Collapsible Luxury Accordions (product.php:711-833)
                                    Theme(
                                      data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                                      child: Column(
                                        children: [
                                          _pdpAccordion(
                                            title: 'Product Details',
                                            icon: DtSvgIcons.boxPackage(size: 15, color: DtColors.darkGold),
                                            initiallyExpanded: true,
                                            child: Text(
                                              p.description.isNotEmpty
                                                  ? p.description
                                                  : 'Detailed specifications have not been published for this product yet. Message us on WhatsApp and we will confirm them for you.',
                                              style: GoogleFonts.inter(
                                                color: DtColors.bodyText,
                                                fontSize: 12.2,
                                                height: 1.5,
                                              ),
                                            ),
                                          ),
                                          _pdpAccordion(
                                            title: 'Fabric & Garment Specifications',
                                            icon: DtSvgIcons.card(size: 15, color: DtColors.darkGold),
                                            child: Column(
                                              children: [
                                                _SpecTile('Fabric', p.fabric),
                                                _SpecTile('Weave', p.weave),
                                                _SpecTile('Zari Type', p.zariType),
                                                _SpecTile('Blouse Piece', p.blousePiece),
                                                _SpecTile('Occasion', p.occasion),
                                              ],
                                            ),
                                          ),
                                          _pdpAccordion(
                                            title: 'Fast Delivery, 100% Original & Fast Exchange',
                                            icon: DtSvgIcons.shield(size: 15, color: DtColors.emerald),
                                            child: Column(
                                              children: [
                                                _trustMiniCard(
                                                  bg: DtColors.goldPaleSoft,
                                                  border: DtColors.goldBorderLight,
                                                  icon: DtSvgIcons.sparkles(size: 15, color: DtColors.darkGold),
                                                  title: '100% Original Certified Handloom',
                                                  desc: "Authentic ethnic couture directly sourced from DT Brand's master weavers with silk authenticity guarantee.",
                                                ),
                                                const SizedBox(height: 8),
                                                _trustMiniCard(
                                                  bg: const Color(0xFFECFDF5),
                                                  border: const Color(0x4D15803D),
                                                  icon: DtSvgIcons.bolt(size: 15, color: DtColors.emerald),
                                                  title: 'Fast Express Priority Dispatch',
                                                  desc: 'Dispatched within 24–48 hours with live SMS/WhatsApp shipment tracking across 19,000+ Indian pincodes.',
                                                ),
                                                const SizedBox(height: 8),
                                                _trustMiniCard(
                                                  bg: DtColors.infoBlueBg,
                                                  border: const Color(0x4D1D4ED8),
                                                  icon: DtSvgIcons.truck(size: 15, color: DtColors.infoBlue),
                                                  title: '7-Day Fast Doorstep Exchange',
                                                  desc: 'Zero-hassle size or fit exchanges arranged instantly with doorstep pickup via our dedicated WhatsApp concierge.',
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 20),
                                    // Verified Customer Reviews (product.php:839) — FIXED REAL API KEYS!
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                'BOUTIQUE CLIENT SOCIAL PROOF',
                                                style: GoogleFonts.inter(
                                                  color: DtColors.darkGold,
                                                  fontSize: 9.2,
                                                  fontWeight: FontWeight.w800,
                                                  letterSpacing: 0.9,
                                                ),
                                              ),
                                              Text(
                                                'Verified Customer Reviews',
                                                style: GoogleFonts.cinzel(
                                                  color: DtColors.headingInk,
                                                  fontSize: 16.5,
                                                  fontWeight: FontWeight.w800,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        DtGoldButton(
                                          label: 'Write a Review',
                                          height: 34,
                                          fontSize: 10.5,
                                          uppercase: false,
                                          onPressed: () => showDtWriteReviewModal(context, ref, p.id),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    FutureBuilder<List<Map<String, dynamic>>>(
                                      future: ref.read(dtCommerceRepoProvider).fetchProductReviews(p.id),
                                      builder: (_, snap) {
                                        if (snap.connectionState == ConnectionState.waiting) {
                                          return const Padding(
                                            padding: EdgeInsets.all(12),
                                            child: CircularProgressIndicator(color: DtColors.darkGold),
                                          );
                                        }
                                        final reviews = snap.data ?? const [];
                                        if (reviews.isEmpty) {
                                          return Container(
                                            width: double.infinity,
                                            padding: const EdgeInsets.all(14),
                                            decoration: BoxDecoration(
                                              color: Colors.white,
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(color: DtColors.softPlatinum),
                                            ),
                                            child: Text(
                                              'No approved reviews published for this weave yet.',
                                              style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12),
                                            ),
                                          );
                                        }
                                        return Column(
                                          children: [
                                            for (final r in reviews)
                                              Container(
                                                width: double.infinity,
                                                margin: const EdgeInsets.only(bottom: 10),
                                                padding: const EdgeInsets.all(12),
                                                decoration: BoxDecoration(
                                                  color: Colors.white,
                                                  borderRadius: BorderRadius.circular(12),
                                                  border: Border.all(color: DtColors.goldBorderLight),
                                                ),
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Row(
                                                      children: [
                                                        Expanded(
                                                          child: Text(
                                                            (r['customer_name'] ?? r['reviewer_name'] ?? r['name'] ?? 'Verified Buyer').toString(),
                                                            style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 12.2),
                                                          ),
                                                        ),
                                                        if (r['rating'] is num)
                                                          DtFrostedRatingPill(rating: r['rating'] as num),
                                                      ],
                                                    ),
                                                    if ((r['city'] ?? '').toString().isNotEmpty)
                                                      Padding(
                                                        padding: const EdgeInsets.only(top: 2),
                                                        child: Text(
                                                          '${r['city']} • ${(r['verified_buyer'] == 1 || r['verified_buyer'] == true) ? 'Verified Purchase' : 'Verified Buyer'}',
                                                          style: GoogleFonts.inter(
                                                            color: DtColors.emerald,
                                                            fontSize: 10,
                                                            fontWeight: FontWeight.w700,
                                                          ),
                                                        ),
                                                      ),
                                                    if ((r['review_title'] ?? '').toString().isNotEmpty)
                                                      Padding(
                                                        padding: const EdgeInsets.only(top: 5),
                                                        child: Text(
                                                          r['review_title'].toString(),
                                                          style: GoogleFonts.inter(
                                                            color: DtColors.headingInk,
                                                            fontSize: 12,
                                                            fontWeight: FontWeight.w800,
                                                          ),
                                                        ),
                                                      ),
                                                    const SizedBox(height: 4),
                                                    Text(
                                                      (r['review_text'] ?? r['comment'] ?? r['review'] ?? '').toString(),
                                                      style: GoogleFonts.inter(color: DtColors.bodyText, fontSize: 12, height: 1.45),
                                                    ),
                                                    if ((r['store_reply'] ?? r['admin_reply'] ?? '').toString().trim().isNotEmpty)
                                                      Container(
                                                        width: double.infinity,
                                                        margin: const EdgeInsets.only(top: 8),
                                                        padding: const EdgeInsets.all(8),
                                                        decoration: BoxDecoration(
                                                          color: DtColors.goldPaleSoft,
                                                          borderRadius: BorderRadius.circular(8),
                                                          border: Border.all(color: DtColors.goldBorderLight),
                                                        ),
                                                        child: Text(
                                                          "DT Brand's Reply: ${(r['store_reply'] ?? r['admin_reply']).toString()}",
                                                          style: GoogleFonts.inter(
                                                            color: DtColors.tickerStart,
                                                            fontSize: 11,
                                                            fontWeight: FontWeight.w600,
                                                          ),
                                                        ),
                                                      ),
                                                  ],
                                                ),
                                              ),
                                          ],
                                        );
                                      },
                                    ),
                                    // Related Styles Rail (product.php:994)
                                    _buildRelatedStyles(context, p),
                                  ],
                                ),
                              ),
                              DtMasterFooter(
                                categories: ref.watch(dtContentProvider).valueOrNull?.categories ?? const [],
                                publicContact: ref.watch(dtContentProvider).valueOrNull?.publicContact ?? const {},
                              ),
                              Container(height: 78, color: DtColors.obsidianDeep),
                            ],
                          ),
              ),
            ],
          ),
          if (p != null)
            Align(
              alignment: Alignment.bottomCenter,
              child: DtPdpStickyBottomBar(
                enabled: p.isPurchasable && p.inStock,
                isAdding: _adding,
                onAddToBag: () => _addToBag(goCheckout: false),
                onBuyNow: () => _addToBag(goCheckout: true),
              ),
            ),
        ],
      ),
    );
  }

  Widget _pdpAccordion({
    required String title,
    required Widget icon,
    required Widget child,
    bool initiallyExpanded = false,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: DtColors.goldBorderLight),
      ),
      child: ExpansionTile(
        initiallyExpanded: initiallyExpanded,
        tilePadding: const EdgeInsets.symmetric(horizontal: 12),
        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        iconColor: DtColors.darkGold,
        collapsedIconColor: DtColors.darkGold,
        leading: Container(
          width: 32,
          height: 32,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: DtColors.goldPaleSoft,
            borderRadius: BorderRadius.circular(8),
          ),
          child: icon,
        ),
        title: Text(
          title,
          style: GoogleFonts.inter(
            color: DtColors.headingInk,
            fontSize: 12.6,
            fontWeight: FontWeight.w800,
          ),
        ),
        children: [child],
      ),
    );
  }

  Widget _trustMiniCard({
    required Color bg,
    required Color border,
    required Widget icon,
    required String title,
    required String desc,
  }) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(padding: const EdgeInsets.only(top: 2), child: icon),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: GoogleFonts.inter(color: DtColors.headingInk, fontSize: 11.4, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 2),
                Text(
                  desc,
                  style: GoogleFonts.inter(color: DtColors.bodyText, fontSize: 10.6, height: 1.4),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRelatedStyles(BuildContext context, DtProduct current) {
    final all = ref.watch(dtCatalogProductsProvider('ALL')).valueOrNull ?? const <DtProduct>[];
    final related = all.where((item) => item.id != current.id).take(8).toList();
    if (related.isEmpty) return const SizedBox.shrink();
    final wishIds = ref.watch(dtWishlistIdsProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 22),
        Text(
          'Related Styles',
          style: GoogleFonts.cinzel(
            color: DtColors.headingInk,
            fontSize: 17,
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          height: 318,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: related.length,
            separatorBuilder: (_, __) => const SizedBox(width: 10),
            itemBuilder: (_, i) {
              final r = related[i];
              return DtProductCard(
                width: 162,
                compact: true,
                product: r,
                isWishlisted: wishIds.contains(r.id),
                onTap: () => context.push('/product/${r.id}'),
                onQuickView: () => showDtQuickView(context, ref, r),
                onToggleWishlist: () {
                  final set = {...ref.read(dtWishlistIdsProvider)};
                  final add = !set.contains(r.id);
                  if (add) {
                    set.add(r.id);
                  } else {
                    set.remove(r.id);
                  }
                  ref.read(dtWishlistIdsProvider.notifier).state = set;
                  ref.read(dtWishlistCountProvider.notifier).state = set.length;
                  ref.read(dtCommerceRepoProvider).setWishlistItem(productId: r.id, add: add).ignore();
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class _SpecTile extends StatelessWidget {
  const _SpecTile(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    if (value.trim().isEmpty) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: DtColors.softPlatinum)),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 110,
            child: Text(
              label,
              style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: GoogleFonts.inter(color: DtColors.headingInk, fontSize: 12, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }

}

class _ColorSwatchChip extends StatelessWidget {
  const _ColorSwatchChip({
    required this.name,
    required this.selected,
    required this.onTap,
    this.hex,
  });

  final String name;
  final String? hex;
  final bool selected;
  final VoidCallback onTap;

  Color? _parseHex(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final clean = raw.replaceAll('#', '').trim();
    if (clean.length == 6) {
      final v = int.tryParse('FF$clean', radix: 16);
      if (v != null) return Color(v);
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final swatch = _parseHex(hex);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? DtColors.goldPale : Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? DtColors.darkGold : DtColors.softPlatinum,
            width: selected ? 1.8 : 1.0,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (swatch != null) ...[
              Container(
                width: 14,
                height: 14,
                decoration: BoxDecoration(
                  color: swatch,
                  shape: BoxShape.circle,
                  border: Border.all(color: const Color(0x44000000)),
                ),
              ),
              const SizedBox(width: 6),
            ],
            Text(
              name,
              style: GoogleFonts.inter(
                color: selected ? DtColors.tickerStart : DtColors.darkText,
                fontSize: 11.5,
                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }

}
