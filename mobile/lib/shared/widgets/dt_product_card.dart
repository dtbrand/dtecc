import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/config/app_config.dart';
import '../../core/models/dt_models.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';

/// Exact DT Brand Product Card mirroring Wave 45 (frosted bottom-left price pill + save banner)
/// & Wave 241 (floating frosted rating pill bottom-right on product photo).
class DtProductCard extends StatelessWidget {
  const DtProductCard({
    super.key,
    required this.product,
    required this.isWishlisted,
    required this.onTap,
    required this.onQuickView,
    required this.onToggleWishlist,
    this.onAddToBag,
    this.onShare,
    this.actionLabel,
    this.topAiBadge,
    this.width,
    this.compact = false,
  });

  final DtProduct product;
  final bool isWishlisted;
  final VoidCallback onTap;
  final VoidCallback onQuickView;
  final VoidCallback onToggleWishlist;
  final VoidCallback? onAddToBag;
  final VoidCallback? onShare;
  final String? actionLabel;
  final String? topAiBadge;
  final double? width;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final imgUrl = AppConfig.resolveMediaUrl(product.primaryImage);
    final showMrp = product.oldPrice > product.price && product.price > 0;
    final saveAmount = product.saveAmount > 0
        ? product.saveAmount
        : (showMrp ? product.oldPrice - product.price : 0);

