import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import 'dt_svg_icons.dart';
import 'dt_tokens.dart';

final NumberFormat _inrFormat = NumberFormat.decimalPattern('en_IN');

String formatInr(num value) => _inrFormat.format(value.round());

/// Exact styled DT Brand primary radiant gold button (.dt-btn-gold / .pdp-mob-atc-btn).
class DtGoldButton extends StatelessWidget {
  const DtGoldButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.height = 44,
    this.borderRadius = DtRadii.md,
    this.padding = const EdgeInsets.symmetric(horizontal: 16),
    this.fontSize = 12.5,
    this.uppercase = true,
    this.isLoading = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final Widget? icon;
  final double height;
  final double borderRadius;
  final EdgeInsetsGeometry padding;
  final double fontSize;
  final bool uppercase;
  final bool isLoading;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !isLoading;
    return Opacity(
      opacity: enabled ? 1.0 : 0.55,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: enabled ? onPressed : null,
          borderRadius: BorderRadius.circular(borderRadius),
          child: Ink(
            height: height,
            padding: padding,
            decoration: BoxDecoration(
              gradient: DtGradients.goldButton,
              borderRadius: BorderRadius.circular(borderRadius),
              border: Border.all(color: DtColors.darkGold, width: 1),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x59B8860B),
                  blurRadius: 8,
                  offset: Offset(0, 2),
                ),
              ],
            ),
            child: Center(
              child: isLoading
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        valueColor: AlwaysStoppedAnimation<Color>(DtColors.headingInk),
                      ),
                    )
                  : Row(
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (icon != null) ...[icon!, const SizedBox(width: 6)],
                        Flexible(
                          child: Text(
                            uppercase ? label.toUpperCase() : label,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.inter(
                              color: DtColors.headingInk,
                              fontSize: fontSize,
                              fontWeight: FontWeight.w800,
                              letterSpacing: uppercase ? 0.8 : -0.15,
                            ),
                          ),
                        ),
                      ],
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Exact DT Brand dark obsidian hero button (.dt-btn-dark / .pdp-mob-buy-btn).
class DtDarkButton extends StatelessWidget {
  const DtDarkButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.height = 44,
    this.borderRadius = DtRadii.md,
    this.fontSize = 12.5,
    this.uppercase = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final Widget? icon;
  final double height;
  final double borderRadius;
  final double fontSize;
  final bool uppercase;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null;
    return Opacity(
      opacity: enabled ? 1.0 : 0.55,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(borderRadius),
          child: Ink(
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              gradient: DtGradients.darkHeroButton,
              borderRadius: BorderRadius.circular(borderRadius),
              border: Border.all(color: DtColors.darkGold, width: 1.2),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x4D000000),
                  blurRadius: 12,
                  offset: Offset(0, 3),
                ),
              ],
            ),
            child: Center(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[icon!, const SizedBox(width: 6)],
                  Flexible(
                    child: Text(
                      uppercase ? label.toUpperCase() : label,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(
                        color: DtColors.goldPaleSoft,
                        fontSize: fontSize,
                        fontWeight: FontWeight.w800,
                        letterSpacing: uppercase ? 0.8 : -0.15,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Exact DT Brand emerald WhatsApp concierge button (.dt-btn-emerald).
class DtEmeraldButton extends StatelessWidget {
  const DtEmeraldButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.height = 42,
    this.borderRadius = DtRadii.md,
  });

  final String label;
  final VoidCallback? onPressed;
  final double height;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(borderRadius),
        child: Ink(
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            gradient: DtGradients.emeraldWhatsApp,
            borderRadius: BorderRadius.circular(borderRadius),
          ),
          child: Center(
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                DtSvgIcons.whatsApp(size: 16, color: Colors.white),
                const SizedBox(width: 8),
                Flexible(
                  child: Text(
                    label,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.inter(
                      color: Colors.white,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                    ),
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

/// Exact DT Brand pale gold secondary action pill (.dt-btn-pale).
class DtPaleButton extends StatelessWidget {
  const DtPaleButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.height = 36,
    this.borderRadius = DtRadii.pill,
  });

  final String label;
  final VoidCallback? onPressed;
  final Widget? icon;
  final double height;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: DtColors.goldPaleSoft,
      borderRadius: BorderRadius.circular(borderRadius),
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(borderRadius),
        child: Container(
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(borderRadius),
            border: Border.all(color: DtColors.goldRadiant, width: 1),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[icon!, const SizedBox(width: 5)],
              Text(
                label,
                style: GoogleFonts.inter(
                  color: DtColors.tickerStart,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Real Indian Rupee vector SVG price label (never uses '$' or raw emoji).
class DtRupeePrice extends StatelessWidget {
  const DtRupeePrice({
    super.key,
    required this.amount,
    this.fontSize = 15,
    this.color = DtColors.headingInk,
    this.fontWeight = FontWeight.w800,
    this.strikeThrough = false,
  });

  final num amount;
  final double fontSize;
  final Color color;
  final FontWeight fontWeight;
  final bool strikeThrough;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        DtSvgIcons.rupee(size: fontSize * 0.85, color: color, strokeWidth: 2.3),
        Text(
          formatInr(amount),
          style: GoogleFonts.inter(
            fontSize: fontSize,
            fontWeight: fontWeight,
            color: color,
            decoration: strikeThrough ? TextDecoration.lineThrough : null,
            decorationColor: color,
            height: 1.0,
          ),
        ),
      ],
    );
  }
}

/// Wave 241 floating frosted rating pill (.deal-img-rating-pill).
class DtFrostedRatingPill extends StatelessWidget {
  const DtFrostedRatingPill({super.key, required this.rating});
  final num rating;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Rating $rating',
      child: ClipRRect(
        borderRadius: BorderRadius.circular(DtRadii.pill),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
            decoration: BoxDecoration(
              color: DtColors.ratingPillBg,
              borderRadius: BorderRadius.circular(DtRadii.pill),
              border: Border.all(
                color: const Color(0x59D4AF37), // rgba(212,175,55,0.35)
                width: 1,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                DtSvgIcons.starFilled(size: 10, color: DtColors.goldRadiant),
                const SizedBox(width: 3),
                Text(
                  rating.toStringAsFixed(1),
                  style: GoogleFonts.inter(
                    color: DtColors.ratingPillText,
                    fontSize: 10.2,
                    fontWeight: FontWeight.w700,
                    height: 1.1,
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

/// Wave 45 frosted bottom-left price pill (.deal-img-price-pill).
class DtFrostedPricePill extends StatelessWidget {
  const DtFrostedPricePill({
    super.key,
    required this.price,
    this.oldPrice,
    this.tradeOnly = false,
    this.compact = false,
  });

  final num price;
  final num? oldPrice;
  final bool tradeOnly;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(DtRadii.pill),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
        child: Container(
          padding: EdgeInsets.symmetric(
            horizontal: compact ? 8 : 10,
            vertical: compact ? 3 : 4,
          ),
          decoration: BoxDecoration(
            color: DtColors.pricePillBg,
            borderRadius: BorderRadius.circular(DtRadii.pill),
            border: Border.all(color: const Color(0x3DFFFFFF), width: 1),
            boxShadow: const [
              BoxShadow(
                color: Color(0x3D000000),
                blurRadius: 10,
                offset: Offset(0, 3),
              ),
            ],
          ),
          child: tradeOnly || price <= 0
              ? Text(
                  'Trade Only',
                  style: GoogleFonts.inter(
                    color: DtColors.goldTickerHighlight,
                    fontSize: compact ? 9.5 : 11,
                    fontWeight: FontWeight.w800,
                  ),
                )
              : Row(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    DtRupeePrice(
                      amount: price,
                      fontSize: compact ? 11.8 : 13.5,
                      color: Colors.white,
                    ),
                    if (oldPrice != null && oldPrice! > price) ...[
                      SizedBox(width: compact ? 4 : 5),
                      DtRupeePrice(
                        amount: oldPrice!,
                        fontSize: compact ? 9.0 : 10,
                        color: const Color(0xB8FFFFFF),
                        fontWeight: FontWeight.w600,
                        strikeThrough: true,
                      ),
                    ],
                  ],
                ),
        ),
      ),
    );
  }
}

/// Exact 2px rotating gold/platinum conic border (.smart-nav-wrapper / dtGoldPlatinumRun).
class DtConicBorderPill extends StatefulWidget {
  const DtConicBorderPill({
    super.key,
    required this.child,
    this.borderRadius = DtRadii.smartBar,
    this.borderWidth = 2,
    this.height = 64,
  });

  final Widget child;
  final double borderRadius;
  final double borderWidth;
  final double height;

  @override
  State<DtConicBorderPill> createState() => _DtConicBorderPillState();
}

class _DtConicBorderPillState extends State<DtConicBorderPill>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: DtDurations.conicRotate)
      ..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (context, child) {
        final angle = reduceMotion ? 0.0 : _ctrl.value * 2 * math.pi;
        return Container(
          height: widget.height,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(widget.borderRadius),
            boxShadow: const [
              BoxShadow(
                color: Color(0x8C000000),
                blurRadius: 30,
                offset: Offset(0, 10),
              ),
              BoxShadow(
                color: Color(0x59D4AF37),
                blurRadius: 16,
              ),
            ],
          ),
          child: CustomPaint(
            painter: _ConicBorderPainter(
              angle: angle,
              borderRadius: widget.borderRadius,
              borderWidth: widget.borderWidth,
            ),
            child: Padding(
              padding: EdgeInsets.all(widget.borderWidth),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(widget.borderRadius - widget.borderWidth),
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
                  child: DecoratedBox(
                    decoration: const BoxDecoration(gradient: DtGradients.smartNavBg),
                    child: child,
                  ),
                ),
              ),
            ),
          ),
        );
      },
      child: widget.child,
    );
  }
}

