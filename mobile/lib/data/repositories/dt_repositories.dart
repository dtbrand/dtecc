import 'package:dio/dio.dart';

import '../../core/models/dt_models.dart';
import '../../core/network/dt_api_client.dart';
import '../cache/dt_public_cache.dart';

/// All real API repositories mapped directly to DT Brand PHP & Cloudflare Worker contracts.
/// ZERO mock catalogs, ZERO fake payments, ZERO fake CRM delivery states.
class DtCatalogRepository {
  DtCatalogRepository(this._client);
  final DtApiClient _client;

  Future<List<DtProduct>> fetchProducts({
    String? category,
    String? sort,
    bool saleOnly = false,
    DtUserRole role = DtUserRole.guest,
    CancelToken? cancelToken,
  }) async {
    final query = <String, dynamic>{};
    if (category != null && category.isNotEmpty && category.toLowerCase() != 'all') {
      query['category'] = category;
    }
    if (sort != null && sort.isNotEmpty) query['sort'] = sort;
    if (saleOnly) query['sale'] = '1';

    final res = await _client.getJson('/api/products.php', query: query, cancelToken: cancelToken);
    final raw = res['products'] ?? (res['data'] is Map ? (res['data'] as Map)['products'] : null);
    final items = raw is List
        ? raw.whereType<Map<String, dynamic>>().map(DtProduct.fromJson).toList()
        : const <DtProduct>[];

    // Defense-in-depth client gate (server remains authoritative)
    final visible = role.canAccessFullSet ? items : items.where((p) => !p.isFullSet).toList();

    if (role == DtUserRole.guest && query.isEmpty && visible.isNotEmpty) {
      final recent = await DtPublicCache.getRecentlyViewedIds();
      await DtPublicCache.savePublicProducts(visible, recentlyViewedIds: recent);
    }
    return visible;
  }

  Future<DtProduct?> fetchProductById(int id, {DtUserRole role = DtUserRole.guest}) async {
    final res = await _client.getJson('/api/products.php', query: {'id': id});
    if (res['success'] != true) return null;
    final raw = res['product'] ?? (res['data'] is Map ? (res['data'] as Map)['product'] : null);
    if (raw is! Map<String, dynamic>) return null;
    final product = DtProduct.fromJson(raw);
    if (product.isFullSet && !role.canAccessFullSet) return null;
    await DtPublicCache.recordViewedProduct(product.id);
    return product;
  }

  Future<DtContentPayload> fetchContent() async {
    final res = await _client.getJson('/api/content.php');
    if (res['success'] == true) {
      await DtPublicCache.savePublicContent(res);
    }
    return DtContentPayload.fromJson(res);
  }

  Future<DtSearchResult> search({
    required String query,
    String category = 'All',
    DtUserRole role = DtUserRole.guest,
    CancelToken? cancelToken,
  }) async {
    final params = <String, dynamic>{'q': query.trim()};
    if (category.isNotEmpty && category.toLowerCase() != 'all') {
      params['cat'] = category;
    }
    final res = await _client.getJson('/api/search.php', query: params, cancelToken: cancelToken);
    final parsed = DtSearchResult.fromJson(res);
    final filtered = role.canAccessFullSet
        ? parsed.products
        : parsed.products.where((p) => !p.isFullSet).toList();
    return DtSearchResult(
      query: parsed.query,
      total: filtered.length,
      products: filtered,
      suggestions: parsed.suggestions,
      trending: parsed.trending,
    );
  }

  Future<List<Map<String, dynamic>>> fetchApprovedReviews({int limit = 20}) async {
    final res = await _client.getJson(
      '/api/reviews.php',
      query: {'status': 'approved', 'limit': limit},
    );
    final raw = res['reviews'];
    return raw is List
        ? raw.whereType<Map<String, dynamic>>().toList()
        : const [];
  }
}

class DtAuthRepository {
  DtAuthRepository(this._client);
  final DtApiClient _client;

  Future<DtUserSession> fetchSession() async {
    final res = await _client.getJson('/api/auth.php', query: {'action': 'session'});
    final session = DtUserSession.fromJson(res);
    _client.setCsrfToken(session.csrfToken);
    return session;
  }

  Future<Map<String, dynamic>> login({
    required String identifier,
    required String password,
  }) async {
    final res = await _client.postJson(
      '/api/auth.php',
      query: {'action': 'login'},
      body: {'phone': identifier, 'email': identifier, 'password': password},
    );
    if (res['csrf_token'] is String) {
      _client.setCsrfToken(res['csrf_token'] as String);
    }
    return res;
  }

