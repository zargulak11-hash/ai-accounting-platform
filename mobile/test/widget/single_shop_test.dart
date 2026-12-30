import 'package:finlediq_mobile/app/paths.dart';
import 'package:finlediq_mobile/app/router.dart';
import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/core/localization/mobile_messages.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;
String mobileEn(String key, [Map<String, String> args = const <String, String>{}]) {
  String text = kMobileMessages[AppLanguage.en]![key]!;
  args.forEach((String name, String value) => text = text.replaceAll('{$name}', value));
  return text;
}

const String otherBusinessId = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

/// No request may read a shop's data or the shop list.
bool readsShopData(AppHarness app) => app.adapter.requests.any((SentRequest r) => r.path.startsWith('/businesses'));

/// ONE ACCOUNT = ONE SHOP (frontend rule; the backend does not enforce it yet).
void main() {
  group('single-shop account rule', () {
    testWidgets('more than one membership → blocking page with the support text; no shop is opened', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(),
            membershipJson(<String, Object?>{'business_id': otherBusinessId, 'business_name': 'Second shop'}),
          ],
        }),
      );
      await app.pump(tester);

      expect(find.text(mobileEn('mobile.shopAccess.multiple.title')), findsWidgets);
      expect(find.text(mobileEn('mobile.shopAccess.multiple.description')), findsOneWidget);
      expect(find.text(en('nav.overview')), findsNothing);
      expect(find.text('Dilshod Market'), findsNothing, reason: 'never a list or a silent choice');
      expect(find.text('Second shop'), findsNothing);
      expect(readsShopData(app), isFalse);

      // Every other page leads back here (also creating a shop and a known shop's pages).
      for (final String path in <String>[Paths.newBusiness, Paths.products(businessId), Paths.account, Paths.home]) {
        app.container.read(routerProvider).go(path);
        await AppHarness.settle(tester, 10);
        expect(find.text(mobileEn('mobile.shopAccess.multiple.title')), findsWidgets, reason: path);
      }
      expect(readsShopData(app), isFalse);

      // The only action: Sign out.
      await tester.tap(find.text(en('nav.signOut')));
      await AppHarness.settle(tester, 20);
      expect(find.text(en('page.login.title')), findsWidgets);
      expect(app.secure.values, isEmpty);
    });

    testWidgets('the one membership was deactivated → "access ended" page naming the business', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(<String, Object?>{'status': 'deactivated'}),
          ],
        }),
      );
      await app.pump(tester);

      expect(find.text(mobileEn('mobile.shopAccess.ended.title')), findsWidgets);
      expect(
        find.text(mobileEn('mobile.shopAccess.ended.description', <String, String>{'name': 'Dilshod Market'})),
        findsOneWidget,
      );
      expect(find.text(en('nav.signOut')), findsOneWidget);
      expect(readsShopData(app), isFalse);
    });

    testWidgets('the one shop is deactivated → it still opens, with the restore banner (no shop list)', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business(overrides: <String, Object?>{'status': 'deactivated', 'deactivated_at': '2026-12-01T10:00:00Z'});
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(<String, Object?>{'business_status': 'deactivated'}),
          ],
        }),
      );
      await app.pump(tester);

      expect(find.text(en('business.deactivated.title')), findsOneWidget);
      expect(find.text(en('business.restore.action')), findsOneWidget);
      expect(find.text(en('page.businesses.title')), findsNothing);
    });

    testWidgets('"More" has no "My businesses", no shop list and no way to add another shop', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      await tester.tap(find.text('More'));
      await AppHarness.settle(tester, 10);

      expect(find.text(en('nav.account')), findsOneWidget);
      expect(find.text(en('nav.businesses')), findsNothing);
      expect(find.text(en('businesses.create')), findsNothing);
      expect(find.text(en('page.createBusiness.title')), findsNothing);
    });

    testWidgets('with a shop: "create business" and another shop\'s pages lead back to the own shop', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);

      app.container.read(routerProvider).go(Paths.newBusiness);
      await AppHarness.settle(tester, 10);
      expect(find.text(en('page.createBusiness.title')), findsNothing);
      expect(find.text(en('nav.overview')), findsWidgets);

      app.container.read(routerProvider).go(Paths.products(otherBusinessId));
      await AppHarness.settle(tester, 10);
      expect(app.adapter.requests.any((SentRequest r) => r.path.contains(otherBusinessId)), isFalse);
      expect(find.text(en('nav.overview')), findsWidgets);

      // The removed shop list is not a page any more.
      app.container.read(routerProvider).go('/businesses');
      await AppHarness.settle(tester, 10);
      expect(find.text(en('page.businesses.title')), findsNothing);
      expect(app.adapter.count('GET /businesses'), 0);
    });

    testWidgets('new account: creates its one shop with a single POST, then opens it; Sign out instead of Cancel', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      bool created = false;
      app.route(
        'GET /me',
        (_) => FakeResponse(
          200,
          meJson(<String, Object?>{
            'businesses': <Object>[if (created) membershipJson()],
          }),
        ),
      );
      app.route('POST /businesses', (_) {
        created = true;
        return FakeResponse(201, businessJson());
      });
      await app.pump(tester);

      expect(find.text(en('page.createBusiness.title')), findsWidgets);
      expect(find.text(en('common.cancel')), findsNothing);
      expect(find.text(en('nav.signOut')), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, 'Dilshod Market');
      await tester.ensureVisible(find.text(en('createBusiness.submit')));
      await tester.tap(find.text(en('createBusiness.submit')));
      await AppHarness.settle(tester, 30);

      expect(app.adapter.count('POST /businesses'), 1);
      expect(find.text(en('nav.overview')), findsWidgets);
      expect(find.text(en('page.createBusiness.title')), findsNothing);
    });

    testWidgets('shop created but /me could not be reloaded → retry never creates a second shop', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      bool created = false;
      bool meAvailable = true;
      app.route('GET /me', (_) {
        if (!meAvailable) return apiError(503, 'SERVICE_UNAVAILABLE');
        return FakeResponse(
          200,
          meJson(<String, Object?>{
            'businesses': <Object>[if (created) membershipJson()],
          }),
        );
      });
      app.route('POST /businesses', (_) {
        created = true;
        meAvailable = false; // the reload right after the create fails
        return FakeResponse(201, businessJson());
      });
      await app.pump(tester);

      await tester.enterText(find.byType(TextField).first, 'Dilshod Market');
      await tester.ensureVisible(find.text(en('createBusiness.submit')));
      await tester.tap(find.text(en('createBusiness.submit')));
      await AppHarness.settle(tester, 40);
      expect(app.adapter.count('POST /businesses'), 1);

      meAvailable = true;
      final Finder submit = find.text(en('createBusiness.submit'));
      if (submit.evaluate().isNotEmpty) {
        await tester.ensureVisible(submit);
        await tester.tap(submit);
      }
      await AppHarness.settle(tester, 60);

      expect(app.adapter.count('POST /businesses'), 1, reason: 'one page never sends a second POST');
      expect(find.text(en('nav.overview')), findsWidgets);
    });

    testWidgets('access revoked while the app is in use (also on a pushed page) → "access ended" page', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      // My account is pushed on top of the shop (from More).
      await tester.tap(find.text('More'));
      await AppHarness.settle(tester, 10);
      await tester.tap(find.text(en('nav.account')));
      await AppHarness.settle(tester, 10);
      expect(find.text(en('page.account.title')), findsWidgets);

      // The owner deactivated this membership elsewhere; the app learns it when it comes back to the foreground.
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(<String, Object?>{'status': 'deactivated'}),
          ],
        }),
      );
      // Briefly in the background (e.g. a phone call), then back: the app reloads /me.
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await AppHarness.settle(tester, 20);

      expect(find.text(mobileEn('mobile.shopAccess.ended.title')), findsWidgets);
      expect(find.text(en('page.account.title')), findsNothing);
      expect(find.text(en('nav.overview')), findsNothing);
    });

    testWidgets('a second membership appears while the app is in use → blocking page, never a silent choice', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(),
            membershipJson(<String, Object?>{'business_id': otherBusinessId, 'business_name': 'Second shop'}),
          ],
        }),
      );
      // Briefly in the background (e.g. a phone call), then back: the app reloads /me.
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await AppHarness.settle(tester, 20);

      expect(find.text(mobileEn('mobile.shopAccess.multiple.title')), findsWidgets);
      expect(find.text(en('nav.overview')), findsNothing);
    });

    for (final (String page, List<Object> memberships) in <(String, List<Object>)>[
      (
        '"access ended" page',
        <Object>[
          membershipJson(<String, Object?>{'status': 'deactivated'}),
        ],
      ),
      ('create-shop page', <Object>[]),
    ]) {
      testWidgets('Sign out from the $page clears the session and returns to sign-in', (WidgetTester tester) async {
        final AppHarness app = AppHarness();
        app.business();
        app.json('GET /me', meJson(<String, Object?>{'businesses': memberships}));
        await app.pump(tester);
        await tester.ensureVisible(find.text(en('nav.signOut')));
        await tester.tap(find.text(en('nav.signOut')));
        await AppHarness.settle(tester, 20);
        expect(find.text(en('page.login.title')), findsWidgets);
        expect(app.secure.values, isEmpty);
        expect(app.adapter.count('POST /auth/logout'), 1);
        expect(app.adapter.count('POST /businesses'), 0);
      });
    }

    testWidgets('Android Back on the blocking page never opens a shop or a list', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.json(
        'GET /me',
        meJson(<String, Object?>{
          'businesses': <Object>[
            membershipJson(),
            membershipJson(<String, Object?>{'business_id': otherBusinessId}),
          ],
        }),
      );
      await app.pump(tester);
      // Nothing to go back to inside the app: the system handles Back (leaves the app).
      expect(await tester.binding.handlePopRoute(), isFalse);
      await AppHarness.settle(tester, 10);
      expect(find.text(mobileEn('mobile.shopAccess.multiple.title')), findsWidgets);
      expect(find.text(en('nav.overview')), findsNothing);
      expect(readsShopData(app), isFalse);
    });

    testWidgets('Android Back on the create-shop page (no membership) stays on it', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.json('GET /me', meJson());
      await app.pump(tester);
      expect(await tester.binding.handlePopRoute(), isFalse);
      await AppHarness.settle(tester, 10);
      expect(find.text(en('page.createBusiness.title')), findsWidgets);
      expect(find.text(en('page.businesses.title')), findsNothing);
    });

    for (final (String name, FakeResponse answer, String key) in <(String, FakeResponse, String)>[
      ('not found (404)', apiError(404, 'NOT_FOUND'), 'state.businessNotFound.title'),
      ('server error (500)', apiError(500, 'INTERNAL_ERROR'), 'common.retry'),
    ]) {
      testWidgets('own shop cannot be loaded ($name): the page offers Sign out (no dead end)', (
        WidgetTester tester,
      ) async {
        final AppHarness app = AppHarness();
        app.business();
        app.route('GET /businesses/$businessId', (_) => answer);
        await app.pump(tester);
        await AppHarness.settle(tester, 40);
        expect(find.text(en(key)), findsWidgets);
        // "Go home" leads to the same (one) shop, so Sign out must be on this page.
        await tester.ensureVisible(find.text(en('nav.signOut')));
        await tester.tap(find.text(en('nav.signOut')));
        await AppHarness.settle(tester, 20);
        expect(find.text(en('page.login.title')), findsWidgets);
        expect(app.secure.values, isEmpty);
      });
    }

    testWidgets(
      'blocking page on a small phone in Tajik with large text: no overflow, all text and Sign out reachable',
      (WidgetTester tester) async {
        tester.platformDispatcher.textScaleFactorTestValue = 1.3;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final AppHarness app = AppHarness(language: 'tg');
        app.business();
        app.json(
          'GET /me',
          meJson(<String, Object?>{
            'businesses': <Object>[
              membershipJson(),
              membershipJson(<String, Object?>{'business_id': otherBusinessId}),
            ],
          }),
        );
        await app.pump(tester);
        await tester.binding.setSurfaceSize(const Size(320, 568));
        await AppHarness.settle(tester, 10);

        expect(tester.takeException(), isNull);
        expect(find.text(kMobileMessages[AppLanguage.tg]!['mobile.shopAccess.multiple.title']!), findsOneWidget);
        expect(find.text(kMobileMessages[AppLanguage.tg]!['mobile.shopAccess.multiple.description']!), findsOneWidget);
        final Finder signOut = find.text(kMessagesTg['nav.signOut']!);
        await tester.ensureVisible(signOut);
        await AppHarness.settle(tester, 5);
        expect(tester.getRect(signOut).bottom, lessThanOrEqualTo(568));
        await tester.tap(signOut);
        await AppHarness.settle(tester, 20);
        expect(app.secure.values, isEmpty);
      },
    );

    testWidgets('restore the deactivated shop: stays in the shop, banner gone, no shop list', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      bool restored = false;
      app.business(overrides: <String, Object?>{'status': 'deactivated', 'deactivated_at': '2026-12-01T10:00:00Z'});
      app.route(
        'GET /me',
        (_) => FakeResponse(
          200,
          meJson(<String, Object?>{
            'businesses': <Object>[
              membershipJson(<String, Object?>{'business_status': restored ? 'active' : 'deactivated'}),
            ],
          }),
        ),
      );
      app.route(
        'GET /businesses/$businessId',
        (_) => FakeResponse(
          200,
          restored
              ? businessJson()
              : businessJson(<String, Object?>{'status': 'deactivated', 'deactivated_at': '2026-12-01T10:00:00Z'}),
        ),
      );
      app.route('POST /businesses/$businessId/restore', (_) {
        restored = true;
        return FakeResponse(200, businessJson());
      });
      await app.pump(tester);
      expect(find.text(en('business.deactivated.title')), findsOneWidget);

      await tester.tap(find.text(en('business.restore.action')));
      await AppHarness.settle(tester, 30);

      expect(app.adapter.count('POST /businesses/$businessId/restore'), 1);
      expect(find.text(en('business.deactivated.title')), findsNothing);
      expect(find.text(en('nav.overview')), findsWidgets);
      expect(find.text(en('page.businesses.title')), findsNothing);
    });
  });
}
