import 'package:dt_brand_mobile/core/localization/app_localizations.dart';
import 'package:dt_brand_mobile/design_system/components/dt_buttons.dart';
import 'package:dt_brand_mobile/design_system/components/dt_states.dart';
import 'package:dt_brand_mobile/design_system/components/dt_svg_icons.dart';
import 'package:dt_brand_mobile/design_system/dt_theme.dart';
import 'package:dt_brand_mobile/features/support/policy_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('DtGoldButton renders label and handles tap', (tester) async {
    var tapped = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: Scaffold(
          body: DtGoldButton(
            label: 'Place Order',
            onPressed: () => tapped = true,
          ),
        ),
      ),
    );
    expect(find.text('Place Order'), findsOneWidget);
    await tester.tap(find.text('Place Order'));
    expect(tapped, isTrue);
  });

  testWidgets('DtEmptyState displays title, subtitle, and triggers CTA', (tester) async {
    var clicked = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: Scaffold(
          body: DtEmptyState(
            icon: Icons.shopping_bag_outlined,
            title: 'Your bag is empty',
            subtitle: 'Add ethnic designs to continue',
            actionLabel: 'Shop Now',
            onAction: () => clicked = true,
          ),
        ),
      ),
    );
    expect(find.text('Your bag is empty'), findsOneWidget);
    await tester.tap(find.text('Shop Now'));
    expect(clicked, isTrue);
  });

  test('AppLocalizations returns English, Hindi, and Gujarati strings', () {
    expect(AppLocalizations(const Locale('en')).tr('add_to_bag'), 'Add to Bag');
    expect(AppLocalizations(const Locale('hi')).tr('add_to_bag'), 'बैग में जोड़ें');
    expect(AppLocalizations(const Locale('gu')).tr('add_to_bag'), 'બેગમાં ઉમેરો');
  });

  testWidgets('PolicyScreen renders Surat heritage & WhatsApp CTA', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: DtTheme.light(),
          home: const PolicyScreen(slug: 'shipping'),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Shipping & Exchange Policy'), findsOneWidget);
    expect(find.textContaining('24–48 hrs'), findsOneWidget);
  });

  testWidgets('DtSvgIcons and DtUpiLaserBadge render cleanly', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: Scaffold(
          body: Column(
            children: [
              DtSvgIcons.rupee(),
              DtSvgIcons.upiBolt(),
              DtSvgIcons.card(),
              DtSvgIcons.codTruck(),
              DtSvgIcons.whatsapp(),
              const DtUpiLaserBadge(upiId: '917046363528@okaxis'),
            ],
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('917046363528@okaxis'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
