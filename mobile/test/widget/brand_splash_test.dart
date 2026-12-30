import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/core/widgets/fin_page.dart';
import 'package:finlediq_mobile/features/auth/presentation/brand_splash.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;

/// The animated start screen that continues the native Android launch screen.
void main() {
  group('brand splash', () {
    testWidgets('while /me loads: the dark brand splash, symbol 120 dp wide and centred like the native splash', (
      WidgetTester tester,
    ) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route(
        'GET /me',
        (_) => FakeResponse(200, meJson(), const <String, List<String>>{}, const Duration(seconds: 5)),
      );
      await app.pump(tester);

      expect(find.byType(BrandSplash), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.bySemanticsLabel(en('common.loading')), findsOneWidget);
      final Finder mark = find.descendant(of: find.byType(BrandSplash), matching: find.byType(FinLogoMark));
      expect(tester.getSize(mark).width, moreOrLessEquals(BrandSplash.markWidth, epsilon: 0.01));
      // Centred on the whole screen (400 × 900), not shifted by safe areas or the wordmark below it.
      expect(tester.getCenter(mark), offsetMoreOrLessEquals(const Offset(200, 450), epsilon: 0.5));
      final Scaffold scaffold = tester.widget<Scaffold>(
        find.descendant(of: find.byType(BrandSplash), matching: find.byType(Scaffold)),
      );
      expect(scaffold.backgroundColor, BrandSplash.base);

      // /me arrives (no shop yet) → the app moves on to creating a shop; the splash is gone.
      await tester.pump(const Duration(seconds: 5));
      await AppHarness.settle(tester);
      expect(find.byType(BrandSplash), findsNothing);
      expect(find.text(en('page.createBusiness.title')), findsWidgets);
    });

    testWidgets('/me fails → the themed page with retry and sign out replaces the splash', (WidgetTester tester) async {
      final AppHarness app = AppHarness();
      app.business();
      app.route('GET /me', (_) => apiError(500, 'INTERNAL_ERROR'));
      await app.pump(tester);
      // The test harness keeps Riverpod's default retries (the app itself retries twice): let them run out.
      for (int i = 0; i < 90; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      await AppHarness.settle(tester);

      expect(find.byType(BrandSplash), findsNothing);
      expect(find.text(en('common.retry')), findsOneWidget);
      expect(find.byType(FinLogo), findsOneWidget);
    });

    testWidgets('signed out: the splash hands over to sign-in without waiting', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false);
      await app.pump(tester);

      expect(find.byType(BrandSplash), findsNothing);
      expect(app.adapter.requests, isEmpty);
    });

    testWidgets('reduced motion: final state at once, nothing keeps animating', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MediaQuery(
          data: MediaQueryData(size: Size(360, 640), disableAnimations: true),
          child: MaterialApp(home: BrandSplash(semanticsLabel: 'Loading')),
        ),
      );
      await tester.pump();
      expect(tester.binding.hasScheduledFrame, isFalse);
      final Finder wordmark = find.descendant(of: find.byType(BrandSplash), matching: find.byType(Opacity));
      expect(tester.widget<Opacity>(wordmark.first).opacity, 1);
    });

    testWidgets('small screen 320 × 568: logo, wordmark and line stay on screen', (WidgetTester tester) async {
      await tester.binding.setSurfaceSize(const Size(320, 568));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(const MaterialApp(home: BrandSplash(semanticsLabel: 'Loading')));
      await tester.pump(const Duration(milliseconds: 1200));

      expect(tester.takeException(), isNull);
      final Rect mark = tester.getRect(find.byType(FinLogoMark));
      final Rect word = tester.getRect(find.byType(Image).last);
      expect(word.top, greaterThan(mark.bottom));
      expect(word.bottom + 40, lessThan(568));
      await tester.pumpWidget(const SizedBox());
    });
  });
}
