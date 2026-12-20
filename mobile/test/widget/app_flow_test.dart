import 'package:finlediq_mobile/app/router.dart';
import 'package:finlediq_mobile/core/auth/token_store.dart';
import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_id.dart';
import 'package:finlediq_mobile/core/theme/theme_controller.dart';
import 'package:finlediq_mobile/core/widgets/fin_fields.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;

void main() {
  group('authentication', () {
    testWidgets('no saved session → sign-in screen (no seller hint, no Staff)', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false);
      await app.pump(tester);
      expect(find.text(en('page.login.title')), findsWidgets);
      expect(find.text(en('auth.login.sellerHint')), findsNothing);
      expect(find.text(en('nav.staff')), findsNothing);
    });

    testWidgets('Tajik is used when chosen (default language of the app)', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false, language: 'tg');
      await app.pump(tester);
      expect(find.text(kMessagesTg['page.login.title']!), findsWidgets);
      expect(find.text(en('page.login.title')), findsNothing);
    });

    testWidgets('empty sign-in form shows translated client errors and sends nothing', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false);
      await app.pump(tester);
      await tester.tap(find.text(en('auth.login.submit')).last);
      await AppHarness.settle(tester, 5);
      expect(find.text(en('validation.required')), findsNWidgets(2));
      expect(app.adapter.count('POST /auth/login'), 0);
    });

    testWidgets('wrong password → translated INVALID_CREDENTIALS alert', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false);
      app.route('POST /auth/login', (_) => apiError(401, 'INVALID_CREDENTIALS'));
      await app.pump(tester);
      await tester.enterText(find.byType(EditableText).at(0), '+992901234567');
      await tester.enterText(find.byType(EditableText).at(1), 'wrong-password');
      await tester.tap(find.text(en('auth.login.submit')).last);
      await AppHarness.settle(tester, 10);
      expect(find.text(en('errors.INVALID_CREDENTIALS')), findsOneWidget);
      expect(find.text('Request ID: req-123'), findsOneWidget);
    });

    testWidgets('successful sign-in stores the refresh token securely and opens the only business', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness(signedIn: false);
      app.business();
      app.route(
        'POST /auth/login',
        (_) => FakeResponse(200, <String, Object?>{'user': meJson()..remove('businesses'), 'tokens': tokenPair(1)}),
      );
      await app.pump(tester);
      await tester.enterText(find.byType(EditableText).at(0), '+992901234567');
      await tester.enterText(find.byType(EditableText).at(1), 'Dushanbe-2026');
      await tester.tap(find.text(en('auth.login.submit')).last);
      await AppHarness.settle(tester, 40);

      expect(app.secure.values[TokenStore.refreshTokenKey], 'refresh-1');
      expect(app.preferences.getString('finlediq.refresh_token'), isNull, reason: 'never in plain preferences');
      expect(find.text('Dilshod Market'), findsWidgets);
      // The account's preferred language (tg in the fixture) becomes the interface language at sign-in.
      expect(find.text(kMessagesTg['nav.products']!), findsOneWidget);
      expect(find.text(kMessagesTg['nav.categories']!), findsOneWidget);
      expect(find.text(kMessagesTg['nav.staff']!), findsNothing);
    });

    testWidgets('must_change_password → set-password screen', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.json('GET /me', meJson(<String, Object?>{'must_change_password': true}));
      await app.pump(tester);
      expect(find.text(en('page.setPassword.title')), findsOneWidget);
      expect(find.text(en('field.temporaryPassword')), findsOneWidget);
    });

    testWidgets('no business yet → create-business screen', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.json('GET /me', meJson());
      await app.pump(tester);
      expect(find.text(en('page.createBusiness.title')), findsWidgets);
    });

    testWidgets('sign out clears the session (memory + secure storage) and returns to sign-in', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      await tester.tap(find.text(kMobileMore));
      await AppHarness.settle(tester, 10);
      await tester.ensureVisible(find.text(en('nav.signOut')));
      await tester.tap(find.text(en('nav.signOut')));
      await AppHarness.settle(tester, 20);
      expect(app.secure.values, isEmpty);
      expect(app.adapter.count('POST /auth/logout'), 1);
      expect(find.text(en('page.login.title')), findsWidgets);
    });

    testWidgets('a rejected refresh token ends the session with a notice', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.route('POST /auth/refresh', (_) => apiError(401, 'INVALID_REFRESH_TOKEN'));
      await app.pump(tester);
      expect(find.text(en('page.login.title')), findsWidgets);
      expect(app.secure.values, isEmpty);
    });
  });

  group('business (Module 01)', () {
    testWidgets('owner overview: Module 01 data only, no Staff / Add seller', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      expect(find.text(en('overview.stat.role')), findsOneWidget);
      expect(find.text(en('role.owner')), findsWidgets);
      expect(find.text(en('overview.addSeller')), findsNothing);
      expect(find.text(en('overview.staff.title')), findsNothing);
      expect(find.text(en('nav.staff')), findsNothing);
      expect(find.text(en('overview.stat.roleNote')), findsNothing);
    });

    testWidgets('seller overview shows the read-only role note', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business(seller: true);
      await app.pump(tester);
      expect(find.text(en('overview.stat.roleNote')), findsOneWidget);
    });

    testWidgets('deactivated business: banner with Restore for the owner', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business(overrides: <String, Object?>{'status': 'deactivated', 'deactivated_at': '2026-12-01T10:00:00Z'});
      await app.pump(tester);
      expect(find.text(en('business.deactivated.title')), findsOneWidget);
      expect(find.text(en('business.restore.action')), findsOneWidget);
    });

    testWidgets('seller sees profile read-only with the owner note', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business(seller: true);
      await app.pump(tester);
      app.container.read(routerProvider).go('/b/$businessId/profile');
      await AppHarness.settle(tester, 10);
      expect(find.text(en('profile.ownerOnly')), findsOneWidget);
      expect(find.text(en('profile.edit')), findsNothing);
    });

    testWidgets('settings: BASE_CURRENCY_LOCKED is shown on the currency field', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(
        'PATCH /businesses/$businessId/settings',
        (_) => apiError(
          409,
          'BASE_CURRENCY_LOCKED',
          details: <Map<String, String>>[
            <String, String>{'field': 'base_currency', 'message': 'locked'},
          ],
        ),
      );
      await app.pump(tester);
      app.container.read(routerProvider).go('/b/$businessId/settings');
      await AppHarness.settle(tester, 10);
      // Change the currency through the option sheet.
      final Finder currency = find.byWidgetPredicate(
        (Widget w) => w is FinSelectField<String> && w.sheetTitle == en('business.field.currency'),
      );
      await tester.ensureVisible(currency);
      await tester.tap(currency);
      await AppHarness.settle(tester, 10);
      await tester.enterText(find.byType(EditableText).last, 'USD');
      await AppHarness.settle(tester, 5);
      await tester.tap(find.textContaining('USD').last);
      await AppHarness.settle(tester, 10);
      await tester.ensureVisible(find.text(en('common.save')));
      await tester.tap(find.text(en('common.save')));
      await AppHarness.settle(tester, 10);
      expect(find.text(en('errors.BASE_CURRENCY_LOCKED')), findsOneWidget);
    });
  });

  group('catalog (Module 02)', () {
    testWidgets('owner product list shows purchase price and "New product"', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      await tester.tap(find.text(en('nav.products')));
      await AppHarness.settle(tester, 15);
      expect(find.text(en('products.new')), findsOneWidget);
      expect(find.text('Sparkling water 0.5 L'), findsOneWidget);
      expect(find.textContaining(en('products.col.purchasePrice')), findsOneWidget);
      expect(find.text(en('lookup.title')), findsOneWidget);
    });

    testWidgets('seller product list: no purchase price, no "New product"', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business(
        seller: true,
        products: <Map<String, Object?>>[
          productJson(<String, Object?>{'purchase_price': null}),
        ],
      );
      await app.pump(tester);
      await tester.tap(find.text(en('nav.products')));
      await AppHarness.settle(tester, 15);
      expect(find.text(en('products.new')), findsNothing);
      expect(find.textContaining(en('products.col.purchasePrice')), findsNothing);
    });

    testWidgets('barcode lookup: not found → owner can create; Enter submits (HID scanner)', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route('GET /businesses/$businessId/products/lookup', (_) => apiError(404, 'BARCODE_NOT_FOUND'));
      await app.pump(tester);
      await tester.tap(find.text(en('nav.products')));
      await AppHarness.settle(tester, 15);
      await tester.enterText(find.byType(EditableText).first, ' 4870001234567 ');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await AppHarness.settle(tester, 10);
      expect(find.text(en('lookup.notFound').replaceAll('{barcode}', '4870001234567')), findsOneWidget);
      expect(find.text(en('lookup.create')), findsOneWidget);
      final SentRequest lookup = app.adapter.requests.lastWhere((SentRequest r) => r.path.endsWith('/lookup'));
      expect(lookup.query['barcode'], '4870001234567');
    });

    testWidgets('invalid barcode is rejected before calling the API', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      await tester.tap(find.text(en('nav.products')));
      await AppHarness.settle(tester, 15);
      await tester.enterText(find.byType(EditableText).first, '12 34');
      await tester.tap(find.text(en('lookup.submit')));
      await AppHarness.settle(tester, 5);
      expect(find.text(en('validation.barcode.format')), findsOneWidget);
      expect(app.adapter.requests.where((SentRequest r) => r.path.endsWith('/lookup')), isEmpty);
    });

    testWidgets('categories: seller sees the owner-only note and no actions', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business(seller: true);
      await app.pump(tester);
      await tester.tap(find.text(en('nav.categories')));
      await AppHarness.settle(tester, 15);
      expect(find.text('Drinks'), findsOneWidget);
      expect(find.text(en('categories.ownerOnly')), findsOneWidget);
      expect(find.text(en('categories.new')), findsNothing);
    });

    testWidgets('product detail: owner sees prices, barcodes N/10 and actions', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.json('GET /businesses/$businessId/products/$productId', productJson());
      await app.pump(tester);
      app.container.read(routerProvider).go('/b/$businessId/products/$productId');
      await AppHarness.settle(tester, 15);
      expect(find.text('4870000000011'), findsOneWidget);
      expect(find.text('1 of 10'), findsOneWidget);
      expect(find.text(en('product.edit')), findsOneWidget);
      expect(find.text(en('product.deactivate.action')), findsOneWidget);
    });

    testWidgets('unknown product id → product not found', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route('GET /businesses/$businessId/products/$productId', (_) => apiError(404, 'NOT_FOUND'));
      await app.pump(tester);
      app.container.read(routerProvider).go('/b/$businessId/products/$productId');
      await AppHarness.settle(tester, 15);
      expect(find.text(en('product.notFound.title')), findsOneWidget);
    });
  });

  group('appearance', () {
    testWidgets('all four themes render the app', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      await app.pump(tester);
      for (final FinThemeId theme in FinThemeId.values) {
        app.container.read(themeProvider.notifier).setTheme(theme);
        await AppHarness.settle(tester, 10);
        expect(tester.takeException(), isNull, reason: theme.id);
        expect(find.text('Dilshod Market'), findsWidgets);
      }
      // The choice is saved for this user on this device.
      expect(app.preferences.getString('finlediq.theme'), 'notebook');
    });
  });
}

const String kMobileMore = 'More';
