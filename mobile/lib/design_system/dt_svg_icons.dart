import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// 100% real inline vector SVG icons mirroring the original DT Brand PHP partials.
/// ZERO emojis in buttons or navigation. Always uses real Indian Rupee SVG.
class DtSvgIcons {
  DtSvgIcons._();

  static Widget _render(
    String body, {
    double size = 20,
    Color color = const Color(0xFF181512),
    double strokeWidth = 2.0,
    String? semanticsLabel,
  }) {
    final hex = '#${(color.value & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    final svg = '<svg viewBox="0 0 24 24" fill="none" stroke="$hex" '
        'stroke-width="$strokeWidth" stroke-linecap="round" stroke-linejoin="round">'
        '$body</svg>';
    return SvgPicture.string(
      svg,
      width: size,
      height: size,
      semanticsLabel: semanticsLabel,
    );
  }

  static Widget rupee({
    double size = 16,
    Color color = const Color(0xFF111827),
    double strokeWidth = 2.2,
  }) =>
      _render(
        '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path>',
        size: size,
        color: color,
        strokeWidth: strokeWidth,
        semanticsLabel: 'INR',
      );

  static Widget menu({double size = 22, Color color = const Color(0xFFA89F91)}) =>
      _render(
        '<line x1="3" y1="6" x2="21" y2="6"></line>'
        '<line x1="3" y1="12" x2="16" y2="12"></line>'
        '<line x1="3" y1="18" x2="21" y2="18"></line>',
        size: size,
        color: color,
      );

  static Widget shopCanopy({double size = 22, Color color = const Color(0xFFA89F91)}) =>
      _render(
        '<path d="M3 9l1-5h16l1 5"></path>'
        '<path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"></path>'
        '<path d="M4 14v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"></path>'
        '<path d="M10 22v-6h4v6"></path>',
        size: size,
        color: color,
      );

