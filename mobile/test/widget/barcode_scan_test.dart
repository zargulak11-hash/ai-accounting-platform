// F-02 (final audit): USB / Bluetooth HID barcode scanners type the code into the focused field and press Enter.
// [_hidScan] does exactly that: it inserts the characters at the field's CURRENT selection (replacing a selected
// range, appending after a collapsed cursor — the way typed keys behave) and then sends Enter. A second scan must
// therefore never be glued to the first one.

import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/features/products/presentation/barcode_lookup.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_harness.dart';
import '../support/fakes.dart';
import '../support/fixtures.dart';

String en(String key) => kMessagesEn[key]!;

const String _codeA = '4870000000011'; // Sparkling water (fixture product)
const String _codeB = '4870000000028'; // Green tea
const String _unknown = '4600000000999';
const String _lookup = 'GET /businesses/$businessId/products/lookup';

final Finder _field = find.descendant(of: find.byType(BarcodeLookup), matching: find.byType(EditableText));

/// Text inside the lookup card (the product list below the card shows the fixture product too).
Finder _inLookupCard(String text) => find.descendant(of: find.byType(BarcodeLookup), matching: find.text(text));

TextEditingValue _value(WidgetTester tester) => tester.state<EditableTextState>(_field).textEditingValue;

/// One HID scan: the characters land at the current selection, then Enter.
Future<void> _hidScan(WidgetTester tester, String code) async {
  final TextEditingValue current = _value(tester);
  final TextSelection at = current.selection.isValid
      ? current.selection
      : TextSelection.collapsed(offset: current.text.length);
  final String text = current.text.replaceRange(at.start, at.end, code);
  tester.testTextInput.updateEditingValue(
    TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: at.start + code.length),
    ),
  );
  await tester.pump();
  await tester.testTextInput.receiveAction(TextInputAction.search);
  await tester.pump();
}

/// Barcodes the backend was asked for, in order.
List<String> _asked(AppHarness app) => <String>[
  for (final SentRequest r in app.adapter.requests)
    if (r.path.endsWith('/products/lookup')) r.query['barcode'] as String,
];

/// The field is ready for the next scan: focused, and the whole text selected (a new scan replaces it).
void _expectReadyForNextScan(WidgetTester tester) {
  final TextEditingValue value = _value(tester);
  expect(value.selection, TextSelection(baseOffset: 0, extentOffset: value.text.length));
  expect(tester.state<EditableTextState>(_field).widget.focusNode.hasFocus, isTrue);
}

/// Owner on the products page; [delays] slows down the answer for single codes.
Future<AppHarness> _openProducts(
  WidgetTester tester, {
  Map<String, Duration> delays = const <String, Duration>{},
}) async {
  final AppHarness app = AppHarness();
  app.business();
  app.route(_lookup, (SentRequest r) async {
    final String code = r.query['barcode'] as String;
    final Duration? delay = delays[code];
    if (delay != null) await Future<void>.delayed(delay);
    if (code == _codeA) return FakeResponse(200, productJson());
    if (code == _codeB) {
      return FakeResponse(
        200,
        productJson(<String, Object?>{
          'id': '6b5a4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2e',
          'name': 'Green tea 1 L',
          'barcodes': <Object>[
            <String, String>{
              'id': '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
              'barcode': _codeB,
              'created_at': '2026-12-01T09:00:00Z',
            },
          ],
        }),
      );
    }
    return apiError(404, 'BARCODE_NOT_FOUND');
  });
  await app.pump(tester);
  await tester.tap(find.text(en('nav.products')));
  await AppHarness.settle(tester, 15);
  await tester.showKeyboard(_field);
  await tester.pump();
  return app;
}

