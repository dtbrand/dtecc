import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/order.dart';

class OrderDetailScreen extends ConsumerStatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderNumber,
    this.initialOrder,
  });

  final String orderNumber;
  final OrderRecord? initialOrder;

  @override
  ConsumerState<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends ConsumerState<OrderDetailScreen> {
  OrderRecord? _order;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _order = widget.initialOrder;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = _order == null;
      _error = null;
    });
    try {
      final fetched = await ref
          .read(orderRepositoryProvider)
          .getOrderDetails(widget.orderNumber);
      if (!mounted) return;
      setState(() {
        _order = fetched;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        if (_order == null) {
          _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        }
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final config = ref.watch(appConfigProvider);

    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.orderNumber)),
        body: const Center(child: CircularProgressIndicator(color: DtColors.goldPrimary)),
      );
    }
    if (_error != null || _order == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.orderNumber)),
        body: DtErrorState(message: _error ?? 'Order not found.', onRetry: _load),
      );
    }

    final o = _order!;
    return Scaffold(
      appBar: AppBar(title: Text(o.orderNumber)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(o.orderNumber,
                              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                        ),
                        DtStatusPill.gold(o.status.toUpperCase()),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text('Placed: ${DtFormatters.dateTime(o.createdAt)}',
                        style: const TextStyle(fontSize: 12.5, color: DtColors.mutedText)),
                    Text('Payment: ${o.paymentMethod.toUpperCase()} (${o.paymentStatus})',
                        style: const TextStyle(fontSize: 12.5, color: DtColors.slateText)),
                    if (o.awbNumber != null && o.awbNumber!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      DtStatusPill.info('AWB: ${o.awbNumber} (${o.carrier ?? 'Courier'})'),
                    ],
                  ],
                ),
              ),
            ),
            if (o.shippingAddress.isNotEmpty) ...[
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Delivery Address',
                          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                      const SizedBox(height: 6),
                      if (o.customerName.isNotEmpty)
                        Text(o.customerName, style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text(o.shippingAddress, style: const TextStyle(color: DtColors.slateText)),
                      if (o.customerPhone.isNotEmpty)
                        Text('Phone: ${o.customerPhone}',
                            style: const TextStyle(fontSize: 12.5, color: DtColors.mutedText)),
                    ],
                  ),
                ),
              ),
            ],
            const SizedBox(height: 12),
            const Text('Items', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            for (final item in o.items)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: SizedBox(
                          width: 60,
                          height: 74,
                          child: item.imageUrl.isNotEmpty
                              ? CachedNetworkImage(
                                  imageUrl: config.resolveMediaUrl(item.imageUrl),
                                  fit: BoxFit.cover,
                                  errorWidget: (_, _, _) => Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                                )
                              : Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(item.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text(
                              [
                                item.sku,
                                if (item.color.isNotEmpty) item.color,
                                if (item.size.isNotEmpty) item.size,
                                'Qty: ${item.quantity}',
                              ].join(' • '),
                              style: const TextStyle(fontSize: 11.5, color: DtColors.mutedText),
                            ),
                            const SizedBox(height: 4),
                            Text(DtFormatters.inr(item.totalPrice),
                                style: const TextStyle(fontWeight: FontWeight.w800, color: DtColors.goldPrimary)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  children: [
                    _row('Subtotal', DtFormatters.inr(o.subtotal)),
                    if (o.discountAmount > 0)
                      _row('Discount', '- ${DtFormatters.inr(o.discountAmount)}', color: DtColors.success),
                    if (o.gstAmount > 0) _row('GST', DtFormatters.inr(o.gstAmount)),
                    _row('Shipping', o.shippingAmount <= 0 ? 'FREE' : DtFormatters.inr(o.shippingAmount)),
                    const Divider(height: 18),
                    _row('Total', DtFormatters.inr(o.totalAmount), bold: true),
                  ],
                ),
              ),
            ),
            if (o.timeline.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Text('Order Timeline', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              for (final ev in o.timeline)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.circle, size: 10, color: DtColors.goldPrimary),
                  title: Text((ev['status'] ?? ev['title'] ?? 'Update').toString(),
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(
                    '${ev['note'] ?? ev['message'] ?? ''} ${DtFormatters.dateTime(ev['created_at']?.toString())}'.trim(),
                  ),
                ),
            ],
            const SizedBox(height: 16),
            DtGoldButton(
              label: 'Track Shipment',
              icon: Icons.local_shipping_outlined,
              onPressed: () => context.push('/track?order=${Uri.encodeComponent(o.orderNumber)}'),
            ),
            const SizedBox(height: 10),
            DtEmeraldButton(
              label: 'Order Support on WhatsApp',
              onPressed: () => NativeServices.openWhatsApp(
                phone: config.whatsappNumber,
                message: "Hi DT Brand's! I have a question about my order ${o.orderNumber}.",
              ),
            ),
            if (o.canCancel) ...[
              const SizedBox(height: 10),
              Center(
                child: TextButton(
                  onPressed: () async {
                    final messenger = ScaffoldMessenger.of(context);
                    try {
                      final msg = await ref
                          .read(orderRepositoryProvider)
                          .cancelOrder(orderNumber: o.orderNumber);
                      messenger.showSnackBar(SnackBar(content: Text(msg)));
                      _load();
                    } catch (e) {
                      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
                    }
                  },
                  child: const Text('Cancel Order', style: TextStyle(color: DtColors.danger, fontWeight: FontWeight.w700)),
                ),
              ),
            ],
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _row(String label, String val, {bool bold = false, Color? color}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w500)),
          Text(val,
              style: TextStyle(
                fontWeight: bold ? FontWeight.w900 : FontWeight.w700,
                fontSize: bold ? 16 : 13.5,
                color: color ?? DtColors.obsidian,
              )),
        ],
      ),
    );
  }
}
