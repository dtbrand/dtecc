import 'package:dt_brand_mobile/design_system/components/dt_buttons.dart';
import 'package:dt_brand_mobile/design_system/components/dt_states.dart';
import 'package:dt_brand_mobile/design_system/dt_theme.dart';
import 'package:dt_brand_mobile/design_system/dt_tokens.dart';
import 'package:dt_brand_mobile/features/support/policy_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const widths = [320.0, 360.0, 390.0, 430.0, 600.0, 768.0, 1024.0];

  test('DtBreakpoints returns sensible grid columns across all viewports', () {
    expect(DtBreakpoints.gridColumns(320), 2);
    expect(DtBreakpoints.gridColumns(390), 2);
    expect(DtBreakpoints.gridColumns(600), 2);
    expect(DtBreakpoints.gridColumns(768), 3);
    expect(DtBreakpoints.gridColumns(1024), 4);
  });

  for (final w in widths) {
    testWidgets('PolicyScreen & DtButtons render without overflow at ${w.toInt()}px', (tester) async {
      tester.view.physicalSize = Size(w * 2, 1600);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            theme: DtTheme.light(),
            home: const PolicyScreen(slug: 'terms'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      await tester.pumpWidget(
        MaterialApp(
          theme: DtTheme.light(),
          home: Scaffold(
            body: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                children: [
                  DtGoldButton(label: 'Proceed to Checkout', onPressed: () {}),
                  const SizedBox(height: 8),
                  DtDarkButton(label: 'Add to Shopping Bag', onPressed: () {}),
                  const SizedBox(height: 8),
                  DtEmeraldButton(label: 'WhatsApp Enquiry', onPressed: () {}),
                  const SizedBox(height: 8),
                  DtEmptyState(
                    icon: Icons.shopping_bag_outlined,
                    title: 'Empty Bag',
                    subtitle: 'No items added yet.',
                    actionLabel: 'Shop Now',
                    onAction: () {},
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
