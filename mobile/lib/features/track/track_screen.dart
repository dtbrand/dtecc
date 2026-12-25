import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/order.dart';

class TrackScreen extends ConsumerStatefulWidget {
  const TrackScreen({super.key, this.initialOrderNumber});

  final String? initialOrderNumber;

  @override
  ConsumerState<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends ConsumerState<TrackScreen> {
  final _orderCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  bool _loading = false;
  String? _error;
  OrderRecord? _order;

  static const _stages = [
    ('confirmed', 'Order Confirmed'),
    ('processing', 'Loom QC & Process'),
    ('packed', 'Luxury Box Packed'),
    ('dispatched', 'Dispatched'),
    ('delivered', 'Delivered'),
  ];

  @override
  void initState() {
    super.initState();
    _orderCtrl.text = widget.initialOrderNumber ?? '';
    _phoneCtrl.text = ref.read(authProvider).value?.phone ?? '';
    if (_orderCtrl.text.isNotEmpty && _phoneCtrl.text.isNotEmpty) {
      Future.microtask(_lookup);
    }
  }

  @override
  void dispose() {
    _orderCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    if (_orderCtrl.text.trim().isEmpty || !DtFormatters.isValidIndianPhone(_phoneCtrl.text)) {
      setState(() => _error = 'Enter your order number and 10-digit registered mobile.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
      _order = null;
    });
    try {
      final order = await ref.read(orderRepositoryProvider).trackOrder(
            orderNumber: _orderCtrl.text,
            phone: _phoneCtrl.text,
          );
      if (!mounted) return;
      setState(() {
        _order = order;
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

  int _stageIndex(String status) {
    final s = status.toLowerCase();
    if (s.contains('deliver')) return 4;
    if (s.contains('dispatch') || s.contains('ship') || s.contains('transit')) return 3;
    if (s.contains('pack')) return 2;
    if (s.contains('process') || s.contains('qc')) return 1;
    return 0;
  }

  @override
  Widget build(BuildContext context) {
    final config = ref.watch(appConfigProvider);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Expanded(
              child: ListView(
                padding: EdgeInsets.zero,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Live Shipment Lookup', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  const Text('IDOR-protected lookup: enter both order number and registered mobile.',
                      style: TextStyle(fontSize: 12, color: DtColors.mutedText)),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _orderCtrl,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(labelText: 'Order Number (e.g. ORD-2026-...)'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _phoneCtrl,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(labelText: '10-digit Mobile Number'),
                  ),
                  const SizedBox(height: 14),
                  DtGoldButton(
                    label: 'Track Shipment',
                    icon: Icons.search_rounded,
                    isLoading: _loading,
                    onPressed: _lookup,
                  ),
                ],
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 14),
            DtErrorState(message: _error!, onRetry: _lookup),
          ],
          if (_order != null) ...[
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(_order!.orderNumber,
                              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                        ),
                        DtStatusPill.gold(_order!.status.toUpperCase()),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text('Total: ${DtFormatters.inr(_order!.totalAmount)} • ${DtFormatters.dateShort(_order!.createdAt)}',
                        style: const TextStyle(fontSize: 12.5, color: DtColors.slateText)),
                    if (_order!.awbNumber != null && _order!.awbNumber!.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: DtColors.goldPale, borderRadius: BorderRadius.circular(8)),
                        child: Text('Courier: ${_order!.carrier ?? 'Delhivery'}  •  AWB: ${_order!.awbNumber}',
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
                      ),
                    ],
                    const SizedBox(height: 16),
                    // 5-stage pipeline
                    for (var i = 0; i < _stages.length; i++)
                      Row(
                        children: [
                          Column(
                            children: [
                              Icon(
                                i <= _stageIndex(_order!.status) ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                                color: i <= _stageIndex(_order!.status) ? DtColors.success : DtColors.lightText,
                                size: 22,
                              ),
                              if (i < _stages.length - 1)
                                Container(
                                  width: 2,
                                  height: 24,
                                  color: i < _stageIndex(_order!.status) ? DtColors.success : DtColors.softBorder,
                                ),
                            ],
                          ),
                          const SizedBox(width: 12),
                          Text(
                            _stages[i].$2,
                            style: TextStyle(
                              fontWeight: i <= _stageIndex(_order!.status) ? FontWeight.w800 : FontWeight.w500,
                              color: i <= _stageIndex(_order!.status) ? DtColors.obsidian : DtColors.mutedText,
                            ),
                          ),
                        ],
                      ),
                    const SizedBox(height: 16),
                    DtEmeraldButton(
                      label: 'Need Help on WhatsApp',
                      onPressed: () => NativeServices.openWhatsApp(
                        phone: config.whatsappNumber,
                        message: "Hi DT Brand's! I need an update on order ${_order!.orderNumber}.",
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
                      ],
                    ),
                  ),
                  const DtOriginalMasterFooter(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
