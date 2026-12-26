import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Encrypted key-value store for session tokens, CSRF tokens, and user-scoped metadata.
/// Always cleared on logout or role switch to prevent cross-account leakage.
class SessionStorage {
  SessionStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  static const String _kCsrfToken = 'dt_csrf_token';
  static const String _kAccessToken = 'dt_access_token';
  static const String _kRefreshToken = 'dt_refresh_token';
  static const String _kBiometricEnabled = 'dt_biometric_enabled';
  static const String _kLastRole = 'dt_last_role';
  static const String _kLastUserId = 'dt_last_user_id';
  static const String _kDevicePushToken = 'dt_device_push_token';

  Future<String?> getCsrfToken() => _storage.read(key: _kCsrfToken);
  Future<void> setCsrfToken(String? value) =>
      value == null || value.isEmpty
          ? _storage.delete(key: _kCsrfToken)
          : _storage.write(key: _kCsrfToken, value: value);

  Future<String?> getAccessToken() => _storage.read(key: _kAccessToken);
  Future<void> setAccessToken(String? value) =>
      value == null || value.isEmpty
          ? _storage.delete(key: _kAccessToken)
          : _storage.write(key: _kAccessToken, value: value);

  Future<String?> getRefreshToken() => _storage.read(key: _kRefreshToken);
  Future<void> setRefreshToken(String? value) =>
      value == null || value.isEmpty
          ? _storage.delete(key: _kRefreshToken)
          : _storage.write(key: _kRefreshToken, value: value);

  Future<bool> isBiometricEnabled() async {
    return (await _storage.read(key: _kBiometricEnabled)) == 'true';
  }

  Future<void> setBiometricEnabled(bool enabled) =>
      _storage.write(key: _kBiometricEnabled, value: enabled ? 'true' : 'false');

  Future<String?> getLastRole() => _storage.read(key: _kLastRole);
  Future<void> setLastRole(String? role) =>
      role == null ? _storage.delete(key: _kLastRole) : _storage.write(key: _kLastRole, value: role);

  Future<String?> getLastUserId() => _storage.read(key: _kLastUserId);
  Future<void> setLastUserId(String? uid) =>
      uid == null ? _storage.delete(key: _kLastUserId) : _storage.write(key: _kLastUserId, value: uid);

  Future<String?> getDevicePushToken() => _storage.read(key: _kDevicePushToken);
  Future<void> setDevicePushToken(String? token) =>
      token == null ? _storage.delete(key: _kDevicePushToken) : _storage.write(key: _kDevicePushToken, value: token);

  /// Clears all auth/session/role tokens on logout or account switch.
  Future<void> clearSession() async {
    await Future.wait([
      _storage.delete(key: _kCsrfToken),
      _storage.delete(key: _kAccessToken),
      _storage.delete(key: _kRefreshToken),
      _storage.delete(key: _kLastRole),
      _storage.delete(key: _kLastUserId),
    ]);
  }
}
