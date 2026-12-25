import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';

class CartScreen extends ConsumerStatefulWidget {
  const CartScreen({super.key});

  @override
  ConsumerState<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends ConsumerState<CartScreen> {
  final _couponCtrl = TextEditingController();
  bool _applyingCoupon = false;

  @override
  void dispose() {
    _couponCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cart = ref.watch(cartProvider);
    final config = ref.watch(appConfigProvider);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'Shopping Bag (${cart.totalUnits})',
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: DtColors.obsidian),
                ),
              ),
            ),
            Expanded(
              child: cart.items.isEmpty
          ? DtEmptyState(
              icon: Icons.shopping_bag_outlined,
              title: 'Your bag is empty',
              subtitle: 'Explore authentic Surat sarees, kurtis, lehengas, and wholesale sets.',
              actionLabel: 'Explore Catalogue',
              onAction: () => context.go('/shop'),
            )
          : Column(
              children: [
                // Free shipping progress strip
                Container(
                  width: double.infinity,
                  color: DtColors.goldPale,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        cart.amountToFreeShipping <= 0
                            ? 'You unlocked FREE Pan-India Express Shipping!'
                            : 'Add ${DtFormatters.inr(cart.amountToFreeShipping)} more for FREE shipping',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: DtColors.goldDark),
                      ),
                      const SizedBox(height: 6),
                      LinearProgressIndicator(
                        value: ((cart.subtotal - cart.discount) / cart.freeShippingThreshold).clamp(0.0, 1.0),
                        backgroundColor: Colors.white,
                        color: DtColors.goldPrimary,
                        minHeight: 5,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: () => ref.read(cartProvider.notifier).refresh(),
                    child: ListView(
                      padding: const EdgeInsets.all(12),
                      children: [
                        for (final item in cart.items)
                          Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: Padding(
                              padding: const EdgeInsets.all(10),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: SizedBox(
                                      width: 74,
                                      height: 92,
                                      child: item.imageUrl.isNotEmpty
                                          ? CachedNetworkImage(
                                              imageUrl: config.resolveMediaUrl(item.imageUrl),
                                              fit: BoxFit.cover,
                                              errorWidget: (_, __, ___) => Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                                            )
                                          : Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          item.title,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          [
                                            item.sku,
                                            if (item.color.isNotEmpty) item.color,
                                            if (item.size.isNotEmpty) item.size,
                                            if (item.lotType == 'full_set') 'Full Set',
                                          ].join(' • '),
                                          style: const TextStyle(fontSize: 11.5, color: DtColors.mutedText),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          DtFormatters.inr(item.lineTotal),
                                          style: const TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w800,
                                            color: DtColors.goldPrimary,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Row(
                                          children: [
                                            IconButton.outlined(
                                              visualDensity: VisualDensity.compact,
                                              onPressed: () => ref.read(cartProvider.notifier).updateQty(item, item.quantity - 1),
                                              icon: const Icon(Icons.remove, size: 16),
                                            ),
                                            Padding(
                                              padding: const EdgeInsets.symmetric(horizontal: 10),
                                              child: Text('${item.quantity}', style: const TextStyle(fontWeight: FontWeight.w800)),
                                            ),
                                            IconButton.outlined(
                                              visualDensity: VisualDensity.compact,
                                              onPressed: () => ref.read(cartProvider.notifier).updateQty(item, item.quantity + 1),
                                              icon: const Icon(Icons.add, size: 16),
                                            ),
                                            const Spacer(),
                                            IconButton(
                                              tooltip: 'Remove item',
                                              onPressed: () => ref.read(cartProvider.notifier).remove(item),
                                              icon: const Icon(Icons.delete_outline_rounded, color: DtColors.danger, size: 20),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        const SizedBox(height: 8),
                        // Coupon box
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('Apply Coupon', style: TextStyle(fontWeight: FontWeight.w800)),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    Expanded(
                                      child: TextField(
                                        controller: _couponCtrl,
                                        textCapitalization: TextCapitalization.characters,
                                        decoration: const InputDecoration(hintText: 'Enter promo code', isDense: true),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    DtDarkButton(
                                      label: 'Apply',
                                      height: 44,
                                      expand: false,
                                      isLoading: _applyingCoupon,
                                      onPressed: () async {
                                        final messenger = ScaffoldMessenger.of(context);
                                        setState(() => _applyingCoupon = true);
                                        final err = await ref.read(cartProvider.notifier).applyCoupon(_couponCtrl.text);
                                        if (!mounted) return;
                                        setState(() => _applyingCoupon = false);
                                        messenger.showSnackBar(
                                          SnackBar(content: Text(err ?? 'Coupon applied!')),
                                        );
                                      },
                                    ),
                                  ],
                                ),
                                if (cart.couponCode != null) ...[
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      DtStatusPill.success('${cart.couponCode} Applied'),
                                      const Spacer(),
                                      TextButton(
                                        onPressed: () => ref.read(cartProvider.notifier).clearCoupon(),
                                        child: const Text('Remove', style: TextStyle(color: DtColors.danger, fontSize: 12)),
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        // Order Summary
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              children: [
                                _summaryRow('Subtotal', DtFormatters.inr(cart.subtotal)),
                                if (cart.discount > 0)
                                  _summaryRow('Coupon Discount', '- ${DtFormatters.inr(cart.discount)}', color: DtColors.success),
                                if (cart.gstAmount > 0)
                                  _summaryRow('Textile GST (5%)', DtFormatters.inr(cart.gstAmount)),
                                _summaryRow(
                                  'Shipping',
                                  cart.shipping <= 0 ? 'FREE' : DtFormatters.inr(cart.shipping),
                                  color: cart.shipping <= 0 ? DtColors.success : null,
                                ),
                                const Divider(height: 20),
                                _summaryRow('Grand Total', DtFormatters.inr(cart.total), bold: true),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],
                    ),
                  ),
                ),
                SafeArea(
                  top: false,
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                    decoration: const BoxDecoration(
                      color: DtColors.bgCard,
                      border: Border(top: BorderSide(color: DtColors.softBorder)),
                    ),
                    child: DtGoldButton(
                      label: 'Proceed to Checkout  •  ${DtFormatters.inr(cart.total)}',
                      icon: Icons.lock_outline_rounded,
                      onPressed: () => context.push('/checkout'),
                    ),
                  ),
                ),
              ],
            ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _summaryRow(String label, String value, {bool bold = false, Color? color}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: bold ? 15 : 13.5,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w500,
              color: DtColors.obsidian,
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: bold ? 16 : 13.5,
              fontWeight: bold ? FontWeight.w900 : FontWeight.w700,
              color: color ?? DtColors.obsidian,
            ),
          ),
        ],
      ),
    );
  }
}
