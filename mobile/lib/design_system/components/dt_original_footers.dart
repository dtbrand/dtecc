import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../dt_tokens.dart';
import 'dt_svg_icons.dart';

/// Strict V3 mirror of includes/footer.php (.dt-master-footer Dark Obsidian Heritage Footer).
class DtOriginalMasterFooter extends ConsumerWidget {
  const DtOriginalMasterFooter({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final isWide = MediaQuery.sizeOf(context).width >= 1024;

    final perks = [
      (Icons.factory_outlined, 'Direct Surat Loom Pricing', 'Zero middlemen wholesale rates'),
      (Icons.verified_outlined, '100% Certified Handlooms', 'Silk Mark & multi-stage QC'),
      (Icons.local_shipping_outlined, 'Pan-India Insured Dispatch', '3–5 days express courier'),
      (Icons.support_agent_rounded, 'VIP WhatsApp Concierge', 'Live Surat desk Mon–Sat'),
    ];

    return Container(
      width: double.infinity,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF1C1814), Color(0xFF14110E), Color(0xFF0E0C0A)],
        ),
        border: Border(top: BorderSide(color: Color(0xFF8A681F), width: 2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Top Trust Perks Ribbon
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0xFF1F1A15), Color(0xFF15120F)],
              ),
              border: Border(bottom: BorderSide(color: Color(0x38D4AF37))),
            ),
            child: isWide
                ? Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Row(
                      children: [
                        for (final p in perks)
                          Expanded(child: _perkCard(p.$1, p.$2, p.$3)),
                      ],
                    ),
                  )
                : SizedBox(
                    height: 62,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      itemCount: perks.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 10),
                      itemBuilder: (_, i) => SizedBox(
                        width: 225,
                        child: _perkCard(perks[i].$1, perks[i].$2, perks[i].$3),
                      ),
                    ),
                  ),
          ),
          // 4-Column Heritage Grid / Accordions
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 22, 16, 98),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Image.asset('assets/images/icon-192.png', width: 38, height: 38),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "DT BRAND'S",
                            style: TextStyle(color: Color(0xFFD4AF37), fontSize: 16, fontWeight: FontWeight.w900, letterSpacing: 1.2),
                          ),
                          Text(
                            'JAI HANUMAN TEX • SURAT MILL DIRECT',
                            style: TextStyle(color: Color(0xFF94A3B8), fontSize: 9.5, fontWeight: FontWeight.w700, letterSpacing: 0.7),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                _footerAccordion(
                  'Royal Collections',
                  [
                    ('Designer Kurti Sets', () => context.go('/shop?category=Kurti')),
                    ('Banarasi Kadwa Weaves', () => context.go('/shop?q=Banarasi')),
                    ('Kanjivaram Silk Sarees', () => context.go('/shop?q=Kanjivaram')),
                    ('Bridal & Festive Lehengas', () => context.go('/shop?category=Lehenga')),
                    ('Browse All 2026 Collections', () => context.go('/shop')),
                  ],
                ),
                _footerAccordion(
                  'B2B & Partner Desk',
                  [
                    ('Wholesale Portal', () => context.push('/wholesale')),
                    ('Reseller Portal', () => context.push('/reseller')),
                    ('Retailer Portal', () => context.push('/retailer')),
                    ('My Account & Orders', () => context.push('/account')),
                    ('Track Shipment', () => context.push('/track')),
                    ('Shipping Policy', () => context.push('/policy/shipping')),
                  ],
                ),
                _footerAccordion(
                  'Atelier Concierge',
                  [
                    (config.defaultAddress, () => context.push('/policy/contact')),
                    ('Helpline: ${config.supportPhoneDisplay}', () => NativeServices.launchExternalUrl(Uri.parse('tel:${config.whatsappNumber}'))),
                    ('Chat with Master Stylist (LIVE)', () => NativeServices.openWhatsApp(phone: config.whatsappNumber, message: "Hello DT Brand's! I need styling/wholesale assistance.")),
                  ],
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 12,
                  runSpacing: 6,
                  children: [
                    _legalLink('Privacy', () => context.push('/policy/privacy')),
                    _legalLink('Terms', () => context.push('/policy/terms')),
                    _legalLink('Track', () => context.push('/track')),
                    _legalLink('Shipping', () => context.push('/policy/shipping')),
                    _legalLink('Contact', () => context.push('/policy/contact')),
                  ],
                ),
                const SizedBox(height: 10),
                const Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    _PayBadge('256-bit SSL'),
                    _PayBadge('UPI'),
                    _PayBadge('Cards'),
                    _PayBadge('NetBanking'),
                  ],
                ),
                const SizedBox(height: 12),
                const Text(
                  "© 2026 DT Brand's & Jai Hanuman Tex. Ring Road Textile Market, Surat, Gujarat. All rights reserved.",
                  style: TextStyle(fontSize: 10.5, color: Color(0xFF94A3B8)),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _perkCard(IconData icon, String title, String desc) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 4),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0x08FFFFFF),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0x33D4AF37)),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0x33D4AF37), Color(0x598A681F)]),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: const Color(0xFFD4AF37), width: 1.1),
            ),
            child: Icon(icon, size: 17, color: const Color(0xFFD4AF37)),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFFFAF5E8))),
                Text(desc, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 9.5, color: Color(0xFF94A3B8))),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _footerAccordion(String title, List<(String, VoidCallback)> links) {
    return Theme(
      data: ThemeData.dark(),
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        iconColor: const Color(0xFFD4AF37),
        collapsedIconColor: const Color(0xFFD4AF37),
        title: Text(
          title,
          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFFFAF5E8)),
        ),
        children: [
          for (final l in links)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(l.$1, style: const TextStyle(fontSize: 12.5, color: Color(0xFFCBBFA9))),
              onTap: l.$2,
            ),
        ],
      ),
    );
  }

  Widget _legalLink(String label, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      child: Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFFD4AF37), fontWeight: FontWeight.w600)),
    );
  }
}

