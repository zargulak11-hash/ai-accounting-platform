import 'dart:async';

import 'package:dio/dio.dart';

import '../auth/token_store.dart';
import '../config/app_config.dart';
import 'api_error.dart';

/// Why a session ended (same values as the Web app).
enum SessionEndReason { expired, ended, signedOut }

/// Centralized HTTP client for the FINLEDIQ API — a port of the Web client (frontend/src/lib/api/client.ts):
///
/// - Adds `Authorization: Bearer <access token>` to every request except the public auth endpoints.
/// - Refreshes tokens proactively shortly before the access token expires, and reactively on 401
///   TOKEN_EXPIRED (then retries the request once).
/// - SINGLE-FLIGHT refresh: concurrent callers share one in-flight `POST /auth/refresh`. The backend rotates the
///   refresh token and treats a replayed old token as theft, so two parallel refreshes would end the session.
/// - Ends the session on SESSION_ENDED / INVALID_REFRESH_TOKEN / NOT_AUTHENTICATED.
/// - Converts every failure to an [ApiError]. Never logs tokens, request bodies or response bodies.
class ApiClient {
  ApiClient({
    required AppConfig config,
    required TokenStore tokenStore,
    Dio? dio,
    Dio? refreshDio,
    DateTime Function()? now,
  }) : _config = config,
       _tokens = tokenStore,
       _now = now ?? DateTime.now,
       _dio = dio ?? _createDio(config),
       _refreshDio = refreshDio ?? _createDio(config);

  final AppConfig _config;
  final TokenStore _tokens;
  final DateTime Function() _now;
  final Dio _dio;

  /// Separate instance used only for the refresh call itself.
  final Dio _refreshDio;

  Future<Tokens>? _refreshInFlight;

  final StreamController<SessionEndReason> _sessionEnded = StreamController<SessionEndReason>.broadcast();
  final StreamController<void> _passwordChangeRequired = StreamController<void>.broadcast();

  /// Emits when the local session was cleared.
  Stream<SessionEndReason> get sessionEnded => _sessionEnded.stream;

  /// Emits when the backend answers 403 PASSWORD_CHANGE_REQUIRED.
  Stream<void> get passwordChangeRequired => _passwordChangeRequired.stream;

  TokenStore get tokenStore => _tokens;

  static Dio _createDio(AppConfig config) {
    return Dio(
      BaseOptions(
        baseUrl: config.apiBaseUrl,
        connectTimeout: config.apiTimeout,
        sendTimeout: config.apiTimeout,
        receiveTimeout: config.apiTimeout,
        headers: <String, Object>{'Accept': 'application/json'},
        responseType: ResponseType.json,
      ),
    );
  }

  /// Clears local tokens and notifies listeners (no network call).
  Future<void> endSession(SessionEndReason reason) async {
    if (!_tokens.hasSession) return;
    await _tokens.clear();
    _sessionEnded.add(reason);
  }

  /// Starts a session with the tokens of a register/login response.
  Future<void> startSession(Tokens tokens) => _tokens.save(tokens);

  Future<Tokens> _performRefresh() async {
    final Tokens? current = _tokens.current;
    if (current == null) {
      throw const ApiError(status: 401, code: 'NOT_AUTHENTICATED', message: 'Please sign in to continue.');
    }
    final DateTime? sessionEnd = current.refreshTokenExpiresAt;
    if (sessionEnd != null && !sessionEnd.isAfter(_now())) {
      await endSession(SessionEndReason.expired);
      throw const ApiError(status: 401, code: 'SESSION_ENDED', message: 'Your session has ended.');
    }
    try {
      final Response<dynamic> response = await _refreshDio.post<dynamic>(
        '/auth/refresh',
        data: <String, String>{'refresh_token': current.refreshToken},
      );
      // The user may have signed out while the refresh was in flight: never resurrect the session.
      final Tokens? latest = _tokens.current;
      if (latest == null) {
        throw const ApiError(status: 401, code: 'NOT_AUTHENTICATED', message: 'Please sign in to continue.');
      }
      if (latest.refreshToken != current.refreshToken) return latest;
      final Tokens tokens = Tokens.fromPair(Map<String, dynamic>.from(response.data as Map), _now());
      await _tokens.save(tokens);
      return tokens;
    } on Object catch (error) {
      final ApiError apiError = ApiError.from(error);
      if (apiError.status == 401) await endSession(SessionEndReason.expired);
      throw apiError;
    }
  }

