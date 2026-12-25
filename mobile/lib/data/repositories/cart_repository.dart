import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/cart.dart';
import '../../domain/models/product.dart';

class CartRepository {
  CartRepository({required this.client});

  final ApiClient client;

  Future<CartState> viewCart({String? couponCode}) async {
    final res = await client.get(
      ApiEndpoints.cart,
      query: {
        'action': 'view',
        if (couponCode != null && couponCode.isNotEmpty) 'coupon_code': couponCode,
      },
      throwOnError: false,
    );
    if (!res.success) return const CartState();
    return _parseCart(res.raw);
  }

  Future<CartState> recalculate(List<CartItem> items, {String? couponCode}) async {
    final res = await client.post(
      ApiEndpoints.cart,
      query: {'action': 'recalculate'},
      body: {
        'action': 'recalculate',
        'items': items.map((e) => e.toPayload()).toList(),
        if (couponCode != null && couponCode.trim().isNotEmpty)
          'coupon_code': couponCode.trim().toUpperCase(),
      },
    );
    return _parseCart(res.raw, fallbackItems: items);
  }

  Future<CartState> addItem({
    required int productId,
    required int quantity,
    int? variantId,
    String color = '',
    String size = '',
    String lotType = 'single_piece',
  }) async {
    final res = await client.post(
      ApiEndpoints.cart,
      query: {'action': 'add'},
      body: {
        'action': 'add',
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
        'qty': quantity,
        'quantity': quantity,
        if (color.isNotEmpty) 'color': color,
        if (size.isNotEmpty) 'size': size,
        'lot_type': lotType,
      },
    );
    return _parseCart(res.raw);
  }

  Future<CartState> updateItem({
    required int productId,
    required int quantity,
    int? variantId,
    String color = '',
    String size = '',
  }) async {
    final res = await client.post(
      ApiEndpoints.cart,
      query: {'action': 'update'},
      body: {
        'action': 'update',
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
        'qty': quantity,
        'quantity': quantity,
        if (color.isNotEmpty) 'color': color,
        if (size.isNotEmpty) 'size': size,
      },
    );
    return _parseCart(res.raw);
  }

  Future<CartState> removeItem({required int productId, int? variantId}) async {
    final res = await client.post(
      ApiEndpoints.cart,
      query: {'action': 'remove'},
      body: {
        'action': 'remove',
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
      },
    );
    return _parseCart(res.raw);
  }

  Future<void> clearCart() async {
    await client.post(
      ApiEndpoints.cart,
      query: {'action': 'clear'},
      body: {'action': 'clear'},
      throwOnError: false,
    );
  }

  Future<Map<String, dynamic>> validateCoupon({
    required String code,
    required double subtotal,
  }) async {
    final res = await client.post(
      ApiEndpoints.coupons,
      query: {'action': 'validate'},
      body: {
        'action': 'validate',
        'code': code.trim().toUpperCase(),
        'coupon_code': code.trim().toUpperCase(),
        'subtotal': subtotal,
        'order_amount': subtotal,
      },
    );
    return res.raw;
  }

  Future<List<Product>> getWishlist() async {
    final res = await client.get(
      ApiEndpoints.wishlist,
      query: {'action': 'view'},
      throwOnError: false,
    );
    if (!res.success) return const [];
    final list = res.listAt('items').isNotEmpty
        ? res.listAt('items')
        : res.listAt('wishlist');
    return list.map(Product.fromJson).toList();
  }

  Future<bool> toggleWishlist(int productId, {int? variantId}) async {
    final res = await client.post(
      ApiEndpoints.wishlist,
      query: {'action': 'toggle'},
      body: {
        'action': 'toggle',
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
      },
    );
    return res.raw['in_wishlist'] == true || res.raw['added'] == true;
  }

  Future<void> clearWishlist() async {
    await client.post(
      ApiEndpoints.wishlist,
      query: {'action': 'clear'},
      body: {'action': 'clear'},
      throwOnError: false,
    );
  }

  CartState _parseCart(
    Map<String, dynamic> raw, {
    List<CartItem>? fallbackItems,
  }) {
    final itemsRaw = raw['items'] ?? raw['cart'];
    final items = itemsRaw is List
        ? itemsRaw
            .whereType<Map>()
            .map((e) => CartItem.fromJson(Map<String, dynamic>.from(
                e.map((k, v) => MapEntry(k.toString(), v)))))
            .toList()
        : (fallbackItems ?? const <CartItem>[]);

    final pricing = raw['pricing'] is Map
        ? Map<String, dynamic>.from(
            (raw['pricing'] as Map).map((k, v) => MapEntry(k.toString(), v)))
        : raw;

    double d(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;

    final subtotal = d(pricing['subtotal'] ?? items.fold<double>(0, (s, i) => s + i.lineTotal));
    final discount = d(pricing['discount'] ?? pricing['discount_amount']);
    final gst = d(pricing['gst_amount'] ?? pricing['gst'] ?? pricing['tax']);
    final shipping = d(pricing['shipping'] ?? pricing['shipping_fee'] ?? pricing['shipping_amount']);
    final total = d(pricing['total'] ?? pricing['grand_total'] ?? (subtotal - discount + gst + shipping));

    return CartState(
      items: items,
      subtotal: subtotal,
      discount: discount,
      gstAmount: gst,
      shipping: shipping,
      total: total,
      couponCode: pricing['coupon_code']?.toString(),
      couponMessage: raw['coupon_message']?.toString() ?? raw['message']?.toString(),
    );
  }
}
