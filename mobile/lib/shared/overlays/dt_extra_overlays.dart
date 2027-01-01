import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
import 'dt_overlays.dart';

/// Slide-over Shopping Bag drawer (`cartDrawerModal` in Shared/cart.php).
Future<void> showDtCartDrawer(BuildContext context, WidgetRef ref) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'cartDrawerModal',
    builder: (ctx) => Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.85),
      decoration: const BoxDecoration(
        color: DtColors.creamBg,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
      ),
      child: SafeArea(
        top: false,
        child: FutureBuilder<List<DtCartItem>>(
          future: ref.read(dtCommerceRepoProvider).fetchCart(),
          builder: (_, snap) {
            final items = snap.data ?? const <DtCartItem>[];
            final subtotal = items.fold<double>(0, (s, i) => s + i.lineTotal);
            return Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _SheetHeader(
                  title: 'MY SHOPPING BAG',
                  onClose: () => Navigator.pop(ctx),
                ),
                if (snap.connectionState == ConnectionState.waiting)
                  const Padding(
                    padding: EdgeInsets.all(28),
                    child: CircularProgressIndicator(color: DtColors.darkGold),
                  )
                else if (items.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      children: [
                        DtSvgIcons.bag(size: 32, color: DtColors.darkGold),
                        const SizedBox(height: 8),
                        Text(
                          'Your bag is currently empty.',
                          style: GoogleFonts.inter(color: DtColors.midText, fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  )
                else
                  Flexible(
                    child: ListView.separated(
                      shrinkWrap: true,
                      padding: const EdgeInsets.all(12),
                      itemCount: items.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        final it = items[i];
                        return Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: DtColors.softPlatinum),
                          ),
                          child: Row(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(6),
                                child: CachedNetworkImage(
                                  imageUrl: AppConfig.resolveMediaUrl(it.image),
                                  width: 48,
                                  height: 62,
                                  fit: BoxFit.cover,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(it.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                                    Text('Qty ${it.qty}', style: GoogleFonts.inter(fontSize: 11, color: DtColors.lightText)),
                                    DtRupeePrice(amount: it.lineTotal, fontSize: 13),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (items.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text('Subtotal', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
                              DtRupeePrice(amount: subtotal, fontSize: 16),
                            ],
                          ),
                        ),
                      Row(
                        children: [
                          if (items.isNotEmpty) ...[
                            DtPaleButton(
                              label: 'Full Bag',
                              height: 44,
                              onPressed: () {
                                Navigator.pop(ctx);
                                ctx.push('/cart');
                              },
                            ),
                            const SizedBox(width: 8),
                          ],
                          Expanded(
                            child: DtGoldButton(
                              label: items.isEmpty ? 'Browse Shop' : 'Checkout',
                              onPressed: () {
                                Navigator.pop(ctx);
                                ctx.push(items.isEmpty ? '/shop' : '/checkout');
                              },
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    ),
  );
}

/// Slide-over Wishlist drawer (`wishlistDrawerModal` in Shared/wishlist.php).
Future<void> showDtWishlistDrawer(BuildContext context, WidgetRef ref) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'wishlistDrawerModal',
    builder: (ctx) {
      final ids = ref.watch(dtWishlistIdsProvider);
      final all = ref.watch(dtCatalogProductsProvider('ALL')).valueOrNull ?? const <DtProduct>[];
      final saved = all.where((p) => ids.contains(p.id)).toList();
      return Container(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.8),
        decoration: const BoxDecoration(
          color: DtColors.creamBg,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _SheetHeader(
                title: 'SAVED WISHLIST (${saved.length})',
                onClose: () => Navigator.pop(ctx),
              ),
              if (saved.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(28),
                  child: Text(
                    'No saved weaves yet.',
                    style: GoogleFonts.inter(color: DtColors.midText, fontWeight: FontWeight.w600),
                  ),
                )
              else
                Flexible(
                  child: ListView.separated(
                    shrinkWrap: true,
                    padding: const EdgeInsets.all(12),
                    itemCount: saved.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final p = saved[i];
                      return ListTile(
                        tileColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                          side: const BorderSide(color: DtColors.softPlatinum),
                        ),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: CachedNetworkImage(
                            imageUrl: AppConfig.resolveMediaUrl(p.primaryImage),
                            width: 44,
                            height: 56,
                            fit: BoxFit.cover,
                          ),
                        ),
                        title: Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: p.price > 0 ? DtRupeePrice(amount: p.price, fontSize: 12.5) : null,
                        trailing: IconButton(
                          icon: DtSvgIcons.close(size: 14, color: DtColors.crimson),
                          onPressed: () {
                            final next = {...ref.read(dtWishlistIdsProvider)}..remove(p.id);
                            ref.read(dtWishlistIdsProvider.notifier).state = next;
                            ref.read(dtWishlistCountProvider.notifier).state = next.length;
                            ref.read(dtCommerceRepoProvider).setWishlistItem(productId: p.id, add: false).ignore();
                          },
                        ),
                        onTap: () {
                          Navigator.pop(ctx);
                          ctx.push('/product/${p.id}');
                        },
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );
}

/// Floating Compare Dock (`#dtCompareDock` in Shared/compare.php, max 3 items).
class DtCompareDock extends ConsumerWidget {
  const DtCompareDock({super.key, required this.catalog});
  final List<DtProduct> catalog;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ids = ref.watch(dtCompareIdsProvider);
    final hidden = ref.watch(dtOverlayProvider).isNotEmpty;
    if (ids.isEmpty || hidden) return const SizedBox.shrink();

    final items = catalog.where((p) => ids.contains(p.id)).toList();
    if (items.isEmpty) return const SizedBox.shrink();

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: DtColors.obsidian,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: DtColors.goldRadiant, width: 1.5),
        boxShadow: const [BoxShadow(color: Color(0x57181512), blurRadius: 20, offset: Offset(0, 8))],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '${items.length} / 3 selected',
            style: GoogleFonts.inter(
              color: DtColors.goldBright,
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(width: 10),
          DtGoldButton(
            label: 'Compare',
            height: 32,
            fontSize: 11,
            onPressed: () => showDtCompareModal(context, ref, items),
          ),
          const SizedBox(width: 6),
          TextButton(
            onPressed: () => ref.read(dtCompareIdsProvider.notifier).state = const [],
            child: Text(
              'Clear',
              style: GoogleFonts.inter(color: DtColors.goldPaleSoft, fontSize: 11),
            ),
          ),
        ],
      ),
    );
  }
}

/// Side-by-side Compare Ensembles modal (`#dtCompareModal` in Shared/compare.php).
Future<void> showDtCompareModal(
  BuildContext context,
  WidgetRef ref,
  List<DtProduct> items,
) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'dtCompareModal',
    builder: (ctx) => Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.85),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _SheetHeader(title: 'COMPARE ENSEMBLES', onClose: () => Navigator.pop(ctx)),
            Flexible(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.all(14),
                child: DataTable(
                  headingRowColor: WidgetStateProperty.all(DtColors.goldPaleSoft),
                  columns: [
                    const DataColumn(label: Text('Attribute')),
                    for (final p in items)
                      DataColumn(
                        label: SizedBox(
                          width: 120,
                          child: Text(p.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                  ],
                  rows: [
                    _cmpRow('SKU', items, (p) => p.sku),
                    _cmpRow('Category', items, (p) => p.categoryName),
                    _cmpRow('Fabric', items, (p) => p.fabric),
                    _cmpRow('Weave', items, (p) => p.weave),
                    _cmpRow('Zari', items, (p) => p.zariType),
                    _cmpRow('Rate', items, (p) => p.price > 0 ? '₹${formatInr(p.price)}' : 'Trade Only'),
                    _cmpRow('Rating', items, (p) => p.rating != null ? p.rating!.toStringAsFixed(1) : '—'),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

DataRow _cmpRow(String label, List<DtProduct> items, String Function(DtProduct) read) {
  return DataRow(
    cells: [
      DataCell(Text(label, style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 12))),
      for (final p in items) DataCell(Text(read(p).isEmpty ? '—' : read(p), style: GoogleFonts.inter(fontSize: 12))),
    ],
  );
}

/// PDP Size Chart Modal (`#pdpSizeChartModal` in product.php).
Future<void> showDtSizeChartModal(BuildContext context, WidgetRef ref) {
  const rows = [
    ['Saree Length', '5.50 m + 0.80 m Blouse'],
    ['Blouse Piece', 'Unstitched Running / Contrast'],
    ['Width', '44 – 45 inches (standard drape)'],
    ['Kurti S / M / L', 'Bust 36" / 38" / 40"'],
    ['Kurti XL / XXL', 'Bust 42" / 44"'],
  ];
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'pdpSizeChartModal',
    builder: (ctx) => Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _SheetHeader(title: 'SIZE & DRAPE GUIDE', onClose: () => Navigator.pop(ctx)),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                children: [
                  for (final r in rows)
                    Container(
                      padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 8),
                      decoration: const BoxDecoration(
                        border: Border(bottom: BorderSide(color: DtColors.softPlatinum)),
                      ),
                      child: Row(
                        children: [
                          Expanded(child: Text(r[0], style: GoogleFonts.inter(fontWeight: FontWeight.w700))),
                          Text(r[1], style: GoogleFonts.inter(color: DtColors.midText)),
                        ],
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

/// Full-screen Pinch-Zoom Lightbox (`#pdpLightboxOverlay` in product.php).
Future<void> showDtLightboxViewer({
  required BuildContext context,
  required WidgetRef ref,
  required List<String> images,
  int initialIndex = 0,
}) {
  ref.read(dtOverlayProvider.notifier).push('pdpLightboxOverlay');
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Close Viewer',
    barrierColor: Colors.black,
    pageBuilder: (ctx, _, __) => Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          PageView.builder(
            controller: PageController(initialPage: initialIndex),
            itemCount: images.length,
            itemBuilder: (_, i) => InteractiveViewer(
              minScale: 1,
              maxScale: 4,
              child: Center(
                child: CachedNetworkImage(
                  imageUrl: AppConfig.resolveMediaUrl(images[i]),
                  fit: BoxFit.contain,
                ),
              ),
            ),
          ),
          SafeArea(
            child: Align(
              alignment: Alignment.topRight,
              child: IconButton(
                onPressed: () => Navigator.pop(ctx),
                icon: DtSvgIcons.close(size: 20, color: DtColors.goldAccentText),
              ),
            ),
          ),
        ],
      ),
    ),
  ).whenComplete(() => ref.read(dtOverlayProvider.notifier).pop('pdpLightboxOverlay'));
}

/// Smart Share Modal (`#smartShareOverlay` in Shared/smartshare.php).
Future<void> showDtSmartShareModal(
  BuildContext context,
  WidgetRef ref,
  DtProduct product,
) {
  final text = '${product.title}\nSKU: ${product.sku}\n'
      '${product.price > 0 ? 'Rate: ₹${formatInr(product.price)}\n' : ''}'
      '${AppConfig.baseUrl}/product.php?id=${product.id}';
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'smartShareOverlay',
    builder: (ctx) => Container(
      padding: const EdgeInsets.all(16),
      decoration: const BoxDecoration(
        color: DtColors.creamBg,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _SheetHeader(title: 'SMART SHARE', onClose: () => Navigator.pop(ctx)),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: DtColors.softPlatinum),
              ),
              child: Text(text, style: GoogleFonts.inter(fontSize: 12, color: DtColors.bodyText)),
            ),
            const SizedBox(height: 12),
            DtEmeraldButton(
              label: 'Share via WhatsApp',
              onPressed: () {
                Navigator.pop(ctx);
                DtNativeBridge.openWhatsAppConcierge(
                  phoneDigits: AppConfig.officialWhatsApp,
                  message: text,
                );
              },
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: DtGoldButton(
                    label: 'System Share',
                    onPressed: () {
                      Navigator.pop(ctx);
                      DtNativeBridge.shareProductText(text, subject: product.title);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                DtPaleButton(
                  label: 'Copy',
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: text));
                    Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Product details copied.')),
                    );
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}

/// Write Review Modal (`#pdpWriteReviewModal` in product.php) wired to `/api/reviews.php`.
Future<void> showDtWriteReviewModal(
  BuildContext context,
  WidgetRef ref,
  int productId,
) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'pdpWriteReviewModal',
    builder: (ctx) => _WriteReviewSheet(productId: productId),
  );
}

class _WriteReviewSheet extends ConsumerStatefulWidget {
  const _WriteReviewSheet({required this.productId});
  final int productId;

  @override
  ConsumerState<_WriteReviewSheet> createState() => _WriteReviewSheetState();
}

class _WriteReviewSheetState extends ConsumerState<_WriteReviewSheet> {
  final _nameCtrl = TextEditingController();
  final _commentCtrl = TextEditingController();
  int _rating = 5;
  bool _busy = false;
  String _msg = '';

  @override
  void dispose() {
    _nameCtrl.dispose();
    _commentCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_commentCtrl.text.trim().length < 5) {
      setState(() => _msg = 'Please write at least 5 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      final res = await ref.read(dtApiClientProvider).postJson(
        '/api/reviews.php',
        body: {
          'action': 'submit',
          'product_id': widget.productId,
          'rating': _rating,
          'reviewer_name': _nameCtrl.text.trim(),
          'comment': _commentCtrl.text.trim(),
        },
      );
      if (!mounted) return;
      if (res['success'] == true) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Review submitted for moderation.')),
        );
      } else {
        setState(() => _msg = (res['message'] ?? 'Could not submit review.').toString());
      }
    } catch (_) {
      if (mounted) setState(() => _msg = 'Server unavailable. Try again later.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        padding: const EdgeInsets.all(16),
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
              _SheetHeader(title: 'WRITE A REVIEW', onClose: () => Navigator.pop(context)),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  for (int s = 1; s <= 5; s++)
                    IconButton(
                      onPressed: () => setState(() => _rating = s),
                      icon: DtSvgIcons.starFilled(
                        size: 26,
                        color: s <= _rating ? DtColors.goldRadiant : DtColors.softPlatinum,
                      ),
                    ),
                ],
              ),
              TextField(
                controller: _nameCtrl,
                decoration: const InputDecoration(labelText: 'Your Name', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _commentCtrl,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Share your weave experience', border: OutlineInputBorder()),
              ),
              if (_msg.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(_msg, style: GoogleFonts.inter(color: DtColors.crimson, fontSize: 12)),
              ],
              const SizedBox(height: 12),
              DtGoldButton(label: 'Submit Review', isLoading: _busy, onPressed: _busy ? null : _submit),
            ],
          ),
        ),
      ),
    );
  }
}

