import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../dt_tokens.dart';
import 'dt_original_footers.dart';
import 'dt_original_modals.dart';

/// Top gold ticker bar matching includes/header.php.
class DtTickerBar extends StatefulWidget {
  const DtTickerBar({super.key, this.announcements = const []});

  final List<String> announcements;

  @override
  State<DtTickerBar> createState() => _DtTickerBarState();
}

class _DtTickerBarState extends State<DtTickerBar> {
  static const List<String> _defaults = [
    '100% Original Product',
    'Fast Delivery in 3-5 Days',
    '7-Day Fast Exchange',
    'Luxury Gift Box',
  ];

  int _index = 0;
  Timer? _timer;

  List<String> get _items => widget.announcements.isNotEmpty ? widget.announcements : _defaults;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!mounted) return;
      setState(() => _index = (_index + 1) % _items.length);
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
          colors: [DtColors.goldDark, Color(0xFF8E6B1F), DtColors.goldDark],
        ),
      ),
      child: Row(
        children: [
          IconButton(
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 32, minHeight: 30),
            onPressed: () => setState(() => _index = (_index - 1 + _items.length) % _items.length),
            icon: const Icon(Icons.chevron_left_rounded, size: 16, color: Colors.white),
          ),
          Expanded(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 280),
              child: Text(
                _items[_index % _items.length],
                key: ValueKey(_index),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                  letterSpacing: 0.2,
                ),
              ),
            ),
          ),
          IconButton(
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(minWidth: 32, minHeight: 30),
            onPressed: () => setState(() => _index = (_index + 1) % _items.length),
            icon: const Icon(Icons.chevron_right_rounded, size: 16, color: Colors.white),
          ),
        ],
      ),
    );
  }
}

/// Strict V3 navigation shell mirroring dtecc/includes/homebottomfooter.php:
/// - Floating dark-velvet pill bottom bar with animated 360° gold/platinum border
/// - Center elevated Reels button with HOT badge
/// - Slide-in Mega Menu Drawer (`Menu` tab)
/// - Floating DT AI Help launcher pill ("Help")
/// - Floating compare dock when 1–3 items are queued
class DtAppShell extends ConsumerStatefulWidget {
  const DtAppShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  ConsumerState<DtAppShell> createState() => _DtAppShellState();
}

class _DtAppShellState extends ConsumerState<DtAppShell> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();

  void _openReels() {
    final products = ref.read(homeContentProvider).value?.featuredProducts ?? const [];
    DtOriginalReelsModal.show(context, products);
  }

  @override
  Widget build(BuildContext context) {
    final wishCount = ref.watch(wishlistProvider.select((w) => w.length));
    final compareCount = ref.watch(compareProvider.select((l) => l.length));
    final width = MediaQuery.sizeOf(context).width;
    final isDesktop = width >= 1025;
    final idx = widget.navigationShell.currentIndex;

    return Scaffold(
      key: _scaffoldKey,
      drawer: DtOriginalMenuDrawer(onOpenReels: _openReels),
      body: Stack(
        children: [
          widget.navigationShell,
          // Floating Compare Dock (matches Shared/compare.php #dtCompareDock)
          if (compareCount > 0)
            Positioned(
              left: 16,
              right: 16,
              bottom: isDesktop ? 18 : 96,
              child: SafeArea(
                top: false,
                child: Material(
                  color: DtColors.obsidian,
                  borderRadius: BorderRadius.circular(DtRadius.pill),
                  elevation: 6,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(DtRadius.pill),
                    onTap: () => context.push('/compare'),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      child: Row(
                        children: [
                          const Icon(Icons.compare_arrows_rounded, color: DtColors.goldRadiant, size: 20),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              '$compareCount / 3 designs selected to compare',
                              style: const TextStyle(color: DtColors.goldPale, fontSize: 12.5, fontWeight: FontWeight.w700),
                            ),
                          ),
                          const Text('Compare', style: TextStyle(color: DtColors.goldRadiant, fontSize: 12.5, fontWeight: FontWeight.w800)),
                          const SizedBox(width: 6),
                          IconButton(
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                            onPressed: () => ref.read(compareProvider.notifier).clear(),
                            icon: const Icon(Icons.close_rounded, color: DtColors.lightText, size: 18),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          // Floating AI Help Launcher (matches includes/ai_help_widget.php .dt-ai-launcher)
          Positioned(
            right: 14,
            bottom: isDesktop ? 22 : 94,
            child: SafeArea(
              top: false,
              child: Material(
                elevation: 5,
                color: Colors.transparent,
                borderRadius: BorderRadius.circular(24),
                child: InkWell(
                  borderRadius: BorderRadius.circular(24),
                  onTap: () => context.push('/ai-help'),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF15803D), Color(0xFF16A34A)]),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: Colors.white, width: 1.4),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 16),
                        SizedBox(width: 5),
                        Text('Help', style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          // Original Floating Dark-Velvet Pill Bottom Bar (mobile/tablet <= 1024px)
          // Hidden on Shop tab (index 1) because ShopScreen renders its own exact
          // shopfooter.php floating pill (Filter | Sort By | Reels | Wishlist | Account).
          if (!isDesktop && idx != 1)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: DtOriginalFloatingPillNav(
                onReelsTap: _openReels,
                items: [
                  (
                    icon: Icons.menu_rounded,
                    label: 'Menu',
                    active: false,
                    badge: 0,
                    onTap: () => _scaffoldKey.currentState?.openDrawer(),
                  ),
                  (
                    icon: Icons.storefront_outlined,
                    label: 'Shop',
                    active: idx == 1,
                    badge: 0,
                    onTap: () => widget.navigationShell.goBranch(1),
                  ),
                  (
                    icon: Icons.favorite_border_rounded,
                    label: 'Wishlist',
                    active: false,
                    badge: wishCount,
                    onTap: () => context.push('/wishlist'),
                  ),
                  (
                    icon: Icons.person_outline_rounded,
                    label: 'Account',
                    active: idx == 4,
                    badge: 0,
                    onTap: () => widget.navigationShell.goBranch(4),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
