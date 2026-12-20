// F-01 (final audit): a write keeps running when the user leaves the screen that started it. Riverpod 3 throws a
// StateError when a disposed widget's `ref` is used, so these tests leave the screen BEFORE the fake backend
// answers and then check the real behaviour: no exception, the app's cached data is still refreshed, and the
// disposed screen neither updates nor navigates.

import 'package:finlediq_mobile/app/paths.dart';
import 'package:finlediq_mobile/app/router.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/features/auth/presentation/login_page.dart';
import 'package:finlediq_mobile/features/products/presentation/product_form_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;

const Duration _serverDelay = Duration(seconds: 2);

/// Answers after [_serverDelay], like a slow network.
FakeHandler _slow(FakeResponse response) => (_) async {
  await Future<void>.delayed(_serverDelay);
  return response;
};

const String _products = 'GET /businesses/$businessId/products';
const String _business = 'GET /businesses/$businessId';
const String _categories = 'GET /businesses/$businessId/product-categories';
const String _patchProduct = 'PATCH /businesses/$businessId/products/$productId';

/// Opens the product edit form, changes the name and presses Save (the request is now running).
Future<GoRouter> _startProductSave(WidgetTester tester, AppHarness app) async {
  app.json('GET /businesses/$businessId/products/$productId', productJson());
  await app.pump(tester);
  final GoRouter router = app.container.read(routerProvider);
  router.go(Paths.editProduct(businessId, productId));
  await AppHarness.settle(tester, 15);
  expect(find.byType(ProductFormPage), findsOneWidget);
  await tester.enterText(find.byType(EditableText).first, 'Still water 0.5 L');
  await tester.ensureVisible(find.text(en('common.save')));
  await tester.tap(find.text(en('common.save')));
  await AppHarness.settle(tester, 2); // 100 ms: the request leaves; the server answers only after 2 s
  expect(app.adapter.count(_patchProduct), 1, reason: 'the save request is in flight');
  return router;
}

/// The user leaves for the product list while the request runs: the form is disposed.
Future<void> _leaveToProductList(WidgetTester tester, GoRouter router) async {
  router.go(Paths.products(businessId));
  await AppHarness.settle(tester, 20); // page transition finished (1 s), still before the server answers (2 s)
  expect(find.byType(ProductFormPage), findsNothing, reason: 'the form is gone before the server answers');
}

void main() {
  group('F-01: leaving a screen while its write is running', () {
    testWidgets('product save succeeds after the form is gone → no error, caches refreshed, no navigation', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(
        _patchProduct,
        _slow(FakeResponse(200, productJson(<String, Object?>{'name': 'Still water 0.5 L', 'version': 2}))),
      );
      final GoRouter router = await _startProductSave(tester, app);
      await _leaveToProductList(tester, router);
      final int listReads = app.adapter.count(_products);

      await AppHarness.settle(tester, 50); // the server answers 200 now

      expect(tester.takeException(), isNull);
      expect(
        app.adapter.count(_products),
        greaterThan(listReads),
        reason: 'the product list is refreshed after the save',
      );
      expect(router.state.uri.toString(), Paths.products(businessId), reason: 'the disposed form must not navigate');
      expect(find.text(en('product.saved')), findsOneWidget, reason: 'the app-wide toast still confirms the save');
    });

    testWidgets('product save fails (BUSINESS_DEACTIVATED) after the form is gone → no error, business reloaded', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(_patchProduct, _slow(apiError(409, 'BUSINESS_DEACTIVATED')));
      final GoRouter router = await _startProductSave(tester, app);
      await _leaveToProductList(tester, router);
      final int businessReads = app.adapter.count(_business);

      await AppHarness.settle(tester, 50); // the server answers 409 now

      expect(tester.takeException(), isNull, reason: 'no extra exception inside catch');
      expect(app.adapter.count(_business), greaterThan(businessReads), reason: 'the business is reloaded');
      expect(router.state.uri.toString(), Paths.products(businessId));
    });

    testWidgets('product save fails with a server error after the form is gone → no error, no navigation', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(_patchProduct, _slow(apiError(500, 'INTERNAL_ERROR')));
      final GoRouter router = await _startProductSave(tester, app);
      await _leaveToProductList(tester, router);

      await AppHarness.settle(tester, 50);

      expect(tester.takeException(), isNull);
      expect(router.state.uri.toString(), Paths.products(businessId));
    });

    testWidgets('category sheet closed while creating → the page underneath stays, the list is refreshed', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(
        'POST /businesses/$businessId/product-categories',
        _slow(
          FakeResponse(
            201,
            categoryJson(<String, Object?>{'id': '7d6c5b4a-3e2f-4a1b-9c8d-7e6f5a4b3c2d', 'name': 'Snacks'}),
          ),
        ),
      );
      await app.pump(tester);
      final GoRouter router = app.container.read(routerProvider);
      await tester.tap(find.text(en('nav.categories')));
      await AppHarness.settle(tester, 15);
      await tester.tap(find.text(en('categories.new')).first);
      await AppHarness.settle(tester, 15);
      final Finder nameField = find.descendant(of: find.byType(BottomSheet), matching: find.byType(EditableText));
      await tester.enterText(nameField, 'Snacks');
      await tester.tap(find.text(en('categories.create.submit')));
      await AppHarness.settle(tester, 2);

      // The user closes the sheet before the server answers.
      Navigator.of(tester.element(nameField)).pop();
      await AppHarness.settle(tester, 15);
      expect(find.byType(BottomSheet), findsNothing);
      final int listReads = app.adapter.count(_categories);

      await AppHarness.settle(tester, 50); // the server answers 201 now

      expect(tester.takeException(), isNull);
      expect(router.state.uri.toString(), Paths.categories(businessId), reason: 'no pop() of the page underneath');
      expect(find.text('Drinks'), findsOneWidget, reason: 'the categories page is still shown');
      expect(app.adapter.count(_categories), greaterThan(listReads), reason: 'the category list is refreshed');
    });

    testWidgets('sign-in answered after leaving the sign-in page → the session still starts', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness(signedIn: false);
      app.business();
      app.route(
        'POST /auth/login',
        _slow(FakeResponse(200, <String, Object?>{'user': meJson()..remove('businesses'), 'tokens': tokenPair(1)})),
      );
      await app.pump(tester);
      final GoRouter router = app.container.read(routerProvider);
      await tester.enterText(find.byType(EditableText).at(0), '+992901234567');
      await tester.enterText(find.byType(EditableText).at(1), 'Dushanbe-2026');
      await tester.tap(find.text(en('auth.login.submit')).last);
      await AppHarness.settle(tester, 2);
      expect(app.adapter.count('POST /auth/login'), 1, reason: 'the sign-in request is in flight');

      router.go(Paths.register); // the user opens "Create account" meanwhile
      await AppHarness.settle(tester, 20); // page transition finished: the sign-in page is disposed
      expect(find.byType(LoginPage), findsNothing);

      await AppHarness.settle(tester, 60); // the server answers 200 now

      expect(tester.takeException(), isNull);
      expect(app.secure.values[TokenStore.refreshTokenKey], 'refresh-1');
      expect(router.state.uri.path, Paths.business(businessId), reason: 'signed in → the only business opens');
    });
  });
}