class _PayBadge extends StatelessWidget {
  const _PayBadge(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: const Color(0xFF221D18),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: const Color(0x55D4AF37)),
      ),
      child: Text(label, style: const TextStyle(fontSize: 9.5, color: Color(0xFFFAF5E8), fontWeight: FontWeight.w700)),
    );
  }
}

/// Exact mirror of `.smart-nav-wrapper` floating rounded pill bottom navigation
/// (height 64px, border-radius 30px, dark velvet gradient, animated 360° gold/platinum border,
/// elevated center Reels button with HOT badge).
class DtOriginalFloatingPillNav extends StatefulWidget {
  const DtOriginalFloatingPillNav({
    super.key,
    required this.items,
    required this.onReelsTap,
  });

  /// Exactly 4 side items: 2 left, 2 right around the center elevated Reels button.
  final List<({IconData icon, String label, bool active, VoidCallback onTap, int badge})> items;
  final VoidCallback onReelsTap;

  @override
  State<DtOriginalFloatingPillNav> createState() => _DtOriginalFloatingPillNavState();
}

class _DtOriginalFloatingPillNavState extends State<DtOriginalFloatingPillNav>
    with SingleTickerProviderStateMixin {
  late final AnimationController _angleCtrl = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2500),
  )..repeat();

  @override
  void dispose() {
    _angleCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    assert(widget.items.length == 4, 'Floating pill nav requires 4 side items around center Reels.');
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Center(
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: SizedBox(
              height: 76,
              child: Stack(
                alignment: Alignment.bottomCenter,
                clipBehavior: Clip.none,
                children: [
                  AnimatedBuilder(
                    animation: _angleCtrl,
                    builder: (_, child) => Container(
                      height: 64,
                      padding: const EdgeInsets.all(2),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(30),
                        gradient: SweepGradient(
                          transform: GradientRotation(_angleCtrl.value * math.pi * 2),
                          colors: const [
                            Color(0xFFD4AF37),
                            Color(0xFFFFFFFF),
                            Color(0xFFE2E8F0),
                            Color(0xFFD4AF37),
                            Color(0xFFFFFFFF),
                            Color(0xFFB8860B),
                            Color(0xFFD4AF37),
                          ],
                        ),
                        boxShadow: const [
                          BoxShadow(color: Color(0x8C000000), blurRadius: 24, offset: Offset(0, 10)),
                          BoxShadow(color: Color(0x59D4AF37), blurRadius: 16),
                        ],
                      ),
                      child: child,
                    ),
                    child: Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(28),
                        gradient: const LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [Color(0xFF221D18), Color(0xFF14110E)],
                        ),
                      ),
                      child: Row(
                        children: [
                          _navSlot(widget.items[0]),
                          _navSlot(widget.items[1]),
                          const SizedBox(width: 66), // Center slot for elevated Reels button
                          _navSlot(widget.items[2]),
                          _navSlot(widget.items[3]),
                        ],
                      ),
                    ),
                  ),
                  // Elevated Center Reels Hero Action Button
                  Positioned(
                    top: 0,
                    child: GestureDetector(
                      onTap: widget.onReelsTap,
                      child: Stack(
                        clipBehavior: Clip.none,
                        alignment: Alignment.center,
                        children: [
                          Container(
                            width: 56,
                            height: 56,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              gradient: const LinearGradient(
                                begin: Alignment.topLeft,
                                end: Alignment.bottomRight,
                                colors: [Color(0xFFB8860B), Color(0xFFD4AF37), Color(0xFFE6CA65)],
                              ),
                              border: Border.all(color: const Color(0xFF14110E), width: 3),
                              boxShadow: const [
                                BoxShadow(color: Color(0x66D4AF37), blurRadius: 14, offset: Offset(0, 4)),
                              ],
                            ),
                            child: const Icon(Icons.play_arrow_rounded, size: 30, color: Color(0xFF14110E)),
                          ),
                          Positioned(
                            top: -4,
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                              decoration: BoxDecoration(
                                color: const Color(0xFFDC2626),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: const Text(
                                'HOT',
                                style: TextStyle(fontSize: 7.5, fontWeight: FontWeight.w900, color: Colors.white),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _navSlot(({IconData icon, String label, bool active, VoidCallback onTap, int badge}) item) {
    final c = item.active ? const Color(0xFFD4AF37) : const Color(0xFFA89F91);
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: item.onTap,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 8, top: 8),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Badge(
                isLabelVisible: item.badge > 0,
                backgroundColor: const Color(0xFF8A681F),
                label: Text('${item.badge}', style: const TextStyle(fontSize: 8.5)),
                child: Icon(item.icon, size: 21, color: c),
              ),
              const SizedBox(height: 3),
              Text(
                item.label.toUpperCase(),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 9.2,
                  fontWeight: item.active ? FontWeight.w800 : FontWeight.w700,
                  color: c,
                  letterSpacing: 0.4,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Original slide-in mobile navigation drawer from includes/homebottomfooter.php.
class DtOriginalMenuDrawer extends ConsumerWidget {
  const DtOriginalMenuDrawer({super.key, required this.onOpenReels});

  final VoidCallback onOpenReels;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    void go(String path, {bool replace = false}) {
      Navigator.pop(context);
      if (replace) {
        context.go(path);
      } else {
        context.push(path);
      }
    }

    return Drawer(
      backgroundColor: const Color(0xFFFDFBF7),
      child: SafeArea(
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                gradient: DtColors.obsidianGoldGradient,
                border: Border(bottom: BorderSide(color: Color(0xFFD4AF37))),
              ),
              child: Row(
                children: [
                  Image.asset('assets/images/icon-192.png', width: 40, height: 40),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text("DT Brand's", style: TextStyle(color: Color(0xFFD4AF37), fontSize: 16, fontWeight: FontWeight.w900)),
                        Text('Jai Hanuman Tex • Surat', style: TextStyle(color: Color(0xFFFAF5E8), fontSize: 11)),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(vertical: 8),
                children: [
                  _drawerItem(Icons.home_outlined, 'Home', () => go('/', replace: true)),
                  _drawerItem(Icons.storefront_outlined, 'Shop Collection', () => go('/shop', replace: true)),
                  _drawerItem(Icons.play_circle_outline_rounded, 'Reels', () {
                    Navigator.pop(context);
                    onOpenReels();
                  }),
                  const Divider(),
                  _drawerItem(Icons.inventory_2_outlined, 'Wholesale Portal', () => go('/wholesale')),
                  _drawerItem(Icons.trending_up_rounded, 'Reseller Portal', () => go('/reseller')),
                  _drawerItem(Icons.store_outlined, 'Retailer Portal', () => go('/retailer')),
                  const Divider(),
                  _drawerItem(Icons.favorite_border_rounded, 'Wishlist', () => go('/wishlist')),
                  _drawerItem(Icons.shopping_bag_outlined, 'Shopping Bag', () => go('/cart', replace: true)),
                  _drawerItem(Icons.person_outline_rounded, 'My Account', () => go('/account', replace: true)),
                  _drawerItem(Icons.local_shipping_outlined, 'Track Order', () => go('/track')),
                  _drawerItem(Icons.info_outline_rounded, 'Shipping Policy', () => go('/policy/shipping')),
                  _drawerItem(Icons.gavel_rounded, 'Terms & Conditions', () => go('/policy/terms')),
                  _drawerItem(Icons.support_agent_rounded, 'Contact Surat Desk', () => go('/policy/contact')),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () => NativeServices.openWhatsApp(
                  phone: config.whatsappNumber,
                  message: "Hello DT Brand's! I need help from the mobile menu.",
                ),
                child: Container(
                  height: 44,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(colors: [Color(0xFF15803D), Color(0xFF16A34A)]),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      DtSvgIcons.whatsapp(size: 18, color: Colors.white),
                      const SizedBox(width: 8),
                      const Text('WhatsApp Help Desk', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _drawerItem(IconData icon, String title, VoidCallback onTap) {
    return ListTile(
      leading: Icon(icon, color: DtColors.goldPrimary, size: 21),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: DtColors.obsidian)),
      trailing: const Icon(Icons.chevron_right_rounded, size: 18, color: DtColors.mutedText),
      onTap: onTap,
    );
  }
}
