import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/components/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/order.dart';
import '../../domain/models/user.dart';

class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _stateCtrl = TextEditingController(text: 'Gujarat');
  final _pincodeCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();
  final _utrCtrl = TextEditingController();

  String _paymentMethod = 'direct_upi';
  bool _submitting = false;
  late final String _idempotencyKey;
  List<UserAddress> _savedAddresses = const [];
  OrderRecord? _createdOrder;

  @override
  void initState() {
    super.initState();
    _idempotencyKey = ref.read(orderRepositoryProvider).newIdempotencyKey();
    final user = ref.read(authProvider).value;
    if (user != null) {
      _nameCtrl.text = user.name;
      _phoneCtrl.text = user.phone;
      _emailCtrl.text = user.email;
      _cityCtrl.text = user.city ?? '';
      _stateCtrl.text = user.state ?? 'Gujarat';
      _loadAddresses();
    }
  }

  Future<void> _loadAddresses() async {
    try {
      final list = await ref.read(authRepositoryProvider).getAddresses();
      if (!mounted) return;
      setState(() => _savedAddresses = list);
      if (list.isNotEmpty) {
        final def = list.firstWhere((a) => a.isDefault, orElse: () => list.first);
        _applyAddress(def);
      }
    } catch (_) {}
  }

  void _applyAddress(UserAddress a) {
    _nameCtrl.text = a.fullName.isNotEmpty ? a.fullName : _nameCtrl.text;
    _phoneCtrl.text = a.phone.isNotEmpty ? a.phone : _phoneCtrl.text;
    _addressCtrl.text = a.addressLine;
    _cityCtrl.text = a.city;
    _stateCtrl.text = a.state;
    _pincodeCtrl.text = a.pincode;
    setState(() {});
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _emailCtrl.dispose();
    _addressCtrl.dispose();
    _cityCtrl.dispose();
    _stateCtrl.dispose();
    _pincodeCtrl.dispose();
    _noteCtrl.dispose();
    _utrCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_createdOrder != null) {
      return _buildSuccessView(_createdOrder!);
    }
    final cart = ref.watch(cartProvider);
    if (cart.items.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: DtEmptyState(
          icon: Icons.shopping_bag_outlined,
          title: 'Your bag is empty',
          actionLabel: 'Shop Now',
          onAction: () => context.go('/shop'),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Secure Checkout')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            _stepHeader('1', 'Customer Information'),
            const SizedBox(height: 8),
            TextFormField(
              controller: _nameCtrl,
              decoration: const InputDecoration(labelText: 'Full Name *'),
              validator: (v) => (v == null || v.trim().length < 2) ? 'Enter your name' : null,
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'WhatsApp / Mobile Number *'),
              validator: (v) => DtFormatters.isValidIndianPhone(v ?? '') ? null : 'Enter valid 10-digit mobile number',
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _emailCtrl,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email (for GST invoice)'),
            ),
            const SizedBox(height: 18),
            _stepHeader('2', 'Delivery Address'),
            if (_savedAddresses.isNotEmpty) ...[
              const SizedBox(height: 8),
              SizedBox(
                height: 74,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: _savedAddresses.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 8),
                  itemBuilder: (_, idx) {
                    final a = _savedAddresses[idx];
                    return InkWell(
                      onTap: () => _applyAddress(a),
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        width: 210,
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: DtColors.goldPale,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: DtColors.goldBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(a.label, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                            Text('${a.addressLine}, ${a.city} - ${a.pincode}',
                                maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
            const SizedBox(height: 10),
            TextFormField(
              controller: _addressCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Street / Flat / Landmark *'),
              validator: (v) => (v == null || v.trim().length < 5) ? 'Enter delivery address' : null,
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    controller: _cityCtrl,
                    decoration: const InputDecoration(labelText: 'City *'),
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextFormField(
                    controller: _pincodeCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(labelText: 'Pincode *', counterText: ''),
                    validator: (v) => DtFormatters.isValidPincode(v ?? '') ? null : '6 digits',
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextFormField(
              controller: _stateCtrl,
              decoration: const InputDecoration(labelText: 'State *'),
              validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: 18),
            _stepHeader('3', 'Payment Method'),
            const SizedBox(height: 8),
            RadioGroup<String>(
              groupValue: _paymentMethod,
              onChanged: (v) => setState(() => _paymentMethod = v ?? 'direct_upi'),
              child: Column(
                children: [
                  for (final m in [
                    ('direct_upi', 'Direct UPI (GPay / PhonePe / Paytm)', 'Zero convenience fee • Instant verification', DtSvgIcons.upiBolt(color: DtColors.goldPrimary)),
                    ('razorpay', 'UPI / Cards / NetBanking (Razorpay)', 'Secured online gateway', DtSvgIcons.card(color: DtColors.info)),
                    ('cod', 'Cash on Delivery (COD)', 'Subject to pincode & order eligibility', DtSvgIcons.codTruck(color: DtColors.obsidian)),
                    ('whatsapp', 'Pay via WhatsApp Concierge', 'Confirm order & receive payment link on WhatsApp', DtSvgIcons.whatsapp(color: DtColors.whatsapp)),
                  ])
                    RadioListTile<String>(
                      value: m.$1,
                      activeColor: DtColors.goldPrimary,
                      contentPadding: EdgeInsets.zero,
                      secondary: SizedBox(width: 24, child: Center(child: m.$4)),
                      title: Text(m.$2, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                      subtitle: Text(m.$3, style: const TextStyle(fontSize: 11.5, color: DtColors.mutedText)),
                    ),
                ],
              ),
            ),
            if (_paymentMethod == 'direct_upi') ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: DtColors.goldPale,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: DtColors.goldBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const DtUpiLaserBadge(upiId: '917046363528@okaxis'),
                    const SizedBox(height: 10),
                    TextFormField(
                      controller: _utrCtrl,
                      decoration: const InputDecoration(
                        labelText: 'UTR / Transaction Reference (optional now)',
                        isDense: true,
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            TextFormField(
              controller: _noteCtrl,
              decoration: const InputDecoration(labelText: 'Order Note (optional)'),
            ),
            const SizedBox(height: 18),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Order Summary (${cart.totalUnits} items)',
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                    const Divider(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Total Payable (server-verified)', style: TextStyle(fontWeight: FontWeight.w700)),
                        Text(DtFormatters.inr(cart.total),
                            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: DtColors.goldPrimary)),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),
            DtGoldButton(
              label: 'Place Order  •  ${DtFormatters.inr(cart.total)}',
              icon: Icons.check_circle_outline_rounded,
              isLoading: _submitting,
              onPressed: _placeOrder,
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _stepHeader(String num, String title) {
    return Row(
      children: [
        CircleAvatar(
          radius: 12,
          backgroundColor: DtColors.obsidian,
          child: Text(num, style: const TextStyle(color: DtColors.goldRadiant, fontSize: 12, fontWeight: FontWeight.w800)),
        ),
        const SizedBox(width: 8),
        Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: DtColors.obsidian)),
      ],
    );
  }

  Future<void> _placeOrder() async {
    if (!_formKey.currentState!.validate()) return;
    final cart = ref.read(cartProvider);
    setState(() => _submitting = true);
    try {
      final order = await ref.read(orderRepositoryProvider).createOrder(
            items: cart.items,
            customerName: _nameCtrl.text,
            customerPhone: _phoneCtrl.text,
            customerEmail: _emailCtrl.text,
            shippingAddress: _addressCtrl.text,
            city: _cityCtrl.text,
            state: _stateCtrl.text,
            pincode: _pincodeCtrl.text,
            paymentMethod: _paymentMethod,
            idempotencyKey: _idempotencyKey,
            couponCode: cart.couponCode,
            note: _noteCtrl.text,
            utrReference: _utrCtrl.text,
          );
      await ref.read(cartRepositoryProvider).clearCart();
      ref.read(cartProvider.notifier).resetLocal();
      if (!mounted) return;
      setState(() {
        _createdOrder = order;
        _submitting = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '')),
          backgroundColor: DtColors.danger,
        ),
      );
    }
  }

  Widget _buildSuccessView(OrderRecord order) {
    final config = ref.read(appConfigProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Order Confirmed')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 82,
              height: 82,
              decoration: const BoxDecoration(color: DtColors.successLight, shape: BoxShape.circle),
              child: const Icon(Icons.check_rounded, size: 46, color: DtColors.success),
            ),
            const SizedBox(height: 18),
            const Text('Order Placed Successfully!',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: DtColors.obsidian)),
            const SizedBox(height: 8),
            Text('Order Number: ${order.orderNumber}',
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: DtColors.goldPrimary)),
            const SizedBox(height: 6),
            Text('Amount: ${DtFormatters.inr(order.totalAmount)} • Payment: ${order.paymentMethod.toUpperCase()}',
                textAlign: TextAlign.center, style: const TextStyle(color: DtColors.slateText)),
            const SizedBox(height: 24),
            DtEmeraldButton(
              label: 'Confirm on WhatsApp',
              onPressed: () {
                if (order.whatsappUrl != null && order.whatsappUrl!.isNotEmpty) {
                  NativeServices.launchExternalUrl(Uri.parse(order.whatsappUrl!));
                } else {
                  NativeServices.openWhatsApp(
                    phone: config.whatsappNumber,
                    message: "Hi DT Brand's! My order ${order.orderNumber} (${DtFormatters.inr(order.totalAmount)}) has been placed.",
                  );
                }
              },
            ),
            const SizedBox(height: 10),
            DtGoldButton(
              label: 'Track Order',
              onPressed: () => context.go('/track?order=${Uri.encodeComponent(order.orderNumber)}'),
            ),
            const SizedBox(height: 10),
            TextButton(
              onPressed: () => context.go('/'),
              child: const Text('Back to Home', style: TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      ),
    );
  }
}
