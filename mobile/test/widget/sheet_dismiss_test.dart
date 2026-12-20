// R-1 (final review): a bottom sheet that is dismissed while its request runs stays mounted during its exit
// animation. If the answer arrives in that window, `mounted` is still true, so the sheet must check that its own
// route is still the top route before it pops: otherwise pop() closes the page underneath.
//
// The fake server's answer is held in a Completer and released at an exact moment, so these tests do not depend on
// timing: "dismissed" means Navigator.pop() was called and only one frame of the exit animation has run.

import 'dart:async';

import 'package:finlediq_mobile/app/paths.dart';
import 'package:finlediq_mobile/app/router.dart';
import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/core/widgets/fin_button.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;

const String _business = 'GET /businesses/$businessId';
const String _categories = 'GET /businesses/$businessId/product-categories';
const String _createCategory = 'POST /businesses/$businessId/product-categories';
const String _deactivate = 'DELETE /businesses/$businessId';
const String _businessName = 'Dilshod Market';

Finder _inSheet(Finder matching) => find.descendant(of: find.byType(BottomSheet), matching: matching);

const Duration _tick = Duration(milliseconds: 1);

/// Lets the released answer travel through Dio and the sheet's handler: 20 ms in all, far shorter than the
/// sheet's exit animation (about 200 ms).
Future<void> _deliver(WidgetTester tester) async {
  for (int i = 0; i < 20; i++) {
    await tester.pump(_tick);
  }
}

/// Runs 1 ms frames until the request [route] has reached the fake server.
Future<void> _pumpUntilSent(WidgetTester tester, AppHarness app, String route) async {
  for (int i = 0; i < 200 && app.adapter.count(route) == 0; i++) {
    await tester.pump(_tick);
  }
  expect(app.adapter.count(route), 1, reason: 'the request is waiting for the server');
}

/// The user dismisses the sheet (as a swipe-down does: Navigator.pop, which ignores PopScope), and one frame of
/// the exit animation runs. The sheet is still mounted.
Future<void> _dismissSheet(WidgetTester tester) async {
  Navigator.of(tester.element(find.byType(BottomSheet))).pop();
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 16));
  expect(find.byType(BottomSheet), findsOneWidget, reason: 'still mounted: the exit animation has just started');
}

/// Opens the categories page, opens "New category", types a name and presses Create: the request now waits for
/// [answer].
Future<GoRouter> _startCategoryCreate(WidgetTester tester, AppHarness app, Completer<FakeResponse> answer) async {
  app.business();
  app.route(_createCategory, (_) => answer.future);
  await app.pump(tester);
  final GoRouter router = app.container.read(routerProvider);
  await tester.tap(find.text(en('nav.categories')));
  await AppHarness.settle(tester, 15);
  await tester.tap(find.text(en('categories.new')).first);
  await AppHarness.settle(tester, 15);
  await tester.enterText(_inSheet(find.byType(EditableText)), 'Snacks');
  await tester.tap(find.text(en('categories.create.submit')));
  await _pumpUntilSent(tester, app, _createCategory);
  return router;
}

/// Opens Settings, opens the deactivate sheet, types the business name and confirms: the request now waits for
/// [answer].
Future<GoRouter> _startDeactivate(WidgetTester tester, AppHarness app, Completer<FakeResponse> answer) async {
  app.business();
  app.route(_deactivate, (_) => answer.future);
  await app.pump(tester);
  final GoRouter router = app.container.read(routerProvider);
  router.go(Paths.businessSettings(businessId));
  await AppHarness.settle(tester, 15);
  final Finder openSheet = find.widgetWithText(FinButton, en('business.deactivate.action'));
  await tester.ensureVisible(openSheet);
  await tester.tap(openSheet);
  await AppHarness.settle(tester, 15);
  await tester.enterText(_inSheet(find.byType(EditableText)), _businessName);
  await tester.pump();
  await tester.tap(_inSheet(find.widgetWithText(FinButton, en('business.deactivate.action'))));
  await _pumpUntilSent(tester, app, _deactivate);
  return router;
}

FakeResponse _createdSnacks() =>
    FakeResponse(201, categoryJson(<String, Object?>{'id': '7d6c5b4a-3e2f-4a1b-9c8d-7e6f5a4b3c2d', 'name': 'Snacks'}));

