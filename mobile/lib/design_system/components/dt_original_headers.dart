import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../dt_tokens.dart';
import 'dt_svg_icons.dart';

/// Strict V3 mirror of includes/header.php (#dtTopTicker + #dtMasterHeader)
/// and includes/subnav.php (#dtAttachedSubnav).
class DtOriginalTopTicker extends StatefulWidget {
  const DtOriginalTopTicker({super.key, this.announcements = const []});

  final List<String> announcements;

  @override
  State<DtOriginalTopTicker> createState() => _DtOriginalTopTickerState();
}

class _DtOriginalTopTickerState extends State<DtOriginalTopTicker> {
  static const List<String> _defaults = [
    '100% Original Product',
    'Fast Delivery in 3-5 Days',
    '7-Day Fast Exchange',
    'Luxury Gift Box',
  ];

  int _idx = 0;
  Timer? _timer;

  List<String> get _items => widget.announcements.isNotEmpty ? widget.announcements : _defaults;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!mounted) return;
      setState(() => _idx = (_idx + 1) % _items.length);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 30,
      width: double.infinity,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Color(0xFF705114), Color(0xFF8E6B1F), Color(0xFF705114)],
        ),
        border: Border(bottom: BorderSide(color: Color(0x1FFFFFFF))),
      ),
      child: Row(
        children: [
          InkWell(
            onTap: () => setState(() => _idx = (_idx - 1 + _items.length) % _items.length),
            child: const SizedBox(
              width: 34,
              height: 30,
              child: Icon(Icons.chevron_left_rounded, size: 17, color: Color(0xB3FFFFFF)),
            ),
          ),
          Expanded(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 350),
              child: Text(
                _items[_idx % _items.length],
                key: ValueKey(_idx),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFFFFF9EE),
                  letterSpacing: 0.45,
                ),
              ),
            ),
          ),
          InkWell(
            onTap: () => setState(() => _idx = (_idx + 1) % _items.length),
            child: const SizedBox(
              width: 34,
              height: 30,
              child: Icon(Icons.chevron_right_rounded, size: 17, color: Color(0xB3FFFFFF)),
            ),
          ),
        ],
      ),
    );
  }
}

/// Exact mirror of `.dt-master-header` (height 64px, white bg, #E5E3DE bottom border,
/// original logo.png, back pill on inner pages, Amazon-style gold search bar,
/// Wishlist/Cart/Account triggers).
class DtOriginalHeader1 extends ConsumerWidget {
  const DtOriginalHeader1({
    super.key,
    this.showBackButton = false,
    this.onMenuTap,
    this.onSearchTap,
  });

  final bool showBackButton;
  final VoidCallback? onMenuTap;
  final VoidCallback? onSearchTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cartUnits = ref.watch(cartProvider.select((c) => c.totalUnits));
    final wishCount = ref.watch(wishlistProvider.select((w) => w.length));
    final user = ref.watch(authProvider).value;
    final width = MediaQuery.sizeOf(context).width;
    final isWide = width >= 768;
    final isCompact = width < 400;
    final iconSize = isCompact ? 20.0 : 22.0;
    final btnMin = isCompact ? 32.0 : 38.0;

