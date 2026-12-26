import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/security/role_policy.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/components/dt_svg_icons.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/order.dart';

/// Hub screen accessible from the bottom nav B2B tab.
class B2bHubScreen extends ConsumerWidget {
  const B2bHubScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authProvider).value;
    final role = ref.watch(userRoleProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('B2B Trade Portals')),
      body: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              gradient: DtColors.obsidianGoldGradient,
              borderRadius: BorderRadius.circular(DtRadius.lg),
              border: Border.all(color: DtColors.goldPrimary),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DtStatusPill.gold('SURAT MILL DIRECT'),
                const SizedBox(height: 8),
                const Text('Direct Factory Partnerships',
                    style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900)),
                const SizedBox(height: 4),
                Text(
                  user == null
                      ? 'Sign in or apply for Wholesale, Retailer, or Reseller pricing.'
                      : 'Active Channel: ${role.label}${user.isPendingApproval ? ' (KYC Pending)' : ''}',
                  style: const TextStyle(color: DtColors.goldPale, fontSize: 12.5),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          _portalCard(
            context,
            title: 'Wholesale Portal',
            subtitle: 'Master bales, MCQ lots, color-size matrix, bulk RFQ quotes & Net-15/30 tiers.',
            icon: Icons.inventory_2_outlined,
            badge: '10–100+ PCS',
            onTap: () => context.push('/wholesale'),
          ),
          const SizedBox(height: 12),
          _portalCard(
            context,
            title: 'Reseller Portal',
            subtitle: 'Customer CRM, live margin calculator, 1-click WhatsApp catalogue sharing & wallet.',
            icon: Icons.trending_up_rounded,
            badge: 'ZERO INVENTORY',
            onTap: () => context.push('/reseller'),
          ),
          const SizedBox(height: 12),
          _portalCard(
            context,
            title: 'Retailer Portal',
            subtitle: 'Full-set assortment lots, shop replenishment MOQs & GST tax invoices.',
            icon: Icons.storefront_outlined,
            badge: 'FULL SET LOTS',
            onTap: () => context.push('/retailer'),
          ),
        ],
      ),
    );
  }

  Widget _portalCard(
    BuildContext context, {
    required String title,
    required String subtitle,
    required IconData icon,
    required String badge,
    required VoidCallback onTap,
  }) {
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(DtRadius.md),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: DtColors.goldPale,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.5)),
                ),
                child: Icon(icon, color: DtColors.goldPrimary, size: 26),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    DtStatusPill.gold(badge),
                    const SizedBox(height: 4),
                    Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 2),
                    Text(subtitle, style: const TextStyle(fontSize: 12, color: DtColors.slateText)),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: DtColors.goldPrimary),
            ],
          ),
        ),
      ),
    );
  }
}

/// Complete role-gated B2B portal screen for 'wholesale', 'reseller', or 'retailer'.
class B2bPortalScreen extends ConsumerStatefulWidget {
  const B2bPortalScreen({super.key, required this.channel});

  final String channel; // 'wholesale' | 'reseller' | 'retailer'

  @override
  ConsumerState<B2bPortalScreen> createState() => _B2bPortalScreenState();
}

class _B2bPortalScreenState extends ConsumerState<B2bPortalScreen> {
  String _tab = 'overview';
  bool _loading = true;
  String? _error;
  B2bDashboard? _dashboard;
  List<OrderRecord> _orders = const [];
  List<ResellerCustomer> _crmCustomers = const [];
  List<RfqQuote> _rfqs = const [];
  List<Map<String, dynamic>> _tickets = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  bool _isAuthorized(UserRole role) {
    return switch (widget.channel) {
      'wholesale' => role.canAccessWholesalePortal,
      'reseller' => role.canAccessResellerPortal,
      'retailer' => role.canAccessRetailerPortal,
      _ => false,
    };
  }

