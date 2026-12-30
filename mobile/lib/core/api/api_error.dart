import 'package:dio/dio.dart';

/// One entry of the documented error envelope's `details`.
class ApiErrorDetail {
  const ApiErrorDetail({required this.field, required this.message});

  final String field;
  final String message;
}

/// Frontend-only codes (no usable response from the server); same names as the Web app.
abstract final class ClientErrorCodes {
  static const String network = 'CLIENT_NETWORK_ERROR';
  static const String timeout = 'CLIENT_TIMEOUT';
  static const String unexpected = 'CLIENT_UNEXPECTED_RESPONSE';

  /// The backend answered a sign-in, refresh or sign-out with 404 FEATURE_NOT_AVAILABLE: it does not accept the
  /// mobile client type that ApiClient declares (Module 01.1, `FINLEDIQ_MOBILE_CLIENTS_ENABLED` off). Mobile-only
  /// code: the stored sign-in is kept, because the session itself is still valid.
  static const String mobileSignInUnavailable = 'CLIENT_MOBILE_SIGN_IN_UNAVAILABLE';
}

/// Backend codes after which the session is over (sign-in screen). Contract §0.
const Set<String> sessionEndingCodes = <String>{'NOT_AUTHENTICATED', 'SESSION_ENDED', 'INVALID_REFRESH_TOKEN'};

/// Every failed request becomes an [ApiError]. Branch on [code] (stable contract), never on [message].
/// The error never carries request bodies or tokens.
class ApiError implements Exception {
  const ApiError({
    required this.status,
    required this.code,
    required this.message,
    this.details = const <ApiErrorDetail>[],
    this.requestId,
    this.retryAfterSeconds,
  });

  /// HTTP status, or null when no response was received.
  final int? status;
  final String code;
  final String message;
  final List<ApiErrorDetail> details;
  final String? requestId;

  /// Seconds from the `Retry-After` header (429), when readable.
  final int? retryAfterSeconds;

  bool get isNetworkOrServerError => status == null || status! >= 500;

  /// Field-level messages keyed by field name (first message per field).
  Map<String, String> fieldErrors() {
    final Map<String, String> result = <String, String>{};
    for (final ApiErrorDetail detail in details) {
      result.putIfAbsent(detail.field, () => detail.message);
    }
    return result;
  }

  @override
  String toString() => 'ApiError($status, $code)';

  /// Validates the documented envelope instead of assuming it; null when the body is not one.
  static ({String code, String message, List<ApiErrorDetail> details, String? requestId})? parseEnvelope(Object? body) {
    if (body is! Map || body['error'] is! Map) return null;
    final Map<dynamic, dynamic> error = body['error'] as Map<dynamic, dynamic>;
    final Object? code = error['code'];
    final Object? message = error['message'];
    if (code is! String || message is! String) return null;
    final List<ApiErrorDetail> details = <ApiErrorDetail>[];
    final Object? rawDetails = error['details'];
    if (rawDetails is List) {
      for (final Object? item in rawDetails) {
        if (item is Map && item['field'] is String && item['message'] is String) {
          details.add(ApiErrorDetail(field: item['field'] as String, message: item['message'] as String));
        }
      }
    }
    final Object? requestId = error['request_id'];
    return (code: code, message: message, details: details, requestId: requestId is String ? requestId : null);
  }

  static int? _retryAfter(String? raw) {
    if (raw == null) return null;
    final int? seconds = int.tryParse(raw.trim());
    return seconds != null && seconds >= 0 ? seconds : null;
  }

  /// Converts anything thrown by Dio (or our own code) into an [ApiError].
  static ApiError from(Object error) {
    if (error is ApiError) return error;
    if (error is DioException) {
      final Response<dynamic>? response = error.response;
      if (response == null) {
        final bool timedOut =
            error.type == DioExceptionType.connectionTimeout ||
            error.type == DioExceptionType.sendTimeout ||
            error.type == DioExceptionType.receiveTimeout;
        return ApiError(
          status: null,
          code: timedOut ? ClientErrorCodes.timeout : ClientErrorCodes.network,
          message: timedOut ? 'The server took too long to respond.' : 'The server could not be reached.',
        );
      }
      final String? headerRequestId = response.headers.value('x-request-id');
      final envelope = parseEnvelope(response.data);
      if (envelope != null) {
        return ApiError(
          status: response.statusCode,
          code: envelope.code,
          message: envelope.message,
          details: envelope.details,
          requestId: envelope.requestId ?? headerRequestId,
          retryAfterSeconds: _retryAfter(response.headers.value('retry-after')),
        );
      }
      return ApiError(
        status: response.statusCode,
        code: ClientErrorCodes.unexpected,
        message: 'The server returned an unexpected response.',
        requestId: headerRequestId,
      );
    }
    return const ApiError(status: null, code: ClientErrorCodes.unexpected, message: 'Unexpected error.');
  }
}
