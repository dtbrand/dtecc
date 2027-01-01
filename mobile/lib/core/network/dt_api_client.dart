import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../config/app_config.dart';

/// Shared HTTP client matching Cloudflare Worker & PHP session/CSRF contracts.
/// - Cookie-jar session persistence (no credentials embedded in client)
/// - Automatic CSRF token header for mutating requests
/// - Strict request/response redaction (never logs cookies, UTRs, tokens, or phones)
class DtApiClient {
  DtApiClient({Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: AppConfig.baseUrl,
                connectTimeout: const Duration(seconds: 12),
                receiveTimeout: const Duration(seconds: 20),
                headers: const {
                  'Accept': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                },
              ),
            );

  final Dio _dio;
  CookieJar? _cookieJar;
  String _csrfToken = '';
  bool _initialized = false;

  void setCsrfToken(String token) {
    _csrfToken = token.trim();
  }

  Future<void> init() async {
    if (_initialized) return;
    if (!kIsWeb) {
      final dir = await getApplicationSupportDirectory();
      final cookieDir = Directory('${dir.path}/dt_cookies');
      if (!await cookieDir.exists()) {
        await cookieDir.create(recursive: true);
      }
      _cookieJar = PersistCookieJar(storage: FileStorage(cookieDir.path));
      _dio.interceptors.add(CookieManager(_cookieJar!));
    }
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final method = options.method.toUpperCase();
          if (method != 'GET' && method != 'HEAD' && _csrfToken.isNotEmpty) {
            options.headers['X-CSRF-Token'] = _csrfToken;
          }
          handler.next(options);
        },
        onError: (err, handler) {
          if (kDebugMode) {
            debugPrint(
              '[DtApiClient] ${err.requestOptions.method} '
              '${err.requestOptions.path} -> ${err.response?.statusCode ?? 'NETWORK_ERR'}',
            );
          }
          handler.next(err);
        },
      ),
    );
    _initialized = true;
  }

  Future<void> clearCookies() async {
    _csrfToken = '';
    if (_cookieJar != null) {
      await _cookieJar!.deleteAll();
    }
  }

  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, dynamic>? query,
    CancelToken? cancelToken,
  }) async {
    await init();
    final res = await _dio.get<dynamic>(
      path,
      queryParameters: query,
      cancelToken: cancelToken,
    );
    return _normalizeEnvelope(res.data);
  }

  Future<Map<String, dynamic>> postJson(
    String path, {
    Map<String, dynamic>? body,
    Map<String, dynamic>? query,
  }) async {
    await init();
    final res = await _dio.post<dynamic>(
      path,
      data: body ?? const <String, dynamic>{},
      queryParameters: query,
    );
    return _normalizeEnvelope(res.data);
  }

  Map<String, dynamic> _normalizeEnvelope(dynamic raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) {
      return raw.map((k, v) => MapEntry(k.toString(), v));
    }
    return const <String, dynamic>{'success': false, 'message': 'Unexpected response format.'};
  }
}
