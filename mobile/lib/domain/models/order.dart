class OrderItem {
  const OrderItem({
    required this.sku,
    required this.title,
    required this.quantity,
    required this.unitPrice,
    required this.totalPrice,
    this.color = '',
    this.size = '',
    this.imageUrl = '',
    this.lotType = 'single_piece',
  });

  final String sku;
  final String title;
  final int quantity;
  final double unitPrice;
  final double totalPrice;
  final String color;
  final String size;
  final String imageUrl;
  final String lotType;

  factory OrderItem.fromJson(Map<String, dynamic> json) {
    final qty = int.tryParse((json['quantity'] ?? json['qty'] ?? '1').toString()) ?? 1;
    final unit = double.tryParse((json['unit_price'] ?? json['price'] ?? '0').toString()) ?? 0;
    final total = double.tryParse((json['total_price'] ?? json['line_total'] ?? '${unit * qty}').toString()) ?? unit * qty;
    return OrderItem(
      sku: (json['sku'] ?? '').toString(),
      title: (json['title'] ?? json['product_name'] ?? 'Product').toString(),
      quantity: qty,
      unitPrice: unit,
      totalPrice: total,
      color: (json['color'] ?? '').toString(),
      size: (json['size'] ?? '').toString(),
      imageUrl: (json['image_url'] ?? json['image'] ?? '').toString(),
      lotType: (json['lot_type'] ?? 'single_piece').toString(),
    );
  }
}

class OrderRecord {
  const OrderRecord({
    required this.id,
    required this.orderNumber,
    required this.status,
    required this.paymentStatus,
    required this.paymentMethod,
    required this.totalAmount,
    required this.subtotal,
    required this.discountAmount,
    required this.gstAmount,
    required this.shippingAmount,
    required this.createdAt,
    this.customerName = '',
    this.customerPhone = '',
    this.shippingAddress = '',
    this.awbNumber,
    this.carrier,
    this.trackingUrl,
    this.whatsappUrl,
    this.items = const [],
    this.timeline = const [],
  });

  final int id;
  final String orderNumber;
  final String status;
  final String paymentStatus;
  final String paymentMethod;
  final double totalAmount;
  final double subtotal;
  final double discountAmount;
  final double gstAmount;
  final double shippingAmount;
  final String createdAt;
  final String customerName;
  final String customerPhone;
  final String shippingAddress;
  final String? awbNumber;
  final String? carrier;
  final String? trackingUrl;
  final String? whatsappUrl;
  final List<OrderItem> items;
  final List<Map<String, dynamic>> timeline;

  bool get canCancel {
    final s = status.toLowerCase();
    return s == 'pending' || s == 'confirmed' || s == 'processing' || s == 'placed';
  }

  factory OrderRecord.fromJson(Map<String, dynamic> json) {
    final itemsRaw = json['items'];
    final itemList = itemsRaw is List
        ? itemsRaw
            .whereType<Map>()
            .map((e) => OrderItem.fromJson(Map<String, dynamic>.from(
                e.map((k, v) => MapEntry(k.toString(), v)))))
            .toList()
        : const <OrderItem>[];
    final timelineRaw = json['timeline'] ?? json['status_history'] ?? json['history'];
    final timelineList = timelineRaw is List
        ? timelineRaw
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(
                e.map((k, v) => MapEntry(k.toString(), v))))
            .toList()
        : const <Map<String, dynamic>>[];

    double d(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;

    return OrderRecord(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      orderNumber: (json['order_number'] ?? '').toString(),
      status: (json['status'] ?? json['order_status'] ?? 'pending').toString(),
      paymentStatus: (json['payment_status'] ?? 'pending').toString(),
      paymentMethod: (json['payment_method'] ?? 'cod').toString(),
      totalAmount: d(json['total_amount'] ?? json['grand_total'] ?? json['total']),
      subtotal: d(json['subtotal'] ?? json['total_amount'] ?? 0),
      discountAmount: d(json['discount_amount'] ?? json['discount'] ?? 0),
      gstAmount: d(json['gst_amount'] ?? json['tax_amount'] ?? 0),
      shippingAmount: d(json['shipping_amount'] ?? json['shipping_fee'] ?? json['shipping'] ?? 0),
      createdAt: (json['created_at'] ?? '').toString(),
      customerName: (json['customer_name'] ?? '').toString(),
      customerPhone: (json['customer_phone'] ?? '').toString(),
      shippingAddress: [
        json['shipping_address'],
        json['city'],
        json['state'],
        json['pincode'],
      ].where((e) => e != null && e.toString().trim().isNotEmpty).join(', '),
      awbNumber: json['awb_number']?.toString(),
      carrier: json['carrier']?.toString(),
      trackingUrl: json['tracking_url']?.toString(),
      whatsappUrl: json['whatsapp_url']?.toString(),
      items: itemList,
      timeline: timelineList,
    );
  }
}