    return SizedBox(
      width: width,
      child: Material(
        color: DtColors.white,
        borderRadius: BorderRadius.circular(compact ? 12 : DtRadii.lg),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(compact ? 12 : DtRadii.lg),
              border: Border.all(color: DtColors.softPlatinum, width: 1),
              boxShadow: const [
                BoxShadow(color: Color(0x0D000000), blurRadius: 8, offset: Offset(0, 2)),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                AspectRatio(
                  aspectRatio: compact ? 1 / 1.15 : 3 / 4,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      DecoratedBox(
                        decoration: const BoxDecoration(color: DtColors.offWhite2),
                        child: imgUrl.isNotEmpty
                            ? CachedNetworkImage(
                                imageUrl: imgUrl,
                                fit: BoxFit.cover,
                                memCacheWidth: 520,
                                placeholder: (_, __) => const Center(
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      valueColor: AlwaysStoppedAnimation<Color>(DtColors.darkGold),
                                    ),
                                  ),
                                ),
                                errorWidget: (_, __, ___) => SvgPicture.asset(
                                  'assets/images/no-image.svg',
                                  fit: BoxFit.contain,
                                ),
                              )
                            : SvgPicture.asset(
                                'assets/images/no-image.svg',
                                fit: BoxFit.contain,
                              ),
                      ),
                      // Top-left authentic badge (.card-badge / .rec-badge-ai)
                      if ((topAiBadge ?? product.badge).isNotEmpty)
                        Positioned(
                          top: compact ? 6 : 8,
                          left: compact ? 6 : 8,
                          child: Container(
                            padding: EdgeInsets.symmetric(
                              horizontal: compact ? 6 : 7,
                              vertical: compact ? 2 : 3,
                            ),
                            decoration: BoxDecoration(
                              gradient: topAiBadge != null
                                  ? const LinearGradient(colors: [Color(0xFF181512), Color(0xFF3A3126)])
                                  : const LinearGradient(colors: [Color(0xFF8A681F), Color(0xFFB8860B)]),
                              borderRadius: BorderRadius.circular(compact ? 5 : 6),
                              border: Border.all(color: const Color(0x66FDE68A)),
                            ),
                            child: Text(
                              (topAiBadge ?? product.badge).toUpperCase(),
                              maxLines: 1,
                              style: GoogleFonts.inter(
                                color: topAiBadge != null ? DtColors.goldAccentText : Colors.white,
                                fontSize: compact ? 7.8 : 8.5,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.3,
                              ),
                            ),
                          ),
                        ),
                      // Top-right wishlist heart
                      Positioned(
                        top: compact ? 6 : 8,
                        right: compact ? 6 : 8,
                        child: GestureDetector(
                          onTap: onToggleWishlist,
                          child: Container(
                            width: compact ? 28 : 30,
                            height: compact ? 28 : 30,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: const Color(0xE6FFFFFF),
                              shape: BoxShape.circle,
                              border: Border.all(color: DtColors.goldBorderLight),
                            ),
                            child: DtSvgIcons.heart(
                              size: compact ? 13 : 15,
                              color: isWishlisted ? DtColors.crimson : DtColors.obsidian,
                              filled: isWishlisted,
                            ),
                          ),
                        ),
                      ),
                      // Quick view & share buttons (accessible on touch)
                      if (!compact)
                        Positioned(
                          top: 44,
                          right: 8,
                          child: GestureDetector(
                            onTap: onQuickView,
                            child: Container(
                              width: 30,
                              height: 30,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: const Color(0xE6FFFFFF),
                                shape: BoxShape.circle,
                                border: Border.all(color: DtColors.goldBorderLight),
                              ),
                              child: DtSvgIcons.eye(size: 14, color: DtColors.obsidian),
                            ),
                          ),
                        ),
                      if (onShare != null)
                        Positioned(
                          top: compact ? 40 : 80,
                          right: compact ? 6 : 8,
                          child: GestureDetector(
                            onTap: onShare,
                            child: Container(
                              width: compact ? 28 : 30,
                              height: compact ? 28 : 30,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: const Color(0xE6FFFFFF),
                                shape: BoxShape.circle,
                                border: Border.all(color: DtColors.goldBorderLight),
                              ),
                              child: DtSvgIcons.share(size: compact ? 13 : 14, color: DtColors.obsidian),
                            ),
                          ),
                        ),
                      // Wave 45 frosted bottom-left price pill
                      Positioned(
                        left: compact ? 6 : 8,
                        bottom: compact ? 6 : 8,
                        child: DtFrostedPricePill(
                          price: product.price,
                          oldPrice: showMrp ? product.oldPrice : null,
                          tradeOnly: product.isFullSet && !product.isPurchasable,
                          compact: compact,
                        ),
                      ),
                      // Wave 241 frosted bottom-right rating pill (only when truthful rating exists)
                      if (product.rating != null && product.rating! > 0)
                        Positioned(
                          right: compact ? 6 : 8,
                          bottom: compact ? 6 : 8,
                          child: DtFrostedRatingPill(rating: product.rating!),
                        ),
                    ],
                  ),
                ),
                Padding(
                  padding: compact
                      ? const EdgeInsets.fromLTRB(8, 7, 8, 8)
                      : const EdgeInsets.fromLTRB(8, 7, 8, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (product.discountPercent > 0 || saveAmount > 0)
                        Container(
                          margin: const EdgeInsets.only(bottom: 4),
                          padding: EdgeInsets.symmetric(
                            horizontal: compact ? 6 : 7,
                            vertical: compact ? 2.5 : 3,
                          ),
                          decoration: BoxDecoration(
                            gradient: DtGradients.saveBanner,
                            borderRadius: BorderRadius.circular(compact ? 6 : 7),
                            border: Border.all(color: const Color(0x5C10B981)),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              if (product.discountPercent > 0)
                                Text(
                                  'SAVE ${product.discountPercent}%',
                                  style: GoogleFonts.inter(
                                    color: DtColors.saveBannerPct,
                                    fontSize: compact ? 8.8 : 9.8,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 0.2,
                                  ),
                                ),
                              if (saveAmount > 0)
                                Flexible(
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        'Save ',
                                        style: GoogleFonts.inter(
                                          color: DtColors.saveBannerAmt,
                                          fontSize: compact ? 8.8 : 9.8,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      DtRupeePrice(
                                        amount: saveAmount,
                                        fontSize: compact ? 8.8 : 9.8,
                                        color: DtColors.saveBannerAmt,
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        ),
                      Text(
                        product.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.inter(
                          color: DtColors.darkText,
                          fontSize: compact ? 11.2 : 12,
                          fontWeight: FontWeight.w700,
                          height: 1.22,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        product.fabric.isNotEmpty
                            ? '${product.categoryName} • ${product.fabric}'
                            : product.categoryName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.inter(
                          color: DtColors.lightText,
                          fontSize: compact ? 9.4 : 10.2,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      if (onAddToBag != null && product.isPurchasable && product.inStock) ...[
                        SizedBox(height: compact ? 5 : 6),
                        Material(
                          color: Colors.transparent,
                          child: InkWell(
                            onTap: onAddToBag,
                            borderRadius: BorderRadius.circular(compact ? 8 : 9),
                            child: Ink(
                              height: compact ? 30 : 32,
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(
                                  colors: [Color(0xFF8A681F), Color(0xFFB8860B), Color(0xFF715214)],
                                ),
                                borderRadius: BorderRadius.circular(compact ? 8 : 9),
                                border: Border.all(color: const Color(0x59FDE68A)),
                                boxShadow: const [
                                  BoxShadow(color: Color(0x408A681F), blurRadius: 8, offset: Offset(0, 3)),
                                ],
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  DtSvgIcons.bag(size: compact ? 11 : 12, color: Colors.white),
                                  const SizedBox(width: 4),
                                  Text(
                                    actionLabel ?? 'Add to Bag',
                                    style: GoogleFonts.inter(
                                      color: Colors.white,
                                      fontSize: compact ? 10.2 : 10.8,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 0.2,
                                    ),
                                  ),
                                  const SizedBox(width: 2),
                                  DtSvgIcons.chevronRight(size: 10, color: Colors.white),
                                ],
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
      ),
    );
  }
}
