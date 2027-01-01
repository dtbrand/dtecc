import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/state/dt_providers.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';

const List<String> _defaultAnnouncements = [
  '100% Original Product • Certified Pure Handloom Silk',
  'Fast Delivery in 3–5 Days • All India Express Dispatch',
  '7-Day Fast Exchange • Zero-Hassle Doorstep Pickup',
  'Luxury Gift Box • Complimentary Royal Packaging',
];

/// Exact top auto-sliding announcement bar (.dt-top-ticker / .pdp-top-ticker).
class DtAnnouncementTicker extends StatefulWidget {
  const DtAnnouncementTicker({super.key, this.announcements = const []});
  final List<String> announcements;

  @override
  State<DtAnnouncementTicker> createState() => _DtAnnouncementTickerState();
}

class _DtAnnouncementTickerState extends State<DtAnnouncementTicker> {
  int _index = 0;
  Timer? _timer;

  List<String> get _slides =>
      widget.announcements.isNotEmpty ? widget.announcements : _defaultAnnouncements;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (mounted && _slides.length > 1) {
        setState(() => _index = (_index + 1) % _slides.length);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _step(int delta) {
    if (_slides.isEmpty) return;
    setState(() => _index = (_index + delta + _slides.length) % _slides.length);
  }

  @override
  Widget build(BuildContext context) {
    final text = _slides[_index % _slides.length];
    return Container(
      height: 30,
      decoration: const BoxDecoration(
        gradient: DtGradients.tickerGold,
        border: Border(bottom: BorderSide(color: Color(0x1FFFFFFF))),
      ),
      child: Row(
        children: [
          IconButton(
            onPressed: () => _step(-1),
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
            icon: DtSvgIcons.chevronLeft(size: 12, color: const Color(0xCCFFFFFF)),
            tooltip: 'Previous announcement',
          ),
          Expanded(
            child: AnimatedSwitcher(
              duration: DtDurations.tickerStep,
              child: Row(
                key: ValueKey<int>(_index),
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  DtSvgIcons.sparkles(size: 12, color: DtColors.goldRadiant),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      text,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(
                        color: const Color(0xFFFFF9EE),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.4,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          IconButton(
            onPressed: () => _step(1),
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
            icon: DtSvgIcons.chevronRight(size: 12, color: const Color(0xCCFFFFFF)),
            tooltip: 'Next announcement',
          ),
        ],
      ),
    );
  }
}

/// Exact Amazon-style attached luxury gold sub-navigation bar (includes/subnav.php).
class DtAttachedSubnav extends StatefulWidget {
  const DtAttachedSubnav({
    super.key,
    required this.categories,
    this.activeCategory = 'All',
    this.onCategoryTap,
    this.onReelsTap,
  });

  final List<String> categories;
  final String activeCategory;
  final ValueChanged<String>? onCategoryTap;
  final VoidCallback? onReelsTap;

  @override
  State<DtAttachedSubnav> createState() => _DtAttachedSubnavState();
}

class _DtAttachedSubnavState extends State<DtAttachedSubnav>
    with SingleTickerProviderStateMixin {
  late final AnimationController _reelSpin;

  @override
  void initState() {
    super.initState();
    _reelSpin = AnimationController(vsync: this, duration: DtDurations.reelSpin)
      ..repeat();
  }

  @override
  void dispose() {
    _reelSpin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cats = ['All Categories', ...widget.categories];
    return Container(
      height: 34,
      decoration: const BoxDecoration(
        gradient: DtGradients.subnavGold,
        border: Border(
          top: BorderSide(color: Color(0x59FFEBB4)),
          bottom: BorderSide(color: DtColors.goldSubnavBorder, width: 1.5),
        ),
        boxShadow: [
          BoxShadow(color: Color(0x407A5B18), blurRadius: 8, offset: Offset(0, 2)),
        ],
      ),
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        children: [
          for (final cat in cats)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: _SubnavChip(
                label: cat,
                active: (cat == 'All Categories' && widget.activeCategory.toLowerCase() == 'all') ||
                    cat.toLowerCase() == widget.activeCategory.toLowerCase(),
                onTap: () {
                  final val = cat == 'All Categories' ? 'All' : cat;
                  if (widget.onCategoryTap != null) {
                    widget.onCategoryTap!(val);
                  } else {
                    context.push('/shop?category=${Uri.encodeComponent(val)}');
                  }
                },
              ),
            ),
          _SubnavLinkPill(
            icon: DtSvgIcons.boxPackage(size: 13, color: DtColors.goldTickerHighlight),
            label: 'Wholesale Lots',
            onTap: () => context.push('/wholesale'),
          ),
          const SizedBox(width: 6),
          _SubnavLinkPill(
            icon: DtSvgIcons.rupee(size: 12, color: DtColors.goldTickerHighlight),
            label: 'Reseller Portal',
            onTap: () => context.push('/reseller'),
          ),
          const SizedBox(width: 6),
          GestureDetector(
            onTap: widget.onReelsTap,
            child: Container(
              height: 24,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                gradient: DtGradients.darkHeroButton,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: DtColors.goldRadiant, width: 1.2),
                boxShadow: const [
                  BoxShadow(color: Color(0x66D4AF37), blurRadius: 10),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  RotationTransition(
                    turns: _reelSpin,
                    child: DtSvgIcons.filmWheel3d(size: 13),
                  ),
                  const SizedBox(width: 5),
                  Text(
                    'REELS',
                    style: GoogleFonts.inter(
                      color: DtColors.goldPaleSoft,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.6,
                    ),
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

class _SubnavChip extends StatelessWidget {
  const _SubnavChip({required this.label, required this.active, required this.onTap});
  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 24,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? Colors.white : Colors.transparent,
          borderRadius: BorderRadius.circular(DtRadii.sm),
          border: Border.all(color: active ? Colors.white : Colors.transparent),
          boxShadow: active
              ? const [BoxShadow(color: Color(0x38000000), blurRadius: 8, offset: Offset(0, 2))]
              : null,
        ),
        child: Text(
          label,
          style: GoogleFonts.inter(
            color: active ? DtColors.goldSubnavStart : const Color(0xFFFFF8EB),
            fontSize: 11,
            fontWeight: active ? FontWeight.w800 : FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

class _SubnavLinkPill extends StatelessWidget {
  const _SubnavLinkPill({required this.icon, required this.label, required this.onTap});
  final Widget icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 24,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(DtRadii.sm),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            icon,
            const SizedBox(width: 4),
            Text(
              label,
              style: GoogleFonts.inter(
                color: DtColors.goldTickerHighlight,
                fontSize: 11,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Universal Master Header matching live `includes/shopheader.php` identically:
/// - NO forced top ticker on Home/Shop (live site shows white bar + attached 30px gold subnav)
/// - Home left: 3-line hamburger menu button (`#headerMobileMenuBtn`) + DT Brand's real logo
/// - Non-home left: Back pill + DT Brand's real logo
/// - Right: Search, Account, Wishlist (badge), Cart (badge)
/// - Bottom: Attached royal gold sub-navigation bar (`#7A5B18 -> #9C7724 -> #7A5B18`) w/ spinning Reels pill
class DtMasterHeader extends ConsumerWidget {
  const DtMasterHeader({
    super.key,
    required this.isHome,
    this.activeCategory = 'All',
    this.showTicker = false,
    this.onMenuTap,
    this.onCategoryTap,
    this.onSearchTap,
    this.onReelsTap,
    this.onWishlistTap,
    this.onCartTap,
  });

  final bool isHome;
  final String activeCategory;
  final bool showTicker;
  final VoidCallback? onMenuTap;
  final ValueChanged<String>? onCategoryTap;
  final VoidCallback? onSearchTap;
  final VoidCallback? onReelsTap;
  final VoidCallback? onWishlistTap;
  final VoidCallback? onCartTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final content = ref.watch(dtContentProvider).valueOrNull;
    final wishCount = ref.watch(dtWishlistCountProvider);
    final cartCount = ref.watch(dtCartCountProvider);
    final announcements = content?.announcements ?? const [];
    final catNames = (content?.categories.isNotEmpty ?? false)
        ? content!.categories.map((c) => c.name).toList()
        : const ['Saree', 'Lehenga', 'Gown', 'Kurti'];

    return Material(
      color: DtColors.white,
      elevation: 0,
      child: Container(
        decoration: const BoxDecoration(
          border: Border(bottom: BorderSide(color: DtColors.softPlatinum, width: 1.5)),
          boxShadow: [
            BoxShadow(color: Color(0x148A681F), blurRadius: 14, offset: Offset(0, 2)),
          ],
        ),
        child: SafeArea(
          bottom: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (showTicker) DtAnnouncementTicker(announcements: announcements),
              SizedBox(
                height: 58,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: Row(
                    children: [
                      if (isHome && onMenuTap != null) ...[
                        _HeaderIconAction(
                          onTap: onMenuTap!,
                          child: DtSvgIcons.menu(size: 18, color: DtColors.darkText),
                        ),
                        const SizedBox(width: 8),
                      ] else if (!isHome) ...[
                        _HeaderIconAction(
                          onTap: () => context.canPop() ? context.pop() : context.go('/'),
                          child: DtSvgIcons.back(size: 16, color: DtColors.darkText),
                        ),
                        const SizedBox(width: 8),
                      ],
                      GestureDetector(
                        onTap: () => context.go('/'),
                        child: Image.asset(
                          'assets/images/logo.webp',
                          height: 34,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => Text(
                            "DT BRAND'S",
                            style: GoogleFonts.cinzel(
                              color: DtColors.darkGold,
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.5,
                            ),
                          ),
                        ),
                      ),
                      const Spacer(),
                      _HeaderIconAction(
                        onTap: onSearchTap ?? () => context.push('/shop'),
                        child: DtSvgIcons.search(size: 17, color: DtColors.darkText),
                      ),
                      const SizedBox(width: 5),
                      _HeaderIconAction(
                        onTap: () => context.push('/account'),
                        child: DtSvgIcons.user(size: 17, color: DtColors.darkText),
                      ),
                      const SizedBox(width: 5),
                      _BadgedHeaderButton(
                        count: wishCount,
                        onTap: onWishlistTap ?? () => context.push('/wishlist'),
                        child: DtSvgIcons.heart(size: 17, color: DtColors.darkText),
                      ),
                      const SizedBox(width: 5),
                      _BadgedHeaderButton(
                        count: cartCount,
                        onTap: onCartTap ?? () => context.push('/cart'),
                        child: DtSvgIcons.bag(size: 17, color: DtColors.darkText),
                      ),
                    ],
                  ),
                ),
              ),
              DtAttachedSubnav(
                categories: catNames,
                activeCategory: activeCategory,
                onCategoryTap: onCategoryTap,
                onReelsTap: onReelsTap,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Dedicated Single Product Page header (includes/singleproductheader.php).
class DtPdpHeader extends ConsumerWidget {
  const DtPdpHeader({
    super.key,
    required this.collapsedTicker,
    this.onWishlistTap,
    this.onCartTap,
    this.onShareTap,
  });

  final bool collapsedTicker;
  final VoidCallback? onWishlistTap;
  final VoidCallback? onCartTap;
  final VoidCallback? onShareTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final wishCount = ref.watch(dtWishlistCountProvider);
    final cartCount = ref.watch(dtCartCountProvider);
    return Material(
      color: DtColors.white,
      child: Container(
        decoration: const BoxDecoration(
          border: Border(bottom: BorderSide(color: DtColors.softPlatinum, width: 1.5)),
          boxShadow: [
            BoxShadow(color: Color(0x148A681F), blurRadius: 14, offset: Offset(0, 2)),
          ],
        ),
        child: SafeArea(
          bottom: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedContainer(
                duration: DtDurations.fast,
                height: collapsedTicker ? 0 : 30,
                clipBehavior: Clip.hardEdge,
                decoration: const BoxDecoration(),
                child: const DtAnnouncementTicker(),
              ),
              SizedBox(
                height: 58,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: () => context.canPop() ? context.pop() : context.go('/shop'),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFAF8F4),
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: DtColors.softPlatinum, width: 1.5),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              DtSvgIcons.back(size: 14, color: DtColors.darkText),
                              const SizedBox(width: 5),
                              Text(
                                'Shop',
                                style: GoogleFonts.inter(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: DtColors.darkText,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "DT BRAND'S",
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.cinzel(
                                color: DtColors.darkGold,
                                fontSize: 15,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 1.4,
                                height: 1.05,
                              ),
                            ),
                            Text(
                              'JAI HANUMAN TEX',
                              style: GoogleFonts.inter(
                                color: DtColors.mutedWarm,
                                fontSize: 8.5,
                                fontWeight: FontWeight.w700,
                                letterSpacing: 2.0,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (onShareTap != null) ...[
                        _HeaderIconAction(
                          onTap: onShareTap!,
                          child: DtSvgIcons.share(size: 17, color: DtColors.darkText),
                        ),
                        const SizedBox(width: 6),
                      ],
                      _BadgedHeaderButton(
                        count: wishCount,
                        onTap: onWishlistTap ?? () => context.push('/wishlist'),
                        child: DtSvgIcons.heart(size: 17, color: DtColors.darkText),
                      ),
                      const SizedBox(width: 6),
                      _BadgedHeaderButton(
                        count: cartCount,
                        onTap: onCartTap ?? () => context.push('/cart'),
                        child: DtSvgIcons.bag(size: 17, color: DtColors.darkText),
                      ),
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
}

class _HeaderIconAction extends StatelessWidget {
  const _HeaderIconAction({required this.onTap, required this.child});
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        width: 36,
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: DtColors.offWhite,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: DtColors.softPlatinum),
        ),
        child: child,
      ),
    );
  }
}

class _BadgedHeaderButton extends StatelessWidget {
  const _BadgedHeaderButton({
    required this.count,
    required this.onTap,
    required this.child,
  });

  final int count;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        _HeaderIconAction(onTap: onTap, child: child),
        if (count > 0)
          Positioned(
            right: -2,
            top: -2,
            child: Container(
              constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
              padding: const EdgeInsets.symmetric(horizontal: 4),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: DtColors.darkGold,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.white, width: 1.5),
              ),
              child: Text(
                count > 99 ? '99+' : '$count',
                style: GoogleFonts.inter(
                  color: Colors.white,
                  fontSize: 9,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
      ],
    );
  }
}
