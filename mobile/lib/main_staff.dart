import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'main.dart';

/// Separate authorized staff/admin CRM flavor entry point.
/// Build with: flutter build apk --release -t lib/main_staff.dart --dart-define=DT_STAFF_FLAVOR=true
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: DtBrandsApp(staffFlavor: true)));
}
