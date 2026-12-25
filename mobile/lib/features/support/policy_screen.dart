import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/dt_tokens.dart';

class PolicyScreen extends ConsumerWidget {
  const PolicyScreen({super.key, required this.slug});

  final String slug; // about | shipping | privacy | terms | contact

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final info = switch (slug) {
      'about' => (
          title: "About DT Brand's",
          sections: [
            ('Our Heritage', "DT Brand's & Jai Hanuman Tex operates directly from Ring Road Textile Market, Surat, Gujarat — India's silk and ethnic wear manufacturing capital."),
            ('Direct Mill Supply', 'We supply retail customers, verified boutique retailers, resellers, and bulk wholesalers with zero unnecessary middlemen.'),
            ('Quality Promise', 'Every saree, kurti, gown, and lehenga passes multi-stage loom QC before luxury box packaging and insured dispatch.'),
          ],
        ),
      'shipping' => (
          title: 'Shipping & Exchange Policy',
          sections: [
            ('Dispatch Timelines', 'Ready stock orders dispatch within 24–48 hrs (6:00 PM IST cutoff). Bulk wholesale bales take 2–4 business days.'),
            ('Pan-India Delivery', 'Estimated delivery is 3–5 business days via Delhivery, BlueDart, DTDC, XpressBees, V-Trans & TCI Freight.'),
            ('7-Day Exchange', '7-day fast exchange supported with mandatory unboxing video proof within 48 hrs of delivery.'),
          ],
        ),
      'privacy' => (
          title: 'Privacy Policy',
          sections: [
            ('Data Usage', 'We collect contact, shipping, and order details strictly to fulfill orders, verify B2B KYC, and provide customer support.'),
            ('Payment Security', 'DT Brand\'s never stores card CVVs or UPI PINs. Online payments are processed via authorized, HMAC-verified gateways.'),
            ('Account Deletion', 'You may request deletion of your account and personal records from Account Settings. Statutory GST invoice records are retained as required by Indian law.'),
          ],
        ),
      'contact' => (
          title: 'Contact Surat Desk',
          sections: [
            ('Showroom & Dispatch Hub', config.defaultAddress),
            ('WhatsApp & Helpline', config.supportPhoneDisplay),
            ('Business Hours', '10:00 AM – 8:00 PM IST (Monday to Saturday)'),
          ],
        ),
      _ => (
          title: 'Terms & Conditions',
          sections: [
            ('Pricing & GST', 'All prices, GST (5% textile standard), discounts, and shipping fees are calculated authoritatively on our servers.'),
            ('B2B Channels', 'Full-set lots are restricted to approved Retailer and Wholesale accounts. Wholesale orders enforce exact MCQ multiples.'),
            ('Jurisdiction', 'All commercial disputes are subject to the exclusive jurisdiction of Surat, Gujarat, India.'),
          ],
        ),
    };

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Expanded(
              child: ListView(
                padding: EdgeInsets.zero,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(info.title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: DtColors.obsidian)),
                        const SizedBox(height: 12),
                        for (final s in info.sections)
                          Card(
                            margin: const EdgeInsets.only(bottom: 12),
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(s.$1, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: DtColors.obsidian)),
                                  const SizedBox(height: 6),
                                  Text(s.$2, style: const TextStyle(fontSize: 13.5, color: DtColors.slateText, height: 1.45)),
                                ],
                              ),
                            ),
                          ),
                        const SizedBox(height: 8),
                        DtEmeraldButton(
                          label: 'Chat on WhatsApp (${config.supportPhoneDisplay})',
                          onPressed: () => NativeServices.openWhatsApp(
                            phone: config.whatsappNumber,
                            message: "Hello DT Brand's! I have a question regarding ${info.title}.",
                          ),
                        ),
                      ],
                    ),
                  ),
                  const DtOriginalMasterFooter(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
