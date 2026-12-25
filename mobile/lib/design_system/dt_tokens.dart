import 'package:flutter/material.dart';

/// Master design tokens extracted verbatim from dtecc/assets/css/main.css
/// and DT_BRAND_MASTER_DESIGN_SYSTEM.md.
class DtColors {
  DtColors._();

  // Primary Heritage Luxury Gold Palette
  static const Color goldPrimary = Color(0xFF8A681F);
  static const Color goldDark = Color(0xFF705114);
  static const Color goldDeep = Color(0xFF5A4210);
  static const Color goldRadiant = Color(0xFFD4AF37);
  static const Color goldAccent = Color(0xFFC5A859);
  static const Color goldLight = Color(0xFFE6CA65);
  static const Color goldPale = Color(0xFFFAF5E8);
  static const Color goldBorder = Color(0xFFD4AF37);
  static const Color goldBorderDark = Color(0xFF8A681F);

  // Velvet Obsidian & Dark Tones
  static const Color obsidian = Color(0xFF181512);
  static const Color obsidianDeep = Color(0xFF14110E);
  static const Color darkSurface = Color(0xFF221D18);
  static const Color darkCard = Color(0xFF2A241E);

  // Text Hierarchy
  static const Color darkText = Color(0xFF111827);
  static const Color midText = Color(0xFF1F2937);
  static const Color slateText = Color(0xFF4B5563);
  static const Color mutedText = Color(0xFF64748B);
  static const Color lightText = Color(0xFF9CA3AF);

  // Semantic Status Tokens
  static const Color success = Color(0xFF15803D);
  static const Color successLight = Color(0xFFDCFCE7);
  static const Color warning = Color(0xFFB45309);
  static const Color warningLight = Color(0xFFFEF3C7);
  static const Color danger = Color(0xFFDC2626);
  static const Color dangerLight = Color(0xFFFEF2F2);
  static const Color info = Color(0xFF1D4ED8);
  static const Color infoLight = Color(0xFFEFF6FF);

  // Backgrounds & Borders
  static const Color bgMain = Color(0xFFFDFBF7);
  static const Color bgCard = Color(0xFFFFFFFF);
  static const Color softBorder = Color(0xFFE5E7EB);
  static const Color softPlatinum = Color(0xFFE2E8F0);

  // WhatsApp official green
  static const Color whatsapp = Color(0xFF15803D);

  // Primary Gold Gradient
  static const LinearGradient goldGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [goldPrimary, goldRadiant],
  );

  static const LinearGradient obsidianGoldGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [obsidianDeep, darkCard],
  );

  static const LinearGradient paleGoldGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [goldPale, Color(0xFFF3E7C6)],
  );
}

class DtSpacing {
  DtSpacing._();
  static const double xxs = 4;
  static const double xs = 8;
  static const double sm = 12;
  static const double md = 16;
  static const double lg = 20;
  static const double xl = 24;
  static const double xxl = 32;
}

class DtRadius {
  DtRadius._();
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double pill = 999;
}

class DtBreakpoints {
  DtBreakpoints._();
  static const double compact = 360;
  static const double phone = 600;
  static const double tablet = 768;
  static const double desktop = 1024;

  static int gridColumns(double width) {
    if (width >= desktop) return 4;
    if (width >= tablet) return 3;
    if (width >= compact) return 2;
    return 2;
  }

  static int kpiColumns(double width) {
    if (width >= desktop) return 4;
    if (width >= phone) return 2;
    return 2;
  }
}
