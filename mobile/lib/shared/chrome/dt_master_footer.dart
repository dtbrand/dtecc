import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../platform/dt_native_bridge.dart';

/// Shared Master Designer Footer (`includes/footer.php` & `assets/css/footer.css`)
/// used across Home, Shop, and Single Product Page for 100% web parity.
class DtMasterFooter extends StatelessWidget {
  const DtMasterFooter({
    super.key,
    required this.categories,
    required this.publicContact,
  });

  final List<DtCategory> categories;
  final Map<String, dynamic> publicContact;

  @override
  Widget build(BuildContext context) {
    final phone = (publicContact['phone'] ?? '+91 70463 63528').toString();
    final email = (publicContact['email'] ?? '').toString().trim();
    final address = (publicContact['address'] ?? 'Ring Road, Surat Textile Market, Surat, Gujarat 395002').toString();
    final cleanPhone = phone.replaceAll(RegExp(r'[^0-9]'), '');
    final waPhone = cleanPhone.isNotEmpty ? cleanPhone : AppConfig.officialWhatsApp;

    final perks = [
      (DtSvgIcons.rupee(size: 15, color: DtColors.goldRadiant), 'Direct Surat Loom Pricing', 'Direct mill manufacturing rates'),
      (DtSvgIcons.sparkles(size: 15, color: DtColors.goldRadiant), '100% Certified Handlooms', 'Tested gold zari & pure fabrics'),
      (DtSvgIcons.truck(size: 15, color: DtColors.goldRadiant), 'Pan-India Insured Dispatch', 'Express courier to all pin codes'),
      (DtSvgIcons.whatsApp(size: 15, color: DtColors.goldRadiant), 'VIP WhatsApp Concierge', 'Live styling advice & custom quotes'),
    ];

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF1C1814), Color(0xFF14110E), Color(0xFF0E0C0A)],
        ),
        border: Border(top: BorderSide(color: DtColors.darkGold, width: 2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(vertical: 10),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0xFF1F1A15), Color(0xFF15120F)],
              ),
              border: Border(bottom: BorderSide(color: Color(0x38D4AF37))),
            ),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                children: [
                  for (var i = 0; i < perks.length; i++)
                    Container(
                      width: 210,
                      margin: EdgeInsets.only(right: i == perks.length - 1 ? 0 : 10),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0x08FFFFFF),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0x33D4AF37)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 30,
                            height: 30,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              gradient: const LinearGradient(
                                colors: [Color(0x33D4AF37), Color(0x598A681F)],
                              ),
                              borderRadius: BorderRadius.circular(7),
                              border: Border.all(color: DtColors.goldRadiant, width: 1.1),
                            ),
                            child: perks[i].$1,
                          ),
                          const SizedBox(width: 9),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  perks[i].$2,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.inter(
                                    color: DtColors.goldPaleSoft,
                                    fontSize: 10.6,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  perks[i].$3,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: GoogleFonts.inter(color: const Color(0xFF94A3B8), fontSize: 9.0),
                                ),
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
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 22, 14, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  "DT BRAND'S",
                  style: GoogleFonts.cinzel(
                    color: DtColors.goldRadiant,
                    fontSize: 22,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.8,
                  ),
                ),
                Text(
                  'JAI HANUMAN TEX • SURAT',
                  style: GoogleFonts.inter(
                    color: DtColors.goldBright,
                    fontSize: 9.2,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 2.0,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  "Surat's foremost ethnic manufacturing atelier. Weaving timeless royal Banarasi, Kanjivaram, and Paithani handlooms alongside contemporary designer kurti sets and bridal ensembles with authentic tested zari.",
                  style: GoogleFonts.inter(color: const Color(0xFF94A3B8), fontSize: 11.2, height: 1.5),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _footerTrustTag(DtSvgIcons.sparkles(size: 11, color: DtColors.goldRadiant), 'Silk Mark Certified'),
                    _footerTrustTag(DtSvgIcons.shield(size: 11, color: DtColors.goldRadiant), 'Surat Mill Direct'),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    _socialBtn(
                      label: 'WA',
                      icon: DtSvgIcons.whatsApp(size: 15, color: DtColors.goldPaleSoft),
                      onTap: () => DtNativeBridge.openWhatsAppConcierge(
                        phoneDigits: waPhone,
                        message: "Hello DT Brand's, I would like to browse your collections.",
                      ),
                    ),
                    const SizedBox(width: 8),
                    _socialBtn(
                      label: 'IG',
                      icon: const Icon(Icons.camera_alt_outlined, size: 15, color: DtColors.goldPaleSoft),
                      onTap: () => DtNativeBridge.openExternalUrl('https://instagram.com'),
                    ),
                    const SizedBox(width: 8),
                    _socialBtn(
                      label: 'FB',
                      icon: const Icon(Icons.facebook_rounded, size: 16, color: DtColors.goldPaleSoft),
                      onTap: () => DtNativeBridge.openExternalUrl('https://facebook.com'),
                    ),
                    const SizedBox(width: 8),
                    _socialBtn(
                      label: 'YT',
                      icon: const Icon(Icons.play_circle_outline_rounded, size: 16, color: DtColors.goldPaleSoft),
                      onTap: () => DtNativeBridge.openExternalUrl('https://youtube.com'),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Theme(
                  data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                  child: Column(
                    children: [
                      _footerAccordion(
                        title: 'Royal Collections',
                        children: [
                          for (final c in categories.take(7))
                            _footerAccLink(
                              c.name,
                              trailingCount: c.productsCount > 0 ? c.productsCount : null,
                              onTap: () => context.push('/shop?category=${Uri.encodeComponent(c.name)}'),
                            ),
                          _footerAccLink(
                            'Browse All 2026 Collections',
                            isGold: true,
                            onTap: () => context.push('/shop'),
                          ),
                        ],
                      ),
                      _footerAccordion(
                        title: 'B2B & Partner Desk',
                        children: [
                          for (final link in const [
                            ('Wholesale B2B Catalog', '/wholesale'),
                            ('Zero-Investment Reseller Hub', '/reseller'),
                            ('Boutique & Retailer Portal', '/retailer'),
                            ('Bale Lot Volume Slab Rates', '/wholesale'),
                            ('Partner Account Login', '/account'),
                            ('Live Order & Dispatch Tracking', '/track'),
                            ('GST Billing & Transport Logistics', '/shipping'),
                          ])
                            _footerAccLink(link.$1, onTap: () => context.push(link.$2)),
                          _footerAccLink(
                            'Request Mill Dealership',
                            isGold: true,
                            onTap: () => DtNativeBridge.openWhatsAppConcierge(
                              phoneDigits: waPhone,
                              message: 'Hello DT Brand Team, I want to register as a wholesale buyer.',
                            ),
                          ),
                        ],
                      ),
                      _footerAccordion(
                        title: 'Atelier Concierge',
                        children: [
                          _footerContactCard(
                            icon: const Icon(Icons.location_on_outlined, color: DtColors.goldRadiant, size: 16),
                            label: 'Manufacturing Atelier',
                            value: address,
                            onTap: () => DtNativeBridge.openExternalUrl(
                              'https://maps.google.com/?q=Surat+Textile+Market+Ring+Road+Surat+Gujarat',
                            ),
                          ),
                          const SizedBox(height: 8),
                          _footerContactCard(
                            icon: const Icon(Icons.call_outlined, color: DtColors.goldRadiant, size: 16),
                            label: 'Helpline Desk',
                            value: phone,
                            trailingBadge: 'Call Now',
                            onTap: () => DtNativeBridge.openExternalUrl('tel:+$waPhone'),
                          ),
                          if (email.isNotEmpty && !email.toLowerCase().contains('yourdomain.com')) ...[
                            const SizedBox(height: 8),
                            _footerContactCard(
                              icon: const Icon(Icons.mail_outline_rounded, color: DtColors.goldRadiant, size: 16),
                              label: 'Official Email',
                              value: email,
                              onTap: () => DtNativeBridge.openExternalUrl('mailto:$email'),
                            ),
                          ],
                          const SizedBox(height: 10),
                          DtEmeraldButton(
                            label: 'Chat with Master Stylist • LIVE',
                            onPressed: () => DtNativeBridge.openWhatsAppConcierge(
                              phoneDigits: waPhone,
                              message: 'Hello DT Brand Stylist, I need assistance with catalog products.',
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                const Divider(color: Color(0x33D4AF37)),
                const SizedBox(height: 8),
                Text(
                  "© ${DateTime.now().year} DT Brand's • Jai Hanuman Tex. All rights reserved. Direct Surat Handloom Manufacturer.",
                  textAlign: TextAlign.center,
                  style: GoogleFonts.inter(color: DtColors.navInactive, fontSize: 10),
                ),
                const SizedBox(height: 8),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    for (final item in const [
                      ('Privacy Policy', '/privacy'),
                      ('Terms of Wholesale', '/terms'),
                      ('Track Order', '/track'),
                      ('Shipping & Logistics', '/shipping'),
                      ('Contact Atelier', '/contact'),
                    ])
                      GestureDetector(
                        onTap: () => context.push(item.$2),
                        child: Text(
                          item.$1,
                          style: GoogleFonts.inter(
                            color: DtColors.goldAccentText,
                            fontSize: 9.8,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    _payPill(DtSvgIcons.shield(size: 11, color: DtColors.goldRadiant), '256-bit SSL'),
                    _payPill(DtSvgIcons.bolt(size: 11, color: DtColors.goldRadiant), 'UPI'),
                    _payPill(DtSvgIcons.card(size: 11, color: DtColors.goldRadiant), 'Cards'),
                    _payPill(DtSvgIcons.boxPackage(size: 11, color: DtColors.goldRadiant), 'NetBanking'),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _footerTrustTag(Widget icon, String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: const Color(0x0FFFFFFF),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: const Color(0x59D4AF37)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          icon,
          const SizedBox(width: 5),
          Text(
            label,
            style: GoogleFonts.inter(
              color: DtColors.goldPaleSoft,
              fontSize: 9.8,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }

  Widget _socialBtn({required String label, required Widget icon, required VoidCallback onTap}) {
    return Semantics(
      label: label,
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: Container(
          width: 34,
          height: 34,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: const Color(0x0FFFFFFF),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: const Color(0x4DD4AF37)),
          ),
          child: icon,
        ),
      ),
    );
  }

  Widget _footerAccordion({required String title, required List<Widget> children}) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: const Color(0x08FFFFFF),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0x2BD4AF37)),
      ),
      child: ExpansionTile(
        tilePadding: const EdgeInsets.symmetric(horizontal: 12),
        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        iconColor: DtColors.goldRadiant,
        collapsedIconColor: DtColors.goldRadiant,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: GoogleFonts.cinzel(
                color: Colors.white,
                fontWeight: FontWeight.w800,
                fontSize: 13.2,
              ),
            ),
            Container(
              width: 26,
              height: 2,
              margin: const EdgeInsets.only(top: 4),
              decoration: BoxDecoration(
                gradient: const LinearGradient(colors: [DtColors.goldRadiant, DtColors.darkGold]),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ],
        ),
        children: children,
      ),
    );
  }

  Widget _footerAccLink(
    String label, {
    int? trailingCount,
    bool isGold = false,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6.5),
        child: Row(
          children: [
            Container(
              width: 5,
              height: 5,
              margin: const EdgeInsets.only(right: 8),
              decoration: BoxDecoration(
                color: isGold ? DtColors.goldRadiant : const Color(0xFF94A3B8),
                shape: BoxShape.circle,
              ),
            ),
            Expanded(
              child: Text(
                label,
                style: GoogleFonts.inter(
                  color: isGold ? DtColors.goldAccentText : const Color(0xFFCBD5E1),
                  fontSize: 11.8,
                  fontWeight: isGold ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ),
            if (trailingCount != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                decoration: BoxDecoration(
                  color: const Color(0x26D4AF37),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  '$trailingCount',
                  style: GoogleFonts.inter(color: DtColors.goldAccentText, fontSize: 9.5, fontWeight: FontWeight.w800),
                ),
              )
            else
              DtSvgIcons.chevronRight(size: 11, color: isGold ? DtColors.goldRadiant : const Color(0xFF94A3B8)),
          ],
        ),
      ),
    );
  }

  Widget _footerContactCard({
    required Widget icon,
    required String label,
    required String value,
    String? trailingBadge,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: const Color(0x0AFFFFFF),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0x33D4AF37)),
        ),
        child: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: const Color(0x24D4AF37),
                borderRadius: BorderRadius.circular(8),
              ),
              child: icon,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: GoogleFonts.inter(color: Colors.white, fontSize: 10.6, fontWeight: FontWeight.w700),
                  ),
                  Text(
                    value,
                    style: GoogleFonts.inter(
                      color: trailingBadge != null ? DtColors.goldAccentText : const Color(0xFF94A3B8),
                      fontSize: 10.6,
                      fontWeight: trailingBadge != null ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                ],
              ),
            ),
            if (trailingBadge != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                decoration: BoxDecoration(
                  color: DtColors.goldRadiant,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  trailingBadge,
                  style: GoogleFonts.inter(
                    color: DtColors.obsidianDeep,
                    fontSize: 8.8,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              )
            else
              DtSvgIcons.chevronRight(size: 12, color: const Color(0xFF94A3B8)),
          ],
        ),
      ),
    );
  }

  Widget _payPill(Widget icon, String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: const Color(0x0DFFFFFF),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: const Color(0x38D4AF37)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          icon,
          const SizedBox(width: 4),
          Text(
            label,
            style: GoogleFonts.inter(color: DtColors.goldPaleSoft, fontSize: 9.2, fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}
