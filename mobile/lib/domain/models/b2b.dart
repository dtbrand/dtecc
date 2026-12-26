class B2bDashboard {
  const B2bDashboard({
    required this.totalOrders,
    required this.totalSpend,
    required this.walletBalance,
    required this.pendingOrders,
    required this.creditLimit,
    required this.loyaltyCoins,
    this.tierLabel = '',
    this.kycStatus = 'pending',
    this.recentOrders = const [],
  });

  final int totalOrders;
  final double totalSpend;
  final double walletBalance;
  final int pendingOrders;
  final double creditLimit;
  final int loyaltyCoins;
  final String tierLabel;
  final String kycStatus;
  final List<Map<String, dynamic>> recentOrders;

  factory B2bDashboard.fromJson(Map<String, dynamic> json) {
    final s = json['stats'] is Map
        ? Map<String, dynamic>.from(
            (json['stats'] as Map).map((k, v) => MapEntry(k.toString(), v)))
        : json;
    double d(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;
    int i(dynamic v) => v is int ? v : (v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0);
    return B2bDashboard(
      totalOrders: i(s['total_orders'] ?? s['orders_count']),
      totalSpend: d(s['total_spend'] ?? s['total_revenue'] ?? s['lifetime_spend']),
      walletBalance: d(s['wallet_balance'] ?? s['balance']),
      pendingOrders: i(s['pending_orders']),
      creditLimit: d(s['credit_limit']),
      loyaltyCoins: i(s['total_coins'] ?? s['loyalty_coins']),
      tierLabel: (s['tier'] ?? json['tier'] ?? '').toString(),
      kycStatus: (s['kyc_status'] ?? json['kyc_status'] ?? 'active').toString(),
      recentOrders: json['recent_orders'] is List
          ? (json['recent_orders'] as List)
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(
                  m.map((k, v) => MapEntry(k.toString(), v))))
              .toList()
          : const [],
    );
  }
}

class ResellerCustomer {
  const ResellerCustomer({
    required this.id,
    required this.name,
    required this.phone,
    this.city = '',
    this.notes = '',
    this.totalOrders = 0,
  });

  final int id;
  final String name;
  final String phone;
  final String city;
  final String notes;
  final int totalOrders;

  factory ResellerCustomer.fromJson(Map<String, dynamic> json) {
    return ResellerCustomer(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      name: (json['name'] ?? json['customer_name'] ?? '').toString(),
      phone: (json['phone'] ?? json['customer_phone'] ?? '').toString(),
      city: (json['city'] ?? '').toString(),
      notes: (json['notes'] ?? '').toString(),
      totalOrders: int.tryParse((json['total_orders'] ?? '0').toString()) ?? 0,
    );
  }
}

class RfqQuote {
  const RfqQuote({
    required this.id,
    required this.productSku,
    required this.quantity,
    required this.targetPrice,
    required this.status,
    required this.createdAt,
    this.notes = '',
  });

  final int id;
  final String productSku;
  final int quantity;
  final double targetPrice;
  final String status;
  final String createdAt;
  final String notes;

  factory RfqQuote.fromJson(Map<String, dynamic> json) {
    return RfqQuote(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      productSku: (json['sku'] ?? json['product_sku'] ?? '').toString(),
      quantity: int.tryParse((json['quantity'] ?? json['qty'] ?? '0').toString()) ?? 0,
      targetPrice: double.tryParse((json['target_price'] ?? json['requested_price'] ?? '0').toString()) ?? 0,
      status: (json['status'] ?? 'pending').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
      notes: (json['notes'] ?? '').toString(),
    );
  }
}

class ReviewItem {
  const ReviewItem({
    required this.id,
    required this.customerName,
    required this.rating,
    required this.comment,
    required this.createdAt,
    this.title = '',
    this.verifiedBuyer = false,
  });

  final int id;
  final String customerName;
  final int rating;
  final String title;
  final String comment;
  final String createdAt;
  final bool verifiedBuyer;

