import 'package:finlediq_mobile/core/localization/language_controller.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_id.dart';
import 'package:finlediq_mobile/core/theme/theme_controller.dart';
import 'package:finlediq_mobile/core/widgets/fin_button.dart';
import 'package:finlediq_mobile/core/widgets/fin_page.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:finlediq_mobile/features/auth/presentation/auth_scaffold.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';

/// Brand identity (the approved logo artwork, in every theme) and motion taken from the Web (Logo.tsx, AuthLayout.tsx,
/// button-classes.ts, index.css).
void main() {
  testWidgets('sign-in shows the logo artwork (symbol + FINLEDIQ lettering) and the language selector', (
    WidgetTester tester,
  ) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);

    expect(find.byType(FinLogo), findsOneWidget);
    expect(find.byType(FinLogoMark), findsOneWidget);
    bool usesAsset(Widget w, String path) =>
        w is Image && w.image is AssetImage && (w.image as AssetImage).assetName == path;
    expect(find.byWidgetPredicate((Widget w) => usesAsset(w, FinLogo.symbolAsset)), findsOneWidget);
    expect(find.byWidgetPredicate((Widget w) => usesAsset(w, FinLogo.wordmarkAsset)), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('finlediq-wordmark')), findsOneWidget);
    expect(find.bySemanticsLabel('FINLEDIQ'), findsOneWidget);
    // Phones show only the form column (Web: the brand panel is hidden below `lg`).
    expect(find.text("Your shop's accounts, in one secure place"), findsNothing);
    expect(find.byType(LanguageMenuButton), findsOneWidget);
  });

  testWidgets('the language selector switches the interface language', (WidgetTester tester) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);

    await tester.tap(find.byType(LanguageMenuButton));
    await AppHarness.settle(tester);
    await tester.tap(find.text('Русский').last);
    await AppHarness.settle(tester);

    expect(app.container.read(languageProvider), AppLanguage.ru);
    expect(find.text('Войти'), findsWidgets);
  });

  testWidgets('wide screens show the brand panel without the separate-seller-sign-in point', (
    WidgetTester tester,
  ) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);
    await tester.binding.setSurfaceSize(const Size(AuthScaffold.wideBreakpoint + 100, 800));
    await AppHarness.settle(tester);

    expect(find.text("Your shop's accounts, in one secure place"), findsOneWidget);
    expect(find.text('Sign in with your phone number and password'), findsOneWidget);
    expect(find.text('Owners control who can see and change business data'), findsOneWidget);
    expect(find.text('Create your business and add sellers with their own sign-in'), findsNothing);
    expect(find.text('Business accounting for shops and small businesses'), findsOneWidget);
  });

  testWidgets('the sign-in card is wrapped in the rise-in entrance and ends fully visible', (
    WidgetTester tester,
  ) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);
    final Finder rise = find.ancestor(of: find.text('Phone number'), matching: find.byType(RiseIn));
    final Finder opacity = find.descendant(of: rise, matching: find.byType(Opacity)).first;
    expect(tester.widget<Opacity>(opacity).opacity, 1);
  });

  testWidgets('a pressed button scales down and springs back', (WidgetTester tester) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);
    final Finder button = find.widgetWithText(FinButton, 'Sign in').last;
    double scale() =>
        tester.widget<AnimatedScale>(find.descendant(of: button, matching: find.byType(AnimatedScale))).scale;

    expect(scale(), 1);
    final TestGesture gesture = await tester.startGesture(tester.getCenter(button));
    await tester.pump(const Duration(milliseconds: 200));
    expect(scale(), lessThan(1));
    await gesture.up();
    await tester.pump(const Duration(milliseconds: 200));
    expect(scale(), 1);
  });

  testWidgets('the tall sign-up card fits a landscape tablet without overflowing (it scrolls instead)', (
    WidgetTester tester,
  ) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);
    await tester.tap(find.text('Create an account').last);
    await AppHarness.settle(tester);
    for (final Size size in const <Size>[Size(1280, 800), Size(1024, 600), Size(360, 560)]) {
      await tester.binding.setSurfaceSize(size);
      await AppHarness.settle(tester, 10);
      expect(tester.takeException(), isNull, reason: '$size');
      expect(find.text('Create account'), findsWidgets);
    }
  });

  testWidgets('a new device opens sign-in in Violet, the default (the logo does not set the theme)', (
    WidgetTester tester,
  ) async {
    final AppHarness app = AppHarness(signedIn: false);
    await app.pump(tester);
    expect(app.container.read(themeProvider), FinThemeId.violet);
    expect(find.byType(FinLogoMark), findsOneWidget);
  });

  for (final FinThemeId theme in FinThemeId.values) {
    testWidgets('the logo artwork renders in ${theme.id}', (WidgetTester tester) async {
      final AppHarness app = AppHarness(signedIn: false);
      app.preferences.setString('finlediq.theme', theme.id);
      await app.pump(tester);
      expect(app.container.read(themeProvider), theme);
      expect(find.byType(FinLogoMark), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('finlediq-wordmark')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