  static Widget reelsClapper({double size = 24, Color color = const Color(0xFF14110E)}) {
    final hex = '#${(color.value & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    return SvgPicture.string(
      '<svg viewBox="0 0 24 24" fill="none" stroke="$hex" stroke-width="2" '
      'stroke-linecap="round" stroke-linejoin="round">'
      '<rect x="2" y="3" width="20" height="18" rx="4"></rect>'
      '<line x1="2" y1="8" x2="22" y2="8"></line>'
      '<line x1="7" y1="3" x2="5" y2="8"></line>'
      '<line x1="13" y1="3" x2="11" y2="8"></line>'
      '<line x1="19" y1="3" x2="17" y2="8"></line>'
      '<polygon points="10 12 15 15 10 18" fill="$hex"></polygon></svg>',
      width: size,
      height: size,
      semanticsLabel: 'Reels',
    );
  }

  static Widget filmWheel3d({double size = 14, Color color = const Color(0xFFD4AF37)}) {
    final hex = '#${(color.value & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    return SvgPicture.string(
      '<svg viewBox="0 0 24 24" fill="none" stroke="$hex" stroke-width="2">'
      '<circle cx="12" cy="12" r="10"></circle>'
      '<circle cx="12" cy="12" r="3" fill="$hex"></circle>'
      '<circle cx="12" cy="6" r="1.5" fill="$hex"></circle>'
      '<circle cx="12" cy="18" r="1.5" fill="$hex"></circle>'
      '<circle cx="6" cy="12" r="1.5" fill="$hex"></circle>'
      '<circle cx="18" cy="12" r="1.5" fill="$hex"></circle></svg>',
      width: size,
      height: size,
    );
  }

  static Widget heart({
    double size = 22,
    Color color = const Color(0xFF181512),
    bool filled = false,
  }) {
    final hex = '#${(color.value & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    final fill = filled ? hex : 'none';
    return SvgPicture.string(
      '<svg viewBox="0 0 24 24" fill="$fill" stroke="$hex" stroke-width="2" '
      'stroke-linecap="round" stroke-linejoin="round">'
      '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>',
      width: size,
      height: size,
    );
  }

  static Widget bag({double size = 20, Color color = const Color(0xFF181512)}) =>
      _render(
        '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>'
        '<line x1="3" y1="6" x2="21" y2="6"></line>'
        '<path d="M16 10a4 4 0 0 1-8 0"></path>',
        size: size,
        color: color,
      );

  static Widget user({double size = 22, Color color = const Color(0xFF181512)}) =>
      _render(
        '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>'
        '<circle cx="12" cy="7" r="4"></circle>',
        size: size,
        color: color,
      );

  static Widget search({double size = 18, Color color = const Color(0xFF181512)}) =>
      _render(
        '<circle cx="11" cy="11" r="8"></circle>'
        '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget filter({double size = 20, Color color = const Color(0xFFA89F91)}) =>
      _render(
        '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>',
        size: size,
        color: color,
      );

  static Widget sort({double size = 20, Color color = const Color(0xFFA89F91)}) =>
      _render(
        '<line x1="3" y1="6" x2="21" y2="6"></line>'
        '<line x1="3" y1="12" x2="15" y2="12"></line>'
        '<line x1="3" y1="18" x2="9" y2="18"></line>',
        size: size,
        color: color,
      );

  static Widget back({double size = 16, Color color = const Color(0xFF24211C)}) =>
      _render(
        '<line x1="19" y1="12" x2="5" y2="12"></line>'
        '<polyline points="12 19 5 12 12 5"></polyline>',
        size: size,
        color: color,
        strokeWidth: 2.4,
      );

  static Widget chevronLeft({double size = 12, Color color = const Color(0xFF705114)}) =>
      _render('<polyline points="15 18 9 12 15 6"></polyline>', size: size, color: color, strokeWidth: 2.5);

  static Widget chevronRight({double size = 12, Color color = const Color(0xFF705114)}) =>
      _render('<polyline points="9 18 15 12 9 6"></polyline>', size: size, color: color, strokeWidth: 2.5);

  static Widget close({double size = 16, Color color = const Color(0xFF181512)}) =>
      _render(
        '<line x1="18" y1="6" x2="6" y2="18"></line>'
        '<line x1="6" y1="6" x2="18" y2="18"></line>',
        size: size,
        color: color,
        strokeWidth: 2.4,
      );

  static Widget eye({double size = 14, Color color = const Color(0xFF1E1B18)}) =>
      _render(
        '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>'
        '<circle cx="12" cy="12" r="3"></circle>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget starFilled({double size = 10, Color color = const Color(0xFFD4AF37)}) {
    final hex = '#${(color.value & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    return SvgPicture.string(
      '<svg viewBox="0 0 24 24" fill="$hex" stroke="none">'
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 '
      '5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
      width: size,
      height: size,
    );
  }

  static Widget bolt({double size = 18, Color color = const Color(0xFFD4AF37)}) =>
      _render(
        '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget truck({double size = 18, Color color = const Color(0xFFD4AF37)}) =>
      _render(
        '<rect x="1" y="3" width="15" height="13"></rect>'
        '<polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>'
        '<circle cx="5.5" cy="18.5" r="2.5"></circle>'
        '<circle cx="18.5" cy="18.5" r="2.5"></circle>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget shield({double size = 18, Color color = const Color(0xFF15803D)}) =>
      _render(
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget whatsApp({double size = 18, Color color = Colors.white}) =>
      _render(
        '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 '
        '8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 '
        '8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget flame({double size = 9, Color color = Colors.white}) =>
      _render(
        '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 '
        '.5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3'
        'a2.5 2.5 0 0 0 2.5 3z"></path>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget boxPackage({double size = 15, Color color = const Color(0xFFFFE699)}) =>
      _render(
        '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8'
        'a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>'
        '<polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>'
        '<line x1="12" y1="22.08" x2="12" y2="12"></line>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget share({double size = 18, Color color = const Color(0xFF181512)}) =>
      _render(
        '<circle cx="18" cy="5" r="3"></circle>'
        '<circle cx="6" cy="12" r="3"></circle>'
        '<circle cx="18" cy="19" r="3"></circle>'
        '<line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>'
        '<line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>',
        size: size,
        color: color,
      );

  static Widget card({double size = 20, Color color = const Color(0xFF8A681F)}) =>
      _render(
        '<rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect>'
        '<line x1="1" y1="10" x2="23" y2="10"></line>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );

  static Widget sparkles({double size = 14, Color color = const Color(0xFFD4AF37)}) =>
      _render(
        '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 '
        '5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>',
        size: size,
        color: color,
        strokeWidth: 2.2,
      );
}