  Future<void> _load() async {
    final role = ref.read(userRoleProvider);
    if (!_isAuthorized(role)) {
      setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(b2bRepositoryProvider);
      final dash = await repo.getDashboard(widget.channel);
      final orders = await repo.getChannelOrders(widget.channel);
      final tickets = await repo.getTickets(widget.channel);
      List<ResellerCustomer> crm = const [];
      List<RfqQuote> rfqs = const [];
      if (widget.channel == 'reseller') crm = await repo.getCrmCustomers();
      if (widget.channel == 'wholesale') rfqs = await repo.getRfqs();
      if (!mounted) return;
      setState(() {
        _dashboard = dash;
        _orders = orders;
        _tickets = tickets;
        _crmCustomers = crm;
        _rfqs = rfqs;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).value;
    final role = ref.watch(userRoleProvider);
    final title = '${widget.channel[0].toUpperCase()}${widget.channel.substring(1)} Portal';

    if (!_isAuthorized(role)) {
      return Scaffold(
        appBar: AppBar(title: Text(title)),
        body: DtEmptyState(
          icon: Icons.verified_user_outlined,
          title: user == null
              ? 'Sign in for $title'
              : (user.isPendingApproval ? 'KYC Approval Pending' : '${widget.channel.toUpperCase()} Access Required'),
          subtitle: user == null
              ? 'Trade pricing and full-set lots are strictly restricted to approved ${widget.channel} partners.'
              : 'Your current role is ${user.role.label} (${user.status}). Register or contact Surat desk to activate this channel.',
          actionLabel: user == null ? 'Register as ${widget.channel}' : 'Back to Home',
          onAction: () => user == null
              ? context.push('/auth?tab=register&role=${widget.channel}')
              : context.go('/'),
        ),
      );
    }

    final tabs = [
      ('overview', 'Overview'),
      ('orders', 'Orders'),
      if (widget.channel == 'reseller') ('crm', 'Customers'),
      if (widget.channel == 'reseller') ('margin', 'Margin Calc'),
      if (widget.channel == 'wholesale') ('rfq', 'Bulk RFQ'),
      ('wallet', 'Wallet'),
      ('tickets', 'Support'),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [
          IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
        ],
      ),
      body: Column(
        children: [
          SizedBox(
            height: 50,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              itemCount: tabs.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (_, idx) => DtPalePillButton(
                label: tabs[idx].$2,
                selected: _tab == tabs[idx].$1,
                onPressed: () => setState(() => _tab = tabs[idx].$1),
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: DtColors.goldPrimary))
                : _error != null
                    ? DtErrorState(message: _error!, onRetry: _load)
                    : _buildTabContent(),
          ),
        ],
      ),
    );
  }

