import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';

/// In-memory secure storage (tests never touch the platform keychain / keystore).
class MemorySecureStore implements SecureStore {
  final Map<String, String> values = <String, String>{};

  @override
  Future<void> delete(String key) async => values.remove(key);

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;
}

/// A recorded request.
class SentRequest {
  SentRequest(this.method, this.path, this.headers, this.query, this.body);

  final String method;
  final String path;
  final Map<String, dynamic> headers;
  final Map<String, dynamic> query;
  final Object? body;
}

/// A canned response.
class FakeResponse {
  const FakeResponse(
    this.status, [
    this.body,
    this.headers = const <String, List<String>>{},
    this.delay = Duration.zero,
  ]);

  final int status;
  final Object? body;
  final Map<String, List<String>> headers;
  final Duration delay;
}

typedef FakeHandler = FutureOr<FakeResponse> Function(SentRequest request);

/// Dio adapter that answers from handlers keyed by "METHOD /path" (path relative to the base URL).
/// An unknown route throws a connection error, like an unreachable server.
class FakeAdapter implements HttpClientAdapter {
  FakeAdapter([Map<String, FakeHandler>? routes]) : routes = routes ?? <String, FakeHandler>{};

  final Map<String, FakeHandler> routes;
  final List<SentRequest> requests = <SentRequest>[];

  int count(String route) => requests.where((SentRequest r) => '${r.method} ${r.path}' == route).length;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final String base = Uri.parse(options.baseUrl).path;
    String path = options.uri.path;
    if (path.startsWith(base)) path = path.substring(base.length);
    final SentRequest request = SentRequest(
      options.method,
      path,
      Map<String, dynamic>.of(options.headers),
      options.queryParameters,
      options.data,
    );
    requests.add(request);
    final FakeHandler? handler = routes['${options.method} $path'];
    if (handler == null) {
      throw DioException.connectionError(requestOptions: options, reason: 'no route for ${options.method} $path');
    }
    final FakeResponse response = await handler(request);
    if (response.delay > Duration.zero) await Future<void>.delayed(response.delay);
    final bool json = response.body is Map || response.body is List;
    return ResponseBody.fromString(
      response.body == null ? '' : (json ? jsonEncode(response.body) : response.body.toString()),
      response.status,
      headers: <String, List<String>>{
        if (json) Headers.contentTypeHeader: <String>[Headers.jsonContentType],
        ...response.headers,
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Backend error envelope.
FakeResponse apiError(
  int status,
  String code, {
  String message = 'message',
  List<Map<String, String>>? details,
  Map<String, List<String>>? headers,
}) => FakeResponse(status, <String, Object?>{
  'error': <String, Object?>{
    'code': code,
    'message': message,
    'details': details ?? <Object>[],
    'request_id': 'req-123',
  },
}, headers ?? const <String, List<String>>{});

Map<String, Object> tokenPair(int n) => <String, Object>{
  'access_token': 'access-$n',
  'access_token_expires_in': 900,
  'refresh_token': 'refresh-$n',
  'refresh_token_expires_at': '2099-01-01T00:00:00Z',
  'token_type': 'bearer',
};

Dio fakeDio(FakeAdapter adapter, {String baseUrl = 'http://localhost/api/v1'}) =>
    Dio(BaseOptions(baseUrl: baseUrl, responseType: ResponseType.json))..httpClientAdapter = adapter;
