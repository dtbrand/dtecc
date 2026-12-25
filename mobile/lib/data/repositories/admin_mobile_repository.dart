import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';

/// Admin-only mobile configuration and broadcast operations.
/// Every method requires an authenticated admin session on the server.
class AdminMobileRepository {
  AdminMobileRepository({required this.client});

  final ApiClient client;

  Future<MobileAppConfig> getConfig() async {
    final res = await client.get(
      ApiEndpoints.mobileConfig,
      query: {'include_draft': 1},
    );
    return MobileAppConfig.fromJson(
      res.mapAt('config').isNotEmpty ? res.mapAt('config') : res.raw,
    );
  }

  Future<String> saveConfig({
    required String minVersion,
    required String recommendedVersion,
    required bool maintenanceMode,
    required String maintenanceMessage,
    required String primaryColor,
    required String accentColor,
    required Map<String, bool> featureFlags,
    bool publish = true,
  }) async {
    final res = await client.post(
      ApiEndpoints.mobileConfig,
      query: {'action': publish ? 'publish' : 'save_draft'},
      body: {
        'action': publish ? 'publish' : 'save_draft',
        'min_version': minVersion.trim(),
        'recommended_version': recommendedVersion.trim(),
        'maintenance_mode': maintenanceMode ? 1 : 0,
        'maintenance_message': maintenanceMessage.trim(),
        'primary_color': primaryColor.trim(),
        'accent_color': accentColor.trim(),
        'feature_flags': featureFlags,
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : (publish ? 'Mobile configuration published.' : 'Draft saved.');
  }

  Future<Map<String, dynamic>> getNotificationStats() async {
    final res = await client.get(
      ApiEndpoints.notifications,
      query: {'action': 'stats'},
    );
    return res.raw;
  }

  Future<List<Map<String, dynamic>>> getNotificationTemplates() async {
    final res = await client.get(
      ApiEndpoints.notifications,
      query: {'action': 'templates'},
    );
    return res.listAt('templates');
  }

  Future<String> sendNotificationTest({
    required String channel,
    required String target,
    required String title,
    required String message,
  }) async {
    final res = await client.post(
      ApiEndpoints.notifications,
      query: {'action': 'send_test'},
      body: {
        'action': 'send_test',
        'channel': channel,
        'recipient': target.trim(),
        'title': title.trim(),
        'message': message.trim(),
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'Notification queued.';
  }

  Future<List<Map<String, dynamic>>> getAdminSettings() async {
    final res = await client.get(ApiEndpoints.settings);
    final raw = res.raw['settings'];
    if (raw is List) {
      return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
    if (raw is Map) {
      return raw.entries
          .map((e) => {'key': e.key.toString(), 'value': e.value?.toString() ?? ''})
          .toList();
    }
    return const [];
  }
}
