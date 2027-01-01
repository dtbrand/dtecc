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

/// Exact LEFT slide-over dark obsidian Home Menu Drawer (`#homeMenuDrawer` in includes/homebottomfooter.php).
Future<void> showDtHomeMenuDrawer(
  BuildContext context,
  WidgetRef ref, {
  VoidCallback? onReelsTap,
  VoidCallback? onWishlistTap,
  VoidCallback? onCartTap,
}) async {
  ref.read(dtOverlayProvider.notifier).push('homeMenuDrawer');
  try {
    await showGeneralDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close Menu',
      barrierColor: const Color(0xB8181410),
      transitionDuration: const Duration(milliseconds: 280),
      pageBuilder: (ctx, _, __) => _DtHomeMenuDrawerContent(
        onReelsTap: onReelsTap,
        onWishlistTap: onWishlistTap,
        onCartTap: onCartTap,
      ),
      transitionBuilder: (_, anim, __, child) {
        final offset = Tween<Offset>(
          begin: const Offset(-1, 0),
          end: Offset.zero,
        ).animate(CurvedAnimation(parent: anim, curve: Curves.easeOutCubic));
        return SlideTransition(position: offset, child: child);
      },
    );
  } finally {
    ref.read(dtOverlayProvider.notifier).pop('homeMenuDrawer');
  }
}

class _DtHomeMenuDrawerContent extends ConsumerStatefulWidget {
  const _DtHomeMenuDrawerContent({
    this.onReelsTap,
    this.onWishlistTap,
    this.onCartTap,
  });

  final VoidCallback? onReelsTap;
  final VoidCallback? onWishlistTap;
  final VoidCallback? onCartTap;

  @override
  ConsumerState<_DtHomeMenuDrawerContent> createState() => _DtHomeMenuDrawerContentState();
}

class _DtHomeMenuDrawerContentState extends ConsumerState<_DtHomeMenuDrawerContent> {
  String _filter = '';
  String _openCat = '';

  static const Map<String, List<(String, String, String)>> _subMap = {
    'saree': [
      ('Banarasi Kadwa Weaves', 'ROYAL', 'gold'),
      ('Kanjivaram Korvai Silk', 'PURE ZARI', 'gold'),
      ('Yeola Paithani Handloom', 'HERITAGE', 'green'),
      ('Organza Floral Zari', 'NEW', 'green'),
    ],
    'lehenga': [
      ('Bridal Velvet Lehengas', 'BRIDAL', 'gold'),
      ('Organza Floral Lehengas', 'FLORAL', 'green'),
      ('Georgette Festive Lehengas', 'FESTIVE', 'gold'),
      ('Silk Heritage Chaniya Choli', 'HERITAGE', 'green'),
    ],
    'gown': [
      ('Anarkali Silhouette Gowns', 'ROYAL', 'gold'),
      ('Floor-Length Georgette Gowns', 'ELEGANT', 'green'),
      ('Indo-Western Drape Gowns', 'PARTY', 'gold'),
      ('Embroidered Silk Gowns', 'NEW', 'green'),
    ],
    'kurti': [
      ('3-Piece Festive Kurti Sets', 'SETS', 'gold'),
      ('Flared Anarkali & Angrakha', 'FLARED', 'gold'),
      ('Pure Cotton Daily Kurtis', 'COMFORT', 'green'),
      ('Straight Cut Office Wear', 'DAILY', 'green'),
    ],
  };

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    final content = ref.watch(dtContentProvider).valueOrNull;
    final wishCount = ref.watch(dtWishlistCountProvider);
    final cartCount = ref.watch(dtCartCountProvider);
    final role = session.role;
    final categories = (content?.categories.isNotEmpty ?? false)
        ? content!.categories
        : const [
            DtCategory(id: 0, name: 'Saree', slug: 'saree', image: '', description: '', productsCount: 0),
            DtCategory(id: 0, name: 'Lehenga', slug: 'lehenga', image: '', description: '', productsCount: 0),
            DtCategory(id: 0, name: 'Gown', slug: 'gown', image: '', description: '', productsCount: 0),
            DtCategory(id: 0, name: 'Kurti', slug: 'kurti', image: '', description: '', productsCount: 0),
          ];

    final filteredCats = _filter.isEmpty
        ? categories
        : categories.where((c) => c.name.toLowerCase().contains(_filter.toLowerCase())).toList();

    final drawerW = (MediaQuery.sizeOf(context).width * 0.85).clamp(280.0, 340.0);