void main() {
  group('R-1: category sheet', () {
    testWidgets('answer while the sheet is open → the sheet closes, the page stays, the list is refreshed', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      final Completer<FakeResponse> answer = Completer<FakeResponse>();
      final GoRouter router = await _startCategoryCreate(tester, app, answer);
      final int listReads = app.adapter.count(_categories);

      answer.complete(_createdSnacks());
      await AppHarness.settle(tester, 15);

      expect(tester.takeException(), isNull);
      expect(find.byType(BottomSheet), findsNothing, reason: 'the sheet closes itself on success');
      expect(router.state.uri.toString(), Paths.categories(businessId));
      expect(find.text('Drinks'), findsOneWidget, reason: 'the categories page is still shown');
      expect(app.adapter.count(_categories), greaterThan(listReads), reason: 'the category list is refreshed');
      expect(find.text(en('categories.created').replaceAll('{name}', 'Snacks')), findsOneWidget);
    });

    testWidgets('answer arrives while the dismissed sheet is still animating out → the page underneath stays', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      final Completer<FakeResponse> answer = Completer<FakeResponse>();
      final GoRouter router = await _startCategoryCreate(tester, app, answer);
      await _dismissSheet(tester);
      final int listReads = app.adapter.count(_categories);

      answer.complete(_createdSnacks());
      await _deliver(tester);
      // The answer was handled inside the exit-animation window: the toast is up and the sheet is still mounted.
      expect(find.text(en('categories.created').replaceAll('{name}', 'Snacks')), findsOneWidget);
      expect(find.byType(BottomSheet), findsOneWidget, reason: 'the answer arrived before the sheet was gone');

      await AppHarness.settle(tester, 15);

      expect(tester.takeException(), isNull);
      expect(find.byType(BottomSheet), findsNothing);
      expect(router.state.uri.toString(), Paths.categories(businessId), reason: 'no pop() of the page underneath');
      expect(find.text('Drinks'), findsOneWidget, reason: 'the categories page is still shown');
      expect(app.adapter.count(_categories), greaterThan(listReads), reason: 'the category list is still refreshed');
    });
  });

  group('R-1: deactivate business sheet', () {
    testWidgets('answer while the sheet is open → the sheet closes, Settings stays, the business is reloaded', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      final Completer<FakeResponse> answer = Completer<FakeResponse>();
      final GoRouter router = await _startDeactivate(tester, app, answer);
      final int businessReads = app.adapter.count(_business);

      answer.complete(const FakeResponse(204));
      await AppHarness.settle(tester, 15);

      expect(tester.takeException(), isNull);
      expect(find.byType(BottomSheet), findsNothing, reason: 'the sheet closes itself on success');
      expect(router.state.uri.toString(), Paths.businessSettings(businessId));
      expect(app.adapter.count(_business), greaterThan(businessReads), reason: 'the business is reloaded');
      expect(find.text(en('business.deactivate.done')), findsOneWidget);
    });

    testWidgets('success arrives while the dismissed sheet is still animating out → Settings stays', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      final Completer<FakeResponse> answer = Completer<FakeResponse>();
      final GoRouter router = await _startDeactivate(tester, app, answer);
      await _dismissSheet(tester);
      final int businessReads = app.adapter.count(_business);

      answer.complete(const FakeResponse(204));
      await _deliver(tester);
      expect(find.text(en('business.deactivate.done')), findsOneWidget);
      expect(find.byType(BottomSheet), findsOneWidget, reason: 'the answer arrived before the sheet was gone');

      await AppHarness.settle(tester, 15);

      expect(tester.takeException(), isNull);
      expect(find.byType(BottomSheet), findsNothing);
      expect(router.state.uri.toString(), Paths.businessSettings(businessId), reason: 'no pop() of Settings');
      expect(app.adapter.count(_business), greaterThan(businessReads), reason: 'the business is still reloaded');
    });

    testWidgets('BUSINESS_ALREADY_DEACTIVATED while the dismissed sheet animates out → Settings stays', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      final Completer<FakeResponse> answer = Completer<FakeResponse>();
      final GoRouter router = await _startDeactivate(tester, app, answer);
      await _dismissSheet(tester);
      final int businessReads = app.adapter.count(_business);

      answer.complete(apiError(409, 'BUSINESS_ALREADY_DEACTIVATED'));
      await _deliver(tester);
      expect(find.byType(BottomSheet), findsOneWidget, reason: 'the answer arrived before the sheet was gone');

      await AppHarness.settle(tester, 15);

      expect(tester.takeException(), isNull);
      expect(router.state.uri.toString(), Paths.businessSettings(businessId), reason: 'no pop() of Settings');
      expect(app.adapter.count(_business), greaterThan(businessReads), reason: 'the business is still reloaded');
    });
  });
}
