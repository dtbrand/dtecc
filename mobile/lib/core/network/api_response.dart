/// Normalizes both Worker/PHP `{ success, message, ... }` and `{ status, message, data }` envelopes.
class ApiResponse {
  const ApiResponse({
    required this.success,
    required this.raw,
    this.message,
    this.error,
    this.statusCode,
  });

  final bool success;
  final Map<String, dynamic> raw;
  final String? message;
  final String? error;
  final int? statusCode;

  factory ApiResponse.fromDynamic(dynamic body, {int? statusCode}) {
    if (body is Map) {
      final map = Map<String, dynamic>.from(
        body.map((k, v) => MapEntry(k.toString(), v)),
      );
      final hasSuccess = map.containsKey('success');
      final hasStatus = map['status'] is String;
      final ok = hasSuccess
          ? map['success'] == true || map['success'] == 1 || map['success'] == 'true'
          : hasStatus
              ? (map['status'] as String).toLowerCase() == 'success' ||
                  (map['status'] as String).toLowerCase() == 'ok'
              : (statusCode ?? 200) < 400;
      return ApiResponse(
        success: ok,
        raw: map,
        message: map['message']?.toString(),
        error: map['error']?.toString(),
        statusCode: statusCode,
      );
    }
    return ApiResponse(
      success: (statusCode ?? 200) < 400,
      raw: body is List ? {'items': body} : {},
      statusCode: statusCode,
    );
  }

  String get displayMessage =>
      (message?.trim().isNotEmpty == true ? message : error)?.trim() ?? '';

  dynamic get data => raw['data'] ?? raw;

  Map<String, dynamic> mapAt(String key) {
    final val = raw[key];
    if (val is Map) {
      return Map<String, dynamic>.from(
        val.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return const {};
  }

  List<Map<String, dynamic>> listAt(String key) {
    final val = raw[key];
    if (val is List) {
      return val
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(
              e.map((k, v) => MapEntry(k.toString(), v))))
          .toList();
    }
    return const [];
  }
}