  Future<Map<String, dynamic>> register({
    required String name,
    required String phone,
    required String email,
    required String password,
    required String accountType, // retail | reseller | retailer | wholesale
    String gstin = '',
    String city = '',
    String state = '',
  }) {
    return _client.postJson(
      '/api/auth.php',
      query: {'action': 'register'},
      body: {
        'name': name,
        'phone': phone,
        'email': email,
        'password': password,
        'type': accountType,
        if (gstin.isNotEmpty) 'gstin': gstin,
        if (city.isNotEmpty) 'city': city,
        if (state.isNotEmpty) 'state': state,
      },
    );
  }

  Future<Map<String, dynamic>> adminLogin({
    required String email,
    required String password,
  }) async {
    final res = await _client.postJson(
      '/api/auth.php',
      query: {'action': 'admin_login'},
      body: {'email': email, 'password': password},
    );
    if (res['csrf_token'] is String) {
      _client.setCsrfToken(res['csrf_token'] as String);
    }
    return res;
  }

  Future<Map<String, dynamic>> forgotPassword(String identifier) {
    return _client.postJson(
      '/api/auth.php',
      query: {'action': 'forgot_password'},
      body: {'email': identifier.trim(), 'phone': identifier.trim()},
    );
  }

  Future<void> logout() async {
    try {
      await _client.postJson('/api/auth.php', query: {'action': 'logout'});
    } finally {
      await _client.clearCookies();
      await DtPublicCache.purgePrivateAndSessionState();
    }
  }
}

class DtCommerceRepository {
  DtCommerceRepository(this._client);
  final DtApiClient _client;

  Future<List<DtCartItem>> fetchCart() async {
    final res = await _client.getJson('/api/cart.php');
    final raw = res['items'] ?? res['cart'] ?? const <dynamic>[];
    return raw is List
        ? raw.whereType<Map<String, dynamic>>().map(DtCartItem.fromJson).toList()
        : const [];
  }

  /// Optimistic concurrency matches Worker /api/cart.php expected_qty (409 conflict).
  Future<Map<String, dynamic>> addToCart({
    required int productId,
    required int qty,
    String color = '',
    String size = '',
    required String operationId,
  }) {
    return _client.postJson(
      '/api/cart.php',
      body: {
        'action': 'add',
        'product_id': productId,
        'qty': qty,
        'color': color,
        'size': size,
        'op_id': operationId,
      },
    );
  }

  /// Updates cart item quantity using expected_qty for Worker 409 conflict protection.
  Future<Map<String, dynamic>> updateCartItemQty({
    required int productId,
    required int expectedQty,
    required int nextQty,
    String color = '',
    String size = '',
  }) {
    return _client.postJson(
      '/api/cart.php',
      body: {
        'action': 'update',
        'product_id': productId,
        'expected_qty': expectedQty,
        'qty': nextQty,
        'color': color,
        'size': size,
      },
    );
  }

  Future<Map<String, dynamic>> removeCartItem({
    required int productId,
    String color = '',
    String size = '',
  }) {
    return _client.postJson(
      '/api/cart.php',
      body: {
        'action': 'remove',
        'product_id': productId,
        'color': color,
        'size': size,
      },
    );
  }

  Future<List<Map<String, dynamic>>> fetchProductReviews(int productId) async {
    final res = await _client.getJson(
      '/api/reviews.php',
      query: {'product_id': productId, 'status': 'approved', 'limit': 20},
    );
    final raw = res['reviews'];
    return raw is List
        ? raw.whereType<Map<String, dynamic>>().toList()
        : const [];
  }

  Future<List<Map<String, dynamic>>> fetchMyOrders() async {
    final res = await _client.getJson('/api/orders.php', query: {'action': 'my_orders'});
    final raw = res['orders'];
    return raw is List
        ? raw.whereType<Map<String, dynamic>>().toList()
        : const [];
  }

  Future<List<Map<String, dynamic>>> fetchCustomerAddresses() async {
    final res = await _client.getJson('/api/customer_addresses.php');
    final raw = res['addresses'];
    return raw is List
        ? raw.whereType<Map<String, dynamic>>().toList()
        : const [];
  }

  /// Explicit add/remove intent — never toggles blindly (V2-07 invariant).
  Future<Map<String, dynamic>> setWishlistItem({
    required int productId,
    required bool add,
  }) {
    return _client.postJson(
      '/api/wishlist.php',
      body: {'action': add ? 'add' : 'remove', 'product_id': productId},
    );
  }

  Future<Map<String, dynamic>> checkPincode(String pincode) {
    return _client.getJson(
      '/api/shipping.php',
      query: {'action': 'check_pincode', 'pincode': pincode.trim()},
    );
  }

