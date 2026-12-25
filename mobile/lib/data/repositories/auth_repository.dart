import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../core/security/session_storage.dart';
import '../../domain/models/user.dart';

class AuthResult {
  const AuthResult({
    required this.success,
    this.user,
    this.message = '',
    this.pendingApproval = false,
    this.csrfToken,
    this.accessToken,
    this.refreshToken,
  });

  final bool success;
  final AppUser? user;
  final String message;
  final bool pendingApproval;
  final String? csrfToken;
  final String? accessToken;
  final String? refreshToken;
}

class AuthRepository {
  AuthRepository({required this.client, required this.storage});

  final ApiClient client;
  final SessionStorage storage;

  Future<AppUser?> fetchSession() async {
    final res = await client.get(
      ApiEndpoints.auth,
      query: {'action': 'session'},
      throwOnError: false,
    );
    if (!res.success || res.raw['user'] is! Map) {
      return null;
    }
    final userMap = res.mapAt('user');
    final user = AppUser.fromJson(userMap);
    await storage.setLastRole(user.role.apiValue);
    await storage.setLastUserId(user.id.toString());
    return user;
  }

  Future<AuthResult> login({
    required String identity,
    required String password,
    bool asAdmin = false,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': asAdmin ? 'admin_login' : 'login'},
      body: {
        'action': asAdmin ? 'admin_login' : 'login',
        if (asAdmin) 'email': identity.trim() else 'identity': identity.trim(),
        'phone': identity.trim(),
        'password': password,
      },
      throwOnError: false,
    );
    final pending = res.raw['pending_approval'] == true;
    final user = res.raw['user'] is Map ? AppUser.fromJson(res.mapAt('user')) : null;
    if (res.success && user != null) {
      await _persistTokens(res.raw, user);
    }
    return AuthResult(
      success: res.success && user != null,
      user: user,
      message: res.displayMessage,
      pendingApproval: pending || (user?.isPendingApproval ?? false),
      csrfToken: res.raw['csrf_token']?.toString(),
      accessToken: res.raw['access_token']?.toString(),
      refreshToken: res.raw['refresh_token']?.toString(),
    );
  }

