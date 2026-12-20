import 'package:finlediq_mobile/app/app.dart';
import 'package:finlediq_mobile/core/api/api_client.dart';
import 'package:finlediq_mobile/core/app/providers.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/config/app_config.dart';
import 'package:finlediq_mobile/core/format/dates.dart';
import 'package:finlediq_mobile/core/localization/language_controller.dart';
import 'package:finlediq_mobile/core/preferences/preferences.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fakes.dart';
import 'fixtures.dart';

/// Boots the whole app (router, session, theme, localization) against a fake backend.
class AppHarness {
  AppHarness({bool signedIn = true, String language = 'en'}) {
    if (signedIn) secure.values[TokenStore.refreshTokenKey] = 'refresh-1';
    preferences.setString(languageStorageKey, language);
    adapter.routes['POST /auth/refresh'] = (_) => FakeResponse(200, tokenPair(2));
    adapter.routes['POST /auth/logout'] = (_) => const FakeResponse(204);
  }

  final FakeAdapter adapter = FakeAdapter();
  final MemorySecureStore secure = MemorySecureStore();
  final MemoryPreferencesStore preferences = MemoryPreferencesStore();
  late ProviderContainer container;

  void route(String route, FakeHandler handler) => adapter.routes[route] = handler;
  void json(String route, Object body, {int status = 200}) => adapter.routes[route] = (_) => FakeResponse(status, body);

  /// A signed-in owner (or seller) with one business; the usual reads answered.
  void business({
    bool seller = false,
    Map<String, Object?> overrides = const <String, Object?>{},
    List<Map<String, Object?>>? products,
  }) {
    json(
      'GET /me',
      meJson(<String, Object?>{
        'businesses': <Object>[
          membershipJson(<String, Object?>{'role': seller ? 'seller' : 'owner'}),
        ],
      }),
    );
    json('GET /businesses/$businessId', seller ? sellerBusinessJson(overrides) : businessJson(overrides));
    json('GET /businesses/$businessId/settings', settingsJson());
    json('GET /product-units', unitsJson());
    json('GET /businesses/$businessId/product-categories', <String, Object?>{
      'items': <Object>[categoryJson()],
    });
    json('GET /businesses/$businessId/products', page(products ?? <Map<String, Object?>>[productJson()]));
    json('GET /businesses', page(<Map<String, Object?>>[], pageSize: 12));
  }

  Future<void> pump(WidgetTester tester) async {
    initTimeZones();
    await tester.binding.setSurfaceSize(const Size(400, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          preferencesProvider.overrideWithValue(preferences),
          secureStoreProvider.overrideWithValue(secure),
          configProvider.overrideWithValue(const AppConfig(apiBaseUrl: 'http://localhost/api/v1')),
          apiClientProvider.overrideWith((Ref ref) {
            final ApiClient client = ApiClient(
              config: ref.watch(configProvider),
              tokenStore: ref.watch(tokenStoreProvider),
              dio: fakeDio(adapter),
              refreshDio: fakeDio(adapter),
            );
            ref.onDispose(client.dispose);
            return client;
          }),
        ],
        child: const FinApp(),
      ),
    );
    container = ProviderScope.containerOf(tester.element(find.byType(FinApp)));
    await settle(tester);
  }

  /// Pumps frames for a while (pumpAndSettle would never finish: spinners and skeletons animate forever).
  static Future<void> settle(WidgetTester tester, [int frames = 30]) async {
    for (int i = 0; i < frames; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
  }
}
