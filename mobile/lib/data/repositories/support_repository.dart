import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';

class SupportRepository {
  SupportRepository({required this.client});

  final ApiClient client;

  Future<List<AiMessage>> getChatHistory() async {
    final res = await client.get(
      ApiEndpoints.ai,
      query: {'action': 'chat_history'},
      throwOnError: false,
    );
    if (!res.success) return const [];
    final list = res.listAt('messages').isNotEmpty ? res.listAt('messages') : res.listAt('history');
    return list
        .map(
          (m) => AiMessage(
            role: (m['role'] ?? 'assistant').toString(),
            content: (m['content'] ?? m['message'] ?? '').toString(),
            timestamp: DateTime.tryParse((m['created_at'] ?? '').toString()) ?? DateTime.now(),
          ),
        )
        .toList();
  }

  Future<String> sendAiMessage(String message) async {
    final res = await client.post(
      ApiEndpoints.ai,
      query: {'action': 'help_chat'},
      body: {'action': 'help_chat', 'message': message.trim()},
    );
    return (res.raw['reply'] ?? res.raw['response'] ?? res.displayMessage).toString();
  }

  Future<void> clearChatHistory() async {
    await client.post(
      ApiEndpoints.ai,
      query: {'action': 'clear_chat'},
      body: {'action': 'clear_chat'},
      throwOnError: false,
    );
  }

  Future<String> handoffToHuman({
    required String name,
    required String phone,
    required String message,
  }) async {
    final res = await client.post(
      ApiEndpoints.ai,
      query: {'action': 'handoff_ticket'},
      body: {
        'action': 'handoff_ticket',
        'name': name.trim(),
        'phone': phone.trim(),
        'message': message.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Support ticket created. Our team will reach out shortly.';
  }

  Future<List<NotificationItem>> getUserNotifications() async {
    final res = await client.get(
      ApiEndpoints.userNotifications,
      query: {'action': 'inbox'},
      throwOnError: false,
    );
    if (!res.success) return const [];
    final list = res.listAt('notifications').isNotEmpty
        ? res.listAt('notifications')
        : res.listAt('items');
    return list.map(NotificationItem.fromJson).toList();
  }

  Future<void> markNotificationRead(int id) async {
    await client.post(
      ApiEndpoints.userNotifications,
      query: {'action': 'mark_read'},
      body: {'action': 'mark_read', 'id': id},
      throwOnError: false,
    );
  }

  Future<void> registerDeviceToken({
    required String token,
    required String platform,
    bool marketingConsent = true,
  }) async {
    await client.post(
      ApiEndpoints.mobileDevices,
      query: {'action': 'register'},
      body: {
        'action': 'register',
        'token': token,
        'platform': platform,
        'consent': marketingConsent ? 1 : 0,
      },
      throwOnError: false,
    );
  }

  Future<void> updateNotificationPreferences({
    required bool orders,
    required bool offers,
    required bool whatsapp,
  }) async {
    await client.post(
      ApiEndpoints.userNotifications,
      query: {'action': 'save_preferences'},
      body: {
        'action': 'save_preferences',
        'orders_enabled': orders ? 1 : 0,
        'offers_enabled': offers ? 1 : 0,
        'whatsapp_enabled': whatsapp ? 1 : 0,
      },
    );
  }
}
