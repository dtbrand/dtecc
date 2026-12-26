import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/security/role_policy.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';

/// Admin-only mobile configuration and notification broadcast control panel.
/// Strictly gated by UserRole.admin on both client and server.
class AdminMobileControlsScreen extends ConsumerStatefulWidget {
  const AdminMobileControlsScreen({super.key});

  @override
  ConsumerState<AdminMobileControlsScreen> createState() =>
      _AdminMobileControlsScreenState();
}

class _AdminMobileControlsScreenState extends ConsumerState<AdminMobileControlsScreen> {
  final _minVerCtrl = TextEditingController(text: '1.0.0');
  final _recVerCtrl = TextEditingController(text: '1.0.0');
  final _maintMsgCtrl = TextEditingController();
  final _primaryColorCtrl = TextEditingController(text: '#8A681F');
  final _accentColorCtrl = TextEditingController(text: '#D4AF37');
  bool _maintenanceMode = false;
  bool _flagImageSearch = true;
  bool _flagAiHelp = true;
  bool _flagCod = true;
  bool _flagB2bPortals = true;
  bool _saving = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (ref.read(userRoleProvider) != UserRole.admin) {
      setState(() => _loading = false);
      return;
    }
    try {
      final cfg = await ref.read(adminMobileRepositoryProvider).getConfig();
      if (!mounted) return;
      setState(() {
        _minVerCtrl.text = cfg.minVersion;
        _recVerCtrl.text = cfg.recommendedVersion;
        _maintenanceMode = cfg.maintenanceMode;
        _maintMsgCtrl.text = cfg.maintenanceMessage;
        _primaryColorCtrl.text = cfg.primaryGoldHex;
        _accentColorCtrl.text = cfg.accentGoldHex;
        _flagImageSearch = cfg.featureFlags['image_search'] ?? true;
        _flagAiHelp = cfg.featureFlags['ai_help'] ?? true;
        _flagCod = cfg.featureFlags['cod_enabled'] ?? true;
        _flagB2bPortals = cfg.featureFlags['b2b_portals'] ?? true;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _minVerCtrl.dispose();
    _recVerCtrl.dispose();
    _maintMsgCtrl.dispose();
    _primaryColorCtrl.dispose();
    _accentColorCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final role = ref.watch(userRoleProvider);
    if (role != UserRole.admin) {
      return Scaffold(
        appBar: AppBar(title: const Text('Admin Mobile Controls')),
        body: const DtEmptyState(
          icon: Icons.admin_panel_settings_outlined,
          title: 'Admin authorization required',
          subtitle: 'Mobile configuration controls are restricted strictly to authenticated staff admins.',
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Admin Mobile Controls')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: DtColors.goldPrimary))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Text('App Version & Maintenance', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                TextField(controller: _minVerCtrl, decoration: const InputDecoration(labelText: 'Minimum Supported Version')),
                const SizedBox(height: 10),
                TextField(controller: _recVerCtrl, decoration: const InputDecoration(labelText: 'Recommended Version')),
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Maintenance Mode', style: TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: const Text('Display maintenance notice to mobile shoppers'),
                  value: _maintenanceMode,
                  activeThumbColor: DtColors.danger,
                  onChanged: (v) => setState(() => _maintenanceMode = v),
                ),
                TextField(
                  controller: _maintMsgCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Maintenance Notice Message'),
                ),
                const SizedBox(height: 18),
                const Text('Theme Tokens', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(child: TextField(controller: _primaryColorCtrl, decoration: const InputDecoration(labelText: 'Primary Hex'))),
                    const SizedBox(width: 10),
                    Expanded(child: TextField(controller: _accentColorCtrl, decoration: const InputDecoration(labelText: 'Accent Hex'))),
                  ],
                ),
                const SizedBox(height: 18),
                const Text('Feature Flags', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Visual Image Search'),
                  value: _flagImageSearch,
                  activeThumbColor: DtColors.goldPrimary,
                  onChanged: (v) => setState(() => _flagImageSearch = v),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('AI Concierge Widget'),
                  value: _flagAiHelp,
                  activeThumbColor: DtColors.goldPrimary,
                  onChanged: (v) => setState(() => _flagAiHelp = v),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Cash on Delivery (COD)'),
                  value: _flagCod,
                  activeThumbColor: DtColors.goldPrimary,
                  onChanged: (v) => setState(() => _flagCod = v),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('B2B Trade Portals'),
                  value: _flagB2bPortals,
                  activeThumbColor: DtColors.goldPrimary,
                  onChanged: (v) => setState(() => _flagB2bPortals = v),
                ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    Expanded(
                      child: DtDarkButton(
                        label: 'Save Draft',
                        isLoading: _saving,
                        onPressed: () => _save(publish: false),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DtGoldButton(
                        label: 'Publish Live',
                        isLoading: _saving,
                        onPressed: () => _save(publish: true),
                      ),
                    ),
                  ],
                ),
              ],
            ),
    );
  }

  Future<void> _save({required bool publish}) async {
    setState(() => _saving = true);
    try {
      final msg = await ref.read(adminMobileRepositoryProvider).saveConfig(
            minVersion: _minVerCtrl.text,
            recommendedVersion: _recVerCtrl.text,
            maintenanceMode: _maintenanceMode,
            maintenanceMessage: _maintMsgCtrl.text,
            primaryColor: _primaryColorCtrl.text,
            accentColor: _accentColorCtrl.text,
            featureFlags: {
              'image_search': _flagImageSearch,
              'ai_help': _flagAiHelp,
              'cod_enabled': _flagCod,
              'b2b_portals': _flagB2bPortals,
            },
            publish: publish,
          );
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }
}