  factory ReviewItem.fromJson(Map<String, dynamic> json) {
    return ReviewItem(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      customerName: (json['customer_name'] ?? json['author'] ?? 'Verified Shopper').toString(),
      rating: (int.tryParse((json['rating'] ?? '5').toString()) ?? 5).clamp(1, 5),
      title: (json['review_title'] ?? json['title'] ?? '').toString(),
      comment: (json['review_text'] ?? json['comment'] ?? '').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
      verifiedBuyer: json['verified_buyer'] == 1 || json['verified_buyer'] == true,
    );
  }
}

class PincodeCheckResult {
  const PincodeCheckResult({
    required this.pincode,
    required this.serviceable,
    required this.message,
    this.eta = '',
    this.codAvailable = false,
    this.shippingFee,
  });

  final String pincode;
  final bool serviceable;
  final String message;
  final String eta;
  final bool codAvailable;
  final double? shippingFee;

  factory PincodeCheckResult.fromJson(String pincode, Map<String, dynamic> json) {
    return PincodeCheckResult(
      pincode: pincode,
      serviceable: json['serviceable'] == true ||
          json['is_serviceable'] == true ||
          json['available'] == true ||
          json['success'] == true,
      message: (json['message'] ?? 'Delivery availability checked.').toString(),
      eta: (json['eta'] ?? json['estimated_days'] ?? json['sla'] ?? '').toString(),
      codAvailable: json['cod_available'] == true || json['cod'] == true || json['cod_available'] == 1,
      shippingFee: json['shipping_fee'] != null
          ? double.tryParse(json['shipping_fee'].toString())
          : (json['rate'] != null ? double.tryParse(json['rate'].toString()) : null),
    );
  }
}

class NotificationItem {
  const NotificationItem({
    required this.id,
    required this.title,
    required this.body,
    required this.category,
    required this.createdAt,
    this.isRead = false,
    this.deepLink,
  });

  final int id;
  final String title;
  final String body;
  final String category;
  final String createdAt;
  final bool isRead;
  final String? deepLink;

  factory NotificationItem.fromJson(Map<String, dynamic> json) {
    return NotificationItem(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      title: (json['title'] ?? json['subject'] ?? 'Update').toString(),
      body: (json['body'] ?? json['message'] ?? '').toString(),
      category: (json['category'] ?? json['channel'] ?? 'general').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
      isRead: json['is_read'] == 1 || json['is_read'] == true,
      deepLink: json['deep_link']?.toString(),
    );
  }
}

class AiMessage {
  const AiMessage({
    required this.role,
    required this.content,
    required this.timestamp,
  });

  final String role; // 'user' | 'assistant'
  final String content;
  final DateTime timestamp;
}

class MobileAppConfig {
  const MobileAppConfig({
    this.minVersion = '1.0.0',
    this.recommendedVersion = '1.0.0',
    this.maintenanceMode = false,
    this.maintenanceMessage = '',
    this.primaryGoldHex = '#8A681F',
    this.accentGoldHex = '#D4AF37',
    this.featureFlags = const {},
  });

  final String minVersion;
  final String recommendedVersion;
  final bool maintenanceMode;
  final String maintenanceMessage;
  final String primaryGoldHex;
  final String accentGoldHex;
  final Map<String, bool> featureFlags;

  factory MobileAppConfig.fromJson(Map<String, dynamic> json) {
    final flags = <String, bool>{};
    if (json['feature_flags'] is Map) {
      (json['feature_flags'] as Map).forEach((k, v) {
        flags[k.toString()] = v == true || v == 1 || v == 'true';
      });
    }
    return MobileAppConfig(
      minVersion: (json['min_version'] ?? '1.0.0').toString(),
      recommendedVersion: (json['recommended_version'] ?? '1.0.0').toString(),
      maintenanceMode: json['maintenance_mode'] == true || json['maintenance_mode'] == 1,
      maintenanceMessage: (json['maintenance_message'] ?? '').toString(),
      primaryGoldHex: (json['primary_color'] ?? '#8A681F').toString(),
      accentGoldHex: (json['accent_color'] ?? '#D4AF37').toString(),
      featureFlags: flags,
    );
  }
}
