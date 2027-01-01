import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:video_player/video_player.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../platform/dt_native_bridge.dart';

/// Helper that registers an overlay ID on DtOverlayController so all floating
/// mobile bottom bars & sticky PDP bars auto-hide, matching PHP body-class rules.
Future<T?> showDtOverlaySheet<T>({
  required BuildContext context,
  required WidgetRef ref,
  required String overlayId,
  required WidgetBuilder builder,
}) async {
  ref.read(dtOverlayProvider.notifier).push(overlayId);
  try {
    return await showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      barrierColor: const Color(0xB8181410),
      builder: builder,
    );
  } finally {
    ref.read(dtOverlayProvider.notifier).pop(overlayId);
  }
}

/// Home Menu Drawer (homeMenuDrawer in includes/homebottomfooter.php).
Future<void> showDtHomeMenuDrawer(BuildContext context, WidgetRef ref) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'homeMenuDrawer',
    builder: (ctx) {
      final role = ref.read(dtCurrentRoleProvider);
      final items = <(String, String)>[
        ('Home', '/'),
        ('Shop Catalog', '/shop'),
        ('Wishlist', '/wishlist'),
        ('My Bag', '/cart'),
        ('Track Order', '/track'),
        ('My Account & Orders', '/account'),
        ('Reseller Portal', '/reseller'),
        ('Retailer Portal', '/retailer'),
        ('Wholesale Hub', '/wholesale'),
        ('About Our Heritage', '/about-us'),
        ('Contact Atelier', '/contact'),
        ('Shipping Policy', '/shipping'),
        ('Privacy Policy', '/privacy'),
        ('Terms of Supply', '/terms'),
        if (role.isStaff) ('Staff CRM Inbox', '/staff/crm'),
      ];
      return Container(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.85),
        decoration: const BoxDecoration(
          color: DtColors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 10),
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: DtColors.softPlatinum,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 12, 8),
                child: Row(
                  children: [
                    Text(
                      "DT BRAND'S MENU",
                      style: GoogleFonts.cinzel(
                        color: DtColors.darkGold,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.2,
                      ),
                    ),
                    const Spacer(),
                    IconButton(
                      onPressed: () => Navigator.pop(ctx),
                      icon: DtSvgIcons.close(size: 16),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1, color: DtColors.softPlatinum),
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1, color: DtColors.offWhite3),
                  itemBuilder: (_, i) => ListTile(
                    dense: true,
                    title: Text(
                      items[i].$1,
                      style: GoogleFonts.inter(
                        color: DtColors.darkText,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    trailing: DtSvgIcons.chevronRight(size: 12, color: DtColors.darkGold),
                    onTap: () {
                      Navigator.pop(ctx);
                      ctx.push(items[i].$2);
                    },
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(14),
                child: DtEmeraldButton(
                  label: 'WhatsApp VIP Concierge',
                  onPressed: () => DtNativeBridge.openWhatsAppConcierge(
                    phoneDigits: AppConfig.officialWhatsApp,
                    message: "Hello DT Brand's, I need help with an order or collection.",
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}

/// Quick View Overlay (Shared/quickview.php -> #quickViewOverlay).
Future<void> showDtQuickView(
  BuildContext context,
  WidgetRef ref,
  DtProduct product,
) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'quickViewOverlay',
    builder: (ctx) => Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.88),
      decoration: const BoxDecoration(
        color: DtColors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
        border: Border(top: BorderSide(color: DtColors.goldBorderLight, width: 1.5)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 38,
                  height: 4.5,
                  decoration: BoxDecoration(
                    color: DtColors.softPlatinum,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Text(
                    'QUICK VIEW',
                    style: GoogleFonts.cinzel(
                      color: DtColors.darkGold,
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.0,
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    onPressed: () => Navigator.pop(ctx),
                    icon: DtSvgIcons.close(size: 16),
                  ),
                ],
              ),
              ClipRRect(
                borderRadius: BorderRadius.circular(DtRadii.lg),
                child: AspectRatio(
                  aspectRatio: 3 / 4,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      CachedNetworkImage(
                        imageUrl: AppConfig.resolveMediaUrl(product.primaryImage),
                        fit: BoxFit.cover,
                      ),
                      if (product.rating != null && product.rating! > 0)
                        Positioned(
                          right: 10,
                          bottom: 10,
                          child: DtFrostedRatingPill(rating: product.rating!),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                product.title,
                style: GoogleFonts.inter(
                  color: DtColors.headingInk,
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  Text(
                    'SKU: ${product.sku}',
                    style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 11.5),
                  ),
                  const SizedBox(width: 10),
                  if (product.fabric.isNotEmpty)
                    Text(
                      product.fabric,
                      style: GoogleFonts.inter(
                        color: DtColors.darkGold,
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              if (product.price > 0)
                Row(
                  children: [
                    DtRupeePrice(amount: product.price, fontSize: 20, color: DtColors.headingInk),
                    const SizedBox(width: 8),
                    if (product.oldPrice > product.price)
                      DtRupeePrice(
                        amount: product.oldPrice,
                        fontSize: 14,
                        color: DtColors.lightText,
                        strikeThrough: true,
                      ),
                  ],
                )
              else
                Text(
                  'Trade Only — Sign in with approved partner account',
                  style: GoogleFonts.inter(
                    color: DtColors.amber,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: DtGoldButton(
                      label: 'View Full Details',
                      onPressed: () {
                        Navigator.pop(ctx);
                        ctx.push('/product/${product.id}');
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  DtPaleButton(
                    label: 'Share',
                    icon: DtSvgIcons.share(size: 14, color: DtColors.tickerStart),
                    onPressed: () => DtNativeBridge.shareProductText(
                      '${product.title} (SKU: ${product.sku}) — ${AppConfig.baseUrl}/product.php?id=${product.id}',
                      subject: product.title,
                    ),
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

/// Full-screen shoppable Reels Overlay (Shared/reels.php -> #reelsModalOverlay).
/// Uses native VideoPlayerController (Media3 on Android, AVPlayer on iOS).
/// Guarantees ONLY ONE video plays at a time and disposes cleanly on close.
Future<void> showDtReelsOverlay(
  BuildContext context,
  WidgetRef ref,
  List<DtProduct> products, {
  int initialIndex = 0,
}) {
  final reelItems = products.where((p) => p.videos.isNotEmpty).toList();
  ref.read(dtOverlayProvider.notifier).push('reelsModalOverlay');
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Close Reels',
    barrierColor: const Color(0xEB0A0806),
    pageBuilder: (ctx, _, __) => _DtReelsDialog(
      items: reelItems,
      initialIndex: initialIndex.clamp(0, reelItems.isEmpty ? 0 : reelItems.length - 1),
    ),
  ).whenComplete(() => ref.read(dtOverlayProvider.notifier).pop('reelsModalOverlay'));
}

class _DtReelsDialog extends StatefulWidget {
  const _DtReelsDialog({required this.items, required this.initialIndex});
  final List<DtProduct> items;
  final int initialIndex;

  @override
  State<_DtReelsDialog> createState() => _DtReelsDialogState();
}

class _DtReelsDialogState extends State<_DtReelsDialog> {
  late final PageController _pageController;
  late int _current;

  @override
  void initState() {
    super.initState();
    _current = widget.initialIndex;
    _pageController = PageController(initialPage: _current);
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.items.isEmpty) {
      return Scaffold(
        backgroundColor: DtColors.obsidianDeep,
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DtSvgIcons.reelsClapper(size: 40, color: DtColors.goldRadiant),
              const SizedBox(height: 12),
              Text(
                'No shoppable video reels published yet.',
                style: GoogleFonts.inter(color: DtColors.goldPaleSoft, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 16),
              DtGoldButton(label: 'Close', onPressed: () => Navigator.pop(context)),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: const Color(0xFF0A0806),
      body: Stack(
        children: [
          PageView.builder(
            controller: _pageController,
            scrollDirection: Axis.vertical,
            itemCount: widget.items.length,
            onPageChanged: (i) => setState(() => _current = i),
            itemBuilder: (_, idx) => _ReelPlayerSlide(
              product: widget.items[idx],
              active: idx == _current,
            ),
          ),
          SafeArea(
            child: Align(
              alignment: Alignment.topRight,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: IconButton(
                  style: IconButton.styleFrom(backgroundColor: const Color(0x8814110E)),
                  onPressed: () => Navigator.pop(context),
                  icon: DtSvgIcons.close(size: 18, color: DtColors.goldAccentText),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ReelPlayerSlide extends StatefulWidget {
  const _ReelPlayerSlide({required this.product, required this.active});
  final DtProduct product;
  final bool active;

  @override
  State<_ReelPlayerSlide> createState() => _ReelPlayerSlideState();
}

class _ReelPlayerSlideState extends State<_ReelPlayerSlide> with WidgetsBindingObserver {
  VideoPlayerController? _controller;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.active) _initVideo();
  }

  @override
  void didUpdateWidget(covariant _ReelPlayerSlide oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.active && !oldWidget.active) {
      _initVideo();
    } else if (!widget.active && oldWidget.active) {
      _controller?.pause();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      _controller?.pause();
    }
  }

  Future<void> _initVideo() async {
    final url = AppConfig.resolveMediaUrl(widget.product.videos.first);
    if (url.isEmpty) {
      setState(() => _failed = true);
      return;
    }
    try {
      final ctrl = VideoPlayerController.networkUrl(Uri.parse(url));
      await ctrl.initialize();
      await ctrl.setLooping(true);
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      setState(() {
        _controller?.dispose();
        _controller = ctrl;
        _failed = false;
      });
      if (widget.active) await ctrl.play();
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = _controller;
    return GestureDetector(
      onTap: () {
        if (ctrl == null || !ctrl.value.isInitialized) return;
        setState(() {
          ctrl.value.isPlaying ? ctrl.pause() : ctrl.play();
        });
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (ctrl != null && ctrl.value.isInitialized)
            FittedBox(
              fit: BoxFit.cover,
              child: SizedBox(
                width: ctrl.value.size.width,
                height: ctrl.value.size.height,
                child: VideoPlayer(ctrl),
              ),
            )
          else
            CachedNetworkImage(
              imageUrl: AppConfig.resolveMediaUrl(widget.product.primaryImage),
              fit: BoxFit.cover,
            ),
          if (_failed)
            Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                decoration: BoxDecoration(
                  color: const Color(0xCC14110E),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: DtColors.goldRadiant),
                ),
                child: Text(
                  'Video unavailable on current network. Tap Retry.',
                  style: GoogleFonts.inter(color: Colors.white, fontSize: 12),
                ),
              ),
            ),
          Positioned(
            left: 14,
            right: 14,
            bottom: 28,
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xCC181512),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: DtColors.goldRadiant),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          widget.product.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(
                            color: DtColors.goldPaleSoft,
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 3),
                        if (widget.product.price > 0)
                          DtRupeePrice(
                            amount: widget.product.price,
                            fontSize: 13,
                            color: DtColors.goldAccentText,
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  DtGoldButton(
                    label: 'View',
                    height: 36,
                    onPressed: () {
                      Navigator.pop(context);
                      context.push('/product/${widget.product.id}');
                    },
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Direct UPI Dynamic Laser QR & UTR Verification Overlay (#coUpiModalOverlay).
/// STRICT INVARIANT: Launching UPI app or submitting UTR NEVER marks paid.
Future<void> showDtDirectUpiOverlay({
  required BuildContext context,
  required WidgetRef ref,
  required DtDirectUpiStatus initialStatus,
}) {
  return showDtOverlaySheet<void>(
    context: context,
    ref: ref,
    overlayId: 'coUpiModalOverlay',
    builder: (ctx) => _DirectUpiSheet(initialStatus: initialStatus),
  );
}

class _DirectUpiSheet extends ConsumerStatefulWidget {
  const _DirectUpiSheet({required this.initialStatus});
  final DtDirectUpiStatus initialStatus;

  @override
  ConsumerState<_DirectUpiSheet> createState() => _DirectUpiSheetState();
}

class _DirectUpiSheetState extends ConsumerState<_DirectUpiSheet> {
  final _utrController = TextEditingController();
  late DtDirectUpiStatus _status;
  bool _busy = false;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _status = widget.initialStatus;
  }

  @override
  void dispose() {
    _utrController.dispose();
    super.dispose();
  }

  Future<void> _submitUtr() async {
    final utr = _utrController.text.trim();
    if (!RegExp(r'^\d{12}$').hasMatch(utr)) {
      setState(() => _error = 'Please enter a valid 12-digit UPI UTR reference.');
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await ref.read(dtCommerceRepoProvider).submitDirectUpiUtr(
            orderNumber: _status.orderNumber,
            utr: utr,
          );
      if (mounted) setState(() => _status = res);
    } catch (_) {
      if (mounted) setState(() => _error = 'Unable to submit UTR right now. Order remains pending.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _refreshStatus() async {
    setState(() => _busy = true);
    try {
      final res = await ref.read(dtCommerceRepoProvider).fetchDirectUpiStatus(_status.orderNumber);
      if (mounted) setState(() => _status = res);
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
        decoration: const BoxDecoration(
          color: DtColors.creamBg,
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          border: Border(top: BorderSide(color: DtColors.goldRadiant, width: 2)),
        ),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(18),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    DtSvgIcons.bolt(size: 18, color: DtColors.darkGold),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'INSTANT DIRECT UPI — ${_status.orderNumber}',
                        style: GoogleFonts.cinzel(
                          color: DtColors.darkGold,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.pop(context),
                      icon: DtSvgIcons.close(size: 16),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (_status.isConfirmedPaid)
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: DtColors.emeraldBg,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: DtColors.emerald),
                    ),
                    child: Text(
                      'Bank settlement confirmed by DT Brand ledger.',
                      style: GoogleFonts.inter(
                        color: DtColors.emerald,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  )
                else ...[
                  if (_status.upiUri.isNotEmpty)
                    DtQrLaserScanner(
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: DtColors.goldRadiant, width: 1.5),
                        ),
                        child: QrImageView(data: _status.upiUri, size: 196),
                      ),
                    ),
                  const SizedBox(height: 10),
                  DtRupeePrice(amount: _status.amountInr, fontSize: 22),
                  const SizedBox(height: 6),
                  Text(
                    'Status: ${_status.state.name}. Payment is confirmed ONLY after server bank verification.',
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      color: DtColors.amber,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_status.upiUri.isNotEmpty)
                    DtGoldButton(
                      label: 'Open UPI App',
                      icon: DtSvgIcons.bolt(size: 15, color: DtColors.headingInk),
                      onPressed: () => DtNativeBridge.launchUpiIntent(_status.upiUri),
                    ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _utrController,
                    keyboardType: TextInputType.number,
                    maxLength: 12,
                    decoration: InputDecoration(
                      labelText: '12-Digit UPI UTR Reference',
                      errorText: _error.isNotEmpty ? _error : null,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: DtDarkButton(
                          label: 'Submit UTR (Pending Review)',
                          onPressed: _busy ? null : _submitUtr,
                        ),
                      ),
                      const SizedBox(width: 8),
                      DtPaleButton(
                        label: 'Check',
                        onPressed: _busy ? null : _refreshStatus,
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
