import 'dart:async';
import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../config/app_config.dart';
import '../errors/app_exception.dart';
import '../security/session_storage.dart';
import '../utils/formatters.dart';
import 'api_response.dart';

/// Shared HTTP client wrapping Dio with persistent cookies (for PHP/Worker cookie sessions),
/// optional Bearer token auth, CSRF header injection, cancellation, and typed exceptions.
class ApiClient {
  ApiClient({
    required this.config,
    required this.sessionStorage,
    Dio? dio,
    CookieJar? cookieJar,
  })  : _cookieJar = cookieJar ?? CookieJar(),
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: config.apiBaseUrl,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 25),
                sendTimeout: const Duration(seconds: 20),
                headers: const {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json',
                },
                validateStatus: (status) => status != null && status < 600,
              ),
            ) {
    if (!kIsWeb) {
      _dio.interceptors.add(CookieManager(_cookieJar));
    }
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final accessToken = await sessionStorage.getAccessToken();
          if (accessToken != null && accessToken.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $accessToken';
          }
          final csrf = await sessionStorage.getCsrfToken();
          if (csrf != null && csrf.isNotEmpty) {
            options.headers['X-CSRF-Token'] = csrf;
          }
          // Preserve same-origin signal for CSRF-guarded Worker endpoints
          if (options.method.toUpperCase() != 'GET' && !kIsWeb) {
            options.headers.putIfAbsent('Origin', () => config.apiBaseUrl);
          }
          if (kDebugMode) {
            debugPrint(
              '[API] ${options.method} ${options.path} '
              '${DtFormatters.redactSensitive(options.queryParameters.toString())}',
            );
          }
          handler.next(options);
        },
        onResponse: (response, handler) async {
          if (response.data is Map) {
            final csrf = (response.data as Map)['csrf_token'];
            if (csrf is String && csrf.isNotEmpty) {
              await sessionStorage.setCsrfToken(csrf);
            }
          }
          handler.next(response);
        },
      ),
    );
  }

  final AppConfig config;
  final SessionStorage sessionStorage;
  final Dio _dio;
  CookieJar _cookieJar;
  bool _persistentCookiesReady = false;

  /// Initializes disk-backed cookies so customer sessions survive app restarts.
  Future<void> initPersistentCookies() async {
    if (_persistentCookiesReady || kIsWeb) return;
    try {
      final dir = await getApplicationSupportDirectory();
      final cookieDir = Directory('${dir.path}/dt_cookies');
      if (!await cookieDir.exists()) {
        await cookieDir.create(recursive: true);
      }
      _cookieJar = PersistCookieJar(storage: FileStorage(cookieDir.path));
      _dio.interceptors.removeWhere((i) => i is CookieManager);
      _dio.interceptors.insert(0, CookieManager(_cookieJar));
      _persistentCookiesReady = true;
    } catch (_) {
      // Fall back to in-memory CookieJar if filesystem is unavailable (e.g. unit tests)
    }
  }

  Future<void> clearCookies() async {
    try {
      await _cookieJar.deleteAll();
    } catch (_) {}
  }

  Future<ApiResponse> get(
    String path, {
    Map<String, dynamic>? query,
    CancelToken? cancelToken,
    bool throwOnError = true,
  }) async {
    return _execute(
      () => _dio.get<dynamic>(
        path,
        queryParameters: _cleanMap(query),
        cancelToken: cancelToken,
      ),
      throwOnError: throwOnError,
    );
  }

  Future<ApiResponse> post(
    String path, {
    Map<String, dynamic>? query,
    Object? body,
    CancelToken? cancelToken,
    Options? options,
    bool throwOnError = true,
  }) async {
    return _execute(
      () => _dio.post<dynamic>(
        path,
        queryParameters: _cleanMap(query),
        data: body,
        cancelToken: cancelToken,
        options: options,
      ),
      throwOnError: throwOnError,
    );
  }

  Future<ApiResponse> put(
    String path, {
    Map<String, dynamic>? query,
    Object? body,
    CancelToken? cancelToken,
    bool throwOnError = true,
  }) async {
    return _execute(
      () => _dio.put<dynamic>(
        path,
        queryParameters: _cleanMap(query),
        data: body,
        cancelToken: cancelToken,
      ),
      throwOnError: throwOnError,
    );
  }

  Future<ApiResponse> delete(
    String path, {
    Map<String, dynamic>? query,
    Object? body,
    CancelToken? cancelToken,
    bool throwOnError = true,
  }) async {
    return _execute(
      () => _dio.delete<dynamic>(
        path,
        queryParameters: _cleanMap(query),
        data: body,
        cancelToken: cancelToken,
      ),
      throwOnError: throwOnError,
    );
  }

  Future<ApiResponse> _execute(
    Future<Response<dynamic>> Function() call, {
    required bool throwOnError,
  }) async {
    try {
      final response = await call();
      final status = response.statusCode ?? 200;
      final parsed = ApiResponse.fromDynamic(response.data, statusCode: status);
      if (throwOnError && (status >= 400 || !parsed.success)) {
        throw _mapError(status, parsed);
      }
      return parsed;
    } on AppException {
      rethrow;
    } on DioException catch (e) {
      if (e.type == DioExceptionType.cancel) {
        throw const CancelledException();
      }
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout) {
        throw const TimeoutAppException();
      }
      if (e.response != null) {
        final status = e.response!.statusCode ?? 500;
        final parsed =
            ApiResponse.fromDynamic(e.response!.data, statusCode: status);
        throw _mapError(status, parsed);
      }
      throw NetworkException(
        'Unable to reach DT Brand\'s servers. Please check your connection.',
        e,
      );
    } on SocketException catch (e) {
      throw NetworkException(
        'No internet connection. Please reconnect and retry.',
        e,
      );
    } catch (e) {
      throw ServerException('Unexpected error: $e');
    }
  }

  AppException _mapError(int status, ApiResponse parsed) {
    final msg = parsed.displayMessage.isNotEmpty
        ? parsed.displayMessage
        : 'Request failed (HTTP $status).';
    final code = parsed.raw['code']?.toString();
    return switch (status) {
      400 => ValidationException(msg, statusCode: 400),
      401 => UnauthorizedException(msg, code),
      403 => ForbiddenException(msg, code),
      404 => NotFoundException(msg),
      409 => ConflictException(msg, code),
      422 => ValidationException(msg, statusCode: 422),
      429 => RateLimitException(msg),
      501 => ServerException(
          parsed.displayMessage.isNotEmpty
              ? parsed.displayMessage
              : 'This feature is not yet available on the current server.',
          statusCode: 501,
          code: 'NOT_IMPLEMENTED',
        ),
      503 => ServerException(msg, statusCode: 503, code: 'UNAVAILABLE'),
      _ => ServerException(msg, statusCode: status, code: code),
    };
  }

  Map<String, dynamic>? _cleanMap(Map<String, dynamic>? input) {
    if (input == null) return null;
    final out = <String, dynamic>{};
    input.forEach((key, value) {
      if (value != null && value.toString().isNotEmpty) {
        out[key] = value;
      }
    });
    return out.isEmpty ? null : out;
  }
}