    return Align(
      alignment: Alignment.centerLeft,
      child: Material(
        color: Colors.transparent,
        child: Container(
          width: drawerW,
          height: double.infinity,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF1F1B16), Color(0xFF14110E)],
            ),
            border: Border(right: BorderSide(color: Color(0x59D4AF37), width: 1.5)),
            boxShadow: [BoxShadow(color: Color(0x99000000), blurRadius: 40, offset: Offset(10, 0))],
          ),
          child: SafeArea(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Header with brand logo & close button
                Container(
                  padding: const EdgeInsets.fromLTRB(18, 14, 14, 12),
                  decoration: const BoxDecoration(
                    color: Color(0x40000000),
                    border: Border(bottom: BorderSide(color: Color(0x33D4AF37))),
                  ),
                  child: Row(
                    children: [
                      Image.asset(
                        'assets/images/logo.webp',
                        height: 30,
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => Text(
                          "DT BRAND'S",
                          style: GoogleFonts.cinzel(
                            color: DtColors.goldRadiant,
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.4,
                          ),
                        ),
                      ),
                      const Spacer(),
                      GestureDetector(
                        onTap: () => Navigator.pop(context),
                        child: Container(
                          width: 34,
                          height: 34,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: DtColors.goldPaleSoft,
                            borderRadius: BorderRadius.circular(9),
                            border: Border.all(color: DtColors.goldRadiant),
                          ),
                          child: DtSvgIcons.close(size: 15, color: DtColors.tickerStart),
                        ),
                      ),
                    ],
                  ),
                ),
                // Scrollable navigation body
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 18),
                    children: [
                      // Dynamic VIP User Card
                      InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/account');
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                              colors: [Color(0x26D4AF37), Color(0xCC1E1B18)],
                            ),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0x66D4AF37), width: 1.2),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 38,
                                height: 38,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: const Color(0x33D4AF37),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: DtColors.goldRadiant),
                                ),
                                child: DtSvgIcons.user(size: 18, color: DtColors.goldRadiant),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      session.authenticated && session.name.isNotEmpty
                                          ? session.name
                                          : 'Welcome Guest Shopper',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.inter(
                                        color: DtColors.goldPaleSoft,
                                        fontSize: 12.6,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Row(
                                      children: [
                                        DtSvgIcons.starFilled(size: 10, color: DtColors.goldRadiant),
                                        const SizedBox(width: 4),
                                        Flexible(
                                          child: Text(
                                            session.authenticated
                                                ? '${role.name.toUpperCase()} MEMBER'
                                                : 'Tap to Sign In / Register',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: GoogleFonts.inter(
                                              color: DtColors.goldAccentText,
                                              fontSize: 10.2,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(colors: [Color(0xFFF5D77F), Color(0xFFD4AF37)]),
                                  borderRadius: BorderRadius.circular(20),
                                ),
                                child: Text(
                                  session.authenticated ? role.name.toUpperCase() : 'SIGN IN',
                                  style: GoogleFonts.inter(
                                    color: DtColors.obsidianDeep,
                                    fontSize: 8.2,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      // Quick Search inside Drawer
                      Container(
                        height: 38,
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(
                          color: const Color(0x14FFFFFF),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: const Color(0x40D4AF37)),
                        ),
                        child: Row(
                          children: [
                            DtSvgIcons.search(size: 14, color: DtColors.goldRadiant),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                onChanged: (v) => setState(() => _filter = v.trim()),
                                onSubmitted: (v) {
                                  final q = v.trim();
                                  Navigator.pop(context);
                                  if (q.isNotEmpty) {
                                    context.push('/shop?search=${Uri.encodeComponent(q)}');
                                  }
                                },
                                style: GoogleFonts.inter(color: Colors.white, fontSize: 12),
                                decoration: InputDecoration(
                                  isDense: true,
                                  border: InputBorder.none,
                                  hintText: 'Search sarees, lehengas, kurtis...',
                                  hintStyle: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 11.5),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      _drawerSectionHeader('STOREFRONT & ALL PRODUCTS', 'CATALOG', DtColors.goldRadiant),
                      _drawerLink(
                        icon: DtSvgIcons.shopCanopy(size: 16, color: DtColors.goldAccentText),
                        label: 'Home Storefront',
                        onTap: () {
                          Navigator.pop(context);
                          context.go('/');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.bag(size: 16, color: DtColors.goldAccentText),
                        label: 'All Products Shop',
                        badgeText: 'ALL',
                        badgeKind: 'gold',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/shop');
                        },
                      ),
                      const SizedBox(height: 12),
                      _drawerSectionHeader('SHOP BY CATEGORY & WEAVE', 'TAP TO EXPAND', DtColors.goldRadiant),
                      for (final dc in filteredCats) _drawerCategoryAccordion(dc),
                      const SizedBox(height: 8),
                      _drawerLink(
                        icon: DtSvgIcons.reelsClapper(size: 16, color: DtColors.goldAccentText),
                        label: 'Video Reels Stream',
                        badgeText: 'HOT',
                        badgeKind: 'hot',
                        onTap: () {
                          Navigator.pop(context);
                          if (widget.onReelsTap != null) widget.onReelsTap!();
                        },
                      ),
                      const SizedBox(height: 12),
                      _drawerSectionHeader('B2B & WHOLESALE DESK', 'DIRECT MILL', const Color(0xFF10B981)),
                      _drawerLink(
                        icon: DtSvgIcons.boxPackage(size: 16, color: DtColors.goldAccentText),
                        label: 'Wholesale Bulk Factory Hub',
                        badgeText: 'SLABS',
                        badgeKind: 'green',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/wholesale');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.bolt(size: 16, color: DtColors.goldAccentText),
                        label: 'Zero-Investment Reseller Hub',
                        badgeText: 'VIP EARN',
                        badgeKind: 'gold',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/reseller');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.shopCanopy(size: 16, color: DtColors.goldAccentText),
                        label: 'Boutique & Retailer Desk',
                        badgeText: 'GST BILL',
                        badgeKind: 'gold',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/retailer');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.shield(size: 16, color: DtColors.goldAccentText),
                        label: 'Contact Atelier & Factory',
                        badgeText: 'SURAT',
                        badgeKind: 'green',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/contact');
                        },
                      ),
                      const SizedBox(height: 12),
                      _drawerSectionHeader('ACCOUNT & SUPPORT', '', DtColors.goldRadiant),
                      _drawerLink(
                        icon: DtSvgIcons.heart(size: 16, color: DtColors.goldAccentText),
                        label: 'Saved Masterpieces',
                        badgeText: wishCount > 0 ? '$wishCount' : null,
                        badgeKind: 'subtle',
                        onTap: () {
                          Navigator.pop(context);
                          if (widget.onWishlistTap != null) {
                            widget.onWishlistTap!();
                          } else {
                            context.push('/wishlist');
                          }
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.bag(size: 16, color: DtColors.goldAccentText),
                        label: 'My Shopping Bag',
                        badgeText: cartCount > 0 ? '$cartCount' : null,
                        badgeKind: 'subtle',
                        onTap: () {
                          Navigator.pop(context);
                          if (widget.onCartTap != null) {
                            widget.onCartTap!();
                          } else {
                            context.push('/cart');
                          }
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.user(size: 16, color: DtColors.goldAccentText),
                        label: 'My Account & Orders',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/account');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.bolt(size: 16, color: DtColors.goldAccentText),
                        label: 'Track My Order',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/track');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.truck(size: 16, color: DtColors.goldAccentText),
                        label: 'Shipping & Logistics',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/shipping');
                        },
                      ),
                      _drawerLink(
                        icon: DtSvgIcons.card(size: 16, color: DtColors.goldAccentText),
                        label: 'Terms of Wholesale',
                        onTap: () {
                          Navigator.pop(context);
                          context.push('/terms');
                        },
                      ),
                      if (role.isStaff)
                        _drawerLink(
                          icon: DtSvgIcons.shield(size: 16, color: const Color(0xFF6EE7B7)),
                          label: 'Staff CRM Inbox',
                          badgeText: 'ADMIN',
                          badgeKind: 'green',
                          onTap: () {
                            Navigator.pop(context);
                            context.push('/staff/crm');
                          },
                        ),
                    ],
                  ),
                ),
                // Sticky WhatsApp Stylist Concierge footer
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 14),
                  decoration: const BoxDecoration(
                    color: Color(0x40000000),
                    border: Border(top: BorderSide(color: Color(0x33D4AF37))),
                  ),
                  child: DtEmeraldButton(
                    label: 'WhatsApp Stylist Concierge • LIVE 24/7',
                    onPressed: () => DtNativeBridge.openWhatsAppConcierge(
                      phoneDigits: AppConfig.officialWhatsApp,
                      message: 'Hi, I need assistance with DT Brand catalog.',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _drawerSectionHeader(String title, String rightTag, Color tagColor) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6, left: 2, right: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            title,
            style: GoogleFonts.inter(
              color: DtColors.navInactive,
              fontSize: 9.5,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.7,
            ),
          ),
          if (rightTag.isNotEmpty)
            Text(
              rightTag,
              style: GoogleFonts.inter(
                color: tagColor,
                fontSize: 8.2,
                fontWeight: FontWeight.w800,
              ),
            ),
        ],
      ),
    );
  }

  Widget _drawerBadge(String text, String kind) {
    Color bg;
    Color fg;
    Border? border;
    switch (kind) {
      case 'gold':
        bg = DtColors.goldRadiant;
        fg = const Color(0xFF1E1B18);
        break;
      case 'hot':
        bg = DtColors.crimson;
        fg = Colors.white;
        break;
      case 'green':
        bg = const Color(0x2910B981);
        fg = const Color(0xFF6EE7B7);
        border = Border.all(color: const Color(0x5910B981));
        break;
      default:
        bg = const Color(0x1FD4AF37);
        fg = DtColors.goldAccentText;
        border = Border.all(color: const Color(0x42D4AF37));
        break;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: border,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (kind == 'hot') ...[
            DtSvgIcons.flame(size: 8, color: const Color(0xFFFDE68A)),
            const SizedBox(width: 2),
          ],
          Text(
            text,
            style: GoogleFonts.inter(
              color: fg,
              fontSize: 8.2,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.3,
            ),
          ),
        ],
      ),
    );
  }

  Widget _drawerLink({
    required Widget icon,
    required String label,
    String? badgeText,
    String badgeKind = 'subtle',
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        margin: const EdgeInsets.only(bottom: 4),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
        decoration: BoxDecoration(
          color: const Color(0x0AFFFFFF),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0x1FD4AF37)),
        ),
        child: Row(
          children: [
            icon,
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.inter(
                  color: DtColors.goldPaleSoft,
                  fontSize: 12.2,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            if (badgeText != null && badgeText.isNotEmpty) _drawerBadge(badgeText, badgeKind),
          ],
        ),
      ),
    );
  }

  Widget _drawerCategoryAccordion(DtCategory dc) {
    final slug = dc.slug.isNotEmpty ? dc.slug.toLowerCase() : dc.name.toLowerCase();
    final subs = _subMap[slug] ?? const <(String, String, String)>[];
    final isOpen = _openCat == slug;
    final badge = dc.productsCount > 0 ? '${dc.productsCount}' : 'NEW';
    final display = RegExp(r'\b(collection|kurtis|lehengas|sarees)$', caseSensitive: false).hasMatch(dc.name)
        ? dc.name
        : '${dc.name} Collection';

    return Container(
      margin: const EdgeInsets.only(bottom: 5),
      decoration: BoxDecoration(
        color: const Color(0x0DFFFFFF),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: isOpen ? const Color(0x66D4AF37) : const Color(0x1FD4AF37)),
      ),
      child: Column(
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () {
              if (subs.isEmpty) {
                Navigator.pop(context);
                context.push('/shop?category=${Uri.encodeComponent(dc.name)}');
              } else {
                setState(() => _openCat = isOpen ? '' : slug);
              }
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              child: Row(
                children: [
                  DtSvgIcons.sparkles(size: 14, color: DtColors.goldRadiant),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(
                      display,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(
                        color: DtColors.goldPaleSoft,
                        fontSize: 12.2,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  _drawerBadge(badge, 'subtle'),
                  const SizedBox(width: 6),
                  Icon(
                    isOpen ? Icons.keyboard_arrow_up_rounded : Icons.keyboard_arrow_down_rounded,
                    color: DtColors.goldAccentText,
                    size: 16,
                  ),
                ],
              ),
            ),
          ),
          if (isOpen && subs.isNotEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  InkWell(
                    onTap: () {
                      Navigator.pop(context);
                      context.push('/shop?category=${Uri.encodeComponent(dc.name)}');
                    },
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 5),
                      child: Text(
                        'View All ${dc.name} Designs ›',
                        style: GoogleFonts.inter(
                          color: DtColors.goldRadiant,
                          fontSize: 11.2,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                  for (final sub in subs)
                    InkWell(
                      onTap: () {
                        Navigator.pop(context);
                        context.push(
                          '/shop?category=${Uri.encodeComponent(dc.name)}&subcategory=${Uri.encodeComponent(sub.$1)}',
                        );
                      },
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4.5),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '• ${sub.$1}',
                                style: GoogleFonts.inter(color: const Color(0xDDE2E8F0), fontSize: 11.2),
                              ),
                            ),
                            _drawerBadge(sub.$2, sub.$3),
                          ],
                        ),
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
