import 'package:finlediq_mobile/core/api/api_client.dart';
import 'package:finlediq_mobile/core/api/api_error.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/config/app_config.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fakes.dart';

/// Port of frontend/src/lib/api/client.test.ts.
void main() {
  late FakeAdapter adapter;
  late MemorySecureStore secure;
  late TokenStore tokens;
  late ApiClient client;
  late List<SessionEndReason> ended;
  late int passwordSignals;

  Future<void> setup({Duration accessValidFor = const Duration(minutes: 10)}) async {
    adapter = FakeAdapter();
    secure = MemorySecureStore();
    tokens = TokenStore(secure);
    client = ApiClient(
      config: const AppConfig(apiBaseUrl: 'http://localhost/api/v1'),
      tokenStore: tokens,
      dio: fakeDio(adapter),
      refreshDio: fakeDio(adapter),
    );
    ended = <SessionEndReason>[];
    passwordSignals = 0;
    client.sessionEnded.listen(ended.add);
    client.passwordChangeRequired.listen((_) => passwordSignals++);
    await tokens.save(
      Tokens(
        accessToken: 'access-1',
        accessTokenExpiresAt: DateTime.now().add(accessValidFor),
        refreshToken: 'refresh-1',
        refreshTokenExpiresAt: DateTime.utc(2099),
      ),
    );
  }

  /// Accepts only [valid]; TOKEN_EXPIRED otherwise.
  FakeHandler protectedEndpoint(String valid) =>
      (SentRequest r) => r.headers['Authorization'] == 'Bearer $valid'
      ? const FakeResponse(200, <String, bool>{'ok': true})
      : apiError(401, 'TOKEN_EXPIRED');

  test('sends the access token as a Bearer header', () async {
    await setup();
    adapter.routes['GET /me'] = (_) => const FakeResponse(200, <String, bool>{'ok': true});
    await client.get('/me');
    expect(adapter.requests.single.headers['Authorization'], 'Bearer access-1');
  });

  test('sends no Authorization header to public endpoints', () async {
    await setup();
    adapter.routes['POST /auth/login'] = (_) => const FakeResponse(200, <String, bool>{'ok': true});
    await client.post('/auth/login', data: <String, String>{}, auth: false);
    expect(adapter.requests.single.headers.containsKey('Authorization'), isFalse);
  });

  test('on TOKEN_EXPIRED refreshes once, stores the new pair (refresh token in secure storage) and retries', () async {
    await setup();
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));

    final Object? body = await client.get('/me');

    expect(body, <String, bool>{'ok': true});
    final SentRequest refresh = adapter.requests.firstWhere((SentRequest r) => r.path == '/auth/refresh');
    expect(refresh.body, <String, String>{'refresh_token': 'refresh-1'});
    expect(tokens.current?.accessToken, 'access-2');
    expect(secure.values[TokenStore.refreshTokenKey], 'refresh-2');
  });

  test('single-flight: concurrent expired requests share ONE refresh call', () async {
    await setup();
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    adapter.routes['POST /auth/refresh'] = (_) =>
        FakeResponse(200, tokenPair(2), const <String, List<String>>{}, const Duration(milliseconds: 30));

    final List<Object?> results = await Future.wait(<Future<Object?>>[for (int i = 0; i < 4; i++) client.get('/me')]);

    expect(results, everyElement(<String, bool>{'ok': true}));
    expect(adapter.count('POST /auth/refresh'), 1);
  });

  test('refreshes proactively when the access token is about to expire', () async {
    await setup(accessValidFor: const Duration(seconds: 5));
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));

    await client.get('/me');

    expect(adapter.count('POST /auth/refresh'), 1);
    expect(adapter.count('GET /me'), 1);
    expect(tokens.current?.accessToken, 'access-2');
  });

  test('ends the session (memory and secure storage) when the refresh token is rejected', () async {
    await setup();
    adapter.routes['GET /me'] = protectedEndpoint('never');
    adapter.routes['POST /auth/refresh'] = (_) => apiError(401, 'INVALID_REFRESH_TOKEN');

    final Object error = await client.get('/me').then<Object>((_) => 'no error', onError: (Object e) => e);

    expect(error, isA<ApiError>().having((ApiError e) => e.code, 'code', 'INVALID_REFRESH_TOKEN'));
    expect(tokens.current, isNull);
    expect(secure.values, isEmpty);
    await pumpEventQueue();
    expect(ended, <SessionEndReason>[SessionEndReason.expired]);
  });

  for (final String code in <String>['SESSION_ENDED', 'NOT_AUTHENTICATED']) {
    test('ends the session on $code', () async {
      await setup();
      adapter.routes['GET /me'] = (_) => apiError(401, code);
      await expectLater(client.get('/me'), throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', code)));
      expect(tokens.current, isNull);
      await pumpEventQueue();
      expect(ended, <SessionEndReason>[SessionEndReason.ended]);
    });
  }

  test('signals PASSWORD_CHANGE_REQUIRED without ending the session', () async {
    await setup();
    adapter.routes['GET /businesses'] = (_) => apiError(403, 'PASSWORD_CHANGE_REQUIRED');
    await expectLater(client.get('/businesses'), throwsA(isA<ApiError>()));
    await pumpEventQueue();
    expect(passwordSignals, 1);
    expect(ended, isEmpty);
    expect(tokens.current, isNotNull);
  });

  test('does not resurrect a session that was signed out while a refresh was in flight', () async {
    await setup();
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    adapter.routes['POST /auth/refresh'] = (_) =>
        FakeResponse(200, tokenPair(2), const <String, List<String>>{}, const Duration(milliseconds: 30));

    final Future<Object> pending = client.get('/me').then<Object>((_) => 'no error', onError: (Object e) => e);
    await Future<void>.delayed(const Duration(milliseconds: 5));
    await tokens.clear(); // user signs out

    expect(await pending, isA<ApiError>());
    expect(tokens.current, isNull);
    expect(secure.values, isEmpty);
  });

  test('a restored session (empty access token) refreshes before the first request', () async {
    adapter = FakeAdapter();
    secure = MemorySecureStore()..values[TokenStore.refreshTokenKey] = 'refresh-1';
    tokens = TokenStore(secure);
    client = ApiClient(
      config: const AppConfig(apiBaseUrl: 'http://localhost/api/v1'),
      tokenStore: tokens,
      dio: fakeDio(adapter),
      refreshDio: fakeDio(adapter),
    );
    expect(await tokens.restore(), isNotNull);
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));

    await client.get('/me');

    expect(adapter.requests.map((SentRequest r) => r.path), <String>['/auth/refresh', '/me']);
  });

  test('past the absolute session end (refresh_token_expires_at): signed out without calling the server', () async {
    await setup(accessValidFor: Duration.zero);
    await tokens.save(
      Tokens(
        accessToken: 'access-1',
        accessTokenExpiresAt: DateTime.now().subtract(const Duration(minutes: 1)),
        refreshToken: 'refresh-1',
        refreshTokenExpiresAt: DateTime.now().subtract(const Duration(seconds: 1)),
      ),
    );
    adapter.routes['GET /me'] = protectedEndpoint('access-1');
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));

    await expectLater(
      client.get('/me'),
      throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', 'SESSION_ENDED')),
    );
    expect(adapter.requests, isEmpty, reason: 'neither the refresh nor the request is sent');
    expect(tokens.current, isNull);
    expect(secure.values, isEmpty);
    await pumpEventQueue();
    expect(ended, <SessionEndReason>[SessionEndReason.expired]);
  });

  test('TOKEN_EXPIRED again after the one retry ends the session (no refresh loop)', () async {
    await setup();
    adapter.routes['GET /me'] = (_) => apiError(401, 'TOKEN_EXPIRED');
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));

    await expectLater(client.get('/me'), throwsA(isA<ApiError>()));
    expect(adapter.count('POST /auth/refresh'), 1);
    expect(adapter.count('GET /me'), 2);
    expect(tokens.current, isNull);
    await pumpEventQueue();
    expect(ended, <SessionEndReason>[SessionEndReason.ended]);
  });

  test('a network failure during refresh keeps the session (no forced sign-out while offline)', () async {
    await setup();
    adapter.routes['GET /me'] = protectedEndpoint('access-2');
    // No route for POST /auth/refresh: the fake adapter answers with a connection error.

    await expectLater(
      client.get('/me'),
      throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', ClientErrorCodes.network)),
    );
    expect(tokens.current?.refreshToken, 'refresh-1');
    expect(secure.values[TokenStore.refreshTokenKey], 'refresh-1');
    await pumpEventQueue();
    expect(ended, isEmpty);
  });

  test('a 403 PERMISSION_DENIED or 404 NOT_FOUND neither ends the session nor asks for a password change', () async {
    await setup();
    adapter.routes['GET /businesses/x'] = (_) => apiError(404, 'NOT_FOUND');
    adapter.routes['PATCH /businesses/y'] = (_) => apiError(403, 'PERMISSION_DENIED');
    await expectLater(client.get('/businesses/x'), throwsA(isA<ApiError>()));
    await expectLater(client.patch('/businesses/y', data: <String, Object>{}), throwsA(isA<ApiError>()));
    await pumpEventQueue();
    expect(ended, isEmpty);
    expect(passwordSignals, 0);
    expect(tokens.current, isNotNull);
  });

  group('ApiError.from', () {
    test('parses the envelope, field details, request id and Retry-After', () async {
      await setup();
      adapter.routes['GET /x'] = (_) => apiError(
        429,
        'ACCOUNT_TEMPORARILY_LOCKED',
        details: <Map<String, String>>[
          <String, String>{'field': 'phone', 'message': 'msg'},
        ],
        headers: <String, List<String>>{
          'Retry-After': <String>['900'],
        },
      );
      final ApiError error = await client
          .send('GET', '/x', auth: false)
          .then<ApiError>((_) => throw StateError('x'), onError: (Object e) => e as ApiError);
      expect(error.status, 429);
      expect(error.code, 'ACCOUNT_TEMPORARILY_LOCKED');
      expect(error.requestId, 'req-123');
      expect(error.retryAfterSeconds, 900);
      expect(error.fieldErrors(), <String, String>{'phone': 'msg'});
    });

    test('a response without the envelope → CLIENT_UNEXPECTED_RESPONSE (keeps the header request id)', () async {
      await setup();
      adapter.routes['GET /x'] = (_) => const FakeResponse(502, '<html>Bad gateway</html>', <String, List<String>>{
        'X-Request-ID': <String>['abc'],
      });
      final ApiError error = await client
          .send('GET', '/x', auth: false)
          .then<ApiError>((_) => throw StateError('x'), onError: (Object e) => e as ApiError);
      expect(error.status, 502);
      expect(error.code, ClientErrorCodes.unexpected);
      expect(error.requestId, 'abc');
    });

    test('a network failure → CLIENT_NETWORK_ERROR with no status', () async {
      await setup();
      final ApiError error = await client
          .send('GET', '/nowhere', auth: false)
          .then<ApiError>((_) => throw StateError('x'), onError: (Object e) => e as ApiError);
      expect(error.status, isNull);
      expect(error.code, ClientErrorCodes.network);
      expect(error.isNetworkOrServerError, isTrue);
    });

    test('parseEnvelope rejects bodies that do not match and drops malformed details', () {
      expect(ApiError.parseEnvelope(null), isNull);
      expect(ApiError.parseEnvelope(<String, String>{'detail': 'Not Found'}), isNull);
      expect(
        ApiError.parseEnvelope(<String, Object>{
          'error': <String, Object>{'code': 1, 'message': 'x'},
        }),
        isNull,
      );
      final parsed = ApiError.parseEnvelope(<String, Object>{
        'error': <String, Object>{
          'code': 'X',
          'message': 'm',
          'details': <Object>[
            <String, String>{'field': 'a', 'message': 'b'},
            <String, int>{'field': 3},
          ],
        },
      });
      expect(parsed?.code, 'X');
      expect(parsed?.details.length, 1);
      expect(parsed?.requestId, isNull);
    });
  });

  test('Tokens never print their values', () {
    final Tokens t = Tokens.fromPair(tokenPair(1), DateTime.now());
    expect(t.toString(), isNot(contains('access-1')));
    expect(t.toString(), isNot(contains('refresh-1')));
  });

  group('AppConfig', () {
    test('accepts https and local http only', () {
      expect(AppConfig.resolveApiBaseUrl('https://api.example.tj/api/v1/'), 'https://api.example.tj/api/v1');
      expect(AppConfig.resolveApiBaseUrl(''), AppConfig.developmentDefault);
      expect(AppConfig.resolveApiBaseUrl('http://127.0.0.1:8000/api/v1'), 'http://127.0.0.1:8000/api/v1');
      expect(() => AppConfig.resolveApiBaseUrl('http://api.example.tj/api/v1'), throwsArgumentError);
      expect(() => AppConfig.resolveApiBaseUrl('ftp://x'), throwsArgumentError);
    });

    test('development builds accept plain http to a private local-network backend (RFC 1918) only', () {
      expect(AppConfig.resolveApiBaseUrl('http://192.168.100.59:8000/api/v1'), 'http://192.168.100.59:8000/api/v1');
      expect(AppConfig.resolveApiBaseUrl('http://10.1.2.3:8000/api/v1/'), 'http://10.1.2.3:8000/api/v1');
      expect(AppConfig.resolveApiBaseUrl('http://172.20.0.5/api/v1'), 'http://172.20.0.5/api/v1');
      for (final String other in <String>[
        'http://172.32.0.5:8000/api/v1', // outside 172.16–31
        'http://192.169.1.1:8000/api/v1',
        'http://8.8.8.8:8000/api/v1',
        'http://192.168.100.59.example.tj/api/v1', // a public name that only starts like a private address
      ]) {
        expect(() => AppConfig.resolveApiBaseUrl(other), throwsArgumentError, reason: other);
      }
      expect(
        () => AppConfig.resolveApiBaseUrl('http://192.168.100.59:8000/api/v1', release: true),
        throwsArgumentError,
      );
    });

    test('release builds need an explicit https address (no development default, no local http)', () {
      expect(
        AppConfig.resolveApiBaseUrl('https://api.example.tj/api/v1', release: true),
        'https://api.example.tj/api/v1',
      );
      expect(() => AppConfig.resolveApiBaseUrl('', release: true), throwsArgumentError);
      expect(() => AppConfig.resolveApiBaseUrl('http://10.0.2.2:8000/api/v1', release: true), throwsArgumentError);
      expect(() => AppConfig.resolveApiBaseUrl('http://localhost:8000/api/v1', release: true), throwsArgumentError);
    });
  });
}
