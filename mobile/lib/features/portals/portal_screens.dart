import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/models/dt_models.dart';
import '../../core/state/dt_providers.dart';
import '../../design_system/dt_luxury_widgets.dart';
import '../../design_system/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../shared/chrome/dt_headers.dart';

/// Shared role-gated B2B portal screen for Reseller, Retailer, and Wholesale.
/// Backed by real `/api/{rolePath}.php` actions.
/// Never fabricates wallet balances, CRM leads, orders, or approval states.
class B2bPortalScreen extends ConsumerStatefulWidget {
  const B2bPortalScreen({
    super.key,
    required this.rolePath, // 'reseller' | 'retailer' | 'wholesale'
    required this.title,
  });

  final String rolePath;
  final String title;

  @override
  ConsumerState<B2bPortalScreen> createState() => _B2bPortalScreenState();
}

class _B2bPortalScreenState extends ConsumerState<B2bPortalScreen> {
  int _tabIndex = 0;

  List<String> get _tabs => [
        'Overview',
        'Orders',
        'Wallet',
        'Addresses',
        if (widget.rolePath == 'reseller') 'CRM',
        if (widget.rolePath == 'wholesale') 'RFQs',
      ];

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: FutureBuilder<Map<String, dynamic>>(
              future: ref.read(dtPortalRepoProvider).fetchB2bDashboard(widget.rolePath),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator(color: DtColors.darkGold));
                }
                final data = snap.data ?? const {};
                final loggedIn = data['is_logged_in'] == true && session.authenticated;
                if (!loggedIn) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          DtSvgIcons.shield(size: 38, color: DtColors.darkGold),
                          const SizedBox(height: 10),
                          Text(
                            widget.title,
                            style: GoogleFonts.cinzel(fontSize: 19, fontWeight: FontWeight.w800),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Partner verification is required to view trade pricing, Full Set lots, wallet ledger, and portal analytics.',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(color: DtColors.midText, fontSize: 12.5),
                          ),
                          const SizedBox(height: 14),
                          DtGoldButton(
                            label: 'Partner Sign In',
                            onPressed: () => ctx.push('/account'),
                          ),
                        ],
                      ),
                    ),
                  );
                }

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      color: DtColors.white,
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            for (int i = 0; i < _tabs.length; i++)
                              Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: ChoiceChip(
                                  label: Text(_tabs[i]),
                                  selected: _tabIndex == i,
                                  selectedColor: DtColors.goldPale,
                                  labelStyle: GoogleFonts.inter(
                                    color: _tabIndex == i ? DtColors.tickerStart : DtColors.midText,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12,
                                  ),
                                  onSelected: (_) => setState(() => _tabIndex = i),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                    Expanded(child: _buildTabBody(session, data)),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTabBody(DtUserSession session, Map<String, dynamic> dashboard) {
    final tab = _tabs[_tabIndex];
    final repo = ref.read(dtPortalRepoProvider);

    if (tab == 'Overview') {
      final summary = (dashboard['summary'] is Map<String, dynamic>)
          ? dashboard['summary'] as Map<String, dynamic>
          : dashboard;
      return ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Text(
            widget.title.toUpperCase(),
            style: GoogleFonts.cinzel(
              color: DtColors.darkGold,
              fontSize: 18,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 10),
          _InfoCard(
            title: 'Verified Partner Profile',
            body: '${session.name} • Role: ${session.role.name.toUpperCase()} • Status: ${session.accountStatus} • KYC: ${session.kycStatus}',
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              _MetricTile('Orders', '${summary['total_orders'] ?? summary['orders_count'] ?? 0}'),
              if (summary['wallet_balance'] != null)
                _MetricTile('Wallet', '₹${summary['wallet_balance']}'),
              if (summary['credit_limit'] != null)
                _MetricTile('Credit Limit', '₹${summary['credit_limit']}'),
            ],
          ),
        ],
      );
    }

    if (tab == 'Orders') {
      return _AsyncListTab(
        future: repo.fetchB2bOrders(widget.rolePath),
        listKey: 'orders',
        emptyLabel: 'No partner orders found.',
        itemBuilder: (m) => _InfoCard(
          title: 'Order ${m['order_number'] ?? m['id'] ?? ''}',
          body: 'Status: ${m['fulfillment_status'] ?? m['status'] ?? 'unknown'} • Payment: ${m['payment_status'] ?? 'unknown'} • Total: ₹${m['total_amount'] ?? 0}',
        ),
      );
    }

    if (tab == 'Wallet') {
      return _AsyncListTab(
        future: repo.fetchB2bWallet(widget.rolePath),
        listKey: 'transactions',
        emptyLabel: 'No wallet ledger entries found.',
        headerBuilder: (res) {
          final bal = res['balance'] ?? res['wallet_balance'];
          if (bal == null) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: _InfoCard(title: 'Server Wallet Balance', body: '₹$bal'),
          );
        },
        itemBuilder: (m) => _InfoCard(
          title: '${m['type'] ?? 'entry'} — ₹${m['amount'] ?? 0}',
          body: '${m['description'] ?? m['note'] ?? ''} (${m['status'] ?? 'recorded'})',
        ),
      );
    }

    if (tab == 'Addresses') {
      return _AsyncListTab(
        future: repo.fetchB2bAddresses(widget.rolePath),
        listKey: 'addresses',
        emptyLabel: 'No saved shipping addresses yet.',
        itemBuilder: (m) => _InfoCard(
          title: '${m['name'] ?? 'Address'} ${m['is_default'] == 1 ? '(Default)' : ''}'.trim(),
          body: '${m['address'] ?? m['street'] ?? ''}, ${m['city'] ?? ''} ${m['pincode'] ?? ''}'.trim(),
        ),
      );
    }

    if (tab == 'CRM') {
      return _AsyncListTab(
        future: repo.fetchResellerCrmCustomers(),
        listKey: 'customers',
        emptyLabel: 'No reseller CRM customers saved yet.',
        headerBuilder: (_) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: DtGoldButton(
            label: 'Add CRM Customer',
            onPressed: () => _openAddCrmCustomerSheet(context),
          ),
        ),
        itemBuilder: (m) => _InfoCard(
          title: '${m['name'] ?? 'Customer'}',
          body: 'WhatsApp: ${m['whatsapp'] ?? m['phone'] ?? '—'} • Orders: ${m['totalOrders'] ?? 0}',
        ),
      );
    }

    return _AsyncListTab(
      future: repo.fetchWholesaleRfqs(),
      listKey: 'rfqs',
      emptyLabel: 'No wholesale RFQs submitted yet.',
      headerBuilder: (_) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: DtGoldButton(
          label: 'Submit Wholesale RFQ',
          onPressed: () => _openSubmitRfqSheet(context),
        ),
      ),
      itemBuilder: (m) => _InfoCard(
        title: 'RFQ #${m['id'] ?? ''} — ${m['status'] ?? 'open'}',
        body: '${m['product'] ?? m['notes'] ?? ''} • Qty: ${m['qty'] ?? 0}',
      ),
    );
  }

  Future<void> _openAddCrmCustomerSheet(BuildContext context) async {
    final nameCtrl = TextEditingController();
    final waCtrl = TextEditingController();
    final cityCtrl = TextEditingController();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'ADD RESELLER CRM CUSTOMER',
                  style: GoogleFonts.cinzel(color: DtColors.darkGold, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 10),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Customer Name', border: OutlineInputBorder())),
                const SizedBox(height: 8),
                TextField(controller: waCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'WhatsApp Number', border: OutlineInputBorder())),
                const SizedBox(height: 8),
                TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City (Optional)', border: OutlineInputBorder())),
                const SizedBox(height: 12),
                DtGoldButton(
                  label: 'Save Customer',
                  onPressed: () async {
                    if (nameCtrl.text.trim().isEmpty || waCtrl.text.trim().isEmpty) return;
                    await ref.read(dtPortalRepoProvider).saveResellerCrmCustomer(
                          name: nameCtrl.text,
                          whatsapp: waCtrl.text,
                          city: cityCtrl.text,
                        );
                    if (ctx.mounted) Navigator.pop(ctx);
                    if (mounted) setState(() {});
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
    nameCtrl.dispose();
    waCtrl.dispose();
    cityCtrl.dispose();
  }

  Future<void> _openSubmitRfqSheet(BuildContext context) async {
    final prodCtrl = TextEditingController();
    final qtyCtrl = TextEditingController(text: '10');
    final noteCtrl = TextEditingController();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadii.sheetTop)),
          ),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'SUBMIT WHOLESALE RFQ',
                  style: GoogleFonts.cinzel(color: DtColors.darkGold, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 10),
                TextField(controller: prodCtrl, decoration: const InputDecoration(labelText: 'Product / SKU Reference', border: OutlineInputBorder())),
                const SizedBox(height: 8),
                TextField(controller: qtyCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Lot Quantity', border: OutlineInputBorder())),
                const SizedBox(height: 8),
                TextField(controller: noteCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Notes', border: OutlineInputBorder())),
                const SizedBox(height: 12),
                DtGoldButton(
                  label: 'Submit RFQ',
                  onPressed: () async {
                    final qty = int.tryParse(qtyCtrl.text.trim()) ?? 0;
                    if (prodCtrl.text.trim().isEmpty || qty <= 0) return;
                    await ref.read(dtPortalRepoProvider).submitWholesaleRfq(
                          productRef: prodCtrl.text,
                          qty: qty,
                          notes: noteCtrl.text,
                        );
                    if (ctx.mounted) Navigator.pop(ctx);
                    if (mounted) setState(() {});
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
    prodCtrl.dispose();
    qtyCtrl.dispose();
    noteCtrl.dispose();
  }
}

class _AsyncListTab extends StatelessWidget {
  const _AsyncListTab({
    required this.future,
    required this.listKey,
    required this.emptyLabel,
    required this.itemBuilder,
    this.headerBuilder,
  });

  final Future<Map<String, dynamic>> future;
  final String listKey;
  final String emptyLabel;
  final Widget Function(Map<String, dynamic>) itemBuilder;
  final Widget Function(Map<String, dynamic>)? headerBuilder;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: future,
      builder: (_, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator(color: DtColors.darkGold));
        }
        final res = snap.data ?? const {};
        final raw = res[listKey];
        final list = raw is List ? raw.whereType<Map<String, dynamic>>().toList() : const <Map<String, dynamic>>[];
        return ListView(
          padding: const EdgeInsets.all(14),
          children: [
            if (headerBuilder != null) headerBuilder!(res),
            if (list.isEmpty)
              _InfoCard(title: 'Nothing Yet', body: emptyLabel)
            else
              for (final item in list) ...[
                itemBuilder(item),
                const SizedBox(height: 8),
              ],
          ],
        );
      },
    );
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({required this.title, required this.body});
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: DtColors.goldBorderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: GoogleFonts.inter(fontWeight: FontWeight.w800, color: DtColors.headingInk)),
          const SizedBox(height: 4),
          Text(body, style: GoogleFonts.inter(color: DtColors.bodyText, fontSize: 12.2)),
        ],
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 150,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: DtColors.goldPaleSoft,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: DtColors.goldRadiant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: GoogleFonts.inter(color: DtColors.midText, fontSize: 11, fontWeight: FontWeight.w700)),
          const SizedBox(height: 3),
          Text(value, style: GoogleFonts.inter(color: DtColors.headingInk, fontSize: 17, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}

/// Information & policy screens (about-us, contact, privacy, shipping, terms).
class PolicyInfoScreen extends StatelessWidget {
  const PolicyInfoScreen({
    super.key,
    required this.title,
    required this.summary,
  });

  final String title;
  final String summary;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: DtColors.creamBg,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  title,
                  style: GoogleFonts.cinzel(
                    color: DtColors.darkGold,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  summary,
                  style: GoogleFonts.inter(
                    color: DtColors.bodyText,
                    fontSize: 13,
                    height: 1.6,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Authorized Staff-Only WhatsApp CRM Studio (admin/whatsapp/{index,inbox,leads,templates,broadcast}.php).
/// NEVER exposed in guest/consumer navigation; server enforces RBAC.
/// NEVER sends real broadcasts from preview screen.
class StaffCrmInboxScreen extends ConsumerStatefulWidget {
  const StaffCrmInboxScreen({super.key});

  @override
  ConsumerState<StaffCrmInboxScreen> createState() => _StaffCrmInboxScreenState();
}

class _StaffCrmInboxScreenState extends ConsumerState<StaffCrmInboxScreen> {
  String _segment = 'all';

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(dtSessionProvider).valueOrNull ?? DtUserSession.guest;
    if (!session.adminAuthenticated) {
      return const _StaffLoginView();
    }
    final repo = ref.read(dtPortalRepoProvider);
    return Scaffold(
      backgroundColor: DtColors.offWhite,
      body: Column(
        children: [
          const DtMasterHeader(isHome: false),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(14),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'STAFF WHATSAPP CRM',
                        style: GoogleFonts.cinzel(
                          color: DtColors.darkGold,
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    DtPaleButton(
                      label: '23 Modules',
                      onPressed: () => context.push('/staff/admin'),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                FutureBuilder<Map<String, dynamic>>(
                  future: repo.fetchCrmCatalogStatus(),
                  builder: (_, snap) {
                    if (snap.connectionState == ConnectionState.waiting) {
                      return const Padding(
                        padding: EdgeInsets.all(12),
                        child: CircularProgressIndicator(color: DtColors.darkGold),
                      );
                    }
                    final d = snap.data ?? const {};
                    return _InfoCard(
                      title: 'Meta Cloud Catalog Status',
                      body: 'Configured: ${d['meta_configured'] == true ? 'Yes' : 'No'} • '
                          'Products: ${d['active_products'] ?? 0} • Categories: ${d['categories_count'] ?? 0}',
                    );
                  },
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final seg in ['all', 'wholesale', 'reseller', 'retail'])
                      ChoiceChip(
                        label: Text(seg.toUpperCase()),
                        selected: _segment == seg,
                        selectedColor: DtColors.goldPale,
                        onSelected: (_) => setState(() => _segment = seg),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                FutureBuilder<Map<String, dynamic>>(
                  future: repo.fetchCrmAudience(type: _segment),
                  builder: (_, snap) {
                    if (snap.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator(color: DtColors.darkGold));
                    }
                    final raw = snap.data?['audience'] ?? snap.data?['customers'];
                    final list = raw is List ? raw.whereType<Map<String, dynamic>>().toList() : const <Map<String, dynamic>>[];
                    return _InfoCard(
                      title: 'Audience Preview (${list.length}) — Read-Only',
                      body: list.isEmpty
                          ? 'No active opted-in recipients for segment "$_segment". Broadcast sending requires explicit approval.'
                          : list.take(8).map((c) => '${c['name']} (${c['type']})').join('\n'),
                    );
                  },
                ),
                const SizedBox(height: 12),
                const _InfoCard(
                  title: 'Safety Gate',
                  body: 'No live WhatsApp broadcast is ever triggered automatically. '
                      'Sent / Delivered / Read states reflect verified Meta webhooks only.',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StaffLoginView extends ConsumerStatefulWidget {
  const _StaffLoginView();

  @override
  ConsumerState<_StaffLoginView> createState() => _StaffLoginViewState();
}

class _StaffLoginViewState extends ConsumerState<_StaffLoginView> {
  final _emailCtrl = TextEditingController();
  final _pwdCtrl = TextEditingController();
  bool _busy = false;
  String _error = '';

  @override
  void dispose() {
    _emailCtrl.dispose();
    _pwdCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await ref.read(dtAuthRepoProvider).adminLogin(
            email: _emailCtrl.text.trim(),
            password: _pwdCtrl.text,
          );
      if (res['success'] == true) {
        await ref.read(dtSessionProvider.notifier).refresh();
      } else {
        setState(() => _error = (res['message'] ?? 'Staff sign-in denied.').toString());
      }
    } catch (_) {
      setState(() => _error = 'Staff authentication failed.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: DtColors.obsidianDeep,
      body: Center(
        child: Container(
          constraints: const BoxConstraints(maxWidth: 420),
          margin: const EdgeInsets.all(20),
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: DtColors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: DtColors.goldRadiant, width: 1.5),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'STAFF CRM SIGN IN',
                style: GoogleFonts.cinzel(
                  color: DtColors.darkGold,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _emailCtrl,
                decoration: const InputDecoration(labelText: 'Admin Email', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _pwdCtrl,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()),
              ),
              if (_error.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(_error, style: GoogleFonts.inter(color: DtColors.crimson, fontSize: 12)),
              ],
              const SizedBox(height: 12),
              DtGoldButton(label: 'Verify & Enter', isLoading: _busy, onPressed: _submit),
            ],
          ),
        ),
      ),
    );
  }
}
