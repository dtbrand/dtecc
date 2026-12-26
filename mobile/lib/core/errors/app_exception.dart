/// Explicit typed exception hierarchy for API, auth, validation, and network errors.
sealed class AppException implements Exception {
  const AppException(this.message, {this.statusCode, this.code, this.cause});

  final String message;
  final int? statusCode;
  final String? code;
  final Object? cause;

  @override
  String toString() => 'AppException($statusCode/$code): $message';
}

class NetworkException extends AppException {
  const NetworkException([
    super.message = 'Unable to connect. Check your internet connection.',
    Object? cause,
  ]) : super(cause: cause);
}

class TimeoutAppException extends AppException {
  const TimeoutAppException([
    super.message = 'Request timed out. Please try again.',
  ]);
}

class UnauthorizedException extends AppException {
  const UnauthorizedException([
    super.message = 'Please sign in to continue.',
    String? code,
  ]) : super(statusCode: 401, code: code);
}

class ForbiddenException extends AppException {
  const ForbiddenException([
    super.message = 'You do not have permission for this action.',
    String? code,
  ]) : super(statusCode: 403, code: code);
}

class NotFoundException extends AppException {
  const NotFoundException([
    super.message = 'Requested resource was not found.',
  ]) : super(statusCode: 404);
}

class ConflictException extends AppException {
  const ConflictException([
    super.message = 'This request conflicts with the current state.',
    String? code,
  ]) : super(statusCode: 409, code: code);
}

class ValidationException extends AppException {
  const ValidationException(
    super.message, {
    super.statusCode = 422,
    this.fieldErrors = const {},
  });

  final Map<String, String> fieldErrors;
}

class RateLimitException extends AppException {
  const RateLimitException([
    super.message = 'Too many requests. Please wait a moment and try again.',
    this.retryAfterSeconds,
  ]) : super(statusCode: 429);

  final int? retryAfterSeconds;
}

class ServerException extends AppException {
  const ServerException(
    super.message, {
    super.statusCode = 500,
    super.code,
  });
}

class CancelledException extends AppException {
  const CancelledException() : super('Request cancelled.');
}
