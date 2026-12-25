import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';

import 'dt_tokens.dart';

/// Material 3 Light & Dark themes for DT Brand's & Jai Hanuman Tex.
class DtTheme {
  DtTheme._();

  static ThemeData light({
    Color primaryGold = DtColors.goldPrimary,
    Color accentGold = DtColors.goldRadiant,
  }) {
    final scheme = ColorScheme(
      brightness: Brightness.light,
      primary: primaryGold,
      onPrimary: Colors.white,
      primaryContainer: DtColors.goldPale,
      onPrimaryContainer: DtColors.obsidian,
      secondary: accentGold,
      onSecondary: DtColors.obsidian,
      secondaryContainer: const Color(0xFFF6EDD4),
      onSecondaryContainer: DtColors.goldDeep,
      tertiary: DtColors.success,
      onTertiary: Colors.white,
      error: DtColors.danger,
      onError: Colors.white,
      errorContainer: DtColors.dangerLight,
      onErrorContainer: DtColors.danger,
      surface: DtColors.bgMain,
      onSurface: DtColors.darkText,
      surfaceContainerLowest: Colors.white,
      surfaceContainerLow: const Color(0xFFFAF8F3),
      surfaceContainer: DtColors.goldPale,
      surfaceContainerHigh: const Color(0xFFF2ECE0),
      surfaceContainerHighest: const Color(0xFFEBE3D3),
      onSurfaceVariant: DtColors.slateText,
      outline: DtColors.softBorder,
      outlineVariant: DtColors.softPlatinum,
      shadow: const Color(0x14181512),
      scrim: const Color(0x66181512),
      inverseSurface: DtColors.obsidian,
      onInverseSurface: DtColors.goldPale,
      inversePrimary: accentGold,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: DtColors.bgMain,
      visualDensity: VisualDensity.standard,
      appBarTheme: const AppBarTheme(
        backgroundColor: DtColors.bgCard,
        foregroundColor: DtColors.obsidian,
        elevation: 0,
        scrolledUnderElevation: 1,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        systemOverlayStyle: SystemUiOverlayStyle.dark,
        titleTextStyle: TextStyle(
          fontSize: 18,
          fontWeight: FontWeight.w700,
          color: DtColors.obsidian,
          letterSpacing: -0.2,
        ),
      ),
      cardTheme: CardThemeData(
        color: DtColors.bgCard,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          side: const BorderSide(color: DtColors.softBorder),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: DtColors.softBorder,
        thickness: 1,
        space: 1,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        hintStyle: const TextStyle(color: DtColors.lightText, fontSize: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          borderSide: const BorderSide(color: DtColors.softBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          borderSide: const BorderSide(color: DtColors.softBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          borderSide: BorderSide(color: primaryGold, width: 1.8),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          borderSide: const BorderSide(color: DtColors.danger),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: DtColors.bgCard,
        indicatorColor: DtColors.goldPale,
        surfaceTintColor: Colors.transparent,
        elevation: 3,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? primaryGold : DtColors.mutedText,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            size: 22,
            color: selected ? primaryGold : DtColors.mutedText,
          );
        }),
      ),
      fontFamily: GoogleFonts.inter().fontFamily,
      textTheme: TextTheme(
        displaySmall: TextStyle(
          fontFamily: GoogleFonts.cinzel().fontFamily,
          fontSize: 26,
          fontWeight: FontWeight.w800,
          color: DtColors.obsidian,
          letterSpacing: -0.2,
        ),
        headlineMedium: TextStyle(
          fontFamily: GoogleFonts.cinzel().fontFamily,
          fontSize: 21,
          fontWeight: FontWeight.w800,
          color: DtColors.obsidian,
          letterSpacing: -0.2,
        ),
        titleLarge: TextStyle(
          fontFamily: GoogleFonts.plusJakartaSans().fontFamily,
          fontSize: 18,
          fontWeight: FontWeight.w700,
          color: DtColors.obsidian,
        ),
        titleMedium: TextStyle(
          fontFamily: GoogleFonts.plusJakartaSans().fontFamily,
          fontSize: 15,
          fontWeight: FontWeight.w600,
          color: DtColors.darkText,
        ),
        bodyLarge: const TextStyle(
          fontSize: 15,
          color: DtColors.midText,
          height: 1.45,
        ),
        bodyMedium: const TextStyle(
          fontSize: 14,
          color: DtColors.slateText,
          height: 1.4,
        ),
        bodySmall: const TextStyle(
          fontSize: 12,
          color: DtColors.mutedText,
        ),
        labelLarge: TextStyle(
          fontFamily: GoogleFonts.inter().fontFamily,
          fontSize: 14,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.1,
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: DtColors.bgCard,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadius.xl)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: DtColors.obsidian,
        contentTextStyle: const TextStyle(color: Colors.white, fontSize: 13),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(DtRadius.sm),
        ),
      ),
    );
  }

  static ThemeData dark({
    Color primaryGold = DtColors.goldRadiant,
    Color accentGold = DtColors.goldLight,
  }) {
    final scheme = ColorScheme(
      brightness: Brightness.dark,
      primary: primaryGold,
      onPrimary: DtColors.obsidianDeep,
      primaryContainer: DtColors.darkCard,
      onPrimaryContainer: DtColors.goldPale,
      secondary: accentGold,
      onSecondary: DtColors.obsidianDeep,
      secondaryContainer: const Color(0xFF3A3125),
      onSecondaryContainer: DtColors.goldPale,
      tertiary: const Color(0xFF22C55E),
      onTertiary: DtColors.obsidianDeep,
      error: const Color(0xFFF87171),
      onError: DtColors.obsidianDeep,
      surface: DtColors.obsidian,
      onSurface: const Color(0xFFF9F6F0),
      surfaceContainerLowest: DtColors.obsidianDeep,
      surfaceContainerLow: const Color(0xFF1D1915),
      surfaceContainer: DtColors.darkSurface,
      surfaceContainerHigh: DtColors.darkCard,
      surfaceContainerHighest: const Color(0xFF352D25),
      onSurfaceVariant: const Color(0xFFCBBFA9),
      outline: const Color(0xFF3E352C),
      outlineVariant: const Color(0xFF2E2720),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: DtColors.obsidian,
      appBarTheme: const AppBarTheme(
        backgroundColor: DtColors.obsidianDeep,
        foregroundColor: DtColors.goldPale,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        systemOverlayStyle: SystemUiOverlayStyle.light,
      ),
      cardTheme: CardThemeData(
        color: DtColors.darkSurface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(DtRadius.md),
          side: const BorderSide(color: Color(0xFF3E352C)),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: DtColors.obsidianDeep,
        indicatorColor: const Color(0xFF3A3125),
        surfaceTintColor: Colors.transparent,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? primaryGold : const Color(0xFFA89F91),
          );
        }),
      ),
    );
  }
}
