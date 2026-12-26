import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../domain/models/product.dart';
import '../dt_tokens.dart';

/// Product card mirroring dtecc/index.php & shop.php (.card-name, .card-price,
/// discount pill, stock status, wishlist heart, compare toggle, Add to Bag).
class DtProductCard extends ConsumerWidget {
  const DtProductCard({
    super.key,
    required this.product,
    required this.onTap,
    this.onAddToCart,
    this.compact = false,
  });

  final Product product;
  final VoidCallback onTap;
  final VoidCallback? onAddToCart;
  final bool compact;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final isWishlisted = ref.watch(wishlistProvider).any((p) => p.id == product.id);
    final isCompared = ref.watch(compareProvider).any((p) => p.id == product.id);
    final imageUrl = config.resolveMediaUrl(product.imageUrl);
    final discount = DtFormatters.discountPercent(product.mrp, product.displayPrice);

    return Material(
      color: DtColors.bgCard,
      borderRadius: BorderRadius.circular(DtRadius.md),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(DtRadius.md),
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(DtRadius.md),
            border: Border.all(color: DtColors.softBorder),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0D000000),
                blurRadius: 10,
                offset: Offset(0, 3),
              ),
            ],
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    _buildImage(imageUrl),
                    // Top-left discount / full set pill
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (discount.isNotEmpty)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: DtColors.obsidian,
                                borderRadius: BorderRadius.circular(4),
                                border: Border.all(color: DtColors.goldRadiant, width: 0.8),
                              ),
                              child: Text(
                                discount,
                                style: const TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w800,
                                  color: DtColors.goldLight,
                                ),
                              ),
                            ),
                          if (product.isFullSetOnly) ...[
                            const SizedBox(height: 4),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: DtColors.goldPrimary,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: const Text(
                                'FULL SET',
                                style: TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    // Top-right wishlist & compare icons
                    Positioned(
                      top: 6,
                      right: 6,
                      child: Column(
                        children: [
                          _CircleAction(
                            icon: isWishlisted ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                            color: isWishlisted ? DtColors.danger : DtColors.obsidian,
                            tooltip: isWishlisted ? 'Remove from wishlist' : 'Add to wishlist',
                            onTap: () async {
                              final err = await ref.read(wishlistProvider.notifier).toggle(product);
                              if (err != null && context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text(err)),
                                );
                              }
                            },
                          ),
                          const SizedBox(height: 4),
                          _CircleAction(
                            icon: Icons.compare_arrows_rounded,
                            color: isCompared ? DtColors.goldPrimary : DtColors.obsidian,
                            tooltip: 'Compare design',
                            onTap: () {
                              final err = ref.read(compareProvider.notifier).toggle(product);
                              if (err != null && context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text(err)),
                                );
                              }
                            },
                          ),
                        ],
                      ),
                    ),
                    if (product.stockStatus == StockStatus.outOfStock)
                      Positioned(
                        bottom: 0,
                        left: 0,
                        right: 0,
                        child: Container(
                          color: const Color(0xCC181512),
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          alignment: Alignment.center,
                          child: const Text(
                            'OUT OF STOCK',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                              letterSpacing: 0.6,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: EdgeInsets.all(compact ? 8 : 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            product.category.toUpperCase(),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              color: DtColors.mutedText,
                              letterSpacing: 0.5,
                            ),
                          ),
                        ),
                        if (product.rating > 0) ...[
                          const Icon(Icons.star_rounded, size: 12, color: DtColors.goldRadiant),
                          Text(
                            product.rating.toStringAsFixed(1),
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              color: DtColors.darkText,
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      product.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: DtColors.obsidian,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Text(
                          DtFormatters.inr(product.displayPrice),
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                            color: DtColors.goldPrimary,
                          ),
                        ),
                        if (product.mrp > product.displayPrice) ...[
                          const SizedBox(width: 5),
                          Flexible(
                            child: Text(
                              DtFormatters.inr(product.mrp),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11,
                                decoration: TextDecoration.lineThrough,
                                color: DtColors.lightText,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    if (!compact && onAddToCart != null) ...[
                      const SizedBox(height: 8),
                      SizedBox(
                        width: double.infinity,
                        height: 34,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: product.stockStatus == StockStatus.outOfStock
                                ? DtColors.softBorder
                                : DtColors.goldPale,
                            borderRadius: BorderRadius.circular(DtRadius.sm),
                            border: Border.all(
                              color: product.stockStatus == StockStatus.outOfStock
                                  ? DtColors.softBorder
                                  : DtColors.goldBorder,
                            ),
                          ),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(DtRadius.sm),
                            onTap: product.stockStatus == StockStatus.outOfStock
                                ? null
                                : onAddToCart,
                            child: Center(
                              child: Text(
                                product.stockStatus == StockStatus.outOfStock
                                    ? 'Notify Me'
                                    : 'Add to Bag',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: product.stockStatus == StockStatus.outOfStock
                                      ? DtColors.mutedText
                                      : DtColors.goldDark,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildImage(String url) {
    if (url.isEmpty) {
      return Image.asset(
        'assets/images/product1.webp',
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => Container(
          color: DtColors.goldPale,
          child: const Icon(Icons.image_outlined, color: DtColors.goldAccent, size: 32),
        ),
      );
    }
    return CachedNetworkImage(
      imageUrl: url,
      fit: BoxFit.cover,
      placeholder: (_, __) => Container(
        color: DtColors.goldPale,
        child: const Center(
          child: Icon(Icons.auto_awesome_outlined, color: DtColors.goldAccent, size: 22),
        ),
      ),
      errorWidget: (_, __, ___) => Image.asset(
        'assets/images/product1.webp',
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => Container(
          color: DtColors.goldPale,
          child: const Icon(Icons.broken_image_outlined, color: DtColors.mutedText),
        ),
      ),
    );
  }
}

class _CircleAction extends StatelessWidget {
  const _CircleAction({
    required this.icon,
    required this.color,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final Color color;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.white.withValues(alpha: 0.92),
        shape: const CircleBorder(),
        elevation: 1,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(6),
            child: Icon(icon, size: 16, color: color),
          ),
        ),
      ),
    );
  }
}
