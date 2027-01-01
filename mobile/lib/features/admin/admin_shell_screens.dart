import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_headers.dart';
import 'admin_module_detail_screen.dart';

/// Authorized Staff / Admin module directory covering all 24 real `admin/` directories.
/// Never shown in public consumer navigation; server enforces RBAC on every request.
class StaffAdminModulesScreen extends ConsumerWidget {
  const StaffAdminModulesScreen({super.key});

  static const List<(String, String, String)> modules = [
    ('Dashboard', 'admin/dashboard/index.php', '/api/reports.php'),
    ('Products & Variants', 'admin/products/index.php', '/api/products.php'),
    ('Catalogue & Banners', 'admin/catalogue/index.php', '/api/content.php'),
    ('Orders & Fulfillment', 'admin/orders/index.php', '/api/orders.php'),
    ('Customers & B2B Approvals', 'admin/customers/index.php', '/api/customers.php'),
    ('Inventory Ledger', 'admin/inventory/index.php', '/api/inventory_ledger.php'),
    ('Payments & Direct UPI Queue', 'admin/payments/index.php', '/api/payments.php'),
    ('Pricing & History', 'admin/pricing/index.php', '/api/pricing.php'),
    ('Marketing & Coupons', 'admin/marketing/index.php', '/api/coupons.php'),
    ('Media Gallery', 'admin/media/index.php', '/api/media/index.php'),
    ('Notifications', 'admin/notifications/index.php', '/api/notifications.php'),
    ('Reviews Moderation', 'admin/reviews/index.php', '/api/reviews.php'),
    ('Shipping & Labels', 'admin/shipping/index.php', '/api/shipping.php'),
    ('Reports & GST', 'admin/reports/index.php', '/api/reports.php'),
    ('Settings', 'admin/settings/index.php', '/api/settings.php'),
    ('Users & RBAC', 'admin/users/index.php', '/api/users.php'),
    ('Audit Logs', 'admin/audit/index.php', '/api/audit.php'),
    ('Integrations', 'admin/integrations/index.php', '/api/integrations.php'),
    ('WhatsApp CRM Studio', 'admin/whatsapp/inbox.php', '/api/whatsapp.php'),
    ('AI Command Center', 'admin/ai/index.php', '/api/ai.php'),
    ('CMS & Theme Customizer', 'admin/cms/customizer.php', '/api/customizer.php'),
    ('Developer (Read-Only)', 'admin/developer/api-health.php', '/api/developer.php'),
    ('System Health', 'admin/system/health.php', '/api/system.php'),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    if (!session.adminAuthenticated) {
      return Scaffold(
        backgroundColor: DtColors.obsidianDeep,
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DtSvgIcons.shield(size: 40, color: DtColors.goldRadiant),
                const SizedBox(height: 10),
                Text(
                  'Staff Authorization Required',
                  style: GoogleFonts.cinzel(
                    color: DtColors.goldAccentText,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Admin modules are server-guarded and restricted to authenticated staff sessions.',
                  textAlign: TextAlign.center,
                  style: GoogleFonts.inter(color: DtColors.goldPaleSoft, fontSize: 12),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(14),
              children: [
                Text(
                  'STAFF ADMIN MODULES (${modules.length})',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                for (final m in modules)
                  Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: DtColors.softPlatinum),
                    ),
                    child: ListTile(
                      title: Text(
                        m.$1,
                        style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 13.5),
                      ),
                      subtitle: Text(
                        '${m.$2}  →  ${m.$3}',
                        style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 11),
                      ),
                      trailing: DtSvgIcons.chevronRight(size: 12, color: DtColors.darkGold),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => AdminModuleDetailScreen(
                            title: m.$1,
                            sourcePhp: m.$2,
                            apiEndpoint: m.$3,
                          ),
                        ),
                      ),
                    ),
                  ),
                const SizedBox(height: 10),
                DtDarkButton(
                  label: 'Log Out Staff Session',
                  onPressed: () => ref.read(dtSessionProvider.notifier).logout(),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
