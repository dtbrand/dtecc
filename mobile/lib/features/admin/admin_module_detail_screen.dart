import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_headers.dart';

/// Real server-backed read-only inspector for each of the 23 authorized Staff Admin modules.
/// Never displays fake metrics or performs destructive actions without explicit confirmation.
class AdminModuleDetailScreen extends ConsumerWidget {
  const AdminModuleDetailScreen({
    super.key,
    required this.title,
    required this.sourcePhp,
    required this.apiEndpoint,
  });

  final String title;
  final String sourcePhp;
  final String apiEndpoint;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    if (!session.adminAuthenticated) {
      return Scaffold(
        backgroundColor: DtColors.obsidianDeep,
        body: Center(
          child: Text(
            'Staff sign-in required.',
            style: GoogleFonts.inter(color: DtColors.goldAccentText, fontWeight: FontWeight.w700),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: FutureBuilder<Map<String, dynamic>>(
              future: ref.read(dtApiClientProvider).getJson(apiEndpoint),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator(color: DtColors.darkGold));
                }
                if (snap.hasError) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'Unable to load $apiEndpoint (auth/RBAC or network error).',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(color: DtColors.crimson, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 10),
                          DtPaleButton(
                            label: 'Back',
                            onPressed: () => Navigator.of(ctx).maybePop(),
                          ),
                        ],
                      ),
                    ),
                  );
                }

                final data = snap.data ?? const <String, dynamic>{};
                final entries = data.entries.toList();
                return ListView(
                  padding: const EdgeInsets.all(14),
                  children: [
                    Text(
                      title.toUpperCase(),
                      style: GoogleFonts.cinzel(
                        color: DtColors.darkGold,
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Source: $sourcePhp • API: $apiEndpoint (Read-Only)',
                      style: GoogleFonts.inter(color: DtColors.lightText, fontSize: 11),
                    ),
                    const SizedBox(height: 12),
                    if (entries.isEmpty)
                      Text(
                        'Endpoint returned empty payload.',
                        style: GoogleFonts.inter(color: DtColors.midText),
                      )
                    else
                      for (final e in entries)
                        Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: DtColors.softPlatinum),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                e.key,
                                style: GoogleFonts.inter(
                                  color: DtColors.darkGold,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                _summarizeValue(e.value),
                                style: GoogleFonts.inter(
                                  color: DtColors.bodyText,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  static String _summarizeValue(dynamic v) {
    if (v == null) return 'null';
    if (v is List) return '${v.length} record(s)';
    if (v is Map) return '${v.length} field(s): ${v.keys.take(6).join(', ')}';
    final s = v.toString();
    return s.length > 240 ? '${s.substring(0, 240)}…' : s;
  }
}