    return Container(
      height: 64,
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: isWide ? 24 : (isCompact ? 8 : 12)),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: Color(0xFFE5E3DE), width: 1.5)),
        boxShadow: [
          BoxShadow(
            color: Color(0x148A681F),
            blurRadius: 14,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          if (onMenuTap != null)
            IconButton(
              tooltip: 'Open Menu',
              padding: EdgeInsets.zero,
              constraints: BoxConstraints(minWidth: btnMin, minHeight: 36),
              onPressed: onMenuTap,
              icon: Icon(Icons.menu_rounded, color: DtColors.obsidian, size: iconSize + 1),
            ),
          if (showBackButton) ...[
            InkWell(
              onTap: () => context.canPop() ? context.pop() : context.go('/'),
              borderRadius: BorderRadius.circular(16),
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: isCompact ? 7 : 10, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFFFAF5E8),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFD4AF37)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.arrow_back_rounded, size: 14, color: Color(0xFF705114)),
                    if (!isCompact) ...[
                      const SizedBox(width: 4),
                      const Text(
                        'Home',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF705114)),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            SizedBox(width: isCompact ? 6 : 8),
          ],
          Flexible(
            fit: FlexFit.loose,
            child: InkWell(
              onTap: () => context.go('/'),
              child: Image.asset(
                'assets/images/logo.png',
                height: isCompact ? 28 : 34,
                fit: BoxFit.contain,
                errorBuilder: (_, _, _) => Image.asset('assets/images/icon-192.png', height: 28),
              ),
            ),
          ),
          if (isWide) ...[
            const SizedBox(width: 12),
            Expanded(
              child: InkWell(
                onTap: onSearchTap ?? () => context.push('/search'),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  height: 42,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: const Color(0xFF8A681F), width: 1.8),
                    boxShadow: const [
                      BoxShadow(color: Color(0x1F8A681F), blurRadius: 8, offset: Offset(0, 2)),
                    ],
                  ),
                  child: Row(
                    children: [
                      if (width >= 960)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          decoration: const BoxDecoration(
                            border: Border(right: BorderSide(color: Color(0xFFE5E7EB), width: 1.5)),
                          ),
                          child: const Text(
                            'All Categories',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF374151)),
                          ),
                        ),
                      const SizedBox(width: 10),
                      const Expanded(
                        child: Text(
                          'Search sarees, kurtis, SKU...',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 13, color: Color(0xFF9CA3AF)),
                        ),
                      ),
                      Container(
                        height: 42,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(colors: [Color(0xFF8A681F), Color(0xFFD4AF37)]),
                          borderRadius: BorderRadius.horizontal(right: Radius.circular(6)),
                        ),
                        child: const Icon(Icons.search_rounded, color: Colors.white, size: 20),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 12),
          ] else
            const Spacer(),
          if (!isWide)
            IconButton(
              tooltip: 'Search',
              padding: EdgeInsets.zero,
              constraints: BoxConstraints(minWidth: btnMin, minHeight: 38),
              onPressed: onSearchTap ?? () => context.push('/search'),
              icon: Icon(Icons.search_rounded, color: DtColors.obsidian, size: iconSize + 1),
            ),
          IconButton(
            tooltip: user == null ? 'Sign In' : 'My Account',
            padding: EdgeInsets.zero,
            constraints: BoxConstraints(minWidth: btnMin, minHeight: 38),
            onPressed: () => context.push(user == null ? '/auth' : '/account'),
            icon: Icon(
              user == null ? Icons.person_outline_rounded : Icons.person_rounded,
              color: user == null ? DtColors.obsidian : DtColors.goldPrimary,
              size: iconSize,
            ),
          ),
          IconButton(
            tooltip: 'Wishlist',
            padding: EdgeInsets.zero,
            constraints: BoxConstraints(minWidth: btnMin, minHeight: 38),
            onPressed: () => context.push('/wishlist'),
            icon: Badge(
              isLabelVisible: wishCount > 0,
              backgroundColor: const Color(0xFF8A681F),
              label: Text('$wishCount', style: const TextStyle(fontSize: 9)),
              child: Icon(Icons.favorite_border_rounded, color: DtColors.obsidian, size: iconSize - 1),
            ),
          ),
          IconButton(
            tooltip: 'Shopping Bag',
            padding: EdgeInsets.zero,
            constraints: BoxConstraints(minWidth: btnMin, minHeight: 38),
            onPressed: () => context.go('/cart'),
            icon: Badge(
              isLabelVisible: cartUnits > 0,
              backgroundColor: const Color(0xFF8A681F),
              label: Text('$cartUnits', style: const TextStyle(fontSize: 9)),
              child: Icon(Icons.shopping_bag_outlined, color: DtColors.obsidian, size: iconSize - 1),
            ),
          ),
        ],
      ),
    );
  }
}

/// Exact mirror of includes/subnav.php (.dt-attached-subnav gold gradient bar).
class DtOriginalHeader2Subnav extends StatelessWidget {
  const DtOriginalHeader2Subnav({
    super.key,
    required this.categories,
    this.activeCategory = 'All',
    required this.onSelectCategory,
    required this.onOpenReels,
  });

  final List<String> categories;
  final String activeCategory;
  final ValueChanged<String> onSelectCategory;
  final VoidCallback onOpenReels;

  @override
  Widget build(BuildContext context) {
    final cats = categories.isNotEmpty ? categories : const ['Saree', 'Lehenga', 'Gown', 'Kurti'];

    return Container(
      height: 36,
      width: double.infinity,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Color(0xFF7A5B18), Color(0xFF9C7724), Color(0xFF7A5B18)],
        ),
        border: Border(bottom: BorderSide(color: Color(0xFF5A4210))),
      ),
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        children: [
          _subnavBtn(
            label: 'All Categories',
            icon: const Icon(Icons.menu_rounded, size: 14, color: Colors.white),
            active: activeCategory.toLowerCase() == 'all',
            onTap: () => onSelectCategory('All'),
          ),
          for (final c in cats)
            _subnavBtn(
              label: c,
              active: activeCategory.toLowerCase() == c.toLowerCase(),
              onTap: () => onSelectCategory(c),
            ),
          _subnavBtn(
            label: 'Wholesale Lots',
            color: const Color(0xFFFFE699),
            icon: const Icon(Icons.inventory_2_outlined, size: 13, color: Color(0xFFFFE699)),
            onTap: () => context.push('/wholesale'),
          ),
          _subnavBtn(
            label: 'Reseller Portal',
            color: const Color(0xFFFFE699),
            icon: DtSvgIcons.rupee(size: 13, color: const Color(0xFFFFE699)),
            onTap: () => context.push('/reseller'),
          ),
          _subnavBtn(
            label: 'Reels',
            icon: Stack(
              clipBehavior: Clip.none,
              children: [
                const Icon(Icons.play_circle_outline_rounded, size: 14, color: Color(0xFFD4AF37)),
                Positioned(
                  top: -1,
                  right: -2,
                  child: Container(
                    width: 6,
                    height: 6,
                    decoration: const BoxDecoration(color: Color(0xFFDC2626), shape: BoxShape.circle),
                  ),
                ),
              ],
            ),
            onTap: onOpenReels,
          ),
        ],
      ),
    );
  }

  Widget _subnavBtn({
    required String label,
    Widget? icon,
    Color color = Colors.white,
    bool active = false,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: active ? const Color(0x38FFFFFF) : Colors.transparent,
          borderRadius: BorderRadius.circular(4),
          border: active ? Border.all(color: const Color(0x99FFE699)) : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[icon, const SizedBox(width: 5)],
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: active ? FontWeight.w800 : FontWeight.w700,
                color: color,
                letterSpacing: 0.2,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
