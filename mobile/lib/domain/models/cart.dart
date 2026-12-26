class CartItem {
  const CartItem({
    required this.productId,
    required this.sku,
    required this.title,
    required this.unitPrice,
    required this.quantity,
    required this.imageUrl,
    this.variantId,
    this.color = '',
    this.size = '',
    this.lotType = 'single_piece',
    this.stockQty = 999,
  });

  final int productId;
  final int? variantId;
  final String sku;
  final String title;
  final double unitPrice;
  final int quantity;
  final String imageUrl;
  final String color;
  final String size;
  final String lotType;
  final int stockQty;

  double get lineTotal => unitPrice * quantity;

  CartItem copyWith({int? quantity, double? unitPrice}) {
    return CartItem(
      productId: productId,
      variantId: variantId,
      sku: sku,
      title: title,
      unitPrice: unitPrice ?? this.unitPrice,
      quantity: quantity ?? this.quantity,
      imageUrl: imageUrl,
      color: color,
      size: size,
      lotType: lotType,
      stockQty: stockQty,
    );
  }

  factory CartItem.fromJson(Map<String, dynamic> json) {
    return CartItem(
      productId: _toInt(json['product_id'] ?? json['id']),
      variantId: json['variant_id'] != null ? _toInt(json['variant_id']) : null,
      sku: (json['sku'] ?? '').toString(),
      title: (json['title'] ?? json['name'] ?? 'Product').toString(),
      unitPrice: _toDouble(json['unit_price'] ?? json['price'] ?? json['effective_price'] ?? 0),
      quantity: _toInt(json['quantity'] ?? json['qty'] ?? 1).clamp(1, 9999),
      imageUrl: (json['image_url'] ?? json['image'] ?? json['thumbnail'] ?? '').toString(),
      color: (json['color'] ?? '').toString(),
      size: (json['size'] ?? '').toString(),
      lotType: (json['lot_type'] ?? 'single_piece').toString(),
      stockQty: _toInt(json['stock_qty'] ?? json['available_stock'] ?? 999),
    );
  }

  Map<String, dynamic> toPayload() => {
        'product_id': productId,
        if (variantId != null) 'variant_id': variantId,
        'sku': sku,
        'qty': quantity,
        'quantity': quantity,
        if (color.isNotEmpty) 'color': color,
        if (size.isNotEmpty) 'size': size,
        'lot_type': lotType,
      };

  static int _toInt(dynamic v) =>
      v is int ? v : (v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0);
  static double _toDouble(dynamic v) =>
      v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;
}

class CartState {
  const CartState({
    this.items = const [],
    this.subtotal = 0,
    this.discount = 0,
    this.gstAmount = 0,
    this.shipping = 0,
    this.total = 0,
    this.couponCode,
    this.couponMessage,
    this.freeShippingThreshold = 1999,
    this.isSyncing = false,
    this.errorMessage,
  });

  final List<CartItem> items;
  final double subtotal;
  final double discount;
  final double gstAmount;
  final double shipping;
  final double total;
  final String? couponCode;
  final String? couponMessage;
  final double freeShippingThreshold;
  final bool isSyncing;
  final String? errorMessage;

  int get totalUnits => items.fold(0, (acc, i) => acc + i.quantity);

  double get amountToFreeShipping =>
      (freeShippingThreshold - (subtotal - discount)).clamp(0, freeShippingThreshold);

  CartState copyWith({
    List<CartItem>? items,
    double? subtotal,
    double? discount,
    double? gstAmount,
    double? shipping,
    double? total,
    String? couponCode,
    bool clearCoupon = false,
    String? couponMessage,
    bool? isSyncing,
    String? errorMessage,
  }) {
    return CartState(
      items: items ?? this.items,
      subtotal: subtotal ?? this.subtotal,
      discount: discount ?? this.discount,
      gstAmount: gstAmount ?? this.gstAmount,
      shipping: shipping ?? this.shipping,
      total: total ?? this.total,
      couponCode: clearCoupon ? null : (couponCode ?? this.couponCode),
      couponMessage: clearCoupon ? null : (couponMessage ?? this.couponMessage),
      freeShippingThreshold: freeShippingThreshold,
      isSyncing: isSyncing ?? this.isSyncing,
      errorMessage: errorMessage,
    );
  }
}
