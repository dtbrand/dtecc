import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_tokens.dart';

/// Wholesaler MCQ Color × Size Quantity Matrix.
/// Matches DT Brand B2B requirement: Single Piece uses simple selector;
/// Wholesaler MCQ requires entering quantities across color × size grid.
class DtWholesalerMcqMatrix extends StatefulWidget {
  const DtWholesalerMcqMatrix({
    super.key,
    required this.colors,
    required this.sizes,
    required this.unitPrice,
    required this.minMcq,
    required this.onChanged,
  });

  final List<String> colors;
  final List<String> sizes;
  final double unitPrice;
  final int minMcq;
  final ValueChanged<Map<String, int>> onChanged;

  @override
  State<DtWholesalerMcqMatrix> createState() => _DtWholesalerMcqMatrixState();
}

class _DtWholesalerMcqMatrixState extends State<DtWholesalerMcqMatrix> {
  final Map<String, int> _qty = {};

  String _key(String c, String s) => '$c::$s';

  int get _totalQty => _qty.values.fold(0, (a, b) => a + b);

  void _step(String c, String s, int delta) {
    final k = _key(c, s);
    final next = ((_qty[k] ?? 0) + delta).clamp(0, 999);
    setState(() {
      if (next == 0) {
        _qty.remove(k);
      } else {
        _qty[k] = next;
      }
    });
    widget.onChanged(Map<String, int>.unmodifiable(_qty));
  }

  @override
  Widget build(BuildContext context) {
    final meetsMcq = _totalQty >= widget.minMcq;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: DtColors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: DtColors.goldBorderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'WHOLESALER MCQ MATRIX',
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: meetsMcq ? DtColors.emeraldBg : DtColors.amberBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  'Min ${widget.minMcq} pcs • Selected $_totalQty',
                  style: GoogleFonts.inter(
                    color: meetsMcq ? DtColors.emerald : DtColors.amber,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              headingRowColor: WidgetStateProperty.all(DtColors.goldPaleSoft),
              columnSpacing: 16,
              columns: [
                const DataColumn(label: Text('Color')),
                for (final s in widget.sizes) DataColumn(label: Text(s)),
              ],
              rows: [
                for (final c in widget.colors)
                  DataRow(
                    cells: [
                      DataCell(Text(c, style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 12))),
                      for (final s in widget.sizes)
                        DataCell(
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              InkWell(
                                onTap: () => _step(c, s, -1),
                                child: Container(
                                  width: 24,
                                  height: 24,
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
                                width: 26,
                                child: Text(
                                  '${_qty[_key(c, s)] ?? 0}',
                                  textAlign: TextAlign.center,
                                  style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 12),
                                ),
                              ),
                              InkWell(
                                onTap: () => _step(c, s, 1),
                                child: Container(
                                  width: 24,
                                  height: 24,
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
                        ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Estimated Total', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 12)),
              DtRupeePrice(amount: _totalQty * widget.unitPrice, fontSize: 16),
            ],
          ),
        ],
      ),
    );
  }
}