void main() {
  group('F-02: HID barcode scanner', () {
    testWidgets('two scans in a row: the second request carries only the second code', (WidgetTester tester) async {
      final AppHarness app = await _openProducts(tester);

      await _hidScan(tester, _codeA);
      await AppHarness.settle(tester, 5);
      expect(_inLookupCard('Sparkling water 0.5 L'), findsOneWidget);
      _expectReadyForNextScan(tester);

      await _hidScan(tester, _codeB);
      await AppHarness.settle(tester, 5);

      expect(_asked(app), <String>[_codeA, _codeB]);
      expect(_asked(app).any((String code) => code.contains(_codeA + _codeB)), isFalse);
      expect(_value(tester).text, _codeB, reason: 'the second scan replaced the first code');
      expect(_inLookupCard('Green tea 1 L'), findsOneWidget);
      _expectReadyForNextScan(tester);
      expect(tester.takeException(), isNull);
    });

    testWidgets('unknown barcode also leaves the field ready; the next scan is clean', (WidgetTester tester) async {
      final AppHarness app = await _openProducts(tester);

      await _hidScan(tester, _unknown);
      await AppHarness.settle(tester, 5);
      expect(find.text(en('lookup.notFound').replaceAll('{barcode}', _unknown)), findsOneWidget);
      expect(find.text(en('lookup.create')), findsOneWidget);
      _expectReadyForNextScan(tester);

      await _hidScan(tester, _codeA);
      await AppHarness.settle(tester, 5);

      expect(_asked(app), <String>[_unknown, _codeA]);
      expect(_inLookupCard('Sparkling water 0.5 L'), findsOneWidget);
      expect(find.text(en('lookup.notFound').replaceAll('{barcode}', _unknown)), findsNothing);
    });

    testWidgets('an invalid scan is rejected locally and the next scan replaces it', (WidgetTester tester) async {
      final AppHarness app = await _openProducts(tester);

      await _hidScan(tester, '12 34');
      await AppHarness.settle(tester, 2);
      expect(find.text(en('validation.barcode.format')), findsOneWidget);
      expect(_asked(app), isEmpty);
      _expectReadyForNextScan(tester);

      await _hidScan(tester, _codeA);
      await AppHarness.settle(tester, 5);
      expect(_asked(app), <String>[_codeA]);
      expect(find.text(en('validation.barcode.format')), findsNothing);
    });

    testWidgets('fast scans: a scan during a slow lookup replaces the text and the latest answer wins', (
      WidgetTester tester,
    ) async {
      final AppHarness app = await _openProducts(
        tester,
        delays: <String, Duration>{_codeA: const Duration(seconds: 2), _codeB: const Duration(milliseconds: 200)},
      );

      await _hidScan(tester, _codeA); // slow answer
      await AppHarness.settle(tester, 2);
      await _hidScan(tester, _codeB); // scanned while the first lookup is still running
      expect(_value(tester).text, _codeB, reason: 'the in-flight code was selected, so the new scan replaced it');

      await AppHarness.settle(tester, 60); // both answers arrive: B after 0.2 s, the outdated A after 2 s

      expect(_asked(app), <String>[_codeA, _codeB]);
      expect(_inLookupCard('Green tea 1 L'), findsOneWidget);
      expect(
        _inLookupCard('Sparkling water 0.5 L'),
        findsNothing,
        reason: 'the outdated answer must not replace B (the product list below still lists it)',
      );
      _expectReadyForNextScan(tester);
      expect(tester.takeException(), isNull);
    });

    testWidgets('repeated Enter for the same code while it is looked up sends one request', (
      WidgetTester tester,
    ) async {
      final AppHarness app = await _openProducts(
        tester,
        delays: <String, Duration>{_codeA: const Duration(seconds: 1)},
      );

      await _hidScan(tester, _codeA);
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pump();
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await AppHarness.settle(tester, 40);

      expect(_asked(app), <String>[_codeA]);
      expect(_inLookupCard('Sparkling water 0.5 L'), findsOneWidget);
      expect(_value(tester).text, _codeA);
      _expectReadyForNextScan(tester);
    });

    testWidgets('leaving the page during a lookup causes no error', (WidgetTester tester) async {
      final AppHarness app = await _openProducts(
        tester,
        delays: <String, Duration>{_codeA: const Duration(seconds: 2)},
      );
      await _hidScan(tester, _codeA);
      await tester.tap(find.text(en('nav.categories')));
      await AppHarness.settle(tester, 60);
      expect(find.byType(BarcodeLookup), findsNothing);
      expect(_asked(app), <String>[_codeA]);
      expect(tester.takeException(), isNull);
    });
  });
}