  Widget _buildTabContent() {
    switch (_tab) {
      case 'orders':
        return _orders.isEmpty
            ? const DtEmptyState(icon: Icons.receipt_long_outlined, title: 'No channel orders yet')
            : ListView.separated(
                padding: const EdgeInsets.all(12),
                itemCount: _orders.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final o = _orders[i];
                  return Card(
                    child: ListTile(
                      title: Text(o.orderNumber, style: const TextStyle(fontWeight: FontWeight.w800)),
                      subtitle: Text('${DtFormatters.dateShort(o.createdAt)} • ${o.status.toUpperCase()}'),
                      trailing: Text(DtFormatters.inr(o.totalAmount),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: DtColors.goldPrimary)),
                    ),
                  );
                },
              );
      case 'crm':
        return _buildResellerCrm();
      case 'margin':
        return _MarginCalculatorWidget();
      case 'rfq':
        return _buildWholesaleRfq();
      case 'wallet':
        return _buildWalletTab();
      case 'tickets':
        return _buildTicketsTab();
      default:
        return _buildOverview();
    }
  }

  Widget _buildOverview() {
    final d = _dashboard;
    if (d == null) return const SizedBox.shrink();
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.45,
          children: [
            _kpi('Total Orders', '${d.totalOrders}', iconWidget: const Icon(Icons.shopping_bag_outlined, color: DtColors.goldPrimary, size: 22)),
            _kpi('Total Spend', DtFormatters.inr(d.totalSpend), iconWidget: DtSvgIcons.rupee(size: 20, color: DtColors.goldPrimary)),
            _kpi('Wallet Balance', DtFormatters.inr(d.walletBalance), iconWidget: const Icon(Icons.account_balance_wallet_outlined, color: DtColors.goldPrimary, size: 22)),
            _kpi('Loyalty Coins', '${d.loyaltyCoins}', iconWidget: const Icon(Icons.stars_rounded, color: DtColors.goldPrimary, size: 22)),
          ],
        ),
        const SizedBox(height: 16),
        DtGoldButton(
          label: 'Browse ${widget.channel == 'wholesale' ? 'Wholesale Lots' : 'Catalogue'}',
          onPressed: () => context.go('/shop'),
        ),
        if (widget.channel == 'retailer') ...[
          const SizedBox(height: 10),
          DtDarkButton(
            label: 'Update Retailer KYC / GSTIN',
            icon: Icons.verified_user_outlined,
            onPressed: _showRetailerKycDialog,
          ),
        ],
        const SizedBox(height: 10),
        DtDarkButton(
          label: 'Raise Support Ticket',
          icon: Icons.support_agent_rounded,
          onPressed: _showTicketDialog,
        ),
      ],
    );
  }

  Widget _kpi(String label, String value, {required Widget iconWidget}) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: DtColors.bgCard,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          iconWidget,
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: DtColors.obsidian)),
              Text(label, style: const TextStyle(fontSize: 11.5, color: DtColors.mutedText)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildResellerCrm() {
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        DtGoldButton(
          label: 'Add CRM Customer',
          icon: Icons.person_add_outlined,
          onPressed: _showAddCrmDialog,
        ),
        const SizedBox(height: 12),
        if (_crmCustomers.isEmpty)
          const DtEmptyState(icon: Icons.people_outline, title: 'No saved buyers yet')
        else
          for (final c in _crmCustomers)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: DtColors.goldPale,
                  child: Text(c.name.isNotEmpty ? c.name[0].toUpperCase() : 'C',
                      style: const TextStyle(color: DtColors.goldPrimary, fontWeight: FontWeight.w800)),
                ),
                title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${c.phone}${c.city.isNotEmpty ? ' • ${c.city}' : ''}'),
                trailing: IconButton(
                  icon: const Icon(Icons.delete_outline, color: DtColors.danger),
                  onPressed: () async {
                    await ref.read(b2bRepositoryProvider).deleteCrmCustomer(c.id);
                    _load();
                  },
                ),
              ),
            ),
      ],
    );
  }

  Widget _buildWholesaleRfq() {
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        DtGoldButton(
          label: 'Request Bulk Quotation (RFQ)',
          icon: Icons.request_quote_outlined,
          onPressed: _showRfqDialog,
        ),
        const SizedBox(height: 12),
        if (_rfqs.isEmpty)
          const DtEmptyState(icon: Icons.description_outlined, title: 'No RFQs submitted yet')
        else
          for (final q in _rfqs)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text('${q.productSku} — ${q.quantity} pcs', style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('Target: ${DtFormatters.inr(q.targetPrice)} • ${q.status.toUpperCase()}'),
                trailing: DtStatusPill.gold(q.status.toUpperCase()),
              ),
            ),
      ],
    );
  }

  Widget _buildTicketsTab() {
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        DtGoldButton(
          label: 'New Support Ticket',
          icon: Icons.support_agent_rounded,
          onPressed: _showTicketDialog,
        ),
        const SizedBox(height: 12),
        if (_tickets.isEmpty)
          const DtEmptyState(icon: Icons.forum_outlined, title: 'No support tickets yet')
        else
          for (final t in _tickets)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text((t['subject'] ?? 'Support Ticket').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text((t['message'] ?? '').toString(),
                    maxLines: 2, overflow: TextOverflow.ellipsis),
                trailing: DtStatusPill.gold((t['status'] ?? 'open').toString().toUpperCase()),
              ),
            ),
      ],
    );
  }

  Widget _buildWalletTab() {
    final bal = _dashboard?.walletBalance ?? 0;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: DtColors.obsidianGoldGradient,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Trade Wallet Balance', style: TextStyle(color: DtColors.goldLight, fontSize: 12)),
              const SizedBox(height: 4),
              Text(DtFormatters.inr(bal),
                  style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w900)),
            ],
          ),
        ),
        const SizedBox(height: 16),
        DtGoldButton(
          label: 'Request Top-Up',
          onPressed: () => _showWalletDialog(isTopup: true),
        ),
        const SizedBox(height: 10),
        DtDarkButton(
          label: 'Request Withdrawal',
          onPressed: () => _showWalletDialog(isTopup: false),
        ),
      ],
    );
  }

  void _showAddCrmDialog() {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final cityCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Customer'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 8),
            TextField(controller: phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone')),
            const SizedBox(height: 8),
            TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              await ref.read(b2bRepositoryProvider).saveCrmCustomer(
                    name: nameCtrl.text,
                    phone: phoneCtrl.text,
                    city: cityCtrl.text,
                  );
              _load();
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  void _showRfqDialog() {
    final skuCtrl = TextEditingController();
    final qtyCtrl = TextEditingController(text: '50');
    final priceCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Submit Bulk RFQ'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: skuCtrl, decoration: const InputDecoration(labelText: 'Product SKU')),
            const SizedBox(height: 8),
            TextField(controller: qtyCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Quantity (pcs)')),
            const SizedBox(height: 8),
            TextField(controller: priceCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Target Unit Price (₹)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              final msg = await ref.read(b2bRepositoryProvider).submitRfq(
                    sku: skuCtrl.text,
                    quantity: int.tryParse(qtyCtrl.text) ?? 10,
                    targetPrice: double.tryParse(priceCtrl.text) ?? 0,
                  );
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
                _load();
              }
            },
            child: const Text('Submit'),
          ),
        ],
      ),
    );
  }

  void _showWalletDialog({required bool isTopup}) {
    final amtCtrl = TextEditingController();
    final refCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isTopup ? 'Wallet Top-Up Request' : 'Withdrawal Request'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: amtCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Amount (₹)')),
            const SizedBox(height: 8),
            TextField(controller: refCtrl, decoration: InputDecoration(labelText: isTopup ? 'UTR Reference' : 'UPI ID / Bank Account')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              final amount = double.tryParse(amtCtrl.text) ?? 0;
              final msg = isTopup
                  ? await ref.read(b2bRepositoryProvider).requestWalletTopup(channel: widget.channel, amount: amount, reference: refCtrl.text)
                  : await ref.read(b2bRepositoryProvider).requestWalletWithdraw(channel: widget.channel, amount: amount, upiOrAccount: refCtrl.text);
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
            },
            child: const Text('Submit'),
          ),
        ],
      ),
    );
  }

  void _showRetailerKycDialog() {
    final shopCtrl = TextEditingController();
    final gstCtrl = TextEditingController();
    final cityCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Retailer KYC / GSTIN'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: shopCtrl, decoration: const InputDecoration(labelText: 'Shop / Boutique Name')),
            const SizedBox(height: 8),
            TextField(controller: gstCtrl, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'GSTIN')),
            const SizedBox(height: 8),
            TextField(controller: cityCtrl, decoration: const InputDecoration(labelText: 'City')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              Navigator.pop(ctx);
              try {
                final msg = await ref.read(b2bRepositoryProvider).applyRetailerKyc(
                      shopName: shopCtrl.text,
                      gstNumber: gstCtrl.text,
                      city: cityCtrl.text,
                    );
                messenger.showSnackBar(SnackBar(content: Text(msg)));
              } catch (e) {
                messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))));
              }
            },
            child: const Text('Submit KYC'),
          ),
        ],
      ),
    );
  }

  void _showTicketDialog() {
    final subjCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Support Ticket'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: subjCtrl, decoration: const InputDecoration(labelText: 'Subject')),
            const SizedBox(height: 8),
            TextField(controller: msgCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Message')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              final msg = await ref.read(b2bRepositoryProvider).createTicket(
                    channel: widget.channel,
                    subject: subjCtrl.text,
                    message: msgCtrl.text,
                  );
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
            },
            child: const Text('Send'),
          ),
        ],
      ),
    );
  }
}

