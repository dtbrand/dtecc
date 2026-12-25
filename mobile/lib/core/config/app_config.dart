import 'package:flutter/foundation.dart';

/// Build-time environment configuration for DT Brand's mobile application.
/// No secrets are embedded in the client bundle.
enum AppEnvironment { staging, production, local }

class AppConfig {
  const AppConfig({
    required this.environment,
    required this.apiBaseUrl,
    required this.appName,
    required this.whatsappNumber,
    required this.supportPhoneDisplay,
    required this.defaultAddress,
    required this.freeShippingThresholdInr,
    required this.standardShippingRateInr,
    required this.defaultGstRate,
  });

  final AppEnvironment environment;
  final String apiBaseUrl;
  final String appName;
  final String whatsappNumber;
  final String supportPhoneDisplay;
  final String defaultAddress;
  final double freeShippingThresholdInr;
  final double standardShippingRateInr;
  final double defaultGstRate;

  static const String _envOverride = String.fromEnvironment(
    'DT_ENV',
    defaultValue: 'production',
  );
  static const String _baseUrlOverride = String.fromEnvironment(
    'DT_API_BASE_URL',
    defaultValue: '',
  );

  static AppConfig fromEnvironment() {
    final env = switch (_envOverride.toLowerCase()) {
      'staging' => AppEnvironment.staging,
      'local' => AppEnvironment.local,
      _ => AppEnvironment.production,
    };

    final defaultBase = switch (env) {
      AppEnvironment.local =>
        kIsWeb ? 'http://localhost:8000' : 'http://10.0.2.2:8000',
      AppEnvironment.staging => 'https://dt.dt-brands.workers.dev',
      AppEnvironment.production => 'https://dt.dt-brands.workers.dev',
    };

    final resolved = _baseUrlOverride.trim().isNotEmpty
        ? _baseUrlOverride.trim().replaceAll(RegExp(r'/+$'), '')
        : defaultBase;

    return AppConfig(
      environment: env,
      apiBaseUrl: resolved,
      appName: "DT Brand's & Jai Hanuman Tex",
      whatsappNumber: '917046363528',
      supportPhoneDisplay: '+91 70463 63528',
      defaultAddress: 'Ring Road Textile Market, Surat, Gujarat - 395002',
      freeShippingThresholdInr: 1999,
      standardShippingRateInr: 99,
      defaultGstRate: 5.0,
    );
  }

  /// Resolves a relative image or media path against the canonical API origin.
  String resolveMediaUrl(String? path) {
    final raw = (path ?? '').trim();
    if (raw.isEmpty) return '';
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    if (raw.startsWith('//')) return 'https:$raw';
    if (raw.startsWith('/')) return '$apiBaseUrl$raw';
    return '$apiBaseUrl/$raw';
  }

  bool get isProduction => environment == AppEnvironment.production;
}
