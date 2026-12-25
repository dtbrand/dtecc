import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:local_auth/local_auth.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// Native platform integrations: biometric unlock, camera/gallery, sharing,
/// WhatsApp/UPI launching, connectivity monitoring, and authorized media downloads.
class NativeServices {
  NativeServices._();

  static final LocalAuthentication _auth = LocalAuthentication();
  static final ImagePicker _picker = ImagePicker();
  static final Connectivity _connectivity = Connectivity();

  /// Checks whether device supports biometric unlock (never substitutes for server auth).
  static Future<bool> canUseBiometrics() async {
    if (kIsWeb) return false;
    try {
      final supported = await _auth.isDeviceSupported();
      final canCheck = await _auth.canCheckBiometrics;
      return supported && canCheck;
    } catch (_) {
      return false;
    }
  }

  static Future<bool> authenticateBiometric({
    String reason = "Unlock your DT Brand's account",
  }) async {
    if (kIsWeb) return false;
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        biometricOnly: false,
      );
    } catch (_) {
      return false;
    }
  }

  /// Picks an image from camera or gallery for visual search or KYC upload.
  static Future<XFile?> pickImage({required ImageSource source}) async {
    try {
      return await _picker.pickImage(
        source: source,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 85,
      );
    } catch (_) {
      return null;
    }
  }

  /// Opens WhatsApp chat with explicit user intent (no silent messaging).
  static Future<bool> openWhatsApp({
    required String phone,
    required String message,
  }) async {
    final cleanPhone = phone.replaceAll(RegExp(r'[^\d]'), '');
    final encoded = Uri.encodeComponent(message);
    final waUri = Uri.parse('https://wa.me/$cleanPhone?text=$encoded');
    return launchExternalUrl(waUri);
  }

  static Future<bool> launchExternalUrl(Uri uri) async {
    try {
      if (await canLaunchUrl(uri)) {
        return await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
      return await launchUrl(uri, mode: LaunchMode.platformDefault);
    } catch (_) {
      return false;
    }
  }

  /// Shares text and optional downloaded image files via native share sheet.
  /// Returns true if invoked successfully.
  static Future<bool> shareProduct({
    required String text,
    List<String> imageUrls = const [],
    String? subject,
  }) async {
    try {
      final files = <XFile>[];
      if (!kIsWeb && imageUrls.isNotEmpty) {
        final tempDir = await getTemporaryDirectory();
        final dio = Dio(BaseOptions(receiveTimeout: const Duration(seconds: 15)));
        for (var i = 0; i < imageUrls.length && i < 6; i++) {
          final url = imageUrls[i];
          if (!url.startsWith('http')) continue;
          try {
            final ext = url.toLowerCase().contains('.webp')
                ? 'webp'
                : url.toLowerCase().contains('.png')
                    ? 'png'
                    : 'jpg';
            final filePath = '${tempDir.path}/dt_share_${DateTime.now().millisecondsSinceEpoch}_$i.$ext';
            await dio.download(url, filePath);
            if (await File(filePath).exists()) {
              files.add(XFile(filePath));
            }
          } catch (_) {}
        }
      }
      if (files.isNotEmpty) {
        await SharePlus.instance.share(
          ShareParams(files: files, text: text, subject: subject),
        );
      } else {
        await SharePlus.instance.share(
          ShareParams(text: text, subject: subject),
        );
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Downloads authorized product media to app documents directory.
  static Future<String?> downloadMediaFile({
    required String url,
    required String fileName,
  }) async {
    if (kIsWeb) return null;
    final dir = await getApplicationDocumentsDirectory();
    final safeName = fileName.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
    final target = '${dir.path}/$safeName';
    await Dio().download(url, target);
    return target;
  }

  static Stream<bool> get onlineStream {
    return _connectivity.onConnectivityChanged.map(
      (results) => results.any((r) => r != ConnectivityResult.none),
    );
  }

  static Future<bool> isOnline() async {
    try {
      final results = await _connectivity.checkConnectivity();
      return results.any((r) => r != ConnectivityResult.none);
    } catch (_) {
      return true;
    }
  }
}