  Future<AuthResult> register({
    required String name,
    required String phone,
    required String email,
    required String password,
    required String role,
    String? companyName,
    String? gstNumber,
    String? city,
    String? state,
    String? inviteCode,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'register'},
      body: {
        'action': 'register',
        'name': name.trim(),
        'phone': phone.trim(),
        'email': email.trim(),
        'password': password,
        'role': role,
        'type': role,
        if (companyName != null && companyName.trim().isNotEmpty)
          'company_name': companyName.trim(),
        if (gstNumber != null && gstNumber.trim().isNotEmpty)
          'gst_number': gstNumber.trim().toUpperCase(),
        if (city != null && city.trim().isNotEmpty) 'city': city.trim(),
        if (state != null && state.trim().isNotEmpty) 'state': state.trim(),
        if (inviteCode != null && inviteCode.trim().isNotEmpty)
          'invite': inviteCode.trim(),
      },
      throwOnError: false,
    );
    final pending = res.raw['pending_approval'] == true;
    final user = res.raw['user'] is Map ? AppUser.fromJson(res.mapAt('user')) : null;
    if (res.success && user != null && !pending) {
      await _persistTokens(res.raw, user);
    }
    return AuthResult(
      success: res.success,
      user: user,
      message: res.displayMessage,
      pendingApproval: pending || (user?.isPendingApproval ?? false),
    );
  }

  Future<String> sendOtp({required String target, String channel = 'whatsapp'}) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'send_otp'},
      body: {
        'action': 'send_otp',
        'identity': target.trim(),
        'phone': target.trim(),
        'email': target.trim(),
        'channel': channel,
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'OTP sent.';
  }

  Future<AuthResult> verifyOtp({
    required String target,
    required String otp,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'verify_otp'},
      body: {
        'action': 'verify_otp',
        'identity': target.trim(),
        'phone': target.trim(),
        'otp': otp.trim(),
      },
      throwOnError: false,
    );
    final user = res.raw['user'] is Map ? AppUser.fromJson(res.mapAt('user')) : null;
    if (res.success && user != null) {
      await _persistTokens(res.raw, user);
    }
    return AuthResult(
      success: res.success,
      user: user,
      message: res.displayMessage,
    );
  }

  Future<String> forgotPassword(String identity) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'forgot_password'},
      body: {'action': 'forgot_password', 'identity': identity.trim()},
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Reset instructions sent if the account exists.';
  }

  Future<String> resetPassword({
    required String identity,
    required String token,
    required String newPassword,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'reset_password'},
      body: {
        'action': 'reset_password',
        'identity': identity.trim(),
        'token': token.trim(),
        'otp': token.trim(),
        'password': newPassword,
        'new_password': newPassword,
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'Password reset.';
  }

  Future<void> logout({bool isAdmin = false}) async {
    try {
      await client.post(
        ApiEndpoints.auth,
        query: {'action': isAdmin ? 'admin_logout' : 'logout'},
        body: {'action': isAdmin ? 'admin_logout' : 'logout'},
        throwOnError: false,
      );
    } finally {
      await storage.clearSession();
      await client.clearCookies();
    }
  }

  Future<AppUser> updateProfile({
    required String name,
    String? email,
    String? companyName,
    String? gstNumber,
    String? city,
    String? state,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'update_profile'},
      body: {
        'action': 'update_profile',
        'name': name.trim(),
        if (email != null) 'email': email.trim(),
        if (companyName != null) 'company_name': companyName.trim(),
        if (gstNumber != null) 'gst_number': gstNumber.trim().toUpperCase(),
        if (city != null) 'city': city.trim(),
        if (state != null) 'state': state.trim(),
      },
    );
    return AppUser.fromJson(res.mapAt('user').isNotEmpty ? res.mapAt('user') : res.raw);
  }

  Future<String> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    final res = await client.post(
      ApiEndpoints.auth,
      query: {'action': 'change_password'},
      body: {
        'action': 'change_password',
        'current_password': currentPassword,
        'new_password': newPassword,
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'Password updated.';
  }

  Future<List<UserAddress>> getAddresses() async {
    final res = await client.get(
      ApiEndpoints.auth,
      query: {'action': 'get_addresses'},
      throwOnError: false,
    );
    if (!res.success) return const [];
    return res.listAt('addresses').map(UserAddress.fromJson).toList();
  }

  Future<void> saveAddress(UserAddress address) async {
    await client.post(
      ApiEndpoints.auth,
      query: {'action': 'save_address'},
      body: {'action': 'save_address', ...address.toPayload()},
    );
  }

  Future<void> setDefaultAddress(int id) async {
    await client.post(
      ApiEndpoints.auth,
      query: {'action': 'set_default_address'},
      body: {'action': 'set_default_address', 'id': id},
    );
  }

  Future<void> deleteAddress(int id) async {
    await client.post(
      ApiEndpoints.auth,
      query: {'action': 'delete_address'},
      body: {'action': 'delete_address', 'id': id},
    );
  }

  Future<PersonalLink?> getPersonalLink() async {
    final res = await client.get(
      ApiEndpoints.auth,
      query: {'action': 'get_personal_link'},
      throwOnError: false,
    );
    if (!res.success) return null;
    final map = res.mapAt('personal_link');
    return map.isEmpty ? null : PersonalLink.fromJson(map);
  }

  Future<String> requestAccountDeletion({String reason = ''}) async {
    final res = await client.post(
      ApiEndpoints.mobileAuth,
      query: {'action': 'delete_account'},
      body: {'action': 'delete_account', 'reason': reason.trim()},
    );
    await storage.clearSession();
    await client.clearCookies();
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Account deletion request submitted.';
  }

  Future<void> _persistTokens(Map<String, dynamic> raw, AppUser user) async {
    if (raw['csrf_token'] is String) {
      await storage.setCsrfToken(raw['csrf_token'] as String);
    }
    if (raw['access_token'] is String) {
      await storage.setAccessToken(raw['access_token'] as String);
    }
    if (raw['refresh_token'] is String) {
      await storage.setRefreshToken(raw['refresh_token'] as String);
    }
    await storage.setLastRole(user.role.apiValue);
    await storage.setLastUserId(user.id.toString());
  }
}
