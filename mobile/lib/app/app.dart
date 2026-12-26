import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/localization/app_localizations.dart';
import '../design_system/dt_theme.dart';
import '../design_system/dt_tokens.dart';
import 'providers.dart';
import 'router.dart';

class DtBrandApp extends ConsumerStatefulWidget {
  const DtBrandApp({super.key});

  @override
  ConsumerState<DtBrandApp> createState() => _DtBrandAppState();
}

class _DtBrandAppState extends ConsumerState<DtBrandApp> {
  late final _router = createAppRouter();

  @override
  Widget build(BuildContext context) {
    final locale = ref.watch(localeProvider);
    final isDark = ref.watch(darkModeProvider);
    final remoteConfig = ref.watch(mobileConfigProvider).value;

    final primaryGold = _parseHex(remoteConfig?.primaryGoldHex) ?? DtColors.goldPrimary;
    final accentGold = _parseHex(remoteConfig?.accentGoldHex) ?? DtColors.goldRadiant;

    return MaterialApp.router(
      title: "DT Brand's & Jai Hanuman Tex",
      debugShowCheckedModeBanner: false,
      theme: DtTheme.light(primaryGold: primaryGold, accentGold: accentGold),
      darkTheme: DtTheme.dark(primaryGold: accentGold, accentGold: DtColors.goldLight),
      themeMode: isDark ? ThemeMode.dark : ThemeMode.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: _router,
      builder: (context, child) {
        if (remoteConfig?.maintenanceMode == true) {
          return Scaffold(
            backgroundColor: DtColors.obsidianDeep,
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Image.asset('assets/images/icon-192.png', width: 72, height: 72),
                    const SizedBox(height: 16),
                    const Text(
                      'Scheduled Maintenance',
                      style: TextStyle(color: DtColors.goldRadiant, fontSize: 22, fontWeight: FontWeight.w900),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      remoteConfig!.maintenanceMessage.isNotEmpty
                          ? remoteConfig.maintenanceMessage
                          : "DT Brand's is upgrading our catalogue servers. We'll be right back shortly.",
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: DtColors.goldPale, fontSize: 14),
                    ),
                  ],
                ),
              ),
            ),
          );
        }
        return child ?? const SizedBox.shrink();
      },
    );
  }

  Color? _parseHex(String? hex) {
    if (hex == null || hex.trim().isEmpty) return null;
    final clean = hex.replaceAll('#', '').trim();
    if (clean.length != 6) return null;
    final val = int.tryParse('FF$clean', radix: 16);
    return val != null ? Color(val) : null;
  }
}
