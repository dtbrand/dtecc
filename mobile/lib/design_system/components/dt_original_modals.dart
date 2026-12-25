import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../core/utils/formatters.dart';
import '../../domain/models/product.dart';
import '../dt_tokens.dart';
import 'dt_buttons.dart';
import 'dt_svg_icons.dart';

/// Strict V3 mirror of Shared/reels.php full-screen vertical reel feed modal.
class DtOriginalReelsModal extends ConsumerWidget {
  const DtOriginalReelsModal({super.key, required this.products, this.initialIndex = 0});

  final List<Product> products;
  final int initialIndex;

  static Future<void> show(BuildContext context, List<Product> products, {int initialIndex = 0}) {
    return showDialog(
      context: context,
      useSafeArea: false,
      barrierColor: Colors.black,
      builder: (_) => DtOriginalReelsModal(products: products, initialIndex: initialIndex),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final items = products;

    return Dialog.fullscreen(
      backgroundColor: Colors.black,
      child: Stack(
        children: [
          if (items.isEmpty)
            const Center(
              child: Text('No video reels available yet.', style: TextStyle(color: Colors.white)),
            )
          else
            PageView.builder(
              scrollDirection: Axis.vertical,
              controller: PageController(initialPage: initialIndex.clamp(0, items.length - 1)),
              itemCount: items.length,
              itemBuilder: (ctx, idx) {
                final p = items[idx];
                final imgUrl = config.resolveMediaUrl(p.imageUrl);
                final isWish = ref.watch(wishlistProvider).any((w) => w.id == p.id);

                return Stack(
                  fit: StackFit.expand,
                  children: [
                    imgUrl.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: imgUrl,
                            fit: BoxFit.cover,
                            errorWidget: (_, _, _) => Image.asset('assets/images/product${(idx % 8) + 1}.webp', fit: BoxFit.cover),
                          )
                        : Image.asset('assets/images/product${(idx % 8) + 1}.webp', fit: BoxFit.cover),
                    Container(
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [Color(0x55000000), Colors.transparent, Color(0xCC000000)],
                        ),
                      ),
                    ),
                    // Right floating action bar (Save, Bag, WhatsApp, Share)
                    Positioned(
                      right: 12,
                      bottom: 110,
                      child: Column(
                        children: [
                          _reelBtn(
                            icon: Icon(isWish ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                                color: isWish ? DtColors.danger : Colors.white),
                            label: 'Save',
                            onTap: () => ref.read(wishlistProvider.notifier).toggle(p),
                          ),
                          const SizedBox(height: 16),
                          _reelBtn(
                            icon: const Icon(Icons.shopping_bag_outlined, color: Colors.white),
                            label: 'Bag',
                            onTap: () async {
                              final err = await ref.read(cartProvider.notifier).addItem(product: p, quantity: 1);
                              if (ctx.mounted) {
                                ScaffoldMessenger.of(ctx).showSnackBar(
                                  SnackBar(content: Text(err ?? '${p.title} added to bag.')),
                                );
                              }
                            },
                          ),
                          const SizedBox(height: 16),
                          _reelBtn(
                            icon: DtSvgIcons.whatsapp(size: 22, color: const Color(0xFF22C55E)),
                            label: 'Ask',
                            onTap: () => NativeServices.openWhatsApp(
                              phone: config.whatsappNumber,
                              message: "Hi DT Brand's! I saw ${p.title} (SKU: ${p.sku}) in Reels.",
                            ),
                          ),
                          const SizedBox(height: 16),
                          _reelBtn(
                            icon: const Icon(Icons.share_outlined, color: Colors.white),
                            label: 'Share',
                            onTap: () => NativeServices.shareProduct(
                              text: '*${p.title}*\nSKU: ${p.sku}\nPrice: ${DtFormatters.inr(p.displayPrice)}',
                              imageUrls: [imgUrl],
                            ),
                          ),
                        ],
                      ),
                    ),
                    // Bottom product overlay
                    Positioned(
                      left: 16,
                      right: 84,
                      bottom: 36,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(p.category.toUpperCase(),
                              style: const TextStyle(color: DtColors.goldRadiant, fontSize: 10.5, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 4),
                          Text(p.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                              style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 4),
                          Text(DtFormatters.inr(p.displayPrice),
                              style: const TextStyle(color: DtColors.goldLight, fontSize: 18, fontWeight: FontWeight.w900)),
                          const SizedBox(height: 10),
                          DtGoldButton(
                            label: 'View Design',
                            height: 38,
                            expand: false,
                            onPressed: () {
                              Navigator.pop(context);
                              context.push('/product/${p.id}', extra: p);
                            },
                          ),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
          Positioned(
            top: 40,
            right: 12,
            child: IconButton.filled(
              style: IconButton.styleFrom(backgroundColor: const Color(0x88000000)),
              icon: const Icon(Icons.close_rounded, color: Colors.white),
              onPressed: () => Navigator.pop(context),
            ),
          ),
          const Positioned(
            top: 48,
            left: 16,
            child: Text(
              "DT BRAND'S REELS",
              style: TextStyle(color: DtColors.goldRadiant, fontSize: 13, fontWeight: FontWeight.w900, letterSpacing: 1),
            ),
          ),
        ],
      ),
    );
  }

  Widget _reelBtn({required Widget icon, required String label, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: const BoxDecoration(color: Color(0x66000000), shape: BoxShape.circle),
            child: Center(child: icon),
          ),
          const SizedBox(height: 3),
          Text(label, style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}

/// Strict V3 mirror of Shared/quickview.php quick-view sheet.
class DtOriginalQuickViewSheet extends ConsumerWidget {
  const DtOriginalQuickViewSheet({super.key, required this.product});

  final Product product;

  static Future<void> show(BuildContext context, Product product) {
    return showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => DtOriginalQuickViewSheet(product: product),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final url = config.resolveMediaUrl(product.imageUrl);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('Quick View', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: DtColors.obsidian)),
                ),
                IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.pop(context)),
              ],
            ),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: SizedBox(
                    width: 110,
                    height: 140,
                    child: url.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: url,
                            fit: BoxFit.cover,
                            errorWidget: (_, _, _) => Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                          )
                        : Image.asset('assets/images/product1.webp', fit: BoxFit.cover),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(product.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      const SizedBox(height: 4),
                      Text('SKU: ${product.sku}', style: const TextStyle(fontSize: 11.5, color: DtColors.mutedText)),
                      const SizedBox(height: 6),
                      Text(DtFormatters.inr(product.displayPrice),
                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: DtColors.goldPrimary)),
                      if (product.fabric.isNotEmpty)
                        Text('Fabric: ${product.fabric}', style: const TextStyle(fontSize: 12, color: DtColors.slateText)),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: DtDarkButton(
                    label: 'Full Details',
                    height: 42,
                    onPressed: () {
                      Navigator.pop(context);
                      context.push('/product/${product.id}', extra: product);
                    },
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: DtGoldButton(
                    label: 'Add to Bag',
                    height: 42,
                    onPressed: () async {
                      final err = await ref.read(cartProvider.notifier).addItem(product: product, quantity: 1);
                      if (context.mounted) {
                        Navigator.pop(context);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(err ?? '${product.title} added to bag.')),
                        );
                      }
                    },
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