class _MarginCalculatorWidget extends StatefulWidget {
  @override
  State<_MarginCalculatorWidget> createState() => _MarginCalculatorWidgetState();
}

class _MarginCalculatorWidgetState extends State<_MarginCalculatorWidget> {
  final _baseCtrl = TextEditingController(text: '1000');
  final _marginCtrl = TextEditingController(text: '25');
  final _qtyCtrl = TextEditingController(text: '5');

  @override
  Widget build(BuildContext context) {
    final base = double.tryParse(_baseCtrl.text) ?? 0;
    final pct = double.tryParse(_marginCtrl.text) ?? 0;
    final qty = int.tryParse(_qtyCtrl.text) ?? 1;
    final sellPrice = base * (1 + pct / 100);
    final profit = (sellPrice - base) * qty;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Reseller Margin Calculator', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        TextField(
          controller: _baseCtrl,
          keyboardType: TextInputType.number,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'DT Reseller Cost (₹)'),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _marginCtrl,
          keyboardType: TextInputType.number,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Your Margin (%)'),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _qtyCtrl,
          keyboardType: TextInputType.number,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Quantity (pcs)'),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: DtColors.goldPale,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: DtColors.goldBorder),
          ),
          child: Column(
            children: [
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                const Text('Selling Price / pc', style: TextStyle(fontWeight: FontWeight.w600)),
                Text(DtFormatters.inr(sellPrice), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              ]),
              const Divider(height: 16),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                const Text('Net Profit Earned', style: TextStyle(fontWeight: FontWeight.w800)),
                Text(DtFormatters.inr(profit), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20, color: DtColors.success)),
              ]),
            ],
          ),
        ),
      ],
    );
  }
}