class _ConicBorderPainter extends CustomPainter {
  _ConicBorderPainter({
    required this.angle,
    required this.borderRadius,
    required this.borderWidth,
  });

  final double angle;
  final double borderRadius;
  final double borderWidth;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(rect.deflate(borderWidth / 2), Radius.circular(borderRadius));
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = borderWidth
      ..shader = SweepGradient(
        startAngle: angle,
        endAngle: angle + 2 * math.pi,
        colors: const [
          DtColors.goldRadiant,
          Colors.white,
          DtColors.platinum,
          DtColors.goldRadiant,
          Colors.white,
          DtColors.goldDeepGrad,
          DtColors.goldRadiant,
        ],
        stops: const [0.0, 0.16, 0.33, 0.5, 0.66, 0.83, 1.0],
      ).createShader(rect);
    canvas.drawRRect(rrect, paint);
  }

  @override
  bool shouldRepaint(covariant _ConicBorderPainter old) => old.angle != angle;
}

/// Exact animated crimson QR laser scanner line (.co-upi-qr-laser).
class DtQrLaserScanner extends StatefulWidget {
  const DtQrLaserScanner({super.key, required this.child});
  final Widget child;

  @override
  State<DtQrLaserScanner> createState() => _DtQrLaserScannerState();
}

class _DtQrLaserScannerState extends State<DtQrLaserScanner>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: DtDurations.qrLaser)
      ..repeat(reverse: true);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return LayoutBuilder(
      builder: (context, constraints) {
        final maxH = constraints.maxHeight.isFinite ? constraints.maxHeight : 220.0;
        return Stack(
          alignment: Alignment.center,
          children: [
            widget.child,
            if (!reduceMotion)
              AnimatedBuilder(
                animation: _ctrl,
                builder: (_, __) {
                  final top = 6 + (maxH - 16) * Curves.easeInOut.transform(_ctrl.value);
                  return Positioned(
                    top: top,
                    left: 8,
                    right: 8,
                    child: IgnorePointer(
                      child: Container(
                        height: 2.5,
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            colors: [Colors.transparent, DtColors.crimson, Colors.transparent],
                          ),
                          boxShadow: [
                            BoxShadow(color: DtColors.crimson, blurRadius: 10),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
          ],
        );
      },
    );
  }
}
