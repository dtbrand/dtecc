import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';

/// Exact Home Smart Mobile Bottom Footer (includes/homebottomfooter.php):
/// 5 items: Menu, Shop, elevated center Reels HOT bubble, Wishlist, Account.
/// Auto-hides whenever ANY overlay/drawer/modal/reels is active in DtOverlayController.
class DtHomeSmartBottomFooter extends ConsumerWidget {
  const DtHomeSmartBottomFooter({
    super.key,
    required this.activeTab,
    required this.onMenuTap,
    required this.onShopTap,
    required this.onReelsTap,
    required this.onWishlistTap,
    required this.onAccountTap,
  });

  final String activeTab;
  final VoidCallback onMenuTap;
  final VoidCallback onShopTap;
  final VoidCallback onReelsTap;
  final VoidCallback onWishlistTap;
  final VoidCallback onAccountTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hidden = ref.watch(dtOverlayProvider).isNotEmpty;
    final wishCount = ref.watch(dtWishlistCountProvider);
    final bottomInset = MediaQuery.paddingOf(context).bottom;

    return AnimatedSlide(
      duration: DtDurations.bottomBarHide,
      curve: Curves.easeOutBack,
      offset: hidden ? const Offset(0, 1.45) : Offset.zero,
      child: AnimatedOpacity(
        duration: DtDurations.bottomBarHide,
        opacity: hidden ? 0.0 : 1.0,
        child: IgnorePointer(
          ignoring: hidden,
          child: Padding(
            padding: EdgeInsets.fromLTRB(12, 0, 12, bottomInset > 0 ? bottomInset : 8),
            child: Center(
              heightFactor: 1.0,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.bottomCenter,
                  children: [
                    DtConicBorderPill(
                      child: Row(
                        children: [
                          _SmartNavItem(
                            icon: DtSvgIcons.menu(
                              color: activeTab == 'menu' ? DtColors.goldAccentText : DtColors.navInactive,
                            ),
                            label: 'MENU',
                            active: activeTab == 'menu',
                            onTap: onMenuTap,
                          ),
                          _SmartNavItem(
                            icon: DtSvgIcons.shopCanopy(
                              color: activeTab == 'shop' ? DtColors.goldAccentText : DtColors.navInactive,
                            ),
                            label: 'SHOP',
                            active: activeTab == 'shop',
                            onTap: onShopTap,
                          ),
                          const Expanded(child: SizedBox()),
                          _SmartNavItem(
                            icon: DtSvgIcons.heart(
                              color: activeTab == 'wishlist' ? DtColors.goldAccentText : DtColors.navInactive,
                            ),
                            label: 'WISHLIST',
                            badge: wishCount,
                            active: activeTab == 'wishlist',
                            onTap: onWishlistTap,
                          ),
                          _SmartNavItem(
                            icon: DtSvgIcons.user(
                              color: activeTab == 'account' ? DtColors.goldAccentText : DtColors.navInactive,
                            ),
                            label: 'ACCOUNT',
                            active: activeTab == 'account',
                            onTap: onAccountTap,
                          ),
                        ],
                      ),
                    ),
                    Positioned(
                      bottom: 8,
                      child: _CenterHeroReelsBubble(onTap: onReelsTap),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Exact Shop Smart Mobile Bottom Footer (includes/shopfooter.php):
/// 5 items: Filter, Sort By, elevated center Reels HOT bubble, Wishlist, Account.
class DtShopSmartBottomFooter extends ConsumerWidget {
  const DtShopSmartBottomFooter({
    super.key,
    required this.onFilterTap,
    required this.onSortTap,
    required this.onReelsTap,
    required this.onWishlistTap,
    required this.onAccountTap,
  });

  final VoidCallback onFilterTap;
  final VoidCallback onSortTap;
  final VoidCallback onReelsTap;
  final VoidCallback onWishlistTap;
  final VoidCallback onAccountTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hidden = ref.watch(dtOverlayProvider).isNotEmpty;
    final wishCount = ref.watch(dtWishlistCountProvider);
    final bottomInset = MediaQuery.paddingOf(context).bottom;

    return AnimatedSlide(
      duration: DtDurations.bottomBarHide,
      curve: Curves.easeOutBack,
      offset: hidden ? const Offset(0, 1.45) : Offset.zero,
      child: AnimatedOpacity(
        duration: DtDurations.bottomBarHide,
        opacity: hidden ? 0.0 : 1.0,
        child: IgnorePointer(
          ignoring: hidden,
          child: Padding(
            padding: EdgeInsets.fromLTRB(12, 0, 12, bottomInset > 0 ? bottomInset : 8),
            child: Center(
              heightFactor: 1.0,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.bottomCenter,
                  children: [
                    DtConicBorderPill(
                      child: Row(
                        children: [
                          _SmartNavItem(
                            icon: DtSvgIcons.filter(color: DtColors.navInactive),
                            label: 'FILTER',
                            active: false,
                            onTap: onFilterTap,
                          ),
                          _SmartNavItem(
                            icon: DtSvgIcons.sort(color: DtColors.navInactive),
                            label: 'SORT BY',
                            active: false,
                            onTap: onSortTap,
                          ),
                          const Expanded(child: SizedBox()),
                          _SmartNavItem(
                            icon: DtSvgIcons.heart(color: DtColors.navInactive),
                            label: 'WISHLIST',
                            badge: wishCount,
                            active: false,
                            onTap: onWishlistTap,
                          ),
                          _SmartNavItem(
                            icon: DtSvgIcons.user(color: DtColors.navInactive),
                            label: 'ACCOUNT',
                            active: false,
                            onTap: onAccountTap,
                          ),
                        ],
                      ),
                    ),
                    Positioned(
                      bottom: 8,
                      child: _CenterHeroReelsBubble(onTap: onReelsTap),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Exact PDP Sticky Mobile Bottom Action Bar (includes/singleproductbottomfooter.php).
class DtPdpStickyBottomBar extends ConsumerWidget {
  const DtPdpStickyBottomBar({
    super.key,
    required this.enabled,
    required this.onAddToBag,
    required this.onBuyNow,
    this.isAdding = false,
  });

  final bool enabled;
  final VoidCallback onAddToBag;
  final VoidCallback onBuyNow;
  final bool isAdding;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hidden = ref.watch(dtOverlayProvider).isNotEmpty;
    final bottomInset = MediaQuery.paddingOf(context).bottom;

    return AnimatedSlide(
      duration: DtDurations.fast,
      offset: hidden ? const Offset(0, 1.3) : Offset.zero,
      child: AnimatedOpacity(
        duration: DtDurations.fast,
        opacity: hidden ? 0.0 : 1.0,
        child: IgnorePointer(
          ignoring: hidden,
          child: Container(
            padding: EdgeInsets.fromLTRB(10, 6, 10, 6 + bottomInset),
            decoration: const BoxDecoration(
              color: Color(0xFAFFFFFF),
              border: Border(top: BorderSide(color: DtColors.goldBorderPdp, width: 1.5)),
              boxShadow: [
                BoxShadow(color: Color(0x1F000000), blurRadius: 20, offset: Offset(0, -4)),
              ],
            ),
            child: Row(
              children: [
                Expanded(
                  child: DtGoldButton(
                    label: 'Add to Bag',
                    icon: DtSvgIcons.bag(size: 15, color: DtColors.headingInk),
                    isLoading: isAdding,
                    onPressed: enabled ? onAddToBag : null,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: DtDarkButton(
                    label: 'Buy Now',
                    icon: DtSvgIcons.bolt(size: 15, color: DtColors.goldAccentText),
                    onPressed: enabled ? onBuyNow : null,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SmartNavItem extends StatelessWidget {
  const _SmartNavItem({
    required this.icon,
    required this.label,
    required this.active,
    required this.onTap,
    this.badge = 0,
  });

  final Widget icon;
  final String label;
  final bool active;
  final VoidCallback onTap;
  final int badge;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                SizedBox(width: 30, height: 24, child: Center(child: icon)),
                if (badge > 0)
                  Positioned(
                    right: -4,
                    top: -3,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: DtColors.goldRadiant,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        badge > 99 ? '99+' : '$badge',
                        style: GoogleFonts.inter(
                          color: DtColors.obsidianDeep,
                          fontSize: 8.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              style: GoogleFonts.inter(
                color: active ? DtColors.goldAccentText : DtColors.navInactive,
                fontSize: 9.2,
                fontWeight: active ? FontWeight.w800 : FontWeight.w700,
                letterSpacing: 0.4,
              ),
            ),
            const SizedBox(height: 9),
          ],
        ),
      ),
    );
  }
}

class _CenterHeroReelsBubble extends StatelessWidget {
  const _CenterHeroReelsBubble({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color(0xFFF5D77F), Color(0xFFD4AF37), Color(0xFF8A681F)],
                    stops: [0.0, 0.4, 1.0],
                  ),
                  border: Border.all(color: const Color(0xFF181512), width: 3.5),
                  boxShadow: const [
                    BoxShadow(color: Color(0x8CD4AF37), blurRadius: 24, offset: Offset(0, 8)),
                    BoxShadow(color: Color(0x66000000), blurRadius: 8, offset: Offset(0, 2)),
                  ],
                ),
                child: Center(
                  child: DtSvgIcons.reelsClapper(size: 24, color: Colors.white),
                ),
              ),
              Positioned(
                top: -6,
                right: -14,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5.5, vertical: 2.5),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [Color(0xFFEF4444), Color(0xFFDC2626), Color(0xFF991B1B)],
                      stops: [0.0, 0.55, 1.0],
                    ),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: const Color(0xFF181512), width: 1.5),
                    boxShadow: const [
                      BoxShadow(color: Color(0x8CDC2626), blurRadius: 8, offset: Offset(0, 2)),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      DtSvgIcons.flame(size: 8, color: Colors.white),
                      const SizedBox(width: 2.5),
                      Text(
                        'HOT',
                        style: GoogleFonts.inter(
                          color: Colors.white,
                          fontSize: 7.2,
                          fontWeight: FontWeight.w900,
                          height: 1.0,
                          letterSpacing: 0.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            'REELS',
            style: GoogleFonts.inter(
              color: DtColors.goldAccentText,
              fontSize: 9.2,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.5,
            ),
          ),
        ],
      ),
    );
  }
}
