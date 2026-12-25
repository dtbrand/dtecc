import 'package:uuid/uuid.dart';

import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/cart.dart';
import '../../domain/models/order.dart';

class OrderRepository {
  OrderRepository({required this.client});

  final ApiClient client;
  static const _uuid = Uuid();

  String newIdempotencyKey() => 'mob_${_uuid.v4()}';

  Future<OrderRecord> createOrder({
    required List<CartItem> items,
    required String customerName,
    required String customerPhone,
    required String customerEmail,
    required String shippingAddress,
    required String city,
    required String state,
    required String pincode,
    required String paymentMethod,
    required String idempotencyKey,
    String? couponCode,
    String? note,
    String? utrReference,
  }) async {
    final res = await client.post(
      ApiEndpoints.orders,
      body: {
        'action': 'create',
        'items': items.map((e) => e.toPayload()).toList(),
        'customer_name': customerName.trim(),
        'customer_phone': customerPhone.trim(),
        'customer_email': customerEmail.trim(),
        'shipping_address': shippingAddress.trim(),
        'city': city.trim(),
        'state': state.trim(),
        'pincode': pincode.trim(),
        'payment_method': paymentMethod,
        'idempotency_key': idempotencyKey,
        if (couponCode != null && couponCode.trim().isNotEmpty)
          'coupon_code': couponCode.trim().toUpperCase(),
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        if (utrReference != null && utrReference.trim().isNotEmpty)
          'utr_reference': utrReference.trim(),
      },
    );
    final map = res.mapAt('order').isNotEmpty
        ? res.mapAt('order')
        : (res.mapAt('data').isNotEmpty ? res.mapAt('data') : res.raw);
    return OrderRecord.fromJson(map);
  }

  Future<List<OrderRecord>> myOrders() async {
    final res = await client.get(
      ApiEndpoints.orders,
      query: {'action': 'my_orders'},
    );
    final list = res.listAt('orders').isNotEmpty
        ? res.listAt('orders')
        : res.listAt('data');
    return list.map(OrderRecord.fromJson).toList();
  }

  Future<OrderRecord> getOrderDetails(String orderNumber) async {
    final res = await client.get(
      ApiEndpoints.orders,
      query: {'action': 'details', 'order_number': orderNumber.trim()},
    );
    final map = res.mapAt('order').isNotEmpty ? res.mapAt('order') : res.raw;
    return OrderRecord.fromJson(map);
  }

  Future<OrderRecord> trackOrder({
    required String orderNumber,
    required String phone,
  }) async {
    final res = await client.get(
      ApiEndpoints.orders,
      query: {
        'order_number': orderNumber.trim().toUpperCase(),
        'phone': phone.trim(),
      },
    );
    final map = res.mapAt('order').isNotEmpty ? res.mapAt('order') : res.raw;
    return OrderRecord.fromJson(map);
  }

  Future<String> cancelOrder({
    required String orderNumber,
    String reason = 'Customer requested cancellation',
  }) async {
    final res = await client.post(
      ApiEndpoints.orders,
      query: {'action': 'cancel'},
      body: {
        'action': 'cancel',
        'order_number': orderNumber,
        'reason': reason,
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'Order cancelled.';
  }

  Future<Map<String, dynamic>> getPaymentConfig() async {
    final res = await client.get(ApiEndpoints.paymentConfig, throwOnError: false);
    return res.raw;
  }

  Future<Map<String, dynamic>> createPaymentSession({
    required String orderNumber,
    required String gateway,
  }) async {
    final res = await client.post(
      ApiEndpoints.paymentCreateOrder,
      body: {'order_number': orderNumber, 'gateway': gateway},
    );
    return res.raw;
  }

  Future<Map<String, dynamic>> verifyPayment({
    required String orderNumber,
    required String gateway,
    Map<String, dynamic> extra = const {},
  }) async {
    final res = await client.post(
      ApiEndpoints.paymentVerify,
      body: {'order_number': orderNumber, 'gateway': gateway, ...extra},
    );
    return res.raw;
  }

  Future<PincodeCheckResult> checkPincode(String pincode) async {
    final res = await client.get(
      ApiEndpoints.shipping,
      query: {'action': 'check_pincode', 'pincode': pincode.trim()},
      throwOnError: false,
    );
    return PincodeCheckResult.fromJson(pincode.trim(), res.raw);
  }
}