  /// Single-flight token refresh; resolves with the new tokens.
  Future<Tokens> refreshTokens() {
    return _refreshInFlight ??= _performRefresh().whenComplete(() => _refreshInFlight = null);
  }

  /// Sends a request. [auth] false = public endpoint (no Authorization header, no session handling).
  Future<dynamic> send(
    String method,
    String path, {
    Object? data,
    Map<String, Object?>? query,
    bool auth = true,
    Duration? timeout,
  }) async {
    return _send(method, path, data: data, query: query, auth: auth, timeout: timeout, retried: false);
  }

  Future<dynamic> _send(
    String method,
    String path, {
    required Object? data,
    required Map<String, Object?>? query,
    required bool auth,
    required Duration? timeout,
    required bool retried,
  }) async {
    String? sentAccessToken;
    final Map<String, Object> headers = <String, Object>{};
    if (auth) {
      Tokens? tokens = _tokens.current;
      if (tokens != null &&
          (_refreshInFlight != null ||
              !tokens.accessTokenExpiresAt.subtract(_config.accessTokenRefreshMargin).isAfter(_now()))) {
        tokens = await refreshTokens();
      }
      if (tokens != null && tokens.accessToken.isNotEmpty) {
        headers['Authorization'] = 'Bearer ${tokens.accessToken}';
        sentAccessToken = tokens.accessToken;
      }
    }

    try {
      final Response<dynamic> response = await _dio.request<dynamic>(
        path,
        data: data,
        queryParameters: query == null ? null : _cleanQuery(query),
        options: Options(method: method, headers: headers, sendTimeout: timeout, receiveTimeout: timeout),
      );
      return response.data;
    } on Object catch (error) {
      final ApiError apiError = ApiError.from(error);
      if (auth) {
        if (apiError.code == 'TOKEN_EXPIRED' && !retried) {
          final Tokens? current = _tokens.current;
          if (current != null) {
            // Another request may already have refreshed; only refresh if we sent the current token.
            if (current.accessToken == sentAccessToken) await refreshTokens();
            return _send(method, path, data: data, query: query, auth: auth, timeout: timeout, retried: true);
          }
        }
        if (sessionEndingCodes.contains(apiError.code) || apiError.code == 'TOKEN_EXPIRED') {
          await endSession(SessionEndReason.ended);
        } else if (apiError.code == 'PASSWORD_CHANGE_REQUIRED') {
          _passwordChangeRequired.add(null);
        }
      }
      throw apiError;
    }
  }

  /// Drops null values; everything else is sent as its string form (booleans as "true"/"false").
  static Map<String, String> _cleanQuery(Map<String, Object?> query) {
    return <String, String>{
      for (final MapEntry<String, Object?> entry in query.entries)
        if (entry.value != null) entry.key: entry.value.toString(),
    };
  }

  Future<dynamic> get(String path, {Map<String, Object?>? query}) => send('GET', path, query: query);
  Future<dynamic> post(String path, {Object? data, bool auth = true, Duration? timeout}) =>
      send('POST', path, data: data, auth: auth, timeout: timeout);
  Future<dynamic> patch(String path, {Object? data}) => send('PATCH', path, data: data);
  Future<dynamic> delete(String path, {Map<String, Object?>? query}) => send('DELETE', path, query: query);

  Future<void> dispose() async {
    await _sessionEnded.close();
    await _passwordChangeRequired.close();
  }
}

/// URL-encodes one path segment (ids are UUIDs, but never trust them).
String seg(String value) => Uri.encodeComponent(value);
