import 'package:dt_brands_mobile/core/config/app_config.dart';
import 'package:dt_brands_mobile/core/models/dt_models.dart';
import 'package:dt_brands_mobile/core/state/dt_providers.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('AppConfig URL resolution', () {
    test('resolves relative, protocol-relative, and absolute URLs safely', () {
      expect(AppConfig.resolveMediaUrl(''), '');
      expect(AppConfig.resolveMediaUrl(null), '');
      expect(AppConfig.resolveMediaUrl('https://cdn.example.com/a.webp'), 'https://cdn.example.com/a.webp');
      expect(AppConfig.resolveMediaUrl('//cdn.example.com/b.webp'), 'https://cdn.example.com/b.webp');
      expect(
        AppConfig.resolveMediaUrl('/assets/images/logo.webp'),
        '${AppConfig.baseUrl}/assets/images/logo.webp',
      );
    });
  });

  group('Role visibility & Full Set gate', () {
    test('Only retailer, wholesale, and admin may access Full Set', () {
      expect(DtUserRole.guest.canAccessFullSet, isFalse);
      expect(DtUserRole.customer.canAccessFullSet, isFalse);
      expect(DtUserRole.reseller.canAccessFullSet, isFalse);
      expect(DtUserRole.retailer.canAccessFullSet, isTrue);
      expect(DtUserRole.wholesale.canAccessFullSet, isTrue);
      expect(DtUserRole.admin.canAccessFullSet, isTrue);
    });

    test('Legacy wholesaler alias resolves to wholesale role', () {
      expect(DtUserRole.parse('wholesaler'), DtUserRole.wholesale);
      expect(DtUserRole.parse('retail'), DtUserRole.customer);
      expect(DtUserRole.parse('super_admin'), DtUserRole.admin);
      expect(DtUserRole.parse(null), DtUserRole.guest);
    });
  });

  group('DtProduct truthfulness & public cache projection', () {
    test('Missing rating and stock remain null (never fabricated)', () {
      final p = DtProduct.fromJson({
        'id': 21,
        'sku': '743336',
        'title': 'Banarasi Tissue Silk Wedding Saree',
        'category_name': 'Saree',
        'selling_type': 'single_piece',
        'effective_price': 1200,
      });
      expect(p.rating, isNull);
      expect(p.stockQty, isNull);
      expect(p.isFullSet, isFalse);
    });

    test('toPublicCacheJson stamps public_v=2 and strips stockQty', () {
      final p = DtProduct.fromJson({
        'id': 15,
        'sku': '743335',
        'title': 'Viscose Silk Festive Saree',
        'stock_qty': 500,
        'effective_price': 999,
      });
      final cached = p.toPublicCacheJson();
      expect(cached['public_v'], 2);
      expect(cached.containsKey('stock_qty'), isFalse);
      expect(cached['selling_type'], 'single_piece');
    });

    test('Parses DtSearchResult from nested data envelope', () {
      final r = DtSearchResult.fromJson({
        'success': true,
        'data': {
          'query': '743336',
          'total': 1,
          'products': [
            {'id': 21, 'sku': '743336', 'title': 'Banarasi Tissue Silk', 'price': 1500},
          ],
          'suggestions': ['Banarasi Tissue Silk'],
          'trending': ['Saree'],
        },
      });
      expect(r.query, '743336');
      expect(r.total, 1);
      expect(r.products.length, 1);
      expect(r.products.first.id, 21);
    });

    test('Parses DtBanner.isVideoMedia and color_hex_map accurately', () {
      final videoBanner = DtBanner.fromJson({
        'id': 13,
        'title': 'DT Brand',
        'image_url': '/media/uploads%2Fdt_hero.mp4',
        'image_mobile_url': '/media/uploads%2Fdt_hero.mp4',
      });
      expect(videoBanner.isVideoMedia, isTrue);

      final imgBanner = DtBanner.fromJson({
        'id': 14,
        'title': 'Pure Silk',
        'image_url': '/media/uploads%2Fdt_sig.webp',
      });
      expect(imgBanner.isVideoMedia, isFalse);

      final p = DtProduct.fromJson({
        'id': 21,
        'title': 'Banarasi Tissue',
        'color_hex_map': {'Taupe': '#8B7D6B', 'Mustard Gold': '#D4AF37'},
      });
      expect(p.colorHexMap['Mustard Gold'], '#D4AF37');
    });

    test('Parses DtContentPayload announcements and banners cleanly', () {
      final c = DtContentPayload.fromJson({
        'hero_banners': [
          {'id': 1, 'title': 'Royal Silk', 'image_url': '/assets/images/hero-banner.webp'},
        ],
        'announcements': [
          {'text': 'Free Shipping Above ₹1999'},
          'Pure Handloom Certified',
        ],
        'categories': [
          {'id': 1, 'name': 'Saree', 'slug': 'saree', 'products_count': 6},
        ],
      });
      expect(c.heroBanners.length, 1);
      expect(c.announcements.length, 2);
      expect(c.categories.first.name, 'Saree');
    });

    test('Parses DtCartItem lineTotal and DtUserSession role isolation', () {
      final item = DtCartItem.fromJson({
        'product_id': 19,
        'title': 'South Silk Saree',
        'qty': 3,
        'unit_price': 1250,
      });
      expect(item.lineTotal, 3750);

      final guest = DtUserSession.fromJson({'authenticated': false, 'admin_authenticated': false});
      expect(guest.role, DtUserRole.guest);
      expect(guest.adminAuthenticated, isFalse);

      final staff = DtUserSession.fromJson({
        'authenticated': false,
        'admin_authenticated': true,
        'admin': {'id': 8, 'name': 'Ops', 'email': 'ops@example.com'},
      });
      expect(staff.role, DtUserRole.admin);
      expect(staff.adminAuthenticated, isTrue);
    });
  });

  group('Direct UPI settlement invariants', () {
    test('paid status WITHOUT ledger_matched NEVER reports confirmed paid', () {
      final status = DtDirectUpiStatus.fromJson({
        'order_number': 'DT-1001',
        'payment_status': 'paid',
        'ledger_matched': false,
        'amount': 1200,
      });
      expect(status.isConfirmedPaid, isFalse);
    });

    test('paid status WITH ledger_matched reports confirmed paid', () {
      final status = DtDirectUpiStatus.fromJson({
        'order_number': 'DT-1002',
        'payment_status': 'paid',
        'ledger_matched': true,
        'amount': 1200,
      });
      expect(status.isConfirmedPaid, isTrue);
    });

    test('UTR submission keeps state utrSubmittedPending', () {
      final status = DtDirectUpiStatus.fromJson({
        'order_number': 'DT-1003',
        'payment_status': 'pending_review',
        'utr': '123456789012',
        'amount': 1200,
      });
      expect(status.state, DtDirectUpiState.utrSubmittedPending);
      expect(status.isConfirmedPaid, isFalse);
    });
  });

  group('Overlay stack coordinator auto-hide', () {
    test('pushes/pops overlays cleanly without duplicates', () {
      final ctrl = DtOverlayController();
      expect(ctrl.hasOpenOverlay, isFalse);
      ctrl.push('quickViewOverlay');
      ctrl.push('quickViewOverlay');
      expect(ctrl.state.length, 1);
      ctrl.push('reelsModalOverlay');
      expect(ctrl.hasOpenOverlay, isTrue);
      ctrl.pop('quickViewOverlay');
      expect(ctrl.state, ['reelsModalOverlay']);
      ctrl.pop();
      expect(ctrl.hasOpenOverlay, isFalse);
    });
  });
}
