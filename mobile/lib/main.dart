import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import 'app/dt_router.dart';
import 'design_system/dt_tokens.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: DtColors.obsidianDeep,
    ),
  );
  runApp(const ProviderScope(child: DtBrandsApp(staffFlavor: false)));
}

class DtBrandsApp extends StatelessWidget {
  const DtBrandsApp({super.key, required this.staffFlavor});
  final bool staffFlavor;

  @override
  Widget build(BuildContext context) {
    final router = createDtRouter(staffFlavor: staffFlavor);
    return MaterialApp.router(
      title: staffFlavor ? "DT Brand's Staff CRM" : "DT Brand's",
      debugShowCheckedModeBanner: false,
      routerConfig: router,
      theme: ThemeData(
        useMaterial3: false, // Preserve exact DT Brand styling, zero Material 3 redesign
        scaffoldBackgroundColor: DtColors.offWhite,
        primaryColor: DtColors.darkGold,
        colorScheme: const ColorScheme.light(
          primary: DtColors.darkGold,
          secondary: DtColors.goldRadiant,
          surface: DtColors.white,
          error: DtColors.crimson,
        ),
        textTheme: GoogleFonts.interTextTheme().apply(
          bodyColor: DtColors.darkText,
          displayColor: DtColors.headingInk,
        ),
      ),
    );
  }
}
