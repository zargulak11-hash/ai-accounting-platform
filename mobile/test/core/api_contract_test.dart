import 'dart:io';

import 'package:finlediq_mobile/core/api/api_client.dart';
import 'package:finlediq_mobile/core/api/api_error.dart';
import 'package:finlediq_mobile/core/api/json.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/config/app_config.dart';
import 'package:finlediq_mobile/features/auth/data/auth_repository.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:finlediq_mobile/features/businesses/data/business_repository.dart';
import 'package:finlediq_mobile/features/businesses/domain/business.dart';
import 'package:finlediq_mobile/features/categories/data/category_repository.dart';
import 'package:finlediq_mobile/features/categories/domain/category.dart';
import 'package:finlediq_mobile/features/products/data/product_repository.dart';
import 'package:finlediq_mobile/features/products/domain/product.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fakes.dart';
import '../support/fixtures.dart';

/// Every repository call checked against the documented contracts
/// (docs/api/mini-module-01-business-account-access.md, docs/api/mini-module-02-products-barcodes.md):
/// HTTP method, path, query, the exact body (unknown fields → 422 on the backend, so nothing extra may be sent),
/// the Authorization header (public endpoints carry none) and parsing of the documented response shapes.
/// Staff endpoints (§4 of the Module 01 contract) are deliberately absent: staff is blocked (one shop = one account).
void main() {
  late FakeAdapter adapter;
  late ApiClient client;
  late AuthRepository auth;
  late BusinessRepository businesses;
  late ProductRepository products;
  late CategoryRepository categories;

  const String b = '/businesses/$businessId';

  setUp(() async {
    adapter = FakeAdapter();
    final TokenStore tokens = TokenStore(MemorySecureStore());
    client = ApiClient(
      config: const AppConfig(apiBaseUrl: 'http://localhost/api/v1'),
      tokenStore: tokens,
      dio: fakeDio(adapter),
      refreshDio: fakeDio(adapter),
    );
    await tokens.save(
      Tokens(
        accessToken: 'access-1',
        accessTokenExpiresAt: DateTime.now().add(const Duration(minutes: 10)),
        refreshToken: 'refresh-1',
        refreshTokenExpiresAt: DateTime.utc(2099),
      ),
    );
    auth = AuthRepository(client);
    businesses = BusinessRepository(client);
    products = ProductRepository(client);
    categories = CategoryRepository(client);
  });

  SentRequest only(String route) {
    final List<SentRequest> sent = adapter.requests.where((SentRequest r) => '${r.method} ${r.path}' == route).toList();
    expect(sent, hasLength(1), reason: route);
    return sent.single;
  }

  void expectBearer(SentRequest r) => expect(r.headers['Authorization'], 'Bearer access-1');
  void expectPublic(SentRequest r) => expect(r.headers.containsKey('Authorization'), isFalse);

  Map<String, Object?> authResponse() => <String, Object?>{
    'user': meJson()..remove('businesses'),
    'tokens': tokenPair(1),
  };

  group('Module 01 §1 authentication (public endpoints)', () {
    test('POST /auth/register: phone, password, full_name, preferred_language only; 201 AuthResponse', () async {
      adapter.routes['POST /auth/register'] = (_) => FakeResponse(201, authResponse());
      final AuthResult result = await auth.register(
        phone: '+992901234567',
        password: 'Dushanbe-2026',
        fullName: 'Rustam Karimov',
        preferredLanguage: AppLanguage.ru,
      );
      final SentRequest r = only('POST /auth/register');
      expectPublic(r);
      expect(r.body, <String, String>{
        'phone': '+992901234567',
        'password': 'Dushanbe-2026',
        'full_name': 'Rustam Karimov',
        'preferred_language': 'ru',
      });
      expect(result.user.phone, '+992901234567');
      expect(result.user.businesses, isEmpty, reason: 'UserResponse has no businesses');
      expect(result.tokens.refreshToken, 'refresh-1');
      expect(result.tokens.refreshTokenExpiresAt, DateTime.utc(2099));
    });

    test('POST /auth/login: phone and password only', () async {
      adapter.routes['POST /auth/login'] = (_) => FakeResponse(200, authResponse());
      await auth.login(phone: '+992 90 123 45 67', password: 'Dushanbe-2026');
      final SentRequest r = only('POST /auth/login');
      expectPublic(r);
      expect(r.body, <String, String>{'phone': '+992 90 123 45 67', 'password': 'Dushanbe-2026'});
    });

    test('POST /auth/login 429: ACCOUNT_TEMPORARILY_LOCKED with Retry-After seconds', () async {
      adapter.routes['POST /auth/login'] = (_) => apiError(
        429,
        'ACCOUNT_TEMPORARILY_LOCKED',
        headers: <String, List<String>>{
          'retry-after': <String>['900'],
        },
      );
      await expectLater(
        auth.login(phone: '+992901234567', password: 'x'),
        throwsA(
          isA<ApiError>()
              .having((ApiError e) => e.status, 'status', 429)
              .having((ApiError e) => e.retryAfterSeconds, 'retryAfterSeconds', 900),
        ),
      );
    });

    test('POST /auth/refresh: refresh_token only, no Authorization; both new tokens stored', () async {
      adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));
      final Tokens fresh = await client.refreshTokens();
      final SentRequest r = only('POST /auth/refresh');
      expectPublic(r);
      expect(r.body, <String, String>{'refresh_token': 'refresh-1'});
      expect(fresh.accessToken, 'access-2');
      expect(fresh.refreshToken, 'refresh-2');
    });

    test('POST /auth/logout: refresh_token only, no Authorization; 204', () async {
      adapter.routes['POST /auth/logout'] = (_) => const FakeResponse(204);
      await auth.logoutOnServer('refresh-1', const Duration(seconds: 5));
      final SentRequest r = only('POST /auth/logout');
      expectPublic(r);
      expect(r.body, <String, String>{'refresh_token': 'refresh-1'});
    });
  });

  group('Module 01 §2 current user (Bearer)', () {
    test('GET /me parses all memberships, including deactivated ones', () async {
      adapter.routes['GET /me'] = (_) => FakeResponse(
        200,
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(),
            membershipJson(<String, Object?>{'business_id': 'other', 'status': 'deactivated'}),
          ],
        }),
      );
      final Me me = await auth.getMe();
      expectBearer(only('GET /me'));
      expect(me.businesses.map((Membership m) => m.status), <String>['active', 'deactivated']);
      expect(me.businesses.first.role, 'owner');
    });

    test('PATCH /me sends exactly the given changes (email null clears it)', () async {
      adapter.routes['PATCH /me'] = (_) => FakeResponse(200, meJson());
      await auth.updateMe(<String, Object?>{'email': null, 'preferred_language': 'en'});
      final SentRequest r = only('PATCH /me');
      expectBearer(r);
      expect(r.body, <String, Object?>{'email': null, 'preferred_language': 'en'});
    });

    test('POST /me/change-password: current_password and new_password; 204', () async {
      adapter.routes['POST /me/change-password'] = (_) => const FakeResponse(204);
      await auth.changePassword(currentPassword: 'Temp-2026x', newPassword: 'My-own-pass-1');
      final SentRequest r = only('POST /me/change-password');
      expectBearer(r);
      expect(r.body, <String, String>{'current_password': 'Temp-2026x', 'new_password': 'My-own-pass-1'});
    });
  });

  /// docs/api/mini-module-01-1-account-security.md (backend review branch, not deployed): only additive changes reach
  /// a body-token client. The app must keep working with them and must not send anything new by default.
  group('Module 01.1 additive changes (body-token client)', () {
    test('TokenPair.csrf_token (null for body-token clients) is ignored; the refresh token is still stored', () async {
      adapter.routes['POST /auth/login'] = (_) => FakeResponse(200, <String, Object?>{
        'user': meJson()..remove('businesses'),
        'tokens': <String, Object?>{...tokenPair(1), 'refresh_token': 'v1.abc.1.mac', 'csrf_token': null},
      });
      final AuthResult result = await auth.login(phone: '+992901234567', password: 'Dushanbe-2026');
      expect(result.tokens.refreshToken, 'v1.abc.1.mac', reason: 'the new refresh-token format is opaque');

      adapter.routes['POST /auth/refresh'] = (_) =>
          FakeResponse(200, <String, Object?>{...tokenPair(2), 'csrf_token': null});
      final Tokens fresh = await client.refreshTokens();
      expect(fresh.refreshToken, 'refresh-2');
    });

    test('a TokenPair without a refresh token is CLIENT_UNEXPECTED_RESPONSE, never a crash', () async {
      for (final Object? refresh in <Object?>[null, '']) {
        adapter.routes['POST /auth/login'] = (_) => FakeResponse(200, <String, Object?>{
          'user': meJson()..remove('businesses'),
          'tokens': <String, Object?>{...tokenPair(1), 'refresh_token': refresh},
        });
        await expectLater(
          auth.login(phone: '+992901234567', password: 'x'),
          throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', ClientErrorCodes.unexpected)),
          reason: 'refresh_token: $refresh',
        );
      }
      adapter.routes['POST /auth/login'] = (_) => FakeResponse(200, <String, Object?>{
        'user': meJson()..remove('businesses'),
        'tokens': Map<String, Object>.of(tokenPair(1))..remove('refresh_token'),
      });
      await expectLater(
        auth.login(phone: '+992901234567', password: 'x'),
        throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', ClientErrorCodes.unexpected)),
      );
    });

    test('GET /me with the new `features` object parses as before', () async {
      adapter.routes['GET /me'] = (_) => FakeResponse(
        200,
        meJson(<String, Object?>{
          'features': <String, bool>{'staff_accounts': false, 'password_recovery_sms': false, 'refresh_cookie': false},
          'businesses': <Object>[membershipJson()],
        }),
      );
      final Me me = await auth.getMe();
      expect(me.phone, meJson()['phone']);
      expect(me.businesses.single.role, 'owner');
    });

    test('no X-Client-Type header is sent by default (sign-in, refresh, Bearer requests)', () async {
      adapter.routes['POST /auth/login'] = (_) => FakeResponse(200, authResponse());
      adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));
      adapter.routes['GET /me'] = (_) => FakeResponse(200, meJson());
      await auth.login(phone: '+992901234567', password: 'x');
      await client.refreshTokens();
      await auth.getMe();
      for (final SentRequest r in adapter.requests) {
        expect(r.headers.containsKey(ApiClient.clientTypeHeader), isFalse, reason: '${r.method} ${r.path}');
      }
    });
  });

  group('Module 01 §3 businesses (Bearer)', () {
    test('ONE ACCOUNT = ONE SHOP: the app never requests the business list (GET /businesses)', () {
      // Every business call carries an id (`/businesses/{id}…`) except the one POST that creates the account's shop.
      final RegExp listCall = RegExp(r"""_api\.get\(\s*['"]/businesses['"?]""");
      final List<File> sources = Directory('lib')
          .listSync(recursive: true)
          .whereType<File>()
          .where((File f) => f.path.endsWith('.dart'))
          .toList();
      for (final File file in sources) {
        expect(listCall.hasMatch(file.readAsStringSync()), isFalse, reason: file.path);
      }
    });

    test('POST /businesses → 201 business; GET /businesses/{id} parses my_permissions and version', () async {
      adapter.routes['POST /businesses'] = (_) => FakeResponse(201, businessJson());
      adapter.routes['GET $b'] = (_) => FakeResponse(200, businessJson());
      final Business created = await businesses.create(<String, Object?>{'name': 'Dilshod Market'});
      expect(only('POST /businesses').body, <String, Object?>{'name': 'Dilshod Market'});
      expect(created.can(Permission.productManage), isTrue);
      final Business got = await businesses.get(businessId);
      expectBearer(only('GET $b'));
      expect(got.version, 1);
      expect(got.myRole, 'owner');
    });

    test('PATCH /businesses/{id} sends the body as given (changed fields + version)', () async {
      adapter.routes['PATCH $b'] = (_) => FakeResponse(200, businessJson(<String, Object?>{'version': 2}));
      final Business updated = await businesses.update(businessId, <String, Object?>{'city': 'Khujand', 'version': 1});
      expect(only('PATCH $b').body, <String, Object?>{'city': 'Khujand', 'version': 1});
      expect(updated.version, 2);
    });

    test('DELETE /businesses/{id}?confirm_name= → 204; POST …/restore → business', () async {
      adapter.routes['DELETE $b'] = (_) => const FakeResponse(204);
      adapter.routes['POST $b/restore'] = (_) => FakeResponse(200, businessJson());
      await businesses.deactivate(businessId, 'Dilshod Market');
      final SentRequest r = only('DELETE $b');
      expectBearer(r);
      expect(r.query, <String, String>{'confirm_name': 'Dilshod Market'});
      expect(r.body, isNull);
      await businesses.restore(businessId);
      expect(only('POST $b/restore').body, isNull);
    });

    test('GET/PATCH /businesses/{id}/settings (own version)', () async {
      adapter.routes['GET $b/settings'] = (_) => FakeResponse(200, settingsJson());
      adapter.routes['PATCH $b/settings'] = (_) => FakeResponse(200, settingsJson(<String, Object?>{'version': 2}));
      final BusinessSettings s = await businesses.getSettings(businessId);
      expect(s.language, AppLanguage.tg);
      expect(s.dateFormat, 'DD.MM.YYYY');
      await businesses.updateSettings(businessId, <String, Object?>{'timezone': 'Asia/Tashkent', 'version': 1});
      expect(only('PATCH $b/settings').body, <String, Object?>{'timezone': 'Asia/Tashkent', 'version': 1});
    });

    test('409 BASE_CURRENCY_LOCKED keeps its code and base_currency field detail', () async {
      adapter.routes['PATCH $b/settings'] = (_) => apiError(
        409,
        'BASE_CURRENCY_LOCKED',
        details: <Map<String, String>>[
          <String, String>{'field': 'base_currency', 'message': 'locked'},
        ],
      );
      await expectLater(
        businesses.updateSettings(businessId, <String, Object?>{'base_currency': 'USD', 'version': 1}),
        throwsA(
          isA<ApiError>()
              .having((ApiError e) => e.code, 'code', 'BASE_CURRENCY_LOCKED')
              .having((ApiError e) => e.fieldErrors().keys, 'fields', contains('base_currency'))
              .having((ApiError e) => e.requestId, 'requestId', 'req-123'),
        ),
      );
    });
  });

  group('Module 02 §1 units, §3 products, §4 barcodes (Bearer)', () {
    test('GET /product-units parses codes, fractional, quantity_decimals and labels', () async {
      adapter.routes['GET /product-units'] = (_) => FakeResponse(200, unitsJson());
      final List<ProductUnit> units = await products.units();
      expectBearer(only('GET /product-units'));
      expect(units.first.code, 'pcs');
      expect(units.first.label(AppLanguage.tg), isNotEmpty);
    });

    test('GET {b}/products: default query; filters only when set', () async {
      adapter.routes['GET $b/products'] = (_) => FakeResponse(200, page(<Map<String, Object?>>[productJson()]));
      await products.list(businessId, const ProductListQuery(), canSeeCost: true);
      SentRequest r = only('GET $b/products');
      expectBearer(r);
      expect(r.query, <String, String>{'page': '1', 'page_size': '25', 'status': 'active', 'sort': 'name'});

      adapter.requests.clear();
      await products.list(
        businessId,
        const ProductListQuery(
          page: 3,
          q: 'cola',
          status: 'all',
          categoryId: 'none',
          hasBarcode: 'false',
          sort: '-name',
        ),
        canSeeCost: true,
      );
      r = only('GET $b/products');
      expect(r.query, <String, String>{
        'page': '3',
        'page_size': '25',
        'status': 'all',
        'sort': '-name',
        'q': 'cola',
        'category_id': 'none',
        'has_barcode': 'false',
      });
    });

    test('a seller never keeps a purchase price, even if one is returned', () async {
      adapter.routes['GET $b/products'] = (_) => FakeResponse(200, page(<Map<String, Object?>>[productJson()]));
      final PagedList<Product> list = await products.list(businessId, const ProductListQuery(), canSeeCost: false);
      expect(list.items.single.purchasePrice, isNull);
      expect(list.items.single.sellingPrice, '7.00');
    });

    test(
      'money sent as a JSON number is rejected as CLIENT_UNEXPECTED_RESPONSE (never read through a float)',
      () async {
        adapter.routes['GET $b/products/$productId'] = (_) =>
            FakeResponse(200, productJson(<String, Object?>{'selling_price': 7.5}));
        await expectLater(
          products.get(businessId, productId, canSeeCost: true),
          throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', ClientErrorCodes.unexpected)),
        );
      },
    );

    test('POST {b}/products → 201 product; body as built by the form', () async {
      adapter.routes['POST $b/products'] = (_) => FakeResponse(201, productJson());
      final Map<String, Object?> body = <String, Object?>{
        'name': 'Bread',
        'unit': 'pcs',
        'selling_price': '3',
        'barcodes': <String>['5449000000996'],
      };
      await products.create(businessId, body, canSeeCost: true);
      expect(only('POST $b/products').body, body);
    });

    test('GET {b}/products/lookup?barcode= (exact code); 404 BARCODE_NOT_FOUND keeps its code', () async {
      adapter.routes['GET $b/products/lookup'] = (SentRequest r) => r.query['barcode'] == 'A/B?1%'
          ? FakeResponse(200, productJson(<String, Object?>{'status': 'deactivated'}))
          : apiError(404, 'BARCODE_NOT_FOUND');
      final Product found = await products.lookup(businessId, 'A/B?1%', canSeeCost: true);
      expect(found.isActive, isFalse, reason: 'deactivated products are returned by lookup');
      expect(only('GET $b/products/lookup').query, <String, String>{'barcode': 'A/B?1%'});
      await expectLater(
        products.lookup(businessId, '000', canSeeCost: true),
        throwsA(isA<ApiError>().having((ApiError e) => e.code, 'code', 'BARCODE_NOT_FOUND')),
      );
    });

    test('PATCH {b}/products/{id}; POST …/deactivate and …/restore without a body', () async {
      adapter.routes['PATCH $b/products/$productId'] = (_) => FakeResponse(200, productJson());
      adapter.routes['POST $b/products/$productId/deactivate'] = (_) =>
          FakeResponse(200, productJson(<String, Object?>{'status': 'deactivated'}));
      adapter.routes['POST $b/products/$productId/restore'] = (_) => FakeResponse(200, productJson());
      await products.update(businessId, productId, <String, Object?>{
        'selling_price': '7.50',
        'version': 1,
      }, canSeeCost: true);
      expect(only('PATCH $b/products/$productId').body, <String, Object?>{'selling_price': '7.50', 'version': 1});
      expect((await products.deactivate(businessId, productId, canSeeCost: true)).isActive, isFalse);
      expect(only('POST $b/products/$productId/deactivate').body, isNull);
      await products.restore(businessId, productId, canSeeCost: true);
      expect(only('POST $b/products/$productId/restore').body, isNull);
    });

    test('POST …/barcodes { barcode } → 201 product; DELETE …/barcodes/{barcode_id} → 200 product', () async {
      adapter.routes['POST $b/products/$productId/barcodes'] = (_) => FakeResponse(201, productJson());
      adapter.routes['DELETE $b/products/$productId/barcodes/$barcodeId'] = (_) =>
          FakeResponse(200, productJson(<String, Object?>{'barcodes': <Object>[]}));
      await products.addBarcode(businessId, productId, '4870001234567', canSeeCost: true);
      expect(only('POST $b/products/$productId/barcodes').body, <String, String>{'barcode': '4870001234567'});
      final Product after = await products.removeBarcode(businessId, productId, barcodeId, canSeeCost: true);
      expectBearer(only('DELETE $b/products/$productId/barcodes/$barcodeId'));
      expect(after.barcodes, isEmpty);
    });
  });

  group('Module 02 §2 categories (Bearer)', () {
    test('GET {b}/product-categories?status=; POST { name } → 201', () async {
      adapter.routes['GET $b/product-categories'] = (_) => FakeResponse(200, <String, Object?>{
        'items': <Object>[categoryJson()],
        'total': 1,
      });
      adapter.routes['POST $b/product-categories'] = (_) => FakeResponse(201, categoryJson());
      final List<Category> list = await categories.list(businessId, 'all');
      expect(only('GET $b/product-categories').query, <String, String>{'status': 'all'});
      expect(list.single.productCount, 1);
      await categories.create(businessId, 'Drinks');
      expect(only('POST $b/product-categories').body, <String, String>{'name': 'Drinks'});
    });

    test('PATCH {b}/product-categories/{id}: name, version only when known', () async {
      adapter.routes['PATCH $b/product-categories/$categoryId'] = (_) => FakeResponse(200, categoryJson());
      await categories.rename(businessId, categoryId, name: 'Soft drinks', version: 1);
      await categories.rename(businessId, categoryId, name: 'Soft drinks');
      final List<Object?> bodies = adapter.requests.map((SentRequest r) => r.body).toList();
      expect(bodies, <Object?>[
        <String, Object>{'name': 'Soft drinks', 'version': 1},
        <String, Object>{'name': 'Soft drinks'},
      ]);
    });

    test('POST …/deactivate and …/restore without a body', () async {
      adapter.routes['POST $b/product-categories/$categoryId/deactivate'] = (_) =>
          FakeResponse(200, categoryJson(<String, Object?>{'status': 'deactivated'}));
      adapter.routes['POST $b/product-categories/$categoryId/restore'] = (_) => FakeResponse(200, categoryJson());
      expect((await categories.deactivate(businessId, categoryId)).isActive, isFalse);
      expect((await categories.restore(businessId, categoryId)).isActive, isTrue);
      expect(adapter.requests.map((SentRequest r) => r.body), everyElement(isNull));
    });
  });

  test('source guard: no staff endpoints, X-Client-Type only behind its switch, no camera scanning in lib/', () {
    // Module 01.1: the header is declared only by the API client, and only when AppConfig.sendMobileClientType is on.
    const Set<String> clientTypeFiles = <String>{'lib/core/api/api_client.dart', 'lib/core/config/app_config.dart'};
    final String apiClient = File('lib/core/api/api_client.dart').readAsStringSync();
    expect(apiClient, contains('if (_config.sendMobileClientType) clientTypeHeader: mobileClientType'));
    final List<File> sources = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((File f) => f.path.endsWith('.dart') && !f.path.endsWith('.g.dart'))
        .toList();
    expect(sources, isNotEmpty);
    for (final File file in sources) {
      final String code = file.readAsStringSync();
      expect(code.contains("/members"), isFalse, reason: '${file.path}: staff endpoints are blocked');
      expect(code.contains('reset-password'), isFalse, reason: '${file.path}: staff endpoints are blocked');
      if (!clientTypeFiles.contains(file.path.replaceAll(r'\', '/'))) {
        expect(
          code.toLowerCase().contains('x-client-type'),
          isFalse,
          reason: '${file.path}: only the API client sends it',
        );
      }
      expect(code.contains('mobile_scanner') || code.contains('package:camera'), isFalse, reason: file.path);
    }
  });
}
