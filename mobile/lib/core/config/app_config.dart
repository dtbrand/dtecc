/// Environment-driven configuration. Zero secrets or production DB credentials.
class AppConfig {
  AppConfig._();

  static const String baseUrl = String.fromEnvironment(
    'DT_API_BASE_URL',
    defaultValue: 'https://dt.dt-brands.workers.dev',
  );

  static const String environment = String.fromEnvironment(
    'DT_ENV',
    defaultValue: 'staging',
  );

  static const bool isStaffFlavor = bool.fromEnvironment(
    'DT_STAFF_FLAVOR',
    defaultValue: false,
  );

  /// Official DT Brand WhatsApp concierge number (public contact, no secret).
  static const String officialWhatsApp = '917046363528';

  static String resolveMediaUrl(String? raw) {
    if (raw == null || raw.trim().isEmpty) return '';
    final value = raw.trim();
    if (value.startsWith('http://') || value.startsWith('https://')) {
      return value;
    }
    if (value.startsWith('//')) return 'https:$value';
    if (value.startsWith('/')) return '$baseUrl$value';
    return '$baseUrl/$value';
  }
}