  Future<Map<String, dynamic>> validateCoupon({
    required String code,
    required double subtotal,
    required String channel,
  }) {
    return _client.postJson(
      '/api/coupons.php',
      body: {
        'action': 'validate',
        'code': code.trim().toUpperCase(),
        'subtotal': subtotal,
        'channel': channel,
      },
    );
  }

  Future<Map<String, dynamic>> createOrder({
    required Map<String, dynamic> address,
    required String paymentMethod, // direct_upi | cod | razorpay | cashfree
    required String idempotencyKey,
    String couponCode = '',
  }) {
    return _client.postJson(
      '/api/orders.php',
      body: {
        'action': 'create',
        'address': address,
        'payment_method': paymentMethod,
        'idempotency_key': idempotencyKey,
        if (couponCode.isNotEmpty) 'coupon_code': couponCode,
      },
    );
  }

  /// Direct UPI status check — server-verified bank settlement only.
  Future<DtDirectUpiStatus> fetchDirectUpiStatus(String orderNumber) async {
    final res = await _client.getJson(
      '/api/payments/upi_status.php',
      query: {'order_number': orderNumber},
    );
    return DtDirectUpiStatus.fromJson(res);
  }

  /// Submitting UTR ALWAYS keeps the order pending manual/bank review.
  Future<DtDirectUpiStatus> submitDirectUpiUtr({
    required String orderNumber,
    required String utr,
  }) async {
    final res = await _client.postJson(
      '/api/payments/upi_verify.php',
      body: {'order_number': orderNumber, 'utr': utr.trim()},
    );
    return DtDirectUpiStatus.fromJson(res);
  }

  Future<Map<String, dynamic>> trackOrder(String orderNumber, {String phone = ''}) {
    return _client.getJson(
      '/api/orders.php',
      query: {
        'action': 'track',
        'order_number': orderNumber.trim(),
        if (phone.trim().isNotEmpty) 'phone': phone.trim(),
      },
    );
  }
}

class DtPortalRepository {
  DtPortalRepository(this._client);
  final DtApiClient _client;

  Future<Map<String, dynamic>> fetchB2bDashboard(String rolePath) {
    // rolePath: 'reseller' | 'retailer' | 'wholesale'
    return _client.getJson('/api/$rolePath.php', query: {'action': 'get_dashboard'});
  }

  Future<Map<String, dynamic>> fetchB2bOrders(String rolePath) {
    return _client.getJson('/api/$rolePath.php', query: {'action': 'get_orders'});
  }

  Future<Map<String, dynamic>> fetchB2bWallet(String rolePath) {
    return _client.getJson('/api/$rolePath.php', query: {'action': 'get_wallet'});
  }

  Future<Map<String, dynamic>> fetchB2bAddresses(String rolePath) {
    return _client.getJson('/api/$rolePath.php', query: {'action': 'get_addresses'});
  }

  Future<Map<String, dynamic>> fetchB2bTickets(String rolePath) {
    return _client.getJson('/api/$rolePath.php', query: {'action': 'get_tickets'});
  }

  // Reseller-only CRM actions (real api/reseller.php contracts)
  Future<Map<String, dynamic>> fetchResellerCrmCustomers() {
    return _client.getJson('/api/reseller.php', query: {'action': 'get_crm_customers'});
  }

  Future<Map<String, dynamic>> saveResellerCrmCustomer({
    required String name,
    required String whatsapp,
    String city = '',
  }) {
    return _client.postJson(
      '/api/reseller.php',
      body: {
        'action': 'save_crm_customer',
        'name': name.trim(),
        'whatsapp': whatsapp.trim(),
        if (city.trim().isNotEmpty) 'city': city.trim(),
      },
    );
  }

  // Wholesale-only RFQ actions (real api/wholesale.php contracts)
  Future<Map<String, dynamic>> fetchWholesaleRfqs() {
    return _client.getJson('/api/wholesale.php', query: {'action': 'get_rfqs'});
  }

  Future<Map<String, dynamic>> submitWholesaleRfq({
    required String productRef,
    required int qty,
    String notes = '',
  }) {
    return _client.postJson(
      '/api/wholesale.php',
      body: {
        'action': 'submit_rfq',
        'product': productRef.trim(),
        'qty': qty,
        'notes': notes.trim(),
      },
    );
  }

  /// Staff-only WhatsApp CRM endpoints (enforced server-side).
  Future<Map<String, dynamic>> fetchCrmCatalogStatus() {
    return _client.getJson('/api/whatsapp.php', query: {'action': 'catalog_status'});
  }

  Future<Map<String, dynamic>> fetchCrmAudience({String type = 'all'}) {
    return _client.getJson('/api/whatsapp/audience.php', query: {'type': type});
  }
}
