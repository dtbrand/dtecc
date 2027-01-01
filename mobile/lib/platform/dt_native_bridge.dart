import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// Thin native bridge wrapper (Kotlin/Java on Android, Swift on iOS).
/// Launching a UPI app NEVER proves payment — caller must poll server status.
class DtNativeBridge {
  DtNativeBridge._();

  static const MethodChannel _channel = MethodChannel('com.jaihanumantex.dtbrands/native');

  static Future<bool> launchUpiIntent(String upiUri) async {
    final trimmed = upiUri.trim();
    if (!trimmed.startsWith('upi://pay')) return false;
    try {
      final handled = await _channel.invokeMethod<bool>('launchUpiIntent', {'uri': trimmed});
      if (handled == true) return true;
    } on MissingPluginException {
      // Fallback to url_launcher when running in tests or platform without bridge
    } catch (_) {
      // Fall through to url_launcher
    }
    final parsed = Uri.tryParse(trimmed);
    if (parsed == null) return false;
    return launchUrl(parsed, mode: LaunchMode.externalApplication);
  }

  static Future<void> openWhatsAppConcierge({
    required String phoneDigits,
    required String message,
  }) async {
    final uri = Uri.parse(
      'https://api.whatsapp.com/send?phone=$phoneDigits&text=${Uri.encodeComponent(message)}',
    );
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  static Future<bool> openExternalUrl(String rawUrl) async {
    final parsed = Uri.tryParse(rawUrl.trim());
    if (parsed == null) return false;
    final scheme = parsed.scheme.toLowerCase();
    if (scheme != 'https' && scheme != 'http' && scheme != 'tel' && scheme != 'mailto') {
      return false;
    }
    return launchUrl(parsed, mode: LaunchMode.externalApplication);
  }

  static Future<void> shareProductText(String text, {String? subject}) async {
    await Share.share(text, subject: subject);
  }
}
