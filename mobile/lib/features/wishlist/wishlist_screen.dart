import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_product_card.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';

class WishlistScreen extends ConsumerWidget {
  const WishlistScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(wishlistProvider);
    final cols = DtBreakpoints.gridColumns(MediaQuery.sizeOf(context).width);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text('Wishlist (${items.length})',
                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  ),
                  if (items.isNotEmpty)
                    TextButton(
                      onPressed: () => ref.read(wishlistProvider.notifier).clear(),
                      child: const Text('Clear', style: TextStyle(color: DtColors.danger)),
                    ),
                ],
              ),
            ),
            Expanded(
              child: items.isEmpty
                  ? DtEmptyState(
                      icon: Icons.favorite_border_rounded,
                      title: 'No saved designs yet',
                      subtitle: 'Tap the heart icon on any saree, kurti, or lehenga to save it here.',
                      actionLabel: 'Browse Collection',
                      onAction: () => context.go('/shop'),
                    )
                  : CustomScrollView(
                      slivers: [
                        SliverPadding(
                          padding: const EdgeInsets.all(12),
                          sliver: SliverGrid(
                            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: cols,
                              mainAxisSpacing: 12,
                              crossAxisSpacing: 12,
                              childAspectRatio: 0.63,
                            ),
                            delegate: SliverChildBuilderDelegate(
                              (context, idx) {
                                final p = items[idx];
                                return DtProductCard(
                                  product: p,
                                  onTap: () => context.push('/product/${p.id}', extra: p),
                                  onAddToCart: () async {
                                    final err = await ref.read(cartProvider.notifier).addItem(
                                          product: p,
                                          quantity: p.moqSingle > 0 ? p.moqSingle : 1,
                                        );
                                    if (!context.mounted) return;
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(content: Text(err ?? '${p.title} moved to bag.')),
                                    );
                                  },
                                );
                              },
                              childCount: items.length,
                            ),
                          ),
                        ),
                        const SliverToBoxAdapter(child: DtOriginalMasterFooter()),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
