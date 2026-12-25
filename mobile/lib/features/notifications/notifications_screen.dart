import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/b2b.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _loading = true;
  List<NotificationItem> _items = const [];
  bool _ordersEnabled = true;
  bool _offersEnabled = true;
  bool _waEnabled = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await ref.read(supportRepositoryProvider).getUserNotifications();
      if (!mounted) return;
      setState(() {
        _items = list;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  Future<void> _savePrefs() async {
    try {
      await ref.read(supportRepositoryProvider).updateNotificationPreferences(
            orders: _ordersEnabled,
            offers: _offersEnabled,
            whatsapp: _waEnabled,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Notification preferences saved.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''))),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            Card(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Text('DELIVERY & ALERT PREFERENCES',
                        style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: DtColors.goldPrimary)),
                  ),
                  SwitchListTile(
                    title: const Text('Order & Dispatch Updates', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                    value: _ordersEnabled,
                    activeThumbColor: DtColors.goldPrimary,
                    onChanged: (v) {
                      setState(() => _ordersEnabled = v);
                      _savePrefs();
                    },
                  ),
                  SwitchListTile(
                    title: const Text('New Arrivals & Flash Deals', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                    value: _offersEnabled,
                    activeThumbColor: DtColors.goldPrimary,
                    onChanged: (v) {
                      setState(() => _offersEnabled = v);
                      _savePrefs();
                    },
                  ),
                  SwitchListTile(
                    title: const Text('WhatsApp Receipts & Alerts', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                    value: _waEnabled,
                    activeThumbColor: DtColors.goldPrimary,
                    onChanged: (v) {
                      setState(() => _waEnabled = v);
                      _savePrefs();
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const Text('Inbox', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            if (_loading)
              const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
            else if (_items.isEmpty)
              const DtEmptyState(
                icon: Icons.notifications_none_rounded,
                title: 'All caught up!',
                subtitle: 'Order dispatches, KYC approvals, and offers will appear here.',
              )
            else
              for (final n in _items)
                Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: Icon(
                      n.isRead ? Icons.notifications_none : Icons.notifications_active,
                      color: n.isRead ? DtColors.mutedText : DtColors.goldPrimary,
                    ),
                    title: Text(n.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${n.body}\n${DtFormatters.dateTime(n.createdAt)}'),
                    isThreeLine: true,
                    onTap: () => ref.read(supportRepositoryProvider).markNotificationRead(n.id),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
