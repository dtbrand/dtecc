import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// Exact inline vector SVGs mandated by dtecc/GEMINI.md
/// (Rupee ₹, UPI Lightning, Cards, COD Truck, WhatsApp Concierge).
class DtSvgIcons {
  DtSvgIcons._();

  static const String _rupeeSvg = '''
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path>
</svg>''';

  static const String _upiBoltSvg = '''
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path>
</svg>''';

  static const String _cardSvg = '''
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect>
  <line x1="1" y1="10" x2="23" y2="10"></line>
</svg>''';

  static const String _codTruckSvg = '''
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <rect x="1" y="3" width="15" height="13"></rect>
  <polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon>
  <circle cx="5.5" cy="18.5" r="2.5"></circle>
  <circle cx="18.5" cy="18.5" r="2.5"></circle>
</svg>''';

  static const String _whatsappSvg = '''
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
</svg>''';

  static Widget rupee({double size = 18, Color? color}) => _build(_rupeeSvg, size, color);
  static Widget upiBolt({double size = 20, Color? color}) => _build(_upiBoltSvg, size, color);
  static Widget card({double size = 20, Color? color}) => _build(_cardSvg, size, color);
  static Widget codTruck({double size = 20, Color? color}) => _build(_codTruckSvg, size, color);
  static Widget whatsapp({double size = 20, Color? color}) => _build(_whatsappSvg, size, color);

  static Widget _build(String raw, double size, Color? color) {
    final c = color ?? const Color(0xFF181512);
    return SvgPicture.string(
      raw,
      width: size,
      height: size,
      colorFilter: ColorFilter.mode(c, BlendMode.srcIn),
    );
  }
}

/// Animated red laser scanner box matching GEMINI.md `.co-upi-qr-laser` standard.
class DtUpiLaserBadge extends StatefulWidget {
  const DtUpiLaserBadge({super.key, required this.upiId});

  final String upiId;

  @override
  State<DtUpiLaserBadge> createState() => _DtUpiLaserBadgeState();
}

class _DtUpiLaserBadgeState extends State<DtUpiLaserBadge>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2200),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 68,
          height: 68,
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: const Color(0xFF8A681F), width: 1.4),
          ),
          child: Stack(
            children: [
              const Center(
                child: Icon(Icons.qr_code_2_rounded, size: 52, color: Color(0xFF181512)),
              ),
              AnimatedBuilder(
                animation: _ctrl,
                builder: (_, _) => Positioned(
                  left: 6,
                  right: 6,
                  top: 6 + (_ctrl.value * 52),
                  child: Container(
                    height: 2.5,
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        colors: [Colors.transparent, Color(0xFFDC2626), Colors.transparent],
                      ),
                      boxShadow: [
                        BoxShadow(color: Color(0xAADC2626), blurRadius: 8),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  DtSvgIcons.upiBolt(size: 16, color: const Color(0xFF8A681F)),
                  const SizedBox(width: 4),
                  const Text(
                    'Instant Direct UPI',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              SelectableText(
                widget.upiId,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 12.5,
                  color: Color(0xFF8A681F),
                ),
              ),
              const Text(
                'Zero fee • Submit UTR below after paying',
                style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
