import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/order.dart';

class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key});

  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> {
  bool _loading = true;
  String? _error;
  List<OrderRecord> _orders = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final user = ref.read(authProvider).value;
    if (user == null) {
      setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(orderRepositoryProvider).myOrders();
      if (!mounted) return;
      setState(() {
        _orders = list;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).value;
    if (user == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('My Orders')),
        body: DtEmptyState(
          icon: Icons.lock_outline_rounded,
          title: 'Sign in to view orders',
          subtitle: 'Track past orders, invoices, and returns or use Track Order with your order number.',
          actionLabel: 'Sign In',
          onAction: () => context.push('/auth?tab=login'),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('My Orders')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: DtColors.goldPrimary))
            : _error != null
                ? DtErrorState(message: _error!, onRetry: _load)
                : _orders.isEmpty
                    ? DtEmptyState(
                        icon: Icons.receipt_long_outlined,
                        title: 'No orders yet',
                        subtitle: 'Your orders will appear here once you complete checkout.',
                        actionLabel: 'Start Shopping',
                        onAction: () => context.go('/shop'),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.all(12),
                        itemCount: _orders.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (ctx, idx) {
                          final o = _orders[idx];
                          return Card(
                            child: InkWell(
                              borderRadius: BorderRadius.circular(DtRadius.md),
                              onTap: () => context.push(
                                '/orders/${Uri.encodeComponent(o.orderNumber)}',
                                extra: o,
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(o.orderNumber,
                                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                                        ),
                                        _statusPill(o.status),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${DtFormatters.dateShort(o.createdAt)} • ${o.paymentMethod.toUpperCase()} (${o.paymentStatus})',
                                      style: const TextStyle(fontSize: 12, color: DtColors.mutedText),
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      children: [
                                        Text(DtFormatters.inr(o.totalAmount),
                                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: DtColors.goldPrimary)),
                                        const Spacer(),
                                        DtPalePillButton(
                                          label: 'Details',
                                          onPressed: () => context.push(
                                            '/orders/${Uri.encodeComponent(o.orderNumber)}',
                                            extra: o,
                                          ),
                                        ),
                                        if (o.canCancel) ...[
                                          const SizedBox(width: 8),
                                          TextButton(
                                            onPressed: () => _cancelOrder(o.orderNumber),
                                            child: const Text('Cancel', style: TextStyle(color: DtColors.danger)),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
      ),
    );
  }

  Widget _statusPill(String status) {
    final s = status.toLowerCase();
    if (s == 'delivered') return DtStatusPill.success('DELIVERED');
    if (s == 'cancelled' || s == 'refunded') return DtStatusPill.danger(s.toUpperCase());
    if (s == 'shipped' || s == 'dispatched') return DtStatusPill.info(s.toUpperCase());
    return DtStatusPill.warning(s.toUpperCase());
  }

  Future<void> _cancelOrder(String orderNumber) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel Order?'),
        content: Text('Are you sure you want to cancel $orderNumber?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: DtColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Cancel Order'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      final msg = await ref.read(orderRepositoryProvider).cancelOrder(orderNumber: orderNumber);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
        _load();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }
}
