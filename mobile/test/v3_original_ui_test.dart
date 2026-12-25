import 'package:dt_brand_mobile/design_system/components/dt_original_footers.dart';
import 'package:dt_brand_mobile/design_system/components/dt_original_headers.dart';
import 'package:dt_brand_mobile/design_system/dt_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('DtOriginalTopTicker renders exact default announcement', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: const Scaffold(body: DtOriginalTopTicker()),
      ),
    );
    expect(find.text('100% Original Product'), findsOneWidget);
  });

  testWidgets('DtOriginalHeader2Subnav renders exact subnav items', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    String selected = 'All';
    var reelsOpened = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: Scaffold(
          body: DtOriginalHeader2Subnav(
            categories: const ['Saree', 'Kurti'],
            activeCategory: 'All',
            onSelectCategory: (c) => selected = c,
            onOpenReels: () => reelsOpened = true,
          ),
        ),
      ),
    );
    expect(find.text('All Categories'), findsOneWidget);
    expect(find.text('Saree'), findsOneWidget);
    expect(find.text('Wholesale Lots'), findsOneWidget);
    expect(find.text('Reseller Portal'), findsOneWidget);
    expect(find.text('Reels'), findsOneWidget);

    await tester.tap(find.text('Saree'));
    expect(selected, 'Saree');

    await tester.tap(find.text('Reels'));
    expect(reelsOpened, isTrue);
  });

  testWidgets('DtOriginalFloatingPillNav renders 4 items + center Reels HOT badge', (tester) async {
    var reelsTapped = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: DtTheme.light(),
        home: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: DtOriginalFloatingPillNav(
              onReelsTap: () => reelsTapped = true,
              items: [
                (icon: Icons.menu, label: 'Menu', active: false, badge: 0, onTap: () {}),
                (icon: Icons.storefront, label: 'Shop', active: true, badge: 0, onTap: () {}),
                (icon: Icons.favorite_border, label: 'Wishlist', active: false, badge: 2, onTap: () {}),
                (icon: Icons.person_outline, label: 'Account', active: false, badge: 0, onTap: () {}),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('MENU'), findsOneWidget);
    expect(find.text('SHOP'), findsOneWidget);
    expect(find.text('WISHLIST'), findsOneWidget);
    expect(find.text('ACCOUNT'), findsOneWidget);
    expect(find.text('HOT'), findsOneWidget);

    await tester.tap(find.text('HOT'));
    expect(reelsTapped, isTrue);
  });

  testWidgets('DtOriginalMasterFooter renders heritage brand & legal strip', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: DtTheme.light(),
          home: const Scaffold(
            body: SingleChildScrollView(child: DtOriginalMasterFooter()),
          ),
        ),
      ),
    );
    await tester.pump();
    expect(find.text("DT BRAND'S"), findsOneWidget);
    expect(find.text('Royal Collections'), findsOneWidget);
    expect(find.text('B2B & Partner Desk'), findsOneWidget);
    expect(find.text('Atelier Concierge'), findsOneWidget);
    expect(find.text('256-bit SSL'), findsOneWidget);
  });
}
