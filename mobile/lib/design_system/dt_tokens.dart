import 'package:flutter/material.dart';

/// Frozen original DT Brand's & Jai Hanuman Tex design tokens.
/// Source of truth:
/// - assets/css/home.css
/// - assets/css/shop.css
/// - assets/css/singleproduct.css
/// - assets/css/dt-shared-tokens.css
/// - includes/header.php, shopheader.php, singleproductheader.php
/// - includes/homebottomfooter.php, shopfooter.php, singleproductbottomfooter.php
/// - manifest.json (#14110E)
class DtColors {
  DtColors._();

  // Brand gold palette
  static const Color darkGold = Color(0xFF8A681F);
  static const Color deepGold = Color(0xFF6F5218);
  static const Color goldLight = Color(0xFFB8921F);
  static const Color goldRadiant = Color(0xFFD4AF37);
  static const Color goldBright = Color(0xFFE6CA65);
  static const Color goldDeepGrad = Color(0xFFB8860B);
  static const Color goldAccentText = Color(0xFFF5D77F);
  static const Color goldTickerHighlight = Color(0xFFFFE699);
  static const Color goldSubnavStart = Color(0xFF7A5B18);
  static const Color goldSubnavMid = Color(0xFF9C7724);
  static const Color goldSubnavBorder = Color(0xFF5C4310);
  static const Color tickerStart = Color(0xFF705114);
  static const Color tickerMid = Color(0xFF8E6B1F);
  static const Color goldPale = Color(0xFFF5EDD6);
  static const Color goldPaleSoft = Color(0xFFFAF5E8);
  static const Color goldPaleWarm = Color(0xFFFAF3E0);
  static const Color goldBorderLight = Color(0x478A681F); // rgba(138,104,31,0.28)
  static const Color goldBorderPdp = Color(0x408A681F); // rgba(138,104,31,0.25)

  // Surfaces & neutrals
  static const Color white = Color(0xFFFFFFFF);
  static const Color creamBg = Color(0xFFFCFBF8);
  static const Color offWhite = Color(0xFFF8F6F0);
  static const Color offWhite2 = Color(0xFFF2EFE8);
  static const Color offWhite3 = Color(0xFFEAE7DF);
  static const Color softPlatinum = Color(0xFFE5E3DE);
  static const Color platinum = Color(0xFFE2E8F0);
  static const Color obsidian = Color(0xFF181512);
  static const Color obsidianDeep = Color(0xFF14110E); // manifest background_color/theme_color
  static const Color obsidianMid = Color(0xFF221D18);
  static const Color obsidianGradEnd = Color(0xFF2A241E);

  // Typography colors (TailAdmin / DT Brand high-contrast)
  static const Color headingInk = Color(0xFF111827);
  static const Color darkText = Color(0xFF24211C);
  static const Color bodyText = Color(0xFF334155);
  static const Color midText = Color(0xFF5A5348);
  static const Color lightText = Color(0xFF64748B);
  static const Color mutedWarm = Color(0xFF9A9490);
  static const Color navInactive = Color(0xFFA89F91);

  // Semantic statuses
  static const Color emerald = Color(0xFF15803D);
  static const Color emeraldBright = Color(0xFF16A34A);
  static const Color emeraldBg = Color(0xFFDCFCE7);
  static const Color saveBannerBgStart = Color(0xFFECFDF5);
  static const Color saveBannerBgEnd = Color(0xFFFEF3C7);
  static const Color saveBannerPct = Color(0xFF065F46);
  static const Color saveBannerAmt = Color(0xFF92400E);
  static const Color whatsAppGreen = Color(0xFF25D366);
  static const Color whatsAppDark = Color(0xFF128C7E);
  static const Color amber = Color(0xFFB45309);
  static const Color amberBg = Color(0xFFFEF3C7);
  static const Color crimson = Color(0xFFDC2626);
  static const Color crimsonBg = Color(0xFFFEF2F2);
  static const Color infoBlue = Color(0xFF1D4ED8);
  static const Color infoBlueBg = Color(0xFFEFF6FF);

  // Floating glass overlays (Wave 45 / Wave 241)
  static const Color ratingPillBg = Color(0xB8181512); // rgba(24,21,18,0.72)
  static const Color ratingPillText = Color(0xFFFFFBEB);
  static const Color pricePillBg = Color(0x9412100D); // rgba(18,16,13,0.58)
}

class DtGradients {
  DtGradients._();

  static const LinearGradient goldButton = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [DtColors.goldDeepGrad, DtColors.goldRadiant, DtColors.goldBright],
    stops: [0.0, 0.5, 1.0],
  );

  static const LinearGradient darkHeroButton = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [DtColors.obsidian, DtColors.obsidianGradEnd],
  );

  static const LinearGradient emeraldWhatsApp = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [DtColors.emerald, DtColors.emeraldBright],
  );

  static const LinearGradient subnavGold = LinearGradient(
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
    colors: [
      DtColors.goldSubnavStart,
      DtColors.goldSubnavMid,
      DtColors.goldSubnavStart,
    ],
  );

  static const LinearGradient tickerGold = LinearGradient(
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
    colors: [DtColors.tickerStart, DtColors.tickerMid, DtColors.tickerStart],
  );

  static const LinearGradient smartNavBg = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [DtColors.obsidianMid, DtColors.obsidianDeep],
  );

  static const LinearGradient saveBanner = LinearGradient(
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
    colors: [DtColors.saveBannerBgStart, DtColors.saveBannerBgEnd],
  );
}

class DtRadii {
  DtRadii._();
  static const double sm = 6;
  static const double md = 10;
  static const double lg = 12;
  static const double card = 14;
  static const double modal = 16;
  static const double sheetTop = 22;
  static const double smartBar = 30;
  static const double pill = 999;
}

class DtBreakpoints {
  DtBreakpoints._();
  static const double compact = 360;
  static const double mobileMax = 767;
  static const double tablet = 768;
  static const double desktopNav = 1024;
  static const double wide = 1280;
}

class DtDurations {
  DtDurations._();
  static const Duration fast = Duration(milliseconds: 200);
  static const Duration modal = Duration(milliseconds: 300);
  static const Duration bottomBarHide = Duration(milliseconds: 280);
  static const Duration tickerStep = Duration(milliseconds: 450);
  static const Duration conicRotate = Duration(milliseconds: 2500);
  static const Duration qrLaser = Duration(milliseconds: 2200);
  static const Duration reelSpin = Duration(milliseconds: 4000);
}
