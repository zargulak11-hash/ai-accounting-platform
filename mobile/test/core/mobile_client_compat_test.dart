import 'package:finlediq_mobile/core/api/api_client.dart';
import 'package:finlediq_mobile/core/api/api_error.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/config/app_config.dart';
import 'package:finlediq_mobile/core/localization/mobile_messages.dart';
import 'package:finlediq_mobile/core/localization/translator.dart';
import 'package:finlediq_mobile/features/auth/data/auth_repository.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fakes.dart';
import '../support/fixtures.dart';

/// Compatibility with the backend's Module 01.1 (docs/api/mini-module-01-1-account-security.md):
/// the configurable `X-Client-Type: mobile` header, 404 FEATURE_NOT_AVAILABLE on sign-in / refresh (backend with
/// mobile clients disabled), a TokenPair without a refresh token, and the 429 RATE_LIMITED message.
void main() {
  late FakeAdapter adapter;
  late MemorySecureStore secure;
  late TokenStore tokens;
  late ApiClient client;
  late AuthRepository auth;
  late List<SessionEndReason> ended;

  Future<void> setup({bool mobileHeader = false, Duration accessValidFor = const Duration(minutes: 10)}) async {
    adapter = FakeAdapter();
    secure = MemorySecureStore();
    tokens = TokenStore(secure);
    client = ApiClient(
      config: AppConfig(apiBaseUrl: 'http://localhost/api/v1', sendMobileClientType: mobileHeader),
      tokenStore: tokens,
      dio: fakeDio(adapter),
      refreshDio: fakeDio(adapter),
    );
    auth = AuthRepository(client);
    ended = <SessionEndReason>[];
    client.sessionEnded.listen(ended.add);
    await tokens.save(
      Tokens(
        accessToken: 'access-1',
        accessTokenExpiresAt: DateTime.now().add(accessValidFor),
        refreshToken: 'refresh-1',
        refreshTokenExpiresAt: DateTime.utc(2099),
      ),
    );
  }

  /// The stored sign-in is exactly the one saved in [setup]: in memory and in secure storage.
  void expectSignInKept() {
    expect(tokens.current?.refreshToken, 'refresh-1');
    expect(secure.values[TokenStore.refreshTokenKey], 'refresh-1');
    expect(ended, isEmpty, reason: 'no session-ended signal');
  }

  TypeMatcher<ApiError> apiErrorWith(String code) => isA<ApiError>().having((ApiError e) => e.code, 'code', code);

  group('X-Client-Type header (configurable)', () {
    test('off by default: AppConfig and fromEnvironment (no define) leave it disabled', () {
      expect(const AppConfig(apiBaseUrl: 'https://api.example.tj/api/v1').sendMobileClientType, isFalse);
      expect(AppConfig.fromEnvironment().sendMobileClientType, isFalse);
      expect(AppConfig.mobileClientTypeDefine, 'FINLEDIQ_MOBILE_CLIENT_TYPE');
    });

    test('when enabled, every request declares mobile: sign-in, refresh, sign-out and Bearer calls', () async {
      await setup(mobileHeader: true);
      adapter.routes['POST /auth/login'] = (_) =>
          FakeResponse(200, <String, Object?>{'user': meJson()..remove('businesses'), 'tokens': tokenPair(1)});
      adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));
      adapter.routes['POST /auth/logout'] = (_) => const FakeResponse(204);
      adapter.routes['GET /businesses'] = (_) => const FakeResponse(200, <String, Object?>{'items': <Object>[]});

      await auth.login(phone: '+992901234567', password: 'x');
      await client.refreshTokens();
      await auth.logoutOnServer('refresh-2', const Duration(seconds: 5));
      await client.get('/businesses');

      expect(adapter.requests.map((SentRequest r) => '${r.method} ${r.path}'), <String>[
        'POST /auth/login',
        'POST /auth/refresh',
        'POST /auth/logout',
        'GET /businesses',
      ]);
      for (final SentRequest r in adapter.requests) {
        expect(r.headers[ApiClient.clientTypeHeader], 'mobile', reason: '${r.method} ${r.path}');
      }
      expect(adapter.requests.last.headers['Authorization'], 'Bearer access-2', reason: 'Bearer handling unchanged');
      expect(adapter.requests.first.headers.containsKey('Authorization'), isFalse, reason: 'sign-in stays public');
    });

    test('when disabled, no request carries it', () async {
      await setup();
      adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));
      adapter.routes['GET /businesses'] = (_) => const FakeResponse(200, <String, Object?>{'items': <Object>[]});
      await client.refreshTokens();
      await client.get('/businesses');
      for (final SentRequest r in adapter.requests) {
        expect(r.headers.containsKey(ApiClient.clientTypeHeader), isFalse, reason: '${r.method} ${r.path}');
      }
    });
  });

  group('404 FEATURE_NOT_AVAILABLE from the backend (mobile clients disabled)', () {
    test('on refresh: CLIENT_MOBILE_SIGN_IN_UNAVAILABLE, and the stored sign-in is kept', () async {
      await setup(mobileHeader: true);
      adapter.routes['POST /auth/refresh'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      await expectLater(client.refreshTokens(), throwsA(apiErrorWith(ClientErrorCodes.mobileSignInUnavailable)));
      expectSignInKept();
    });

    test('on a request that needs a refresh first: same error, sign-in kept, request not sent', () async {
      await setup(mobileHeader: true, accessValidFor: Duration.zero);
      adapter.routes['POST /auth/refresh'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      adapter.routes['GET /me'] = (_) => const FakeResponse(200, <String, bool>{'ok': true});
      await expectLater(client.get('/me'), throwsA(apiErrorWith(ClientErrorCodes.mobileSignInUnavailable)));
      expectSignInKept();
      expect(adapter.count('GET /me'), 0);
    });

    test('after TOKEN_EXPIRED: the refresh answer is reported, the sign-in is kept', () async {
      await setup(mobileHeader: true);
      adapter.routes['GET /me'] = (_) => apiError(401, 'TOKEN_EXPIRED');
      adapter.routes['POST /auth/refresh'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      await expectLater(client.get('/me'), throwsA(apiErrorWith(ClientErrorCodes.mobileSignInUnavailable)));
      expectSignInKept();
    });

    test('on sign-in and sign-up: CLIENT_MOBILE_SIGN_IN_UNAVAILABLE (status and request id kept)', () async {
      await setup(mobileHeader: true);
      adapter.routes['POST /auth/login'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      adapter.routes['POST /auth/register'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      await expectLater(
        auth.login(phone: '+992901234567', password: 'x'),
        throwsA(
          apiErrorWith(ClientErrorCodes.mobileSignInUnavailable)
              .having((ApiError e) => e.status, 'status', 404)
              .having((ApiError e) => e.requestId, 'requestId', 'req-123'),
        ),
      );
      await expectLater(
        auth.register(phone: '+992901234567', password: 'x', fullName: 'R', preferredLanguage: AppLanguage.tg),
        throwsA(apiErrorWith(ClientErrorCodes.mobileSignInUnavailable)),
      );
      expectSignInKept();
    });

    test('outside /auth/* the backend code is kept unchanged', () async {
      await setup(mobileHeader: true);
      adapter.routes['GET /businesses/b1/members'] = (_) => apiError(404, 'FEATURE_NOT_AVAILABLE');
      await expectLater(client.get('/businesses/b1/members'), throwsA(apiErrorWith('FEATURE_NOT_AVAILABLE')));
      expectSignInKept();
    });
  });

  group('TokenPair without a refresh token', () {
    test('refresh answered with refresh_token null or missing: unexpected response, nothing saved, no crash', () async {
      await setup();
      for (final Map<String, Object?> pair in <Map<String, Object?>>[
        <String, Object?>{...tokenPair(2), 'refresh_token': null, 'csrf_token': 'browser-only'},
        Map<String, Object?>.of(tokenPair(2))..remove('refresh_token'),
        <String, Object?>{...tokenPair(2), 'refresh_token': ''},
      ]) {
        adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, pair);
        await expectLater(client.refreshTokens(), throwsA(apiErrorWith(ClientErrorCodes.unexpected)));
        expectSignInKept();
      }
    });

    test('Tokens.fromPair throws FormatException (not TypeError) and never includes a value', () {
      final DateTime now = DateTime.utc(2026);
      expect(
        () => Tokens.fromPair(<String, dynamic>{...tokenPair(1), 'refresh_token': null}, now),
        throwsA(
          isA<FormatException>().having((FormatException e) => e.message, 'message', isNot(contains('access-1'))),
        ),
      );
      expect(
        () => Tokens.fromPair(<String, dynamic>{...tokenPair(1), 'access_token': null}, now),
        throwsFormatException,
      );
      expect(
        () => Tokens.fromPair(<String, dynamic>{...tokenPair(1), 'access_token_expires_in': 'soon'}, now),
        throwsFormatException,
      );
      final Tokens ok = Tokens.fromPair(<String, dynamic>{...tokenPair(1), 'refresh_token_expires_at': null}, now);
      expect(ok.refreshToken, 'refresh-1');
      expect(ok.refreshTokenExpiresAt, isNull);
    });
  });

  group('messages (tg, ru, en)', () {
    const ApiError signInUnavailable = ApiError(
      status: 404,
      code: ClientErrorCodes.mobileSignInUnavailable,
      message: 'backend text',
    );
    ApiError rateLimited(int? seconds) =>
        ApiError(status: 429, code: 'RATE_LIMITED', message: 'backend text', retryAfterSeconds: seconds);

    test('RATE_LIMITED uses Retry-After: seconds under a minute, whole minutes above, generic without it', () {
      const Translator en = Translator(AppLanguage.en);
      expect(en.error(rateLimited(30)), 'Too many requests. Try again in 30 second(s).');
      expect(en.error(rateLimited(0)), 'Too many requests. Try again in 1 second(s).');
      expect(en.error(rateLimited(60)), 'Too many requests. Try again in 1 minute(s).');
      expect(en.error(rateLimited(61)), 'Too many requests. Try again in 2 minute(s).');
      expect(en.error(rateLimited(null)), 'Too many requests. Please wait a moment and try again.');
    });

    test('Tajik and Russian: translated, with the wait time filled in', () {
      const Translator tg = Translator(AppLanguage.tg);
      const Translator ru = Translator(AppLanguage.ru);
      expect(tg.error(rateLimited(45)), 'Дархостҳо хеле зиёданд. Пас аз 45 сония дубора кӯшиш кунед.');
      expect(tg.error(rateLimited(600)), 'Дархостҳо хеле зиёданд. Пас аз 10 дақиқа дубора кӯшиш кунед.');
      expect(ru.error(rateLimited(45)), 'Слишком много запросов. Повторите через 45 сек.');
      expect(ru.error(rateLimited(600)), 'Слишком много запросов. Повторите через 10 мин.');
    });

    test('mobile sign-in unavailable: own message in every language, never the backend text', () {
      final Set<String> texts = <String>{};
      for (final AppLanguage language in AppLanguage.values) {
        final String text = Translator(language).error(signInUnavailable);
        expect(text, isNot('backend text'), reason: language.name);
        expect(text, isNot(startsWith('mobile.')), reason: '${language.name}: key not resolved');
        expect(text, contains('FINLEDIQ'), reason: language.name);
        texts.add(text);
      }
      expect(texts, hasLength(AppLanguage.values.length), reason: 'each language has its own text');
    });

    test('a 429 RATE_LIMITED response carries Retry-After into the message', () async {
      await setup();
      adapter.routes['GET /businesses'] = (_) => apiError(
        429,
        'RATE_LIMITED',
        headers: <String, List<String>>{
          'retry-after': <String>['120'],
        },
      );
      try {
        await client.get('/businesses');
        fail('expected RATE_LIMITED');
      } on ApiError catch (error) {
        expect(error.retryAfterSeconds, 120);
        expect(const Translator(AppLanguage.en).error(error), 'Too many requests. Try again in 2 minute(s).');
      }
      expectSignInKept();
    });

    test('new mobile keys keep the English placeholders in Russian and Tajik', () {
      Set<String> names(String text) => RegExp(r'\{(\w+)\}').allMatches(text).map((Match m) => m.group(1)!).toSet();
      final Map<String, String> en = kMobileMessages[AppLanguage.en]!;
      for (final String key in en.keys) {
        expect(names(kMobileMessages[AppLanguage.ru]![key]!), names(en[key]!), reason: 'ru $key');
        expect(names(kMobileMessages[AppLanguage.tg]![key]!), names(en[key]!), reason: 'tg $key');
      }
    });
  });
}
