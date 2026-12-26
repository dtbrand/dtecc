import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/security/role_policy.dart';
import '../../core/services/native_services.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_original_footers.dart';
import '../../design_system/components/dt_original_headers.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/user.dart';

class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  bool _biometricEnabled = false;
  bool _biometricSupported = false;

  @override
  void initState() {
    super.initState();
    _initBiometrics();
  }

  Future<void> _initBiometrics() async {
    final supported = await NativeServices.canUseBiometrics();
    final enabled = await ref.read(sessionStorageProvider).isBiometricEnabled();
    if (!mounted) return;
    setState(() {
      _biometricSupported = supported;
      _biometricEnabled = enabled;
    });
  }

  @override
  Widget build(BuildContext context) {
    final authAsync = ref.watch(authProvider);
    final user = authAsync.value;
    final cartUnits = ref.watch(cartProvider.select((c) => c.totalUnits));
    final wishCount = ref.watch(wishlistProvider.select((w) => w.length));
    final locale = ref.watch(localeProvider);
    final loc = AppLocalizations.of(context);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const DtOriginalTopTicker(),
            const DtOriginalHeader1(showBackButton: true),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => ref.read(authProvider.notifier).refreshSession(),
                child: ListView(
                  padding: EdgeInsets.zero,
                  children: [
                    Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        children: [
            // Hero Profile Card
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                gradient: DtColors.obsidianGoldGradient,
                borderRadius: BorderRadius.circular(DtRadius.lg),
                border: Border.all(color: DtColors.goldPrimary),
              ),
              child: user == null
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text("Welcome to DT Brand's",
                            style: TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.w800)),
                        const SizedBox(height: 4),
                        const Text(
                          'Sign in for order tracking, saved addresses, and B2B Wholesale / Reseller pricing.',
                          style: TextStyle(color: DtColors.goldPale, fontSize: 12.5),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: DtGoldButton(
                                label: loc.tr('sign_in'),
                                height: 42,
                                onPressed: () => context.push('/auth?tab=login'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: DtPalePillButton(
                                label: loc.tr('register'),
                                onPressed: () => context.push('/auth?tab=register'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundColor: DtColors.goldRadiant,
                              child: Text(
                                user.name.isNotEmpty ? user.name[0].toUpperCase() : 'D',
                                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: DtColors.obsidianDeep),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(user.name,
                                      style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800)),
                                  Text(user.phone.isNotEmpty ? user.phone : user.email,
                                      style: const TextStyle(color: DtColors.goldPale, fontSize: 12.5)),
                                  const SizedBox(height: 4),
                                  Wrap(
                                    spacing: 6,
                                    children: [
                                      DtStatusPill.gold(user.role.label.toUpperCase()),
                                      if (user.isPendingApproval)
                                        DtStatusPill.warning(loc.tr('pending_approval')),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        if (user.role.isB2b && user.isApproved) ...[
                          const SizedBox(height: 12),
                          DtGoldButton(
                            label: 'Open ${user.role.label} Dashboard',
                            height: 40,
                            onPressed: () => context.push('/${user.role.apiValue}'),
                          ),
                        ],
                      ],
                    ),
            ),
            const SizedBox(height: 14),
            // Quick Stats Row
            Row(
              children: [
                Expanded(child: _statTile('Bag Items', '$cartUnits', Icons.shopping_bag_outlined, () => context.go('/cart'))),
                const SizedBox(width: 10),
                Expanded(child: _statTile('Wishlist', '$wishCount', Icons.favorite_border_rounded, () => context.push('/wishlist'))),
                const SizedBox(width: 10),
                Expanded(child: _statTile('Orders', 'View', Icons.receipt_long_outlined, () => context.push('/orders'))),
              ],
            ),
            const SizedBox(height: 16),
            _sectionCard('Orders & Shopping', [
              _tile(Icons.receipt_long_outlined, loc.tr('my_orders'), () => context.push('/orders')),
              _tile(Icons.local_shipping_outlined, loc.tr('track_order'), () => context.push('/track')),
              _tile(Icons.compare_arrows_rounded, loc.tr('compare'), () => context.push('/compare')),
              _tile(Icons.notifications_none_rounded, loc.tr('notifications'), () => context.push('/notifications')),
            ]),
            const SizedBox(height: 12),
            _sectionCard('B2B Trade Portals', [
              _tile(Icons.inventory_2_outlined, loc.tr('wholesale_portal'), () => context.push('/wholesale')),
              _tile(Icons.trending_up_rounded, loc.tr('reseller_portal'), () => context.push('/reseller')),
              _tile(Icons.storefront_outlined, loc.tr('retailer_portal'), () => context.push('/retailer')),
              if (user?.role == UserRole.admin)
                _tile(Icons.admin_panel_settings_outlined, loc.tr('admin_controls'), () => context.push('/admin-mobile')),
            ]),
            const SizedBox(height: 12),
            _sectionCard('Preferences & Security', [
              ListTile(
                leading: const Icon(Icons.language_rounded, color: DtColors.goldPrimary),
                title: Text(loc.tr('language'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                subtitle: Text(AppLocalizations.languageLabel(locale.languageCode)),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: _showLanguagePicker,
              ),
              if (_biometricSupported && user != null)
                SwitchListTile(
                  secondary: const Icon(Icons.fingerprint_rounded, color: DtColors.goldPrimary),
                  title: Text(loc.tr('biometric_lock'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  subtitle: const Text('Unlock existing session with biometrics', style: TextStyle(fontSize: 12)),
                  value: _biometricEnabled,
                  activeThumbColor: DtColors.goldPrimary,
                  onChanged: (val) async {
                    if (val) {
                      final ok = await NativeServices.authenticateBiometric();
                      if (!ok) return;
                    }
                    await ref.read(sessionStorageProvider).setBiometricEnabled(val);
                    if (mounted) setState(() => _biometricEnabled = val);
                  },
                ),
              if (user != null) ...[
                _tile(Icons.edit_outlined, 'Edit Profile & GSTIN', () => _showEditProfileSheet(user)),
                _tile(Icons.lock_reset_rounded, 'Change Password', _showChangePasswordSheet),
                _tile(Icons.location_on_outlined, 'Saved Addresses', () => _showAddressesSheet(user)),
                _tile(Icons.link_rounded, 'Personal Referral Link', _showPersonalLinkSheet),
              ],
            ]),
            const SizedBox(height: 12),
            _sectionCard('Support & Policies', [
              _tile(Icons.auto_awesome_rounded, loc.tr('ai_assistant'), () => context.push('/ai-help')),
              _tile(Icons.info_outline_rounded, 'About DT Brand\'s', () => context.push('/policy/about')),
              _tile(Icons.local_shipping_outlined, 'Shipping & Exchange Policy', () => context.push('/policy/shipping')),
              _tile(Icons.privacy_tip_outlined, 'Privacy Policy', () => context.push('/policy/privacy')),
              _tile(Icons.gavel_rounded, 'Terms & Conditions', () => context.push('/policy/terms')),
              _tile(Icons.support_agent_rounded, 'Contact Surat Desk', () => context.push('/policy/contact')),
            ]),
            if (user != null) ...[
              const SizedBox(height: 16),
              DtDarkButton(
                label: loc.tr('logout'),
                icon: Icons.logout_rounded,
                onPressed: () async {
                  await ref.read(authProvider.notifier).logout();
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Signed out securely. Session cache cleared.')),
                    );
                  }
                },
              ),
              const SizedBox(height: 10),
              Center(
                child: TextButton(
                  onPressed: () => _confirmDeleteAccount(context),
                  child: Text(
                    loc.tr('delete_account'),
                    style: const TextStyle(color: DtColors.danger, fontSize: 12.5, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
                        ],
                      ),
                    ),
                    const DtOriginalMasterFooter(),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _statTile(String label, String val, IconData icon, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: DtColors.bgCard,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: DtColors.softBorder),
        ),
        child: Column(
          children: [
            Icon(icon, color: DtColors.goldPrimary, size: 22),
            const SizedBox(height: 4),
            Text(val, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
            Text(label, style: const TextStyle(fontSize: 11, color: DtColors.mutedText)),
          ],
        ),
      ),
    );
  }

  Widget _sectionCard(String title, List<Widget> children) {
    return Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: Text(
              title.toUpperCase(),
              style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: DtColors.goldPrimary, letterSpacing: 0.9),
            ),
          ),
          ...children,
        ],
      ),
    );
  }

  Widget _tile(IconData icon, String title, VoidCallback onTap) {
    return ListTile(
      leading: Icon(icon, color: DtColors.goldPrimary, size: 21),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
      trailing: const Icon(Icons.chevron_right_rounded, color: DtColors.mutedText),
      onTap: onTap,
    );
  }

  void _showLanguagePicker() {
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text('Select Language', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            ),
            for (final code in ['en', 'hi', 'gu'])
              ListTile(
                title: Text(AppLocalizations.languageLabel(code)),
                trailing: ref.read(localeProvider).languageCode == code
                    ? const Icon(Icons.check_rounded, color: DtColors.goldPrimary)
                    : null,
                onTap: () {
                  ref.read(localeProvider.notifier).setLocale(code);
                  Navigator.pop(ctx);
                },
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _showEditProfileSheet(AppUser user) async {
    final nameCtrl = TextEditingController(text: user.name);
    final emailCtrl = TextEditingController(text: user.email);
    final companyCtrl = TextEditingController(text: user.companyName ?? '');
    final gstCtrl = TextEditingController(text: user.gstNumber ?? '');
    final cityCtrl = TextEditingController(text: user.city ?? '');
    final stateCtrl = TextEditingController(text: user.state ?? '');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.viewInsetsOf(ctx).bottom + 20),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Edit Profile & GSTIN', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
              const SizedBox(height: 12),
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
              const SizedBox(height: 10),
              TextField(controller: emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email')),
              const SizedBox(height: 10),
              TextField(controller: companyCtrl, decoration: const InputDecoration(labelText: 'Business / Shop Name')),
              const SizedBox(height: 10),
              TextField(controller: gstCtrl, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'GSTIN')),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(child: TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City'))),
                  const SizedBox(width: 10),
                  Expanded(child: TextField(controller: stateCtrl, decoration: const InputDecoration(labelText: 'State'))),
                ],
              ),
              const SizedBox(height: 16),
              DtGoldButton(
                label: 'Save Profile',
                onPressed: () async {
                  final messenger = ScaffoldMessenger.of(context);
                  Navigator.pop(ctx);
                  try {
                    final updated = await ref.read(authRepositoryProvider).updateProfile(
                          name: nameCtrl.text,
                          email: emailCtrl.text,
                          companyName: companyCtrl.text,
                          gstNumber: gstCtrl.text,
                          city: cityCtrl.text,
                          state: stateCtrl.text,
                        );
                    ref.read(authProvider.notifier).setUser(updated);
                    messenger.showSnackBar(const SnackBar(content: Text('Profile updated.')));
                  } catch (e) {
                    messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))));
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showChangePasswordSheet() {
    final currentCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.viewInsetsOf(ctx).bottom + 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Change Password', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(controller: currentCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Current Password')),
            const SizedBox(height: 10),
            TextField(controller: newCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'New Password (min 6 chars)')),
            const SizedBox(height: 16),
            DtGoldButton(
              label: 'Update Password',
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                if (newCtrl.text.length < 6) {
                  messenger.showSnackBar(const SnackBar(content: Text('New password must be at least 6 characters.')));
                  return;
                }
                Navigator.pop(ctx);
                try {
                  final msg = await ref.read(authRepositoryProvider).changePassword(
                        currentPassword: currentCtrl.text,
                        newPassword: newCtrl.text,
                      );
                  messenger.showSnackBar(SnackBar(content: Text(msg)));
                } catch (e) {
                  messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))));
                }
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showPersonalLinkSheet() async {
    final link = await ref.read(authRepositoryProvider).getPersonalLink();
    if (!mounted) return;
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: link == null
              ? const Text('No personal referral link is active for this account yet.')
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Personal Invite & Referral Link', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 8),
                    SelectableText(link.url, style: const TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 12),
                    Text('Clicks: ${link.clicks}  •  Signups: ${link.signups}  •  Orders: ${link.orders}'),
                    const SizedBox(height: 14),
                    DtGoldButton(
                      label: 'Share Invite Link',
                      icon: Icons.share_outlined,
                      onPressed: () => NativeServices.shareProduct(
                        text: "Shop authentic Surat ethnic wear at DT Brand's: ${link.url}",
                        subject: "DT Brand's Invite",
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }

  Future<void> _showAddressesSheet(AppUser user) async {
    final addrs = await ref.read(authRepositoryProvider).getAddresses();
    if (!mounted) return;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Expanded(child: Text('Saved Addresses', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
                  TextButton.icon(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _showAddAddressDialog(user);
                    },
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Add New'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              if (addrs.isEmpty)
                const Text('No saved addresses yet.', style: TextStyle(color: DtColors.mutedText))
              else
                for (final a in addrs)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      a.isDefault ? Icons.star_rounded : Icons.location_on_outlined,
                      color: DtColors.goldPrimary,
                    ),
                    title: Text('${a.label} — ${a.fullName}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${a.addressLine}, ${a.city}, ${a.state} - ${a.pincode}'),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (!a.isDefault)
                          IconButton(
                            tooltip: 'Set Default',
                            icon: const Icon(Icons.check_circle_outline, color: DtColors.success),
                            onPressed: () async {
                              await ref.read(authRepositoryProvider).setDefaultAddress(a.id);
                              if (ctx.mounted) Navigator.pop(ctx);
                            },
                          ),
                        IconButton(
                          icon: const Icon(Icons.delete_outline, color: DtColors.danger),
                          onPressed: () async {
                            await ref.read(authRepositoryProvider).deleteAddress(a.id);
                            if (ctx.mounted) Navigator.pop(ctx);
                          },
                        ),
                      ],
                    ),
                  ),
            ],
          ),
        ),
      ),
    );
  }

  void _showAddAddressDialog(AppUser user) {
    final nameCtrl = TextEditingController(text: user.name);
    final phoneCtrl = TextEditingController(text: user.phone);
    final addrCtrl = TextEditingController();
    final cityCtrl = TextEditingController(text: user.city ?? '');
    final stateCtrl = TextEditingController(text: user.state ?? 'Gujarat');
    final pinCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Delivery Address'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
              const SizedBox(height: 8),
              TextField(controller: phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile')),
              const SizedBox(height: 8),
              TextField(controller: addrCtrl, decoration: const InputDecoration(labelText: 'Address Line')),
              const SizedBox(height: 8),
              TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City')),
              const SizedBox(height: 8),
              TextField(controller: stateCtrl, decoration: const InputDecoration(labelText: 'State')),
              const SizedBox(height: 8),
              TextField(controller: pinCtrl, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Pincode', counterText: '')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              Navigator.pop(ctx);
              try {
                await ref.read(authRepositoryProvider).saveAddress(
                      UserAddress(
                        id: 0,
                        fullName: nameCtrl.text,
                        phone: phoneCtrl.text,
                        addressLine: addrCtrl.text,
                        city: cityCtrl.text,
                        state: stateCtrl.text,
                        pincode: pinCtrl.text,
                      ),
                    );
                messenger.showSnackBar(const SnackBar(content: Text('Address saved.')));
              } catch (e) {
                messenger.showSnackBar(SnackBar(content: Text(e.toString())));
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  void _confirmDeleteAccount(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request Account Deletion?'),
        content: const Text(
          'This will submit a deletion request to DT Brand\'s and clear your local session. Completed invoices may be retained for GST compliance.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: DtColors.danger),
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              Navigator.pop(ctx);
              try {
                final msg = await ref.read(authRepositoryProvider).requestAccountDeletion();
                ref.read(authProvider.notifier).refreshSession();
                messenger.showSnackBar(SnackBar(content: Text(msg)));
              } catch (e) {
                messenger.showSnackBar(
                  SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))),
                );
              }
            },
            child: const Text('Confirm Deletion'),
          ),
        ],
      ),
    );
  }
}