/// DT AI Help Concierge Drawer (`#dtAiHelpDrawer`) wired to `/api/ai.php?action=help_chat`.
Future<void> showDtAiHelpDrawer(BuildContext context, WidgetRef ref) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'dtAiHelpDrawer',
    builder: (ctx) => const _DtAiHelpSheet(),
  );
}

class _DtAiHelpSheet extends ConsumerStatefulWidget {
  const _DtAiHelpSheet();

  @override
  ConsumerState<_DtAiHelpSheet> createState() => _DtAiHelpSheetState();
}

class _DtAiHelpSheetState extends ConsumerState<_DtAiHelpSheet> {
  final _msgCtrl = TextEditingController();
  final _messages = <(String, String)>[];
  bool _sending = false;

  @override
  void dispose() {
    _msgCtrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty) return;
    setState(() {
      _messages.add(('user', text));
      _msgCtrl.clear();
      _sending = true;
    });
    try {
      final res = await ref.read(dtApiClientProvider).postJson(
        '/api/ai.php',
        query: {'action': 'help_chat'},
        body: {'message': text},
      );
      final reply = (res['reply'] ?? res['message'] ?? 'Concierge service unavailable right now.').toString();
      if (mounted) setState(() => _messages.add(('assistant', reply)));
    } catch (_) {
      if (mounted) {
        setState(() => _messages.add(('assistant', 'Unable to reach AI concierge. Try WhatsApp support.')));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.75),
        decoration: const BoxDecoration(
          color: DtColors.creamBg,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            children: [
              _SheetHeader(title: "DT BRAND'S AI HELP", onClose: () => Navigator.pop(context)),
              Expanded(
                child: _messages.isEmpty
                    ? Center(
                        child: Text(
                          'Ask about fabrics, delivery PIN codes, or orders.',
                          style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12.5),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(12),
                        itemCount: _messages.length,
                        itemBuilder: (_, i) {
                          final isUser = _messages[i].$1 == 'user';
                          return Align(
                            alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              constraints: const BoxConstraints(maxWidth: 280),
                              decoration: BoxDecoration(
                                color: isUser ? DtColors.obsidian : Colors.white,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: isUser ? DtColors.goldRadiant : DtColors.softPlatinum,
                                ),
                              ),
                              child: Text(
                                _messages[i].$2,
                                style: GoogleFonts.inter(
                                  color: isUser ? DtColors.goldPaleSoft : DtColors.darkText,
                                  fontSize: 12.5,
                                ),
                              ),
                            ),
                          );
                        },
                      ),
              ),
              Padding(
                padding: const EdgeInsets.all(10),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _msgCtrl,
                        onSubmitted: (_) => _send(),
                        decoration: InputDecoration(
                          isDense: true,
                          hintText: 'Ask DT Brand concierge...',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    DtGoldButton(
                      label: 'Send',
                      height: 42,
                      isLoading: _sending,
                      onPressed: _sending ? null : _send,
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

class _SheetHeader extends StatelessWidget {
  const _SheetHeader({required this.title, required this.onClose});
  final String title;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 8, 10),
      decoration: const BoxDecoration(
        color: DtColors.goldPaleSoft,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        border: Border(bottom: BorderSide(color: DtColors.goldBorderLight)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: GoogleFonts.cinzel(
                color: DtColors.headingInk,
                fontSize: 14,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.8,
              ),
            ),
          ),
          IconButton(onPressed: onClose, icon: DtSvgIcons.close(size: 16)),
        ],
      ),
    );
  }
}
