import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_headers.dart';
import '../../shared/overlays/dt_overlays.dart';

/// Interactive Cart screen (cart.php) backed by live /api/cart.php with
/// optimistic concurrency (`expected_qty`) and remove actions.
class CartScreen extends ConsumerStatefulWidget {
  const CartScreen({super.key});

  @override
  ConsumerState<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends ConsumerState<CartScreen> {
  Future<List<DtCartItem>>? _cartFuture;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _cartFuture = ref.read(dtCommerceRepoProvider).fetchCart();
  }

  Future<void> _changeQty(DtCartItem item, int nextQty) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final repo = ref.read(dtCommerceRepoProvider);
      final res = nextQty <= 0
          ? await repo.removeCartItem(
              productId: item.productId,
              color: item.color,
              size: item.size,
            )
          : await repo.updateCartItemQty(
              productId: item.productId,
              expectedQty: item.qty,
              nextQty: nextQty,
              color: item.color,
              size: item.size,
            );
      if (mounted && res['success'] != true) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text((res['message'] ?? 'Cart updated on server; refreshing.').toString())),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not update bag item. Reloading server state.')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _reload();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: FutureBuilder<List<DtCartItem>>(
              future: _cartFuture,
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator(color: DtColors.darkGold));
                }
                final items = snap.data ?? const [];
                final count = items.fold<int>(0, (s, i) => s + i.qty);
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted && ref.read(dtCartCountProvider) != count) {
                    ref.read(dtCartCountProvider.notifier).state = count;
                  }
                });
                if (items.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        DtSvgIcons.bag(size: 36, color: DtColors.darkGold),
                        const SizedBox(height: 10),
                        Text(
                          'Your Shopping Bag is empty.',
                          style: GoogleFonts.cinzel(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 12),
                        DtGoldButton(label: 'Browse Collection', onPressed: () => ctx.go('/shop')),
                      ],
                    ),
                  );
                }
                final total = items.fold<double>(0, (sum, i) => sum + i.lineTotal);
                return Column(
                  children: [
                    Expanded(
                      child: ListView.separated(
                        padding: const EdgeInsets.all(12),
                        itemCount: items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, i) {
                          final item = items[i];
                          return Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: DtColors.softPlatinum),
                            ),
                            child: Row(
                              children: [
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(8),
                                  child: CachedNetworkImage(
                                    imageUrl: AppConfig.resolveMediaUrl(item.image),
                                    width: 62,
                                    height: 80,
                                    fit: BoxFit.cover,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        item.title,
                                        maxLines: 2,
                                        style: GoogleFonts.inter(fontWeight: FontWeight.w700),
                                      ),
                                      Text(
                                        '${item.color} ${item.size}'.trim(),
                                        style: GoogleFonts.inter(
                                          color: DtColors.lightText,
                                          fontSize: 11.5,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Row(
                                        children: [
                                          DtRupeePrice(amount: item.lineTotal, fontSize: 14),
                                          const Spacer(),
                                          InkWell(
                                            onTap: _busy ? null : () => _changeQty(item, item.qty - 1),
                                            child: Container(
                                              width: 28,
                                              height: 28,
                                              alignment: Alignment.center,
                                              decoration: BoxDecoration(
                                                color: DtColors.goldPaleSoft,
                                                borderRadius: BorderRadius.circular(6),
                                                border: Border.all(color: DtColors.goldRadiant),
                                              ),
                                              child: const Text('−', style: TextStyle(fontWeight: FontWeight.w800)),
                                            ),
                                          ),
                                          SizedBox(
                                            width: 28,
                                            child: Text(
                                              '${item.qty}',
                                              textAlign: TextAlign.center,
                                              style: GoogleFonts.inter(fontWeight: FontWeight.w800),
                                            ),
                                          ),
                                          InkWell(
                                            onTap: _busy ? null : () => _changeQty(item, item.qty + 1),
                                            child: Container(
                                              width: 28,
                                              height: 28,
                                              alignment: Alignment.center,
                                              decoration: BoxDecoration(
                                                color: DtColors.goldPaleSoft,
                                                borderRadius: BorderRadius.circular(6),
                                                border: Border.all(color: DtColors.goldRadiant),
                                              ),
                                              child: const Text('+', style: TextStyle(fontWeight: FontWeight.w800)),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: const BoxDecoration(
                        color: Colors.white,
                        border: Border(top: BorderSide(color: DtColors.goldBorderLight)),
                      ),
                      child: SafeArea(
                        top: false,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'Server-verified subtotal',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.w700),
                                ),
                                DtRupeePrice(amount: total, fontSize: 18),
                              ],
                            ),
                            const SizedBox(height: 10),
                            DtGoldButton(
                              label: 'Proceed to Checkout',
                              onPressed: _busy ? null : () => ctx.push('/checkout'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Wishlist screen (wishlist.php).
class WishlistScreen extends ConsumerWidget {
  const WishlistScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ids = ref.watch(dtWishlistIdsProvider);
    final products = ref.watch(dtCatalogProductsProvider('ALL')).valueOrNull ?? const <DtProduct>[];
    final saved = products.where((p) => ids.contains(p.id)).toList();

    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: saved.isEmpty
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        DtSvgIcons.heart(size: 36, color: DtColors.darkGold),
                        const SizedBox(height: 10),
                        Text(
                          'No saved weaves yet.',
                          style: GoogleFonts.cinzel(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 12),
                        DtGoldButton(label: 'Explore Shop', onPressed: () => context.go('/shop')),
                      ],
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(12),
                    itemCount: saved.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final p = saved[i];
                      return ListTile(
                        tileColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: const BorderSide(color: DtColors.softPlatinum),
                        ),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: CachedNetworkImage(
                            imageUrl: AppConfig.resolveMediaUrl(p.primaryImage),
                            width: 48,
                            height: 60,
                            fit: BoxFit.cover,
                          ),
                        ),
                        title: Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: p.price > 0 ? DtRupeePrice(amount: p.price, fontSize: 13) : null,
                        onTap: () => context.push('/product/${p.id}'),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// Checkout screen (checkout.php) — fail-closed redirect to /account if unauthenticated,
/// matching live Cloudflare Worker behavior observed in V6 audit.
class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  final _couponCtrl = TextEditingController();
  String _paymentMethod = 'direct_upi';
  bool _submitting = false;
  bool _validatingCoupon = false;
  String _couponMsg = '';
  double _couponDiscount = 0;
  String _appliedCoupon = '';
  late String _idempotencyKey;

  @override
  void initState() {
    super.initState();
    _idempotencyKey = 'mob-ord-${DateTime.now().microsecondsSinceEpoch}';
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _addressCtrl.dispose();
    _pinCtrl.dispose();
    _couponCtrl.dispose();
    super.dispose();
  }

  Future<void> _applyCoupon() async {
    final code = _couponCtrl.text.trim().toUpperCase();
    if (code.isEmpty) return;
    setState(() {
      _validatingCoupon = true;
      _couponMsg = '';
    });
    try {
      final cart = await ref.read(dtCommerceRepoProvider).fetchCart();
      final subtotal = cart.fold<double>(0, (s, i) => s + i.lineTotal);
      final role = ref.read(dtCurrentRoleProvider);
      final res = await ref.read(dtCommerceRepoProvider).validateCoupon(
            code: code,
            subtotal: subtotal,
            channel: role.name,
          );
      if (!mounted) return;
      if (res['success'] == true) {
        setState(() {
          _appliedCoupon = code;
          _couponDiscount = ((res['discount'] ?? 0) as num).toDouble();
          _couponMsg = 'Coupon $code verified (−₹${formatInr(_couponDiscount)}).';
        });
      } else {
        setState(() {
          _appliedCoupon = '';
          _couponDiscount = 0;
          _couponMsg = (res['message'] ?? 'Invalid or ineligible coupon.').toString();
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _couponMsg = 'Could not validate coupon right now.');
      }
    } finally {
      if (mounted) setState(() => _validatingCoupon = false);
    }
  }

  Future<void> _placeOrder() async {
    final name = _nameCtrl.text.trim();
    final phone = _phoneCtrl.text.trim();
    final addr = _addressCtrl.text.trim();
    final pin = _pinCtrl.text.trim();
    if (name.length < 2 || !RegExp(r'^[6-9]\d{9}$').hasMatch(phone) || addr.length < 6 || !RegExp(r'^[1-9]\d{5}$').hasMatch(pin)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter valid name, 10-digit mobile, address, and 6-digit PIN.')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final res = await ref.read(dtCommerceRepoProvider).createOrder(
            address: {
              'name': name,
              'phone': phone,
              'address': addr,
              'pincode': pin,
            },
            paymentMethod: _paymentMethod,
            idempotencyKey: _idempotencyKey,
            couponCode: _appliedCoupon,
          );
      if (!mounted) return;
      if (res['success'] == true && _paymentMethod == 'direct_upi') {
        final upi = DtDirectUpiStatus.fromJson(res);
        await showDtDirectUpiOverlay(context: context, ref: ref, initialStatus: upi);
        _idempotencyKey = 'mob-ord-${DateTime.now().microsecondsSinceEpoch}';
      } else {
        if (res['success'] == true) {
          _idempotencyKey = 'mob-ord-${DateTime.now().microsecondsSinceEpoch}';
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text((res['message'] ?? 'Order response received.').toString())),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Online confirmation required. Please retry.')),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    if (!session.authenticated) {
      return Scaffold(
        backgroundColor: DtColors.offWhite,
        body: Column(
          children: [
            const DtMasterHeader(isHome: false),
            Expanded(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      DtSvgIcons.shield(size: 36, color: DtColors.darkGold),
                      const SizedBox(height: 10),
                      Text(
                        'Sign in required for checkout',
                        style: GoogleFonts.cinzel(fontSize: 18, fontWeight: FontWeight.w800),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 14),
                      DtGoldButton(
                        label: 'Sign In / Register',
                        onPressed: () => context.push('/account'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Scaffold(
      backgroundColor: DtColors.creamBg,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(14),
              children: [
                Text(
                  'SECURE CHECKOUT',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _nameCtrl,
                  decoration: const InputDecoration(labelText: 'Full Name', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Mobile Number', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _addressCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Delivery Address', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _pinCtrl,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  decoration: const InputDecoration(labelText: 'PIN Code', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _couponCtrl,
                        textCapitalization: TextCapitalization.characters,
                        decoration: const InputDecoration(
                          isDense: true,
                          labelText: 'Coupon Code (Optional)',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    DtPaleButton(
                      label: _validatingCoupon ? '...' : 'Apply',
                      height: 44,
                      onPressed: _validatingCoupon ? null : _applyCoupon,
                    ),
                  ],
                ),
                if (_couponMsg.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    _couponMsg,
                    style: GoogleFonts.inter(
                      color: _appliedCoupon.isNotEmpty ? DtColors.emerald : DtColors.crimson,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                RadioListTile<String>(
                  title: const Text('Instant Direct UPI (QR / Intent + Bank Review)'),
                  value: 'direct_upi',
                  groupValue: _paymentMethod,
                  activeColor: DtColors.darkGold,
                  onChanged: (v) => setState(() => _paymentMethod = v ?? 'direct_upi'),
                ),
                RadioListTile<String>(
                  title: const Text('Cash on Delivery (Eligibility Checked Server-Side)'),
                  value: 'cod',
                  groupValue: _paymentMethod,
                  activeColor: DtColors.darkGold,
                  onChanged: (v) => setState(() => _paymentMethod = v ?? 'cod'),
                ),
                const SizedBox(height: 14),
                DtGoldButton(
                  label: 'Place Order',
                  isLoading: _submitting,
                  onPressed: _submitting ? null : _placeOrder,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Account screen (account.php) with Sign In, Register (with B2B KYC pending note),
/// role status, and secure logout (wipes local public cache).
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  final _nameCtrl = TextEditingController();
  final _idCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _pwdCtrl = TextEditingController();
  final _gstinCtrl = TextEditingController();
  bool _registerMode = false;
  String _accountType = 'retail';
  bool _busy = false;
  String _msg = '';

  @override
  void dispose() {
    _nameCtrl.dispose();
    _idCtrl.dispose();
    _emailCtrl.dispose();
    _pwdCtrl.dispose();
    _gstinCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _msg = '';
    });
    try {
      final repo = ref.read(dtAuthRepoProvider);
      final res = _registerMode
          ? await repo.register(
              name: _nameCtrl.text.trim(),
              phone: _idCtrl.text.trim(),
              email: _emailCtrl.text.trim(),
              password: _pwdCtrl.text,
              accountType: _accountType,
              gstin: _gstinCtrl.text.trim(),
            )
          : await repo.login(
              identifier: _idCtrl.text.trim(),
              password: _pwdCtrl.text,
            );
      if (res['success'] == true) {
        await ref.read(dtSessionProvider.notifier).refresh();
        if (mounted) {
          setState(() => _msg = _registerMode ? 'Registration submitted.' : 'Signed in successfully.');
        }
      } else {
        if (mounted) setState(() => _msg = (res['message'] ?? 'Request failed.').toString());
      }
    } catch (_) {
      if (mounted) setState(() => _msg = 'Network error. Please retry.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (session.authenticated) ...[
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: DtColors.goldBorderLight),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          session.name.isNotEmpty ? session.name : 'DT Brand Member',
                          style: GoogleFonts.cinzel(fontSize: 18, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text('Role: ${session.role.name.toUpperCase()} • Status: ${session.accountStatus}'),
                        Text('KYC: ${session.kycStatus}'),
                        const SizedBox(height: 12),
                        DtDarkButton(
                          label: 'Log Out (Purges Local Cache)',
                          onPressed: () => ref.read(dtSessionProvider.notifier).logout(),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'MY ORDERS',
                    style: GoogleFonts.cinzel(
                      color: DtColors.darkGold,
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  FutureBuilder<List<Map<String, dynamic>>>(
                    future: ref.read(dtCommerceRepoProvider).fetchMyOrders(),
                    builder: (_, snap) {
                      if (snap.connectionState == ConnectionState.waiting) {
                        return const Padding(
                          padding: EdgeInsets.all(12),
                          child: CircularProgressIndicator(color: DtColors.darkGold),
                        );
                      }
                      final orders = snap.data ?? const [];
                      if (orders.isEmpty) {
                        return Text(
                          'No orders placed yet.',
                          style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12),
                        );
                      }
                      return Column(
                        children: [
                          for (final o in orders)
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: DtColors.softPlatinum),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Order ${o['order_number'] ?? o['id'] ?? ''}',
                                    style: GoogleFonts.inter(fontWeight: FontWeight.w800),
                                  ),
                                  Text(
                                    'Status: ${o['fulfillment_status'] ?? o['status'] ?? 'unknown'} • Payment: ${o['payment_status'] ?? 'unknown'} • ₹${o['total_amount'] ?? 0}',
                                    style: GoogleFonts.inter(color: DtColors.bodyText, fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'SAVED ADDRESSES',
                    style: GoogleFonts.cinzel(
                      color: DtColors.darkGold,
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  FutureBuilder<List<Map<String, dynamic>>>(
                    future: ref.read(dtCommerceRepoProvider).fetchCustomerAddresses(),
                    builder: (_, snap) {
                      if (snap.connectionState == ConnectionState.waiting) {
                        return const Padding(
                          padding: EdgeInsets.all(12),
                          child: CircularProgressIndicator(color: DtColors.darkGold),
                        );
                      }
                      final addrs = snap.data ?? const [];
                      if (addrs.isEmpty) {
                        return Text(
                          'No saved addresses yet.',
                          style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 12),
                        );
                      }
                      return Column(
                        children: [
                          for (final a in addrs)
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: DtColors.softPlatinum),
                              ),
                              child: Text(
                                '${a['name'] ?? ''}\n${a['address'] ?? a['street'] ?? ''}, ${a['city'] ?? ''} ${a['pincode'] ?? ''}'.trim(),
                                style: GoogleFonts.inter(color: DtColors.bodyText, fontSize: 12),
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                ] else ...[
                  Row(
                    children: [
                      ChoiceChip(
                        label: const Text('Sign In'),
                        selected: !_registerMode,
                        selectedColor: DtColors.goldPale,
                        onSelected: (_) => setState(() {
                          _registerMode = false;
                          _msg = '';
                        }),
                      ),
                      const SizedBox(width: 8),
                      ChoiceChip(
                        label: const Text('Register'),
                        selected: _registerMode,
                        selectedColor: DtColors.goldPale,
                        onSelected: (_) => setState(() {
                          _registerMode = true;
                          _msg = '';
                        }),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    _registerMode ? 'CREATE ACCOUNT' : 'SIGN IN',
                    style: GoogleFonts.cinzel(
                      color: DtColors.darkGold,
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_registerMode) ...[
                    TextField(
                      controller: _nameCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Full Name / Business Name',
                        filled: true,
                        fillColor: Colors.white,
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: _idCtrl,
                    decoration: InputDecoration(
                      labelText: _registerMode ? 'Phone Number' : 'Phone or Email',
                      filled: true,
                      fillColor: Colors.white,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  if (_registerMode) ...[
                    const SizedBox(height: 10),
                    TextField(
                      controller: _emailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Email (Optional)',
                        filled: true,
                        fillColor: Colors.white,
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      children: [
                        for (final t in ['retail', 'reseller', 'retailer', 'wholesale'])
                          ChoiceChip(
                            label: Text(t.toUpperCase()),
                            selected: _accountType == t,
                            selectedColor: DtColors.goldPale,
                            onSelected: (_) => setState(() => _accountType = t),
                          ),
                      ],
                    ),
                    if (_accountType != 'retail') ...[
                      const SizedBox(height: 8),
                      TextField(
                        controller: _gstinCtrl,
                        decoration: const InputDecoration(
                          labelText: 'GSTIN (for B2B KYC review)',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'B2B partner accounts start as pending until admin KYC approval.',
                        style: GoogleFonts.inter(color: DtColors.amber, fontSize: 11, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ],
                  const SizedBox(height: 10),
                  TextField(
                    controller: _pwdCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Password',
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (_msg.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(_msg, style: GoogleFonts.inter(color: DtColors.amber, fontWeight: FontWeight.w700)),
                  ],
                  const SizedBox(height: 12),
                  DtGoldButton(
                    label: _registerMode ? 'Create Account' : 'Sign In',
                    isLoading: _busy,
                    onPressed: _busy ? null : _submit,
                  ),
                  if (!_registerMode) ...[
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerRight,
                      child: DtPaleButton(
                        label: 'Forgot Password?',
                        height: 32,
                        onPressed: _busy
                            ? null
                            : () async {
                                final id = _idCtrl.text.trim();
                                if (id.isEmpty) {
                                  setState(() => _msg = 'Enter your registered phone or email first.');
                                  return;
                                }
                                setState(() => _busy = true);
                                try {
                                  final res = await ref.read(dtAuthRepoProvider).forgotPassword(id);
                                  if (mounted) {
                                    setState(() => _msg = (res['message'] ?? 'Password reset request sent.').toString());
                                  }
                                } catch (_) {
                                  if (mounted) setState(() => _msg = 'Could not request password reset.');
                                } finally {
                                  if (mounted) setState(() => _busy = false);
                                }
                              },
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Order Tracking screen (track.php) backed by /api/orders.php?action=track.
class TrackOrderScreen extends ConsumerStatefulWidget {
  const TrackOrderScreen({super.key});

  @override
  ConsumerState<TrackOrderScreen> createState() => _TrackOrderScreenState();
}

class _TrackOrderScreenState extends ConsumerState<TrackOrderScreen> {
  final _orderCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  String _statusText = '';
  bool _loading = false;

  @override
  void dispose() {
    _orderCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _track() async {
    setState(() {
      _loading = true;
      _statusText = '';
    });
    try {
      final res = await ref.read(dtCommerceRepoProvider).trackOrder(
            _orderCtrl.text.trim(),
            phone: _phoneCtrl.text.trim(),
          );
      if (mounted) {
        setState(() {
          _statusText = res['success'] == true
              ? 'Status: ${res['status'] ?? res['fulfillment_status'] ?? 'Found'}'
              : (res['message'] ?? 'Order not found.').toString();
        });
      }
    } catch (_) {
      if (mounted) setState(() => _statusText = 'Unable to track right now.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'TRACK ORDER',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _orderCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Order Number',
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                    labelText: 'Registered Phone (optional for signed-in buyer)',
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                DtGoldButton(label: 'Track Shipment', isLoading: _loading, onPressed: _track),
                if (_statusText.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Text(_statusText, style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
