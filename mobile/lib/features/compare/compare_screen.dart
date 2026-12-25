import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';

class CompareScreen extends ConsumerWidget {
  const CompareScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(compareProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Compare Designs'),
        actions: [
          if (items.isNotEmpty)
            TextButton(
              onPressed: () => ref.read(compareProvider.notifier).clear(),
              child: const Text('Clear', style: TextStyle(color: DtColors.danger)),
            ),
        ],
      ),
      body: items.isEmpty
          ? DtEmptyState(
              icon: Icons.compare_arrows_rounded,
              title: 'Nothing to compare yet',
              subtitle: 'Tap the compare icon on up to 3 designs to compare SKU, fabric, pricing, and stock.',
              actionLabel: 'Browse Shop',
              onAction: () => context.go('/shop'),
            )
          : SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: DataTable(
                  headingRowColor: WidgetStateProperty.all(DtColors.goldPale),
                  border: TableBorder.all(color: DtColors.softBorder, borderRadius: BorderRadius.circular(8)),
                  columns: [
                    const DataColumn(label: Text('Attribute', style: TextStyle(fontWeight: FontWeight.w800))),
                    for (final p in items)
                      DataColumn(
                        label: SizedBox(
                          width: 140,
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  p.title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.close, size: 16),
                                onPressed: () => ref.read(compareProvider.notifier).toggle(p),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                  rows: [
                    _row('SKU', items.map((p) => p.sku).toList()),
                    _row('Category', items.map((p) => p.category).toList()),
                    _row('Fabric', items.map((p) => p.fabric.isEmpty ? '-' : p.fabric).toList()),
                    _row('Price', items.map((p) => DtFormatters.inr(p.displayPrice)).toList()),
                    _row('MRP', items.map((p) => DtFormatters.inr(p.mrp)).toList()),
                    _row('Mode', items.map((p) => p.isFullSetOnly ? 'Full Set' : 'Single Piece').toList()),
                    _row('Colors', items.map((p) => p.colors.isEmpty ? 'Default' : p.colors.join(', ')).toList()),
                    _row('Sizes', items.map((p) => p.sizes.isEmpty ? 'Free Size' : p.sizes.join(', ')).toList()),
                    _row('Stock', items.map((p) => p.stockQty > 0 ? '${p.stockQty} available' : 'Out of Stock').toList()),
                    DataRow(
                      cells: [
                        const DataCell(Text('Action', style: TextStyle(fontWeight: FontWeight.w700))),
                        for (final p in items)
                          DataCell(
                            DtGoldButton(
                              label: 'View',
                              height: 34,
                              onPressed: () => context.push('/product/${p.id}', extra: p),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
    );
  }

  DataRow _row(String label, List<String> values) {
    return DataRow(
      cells: [
        DataCell(Text(label, style: const TextStyle(fontWeight: FontWeight.w700))),
        for (final v in values)
          DataCell(
            SizedBox(
              width: 140,
              child: Text(v, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5)),
            ),
          ),
      ],
    );
  }
}
