import 'package:dt_brand_mobile/core/security/role_policy.dart';
import 'package:dt_brand_mobile/domain/models/b2b.dart';
import 'package:dt_brand_mobile/domain/models/cart.dart';
import 'package:dt_brand_mobile/domain/models/order.dart';
import 'package:dt_brand_mobile/domain/models/product.dart';
import 'package:dt_brand_mobile/domain/models/user.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('AppUser deserializes role & KYC approval status', () {
    final user = AppUser.fromJson({
      'id': 42,
      'name': 'Rameshbhai Patel',
      'phone': '9876543210',
      'email': 'ramesh@example.com',
      'type': 'wholesaler',
      'status': 'pending',
      'company_name': 'Patel Textiles',
    });
    expect(user.id, 42);
    expect(user.role, UserRole.wholesale);
    expect(user.isPendingApproval, isTrue);
    expect(user.isApproved, isFalse);
  });

  test('Product deserializes variants, colors, sizes, and stock status', () {
    final product = Product.fromJson({
      'id': 10,
      'sku': 'SAR-BNR-001',
      'title': 'Royal Banarasi Silk Saree',
      'category': 'Saree',
      'customer_price': 2499,
      'mrp': 3999,
      'stock_qty': 4,
      'selling_type': 'single_piece',
      'variants': [
        {'id': 1, 'sku': 'SAR-BNR-001-RED', 'color': 'Red', 'size': 'Free Size', 'stock_qty': 4},
      ],
    });
    expect(product.sku, 'SAR-BNR-001');
    expect(product.displayPrice, 2499);
    expect(product.mrp, 3999);
    expect(product.stockStatus, StockStatus.lowStock);
    expect(product.colors, ['Red']);
    expect(product.variants.length, 1);
  });

  test('CartItem calculates lineTotal and serializes payload', () {
    const item = CartItem(
      productId: 10,
      sku: 'SAR-BNR-001',
      title: 'Banarasi Saree',
      unitPrice: 1500,
      quantity: 3,
      imageUrl: '',
    );
    expect(item.lineTotal, 4500);
    expect(item.toPayload()['qty'], 3);
    expect(item.toPayload()['product_id'], 10);
  });

  test('OrderRecord computes cancel eligibility correctly', () {
    final pending = OrderRecord.fromJson({
      'id': 1,
      'order_number': 'ORD-2026-0001',
      'status': 'pending',
      'total_amount': 2499,
    });
    final delivered = OrderRecord.fromJson({
      'id': 2,
      'order_number': 'ORD-2026-0002',
      'status': 'delivered',
      'total_amount': 2499,
    });
    expect(pending.canCancel, isTrue);
    expect(delivered.canCancel, isFalse);
  });

  test('MobileAppConfig parses feature flags & maintenance state', () {
    final cfg = MobileAppConfig.fromJson({
      'min_version': '1.2.0',
      'recommended_version': '1.3.0',
      'maintenance_mode': 1,
      'primary_color': '#8A681F',
      'feature_flags': {'image_search': true, 'cod_enabled': false},
    });
    expect(cfg.minVersion, '1.2.0');
    expect(cfg.maintenanceMode, isTrue);
    expect(cfg.featureFlags['image_search'], isTrue);
    expect(cfg.featureFlags['cod_enabled'], isFalse);
  });

  test('B2bDashboard & RfqQuote deserialize cleanly', () {
    final dash = B2bDashboard.fromJson({
      'stats': {
        'total_orders': 12,
        'total_spend': 55000,
        'wallet_balance': 4200,
        'total_coins': 550,
      },
    });
    expect(dash.totalOrders, 12);
    expect(dash.walletBalance, 4200);
    expect(dash.loyaltyCoins, 550);

    final rfq = RfqQuote.fromJson({
      'id': 9,
      'sku': 'SAR-009',
      'quantity': 50,
      'target_price': 850,
      'status': 'pending',
      'created_at': '2026-12-25',
    });
    expect(rfq.quantity, 50);
    expect(rfq.targetPrice, 850);
  });
}
