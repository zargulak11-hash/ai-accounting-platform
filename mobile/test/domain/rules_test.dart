import 'package:finlediq_mobile/app/paths.dart';
import 'package:finlediq_mobile/app/router.dart';
import 'package:finlediq_mobile/core/format/dates.dart';
import 'package:finlediq_mobile/core/format/money.dart';
import 'package:finlediq_mobile/core/validation/amount.dart';
import 'package:finlediq_mobile/core/validation/validators.dart';
import 'package:finlediq_mobile/features/account/domain/profile_changes.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:finlediq_mobile/features/businesses/domain/business_payloads.dart';
import 'package:finlediq_mobile/features/products/domain/product_payloads.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fixtures.dart';

/// Ports of the Web unit tests (money, validation, business/product payloads, profile changes, return path).
void main() {
  const String nbspChar = '\u00A0';
  const String nnbsp = '\u202F';

  group('money as decimal strings', () {
    test('normalizes input: trims and turns a comma into a dot', () {
      expect(normalizeAmountInput(' 12,50 '), '12.50');
      expect(normalizeAmountInput('7'), '7');
    });

    test('validates like the backend', () {
      expect(amountProblem('0', 2), isNull);
      expect(amountProblem('7.50', 2), isNull);
      expect(amountProblem('0.1255', 4), isNull);
      expect(amountProblem('7.555', 2), AmountProblem.decimals);
      expect(amountProblem('0.12345', 4), AmountProblem.decimals);
      for (final String bad in <String>['-1', '+1', '1e3', '.5', '7.', 'abc', '', '1 000']) {
        expect(amountProblem(bad, 2), AmountProblem.format, reason: bad);
      }
      expect(amountProblem('999999999999999', 2), isNull);
      expect(amountProblem('1000000000000000', 2), AmountProblem.tooLarge);
    });

    test('keeps precision that floats would lose', () {
      expect(canonicalAmount('12345678901234.56'), '12345678901234.56');
      expect(
        formatMoney('12345678901234.56', 'TJS'),
        '12${nnbsp}345${nnbsp}678${nnbsp}901${nnbsp}234.56${nbspChar}TJS',
      );
    });

    test('compares amounts without floats', () {
      expect(sameAmount('7', '7.00'), isTrue);
      expect(sameAmount('007.50', '7.5'), isTrue);
      expect(sameAmount('0.10', '0.1000'), isTrue);
      expect(sameAmount('7.01', '7.1'), isFalse);
    });

    test("formats API amounts with the currency, keeping the API's decimals", () {
      expect(formatMoney('7.00', 'TJS'), '7.00${nbspChar}TJS');
      expect(formatMoney('0.125', 'TJS'), '0.125${nbspChar}TJS');
      expect(formatMoney('1250000.50', 'USD'), '1${nnbsp}250${nnbsp}000.50${nbspChar}USD');
    });

    test('price field rules', () {
      expect(amountFieldProblem('', decimals: 2, required: true), 'validation.required');
      expect(amountFieldProblem('', decimals: 4, required: false), isNull);
      expect(amountFieldProblem('7.555', decimals: 2, required: true), 'validation.amount.decimals2');
      expect(amountFieldProblem('5.12345', decimals: 4, required: false), 'validation.amount.decimals4');
      expect(amountFieldProblem('-1', decimals: 2, required: true), 'validation.amount.format');
      expect(amountFieldProblem(' 3,5 ', decimals: 2, required: true), isNull);
    });
  });

  group('phone and password (mirror the backend)', () {
    for (final (String input, String expected) in <(String, String)>[
      ('+992 90 123 45 67', '+992901234567'),
      ('+992-90-123-45-67', '+992901234567'),
      ('(+992) 90.123.45.67', '+992901234567'),
      ('00992901234567', '+992901234567'),
      ('+12025550123', '+12025550123'),
    ]) {
      test('normalizeLoginPhone $input', () => expect(normalizeLoginPhone(input), expected));
    }
    for (final String input in <String>[
      '901234567',
      '+0992901234567',
      '+992',
      '+99290123456789012',
      '+992 90 abc 45 67',
      '',
    ]) {
      test('rejects "$input"', () => expect(normalizeLoginPhone(input), isNull));
    }
    test('loginPhoneProblem', () {
      expect(loginPhoneProblem(' +992 90 123 45 67 '), isNull);
      expect(loginPhoneProblem('12345'), 'validation.phone.format');
      expect(loginPhoneProblem(''), 'validation.required');
    });

    for (final (String pw, String key) in <(String, String)>[
      ('short1', 'validation.password.tooShort'),
      ('x' * 129, 'validation.password.tooLong'),
      (' leading-space', 'validation.password.spaces'),
      ('trailing-space ', 'validation.password.spaces'),
      ('aaaaaaaa', 'validation.password.tooSimple'),
      ('12121212', 'validation.password.tooSimple'),
    ]) {
      test('passwordProblem → $key', () => expect(passwordProblem(pw), key));
    }
    test('rejects the end of the phone number', () {
      expect(passwordProblem('901234567', '+992901234567'), 'validation.password.isPhone');
      expect(passwordProblem('992901234567', '+992901234567'), 'validation.password.isPhone');
    });
    test('accepts a good password; counts code points', () {
      expect(passwordProblem('Dushanbe-2026', '+992901234567'), isNull);
      expect(passwordProblem('😀😁😂🤣😃😄😅😆'), isNull);
    });
  });

  group('business payloads', () {
    test('create: optional fields only when filled', () {
      final Map<String, String> values = <String, String>{
        ...profileFormValues(
          business(<String, Object?>{'legal_name': null, 'tax_identification_number': null, 'city': null}),
        ),
        'name': 'Shop',
        'email': '',
        'website': '',
        'phone': '',
        'address': '',
        'registration_number': '',
        'logo_url': '',
        'base_currency': 'TJS',
        'timezone': 'Asia/Dushanbe',
        'language': 'tg',
        'date_format': 'DD.MM.YYYY',
      };
      expect(createBusinessPayload(values), <String, Object?>{
        'name': 'Shop',
        'country_code': 'TJ',
        'base_currency': 'TJS',
        'timezone': 'Asia/Dushanbe',
        'language': 'tg',
        'date_format': 'DD.MM.YYYY',
      });
    });

    test('update: null when nothing changed; email compared case-insensitively', () {
      final stored = business(<String, Object?>{'email': 'shop@example.tj', 'version': 9});
      expect(
        updateBusinessPayload(stored, <String, String>{...profileFormValues(stored), 'email': 'Shop@Example.TJ'}),
        isNull,
      );
    });

    test('update: changed + cleared fields and the business version', () {
      final stored = business(<String, Object?>{'version': 9});
      expect(
        updateBusinessPayload(stored, <String, String>{...profileFormValues(stored), 'name': 'New', 'address': ''}),
        <String, Object?>{'name': 'New', 'address': null, 'version': 9},
      );
    });

    test('settings: changed values + the settings version', () {
      final stored = settings(<String, Object?>{'version': 4});
      expect(
        settingsPayload(stored, <String, String>{
          'base_currency': 'TJS',
          'timezone': 'UTC',
          'language': 'tg',
          'date_format': 'DD.MM.YYYY',
        }),
        <String, Object?>{'timezone': 'UTC', 'version': 4},
      );
      expect(
        settingsPayload(stored, <String, String>{
          'base_currency': 'TJS',
          'timezone': 'Asia/Dushanbe',
          'language': 'tg',
          'date_format': 'DD.MM.YYYY',
        }),
        isNull,
      );
    });

    test('deactivation confirmation ignores case and extra spaces', () {
      expect(confirmationMatches('  dilshod   MARKET ', 'Dilshod Market'), isTrue);
      expect(confirmationMatches('Dilshod', 'Dilshod Market'), isFalse);
      expect(confirmationMatches('', ''), isFalse);
    });

    test('web addresses: scheme optional, http(s) only', () {
      expect(isAcceptableUrl('example.tj'), isTrue);
      expect(isAcceptableUrl('https://example.tj/path'), isTrue);
      expect(isAcceptableUrl('ftp://example.tj'), isFalse);
      expect(isAcceptableUrl('javascript:alert(1)'), isFalse);
    });
  });

  group('ONE ACCOUNT = ONE SHOP (start page and guard)', () {
    const String a = '11111111-1111-4111-8111-111111111111';
    const String b = '22222222-2222-4222-8222-222222222222';
    MembershipRef m(String id, {String status = 'active', String businessStatus = 'active'}) =>
        (businessId: id, status: status, businessStatus: businessStatus);
    const List<MembershipRef> none = <MembershipRef>[];

    test('decision: none, single (also deactivated shop), access ended, multiple', () {
      expect(shopAccessFor(none), (access: ShopAccess.none, businessId: null));
      expect(shopAccessFor(<MembershipRef>[m(a)]), (access: ShopAccess.single, businessId: a));
      expect(shopAccessFor(<MembershipRef>[m(a, businessStatus: 'deactivated')]), (
        access: ShopAccess.single,
        businessId: a,
      ), reason: 'a deactivated shop is still the account\'s shop (restore banner)');
      expect(shopAccessFor(<MembershipRef>[m(a, status: 'deactivated')]), (
        access: ShopAccess.accessEnded,
        businessId: a,
      ));
      expect(shopAccessFor(<MembershipRef>[m(a, status: 'something-new')]).access, ShopAccess.accessEnded);
      expect(shopAccessFor(<MembershipRef>[m(a), m(b)]), (access: ShopAccess.multiple, businessId: null));
      expect(
        shopAccessFor(<MembershipRef>[m(a), m(b, status: 'deactivated')]).access,
        ShopAccess.multiple,
        reason: 'never pick one of several memberships silently',
      );
    });

    test('start page: create, the one shop, or a blocking page — never a shop list', () {
      expect(startPathForMemberships(none), Paths.newBusiness);
      expect(startPathForMemberships(<MembershipRef>[m(a)]), '/b/$a');
      expect(startPathForMemberships(<MembershipRef>[m(a, businessStatus: 'deactivated')]), '/b/$a');
      expect(startPathForMemberships(<MembershipRef>[m(a, status: 'deactivated')]), Paths.shopAccessEnded);
      expect(startPathForMemberships(<MembershipRef>[m(a), m(b)]), Paths.shopAccessMultiple);
      for (final List<MembershipRef> ms in <List<MembershipRef>>[
        none,
        <MembershipRef>[m(a)],
        <MembershipRef>[m(a), m(b)],
      ]) {
        expect(startPathForMemberships(ms), isNot('/businesses'));
      }
    });

    test('guard without a membership: only creating the shop (and the personal account page)', () {
      expect(singleShopRedirect(Paths.home, none), Paths.newBusiness);
      expect(singleShopRedirect(Paths.newBusiness, none), isNull);
      expect(singleShopRedirect(Paths.account, none), isNull);
      expect(singleShopRedirect('/b/$a', none), Paths.newBusiness);
      expect(singleShopRedirect('/b/$a/products', none), Paths.newBusiness);
      expect(singleShopRedirect(Paths.shopAccessMultiple, none), Paths.newBusiness);
    });

    test('guard with one shop: its pages and the account page; never create another or open another shop', () {
      final List<MembershipRef> one = <MembershipRef>[m(a)];
      expect(singleShopRedirect(Paths.home, one), '/b/$a');
      expect(singleShopRedirect('/b/$a', one), isNull);
      expect(singleShopRedirect('/b/$a/products/x/edit', one), isNull);
      expect(singleShopRedirect('/b/${a.toUpperCase()}/settings', one), isNull);
      expect(singleShopRedirect(Paths.account, one), isNull);
      expect(singleShopRedirect(Paths.newBusiness, one), '/b/$a', reason: 'no second shop from this account');
      expect(singleShopRedirect('/b/$b', one), '/b/$a', reason: 'no navigation to another shop');
      expect(singleShopRedirect('/b/$b/products', one), '/b/$a');
      expect(singleShopRedirect(Paths.shopAccessMultiple, one), '/b/$a');
      expect(singleShopRedirect(Paths.shopAccessEnded, one), '/b/$a');
    });

    test('guard when blocked: every page leads to the blocking page', () {
      final List<MembershipRef> two = <MembershipRef>[m(a), m(b)];
      final List<MembershipRef> ended = <MembershipRef>[m(a, status: 'deactivated')];
      for (final String loc in <String>[Paths.home, '/b/$a', '/b/$b/products', Paths.newBusiness, Paths.account]) {
        expect(singleShopRedirect(loc, two), Paths.shopAccessMultiple, reason: loc);
        expect(singleShopRedirect(loc, ended), Paths.shopAccessEnded, reason: loc);
      }
      expect(singleShopRedirect(Paths.shopAccessMultiple, two), isNull);
      expect(singleShopRedirect(Paths.shopAccessEnded, ended), isNull);
      expect(singleShopRedirect(Paths.shopAccessEnded, two), Paths.shopAccessMultiple);
    });

    test('paths: business id of a location; blocking pages are never a "return to" target', () {
      expect(Paths.businessIdOf('/b/$a'), a);
      expect(Paths.businessIdOf('/b/$a/products/1'), a);
      expect(Paths.businessIdOf('/b/a%20b/x'), 'a b');
      expect(Paths.businessIdOf('/b/%E0%A4%A'), '%E0%A4%A');
      expect(Paths.businessIdOf('/account'), isNull);
      expect(Paths.businessIdOf('/b/'), isNull);
      expect(Paths.safeReturnPath(Paths.shopAccessMultiple), isNull);
      expect(Paths.safeReturnPath(Paths.shopAccessEnded), isNull);
      expect(Paths.safeReturnPath('/b/$a/products'), '/b/$a/products');
    });
  });

  group('profileChanges (PATCH /me body)', () {
    final user = me(<String, Object?>{
      'full_name': 'Rustam Karimov',
      'email': 'rustam@example.tj',
      'preferred_language': 'tg',
    });

    test('empty when nothing changed (email case-insensitive)', () {
      expect(
        profileChanges(user, fullName: 'Rustam Karimov', email: 'Rustam@Example.TJ', language: AppLanguage.tg),
        isEmpty,
      );
    });

    test('only changed fields; email cleared with null', () {
      expect(profileChanges(user, fullName: 'Rustam K.', email: '', language: AppLanguage.ru), <String, Object?>{
        'full_name': 'Rustam K.',
        'email': null,
        'preferred_language': 'ru',
      });
    });

    test('does not send email when it was and stays empty', () {
      expect(profileChanges(me(), fullName: 'Rustam Karimov', email: '', language: AppLanguage.tg), isEmpty);
    });
  });

  group('product rules and payloads', () {
    test('names, SKU and barcodes', () {
      expect(productNameProblem('  '), 'validation.required');
      expect(productNameProblem('A'), 'validation.productName.length');
      expect(productNameProblem('x' * 201), 'validation.productName.length');
      expect(productNameProblem('  Fresh   bread '), isNull);
      expect(skuProblem('COLA-05_a./b'), isNull);
      expect(skuProblem('COLA 05'), 'validation.sku.format');
      expect(skuProblem('x' * 65), 'validation.sku.format');
      expect(barcodeRowProblem(' 4870001234567 '), isNull);
      expect(barcodeRowProblem('A/B?1%'), isNull);
      expect(barcodeRowProblem('12 34'), 'validation.barcode.format');
      expect(barcodeRowProblem('штрих'), 'validation.barcode.format');
      expect(barcodeRowProblem(''), isNull);
      expect(cleanBarcode('  4870001234567\t'), '4870001234567');
      expect(cleanBarcode('12 34'), isNull);
      expect(cleanBarcode('x' * 65), isNull);
      expect(barcodeInputProblem(''), 'validation.required');
    });

    test('category names (with the casefold length rule)', () {
      expect(categoryNameProblem(' '), 'validation.required');
      expect(categoryNameProblem('A'), 'validation.categoryName.length');
      expect(categoryNameProblem('Drinks'), isNull);
      expect(categoryNameProblem('${'a' * 99}ß'), 'validation.categoryName.folded');
    });

    test('folded length matches JavaScript toUpperCase().toLowerCase() (Web) for these characters', () {
      // Reference lengths from Node; "ẞ" is 2 here (Python casefold, the backend) but 1 in JavaScript.
      const Map<String, int> js = <String, int>{
        'ß': 2,
        'İ': 2,
        'ﬃ': 3,
        'և': 2,
        'ᾀ': 2,
        'Drinks': 6,
        'Нӯшокиҳо': 8,
        'ΐ': 3,
      };
      js.forEach((String s, int n) => expect(foldedLength(s), n, reason: s));
      expect(foldedLength('ẞ'), 2);
    });

    test('maps backend field paths onto the form', () {
      expect(productFieldPath('barcodes.3'), 'barcodes.3');
      expect(productFieldPath('barcodes'), 'barcodes');
      expect(productFieldPath('barcode'), 'barcodes');
      expect(productFieldPath('sku'), 'sku');
      expect(productFieldPath('request'), isNull);
      expect(productFieldPath('version'), isNull);
    });

    ProductFormValues v({
      String name = 'Bread',
      String description = '',
      String sku = '',
      String unit = 'pcs',
      String categoryId = '',
      String selling = '3',
      String purchase = '',
      List<String> barcodes = const <String>[],
    }) => ProductFormValues(
      name: name,
      description: description,
      sku: sku,
      unit: unit,
      categoryId: categoryId,
      sellingPrice: normalizeAmountInput(selling),
      purchasePrice: normalizeAmountInput(purchase),
      barcodes: barcodes,
    );

    test('create: only filled fields, prices as the exact strings typed', () {
      expect(createProductPayload(v(), canSeeCost: true), <String, Object?>{
        'name': 'Bread',
        'unit': 'pcs',
        'selling_price': '3',
      });
      expect(
        createProductPayload(
          v(
            name: 'Water',
            sku: 'W-1',
            categoryId: categoryId,
            selling: '7,50',
            purchase: '5.2000',
            barcodes: <String>['123'],
          ),
          canSeeCost: true,
        ),
        <String, Object?>{
          'name': 'Water',
          'unit': 'pcs',
          'selling_price': '7.50',
          'sku': 'W-1',
          'category_id': categoryId,
          'purchase_price': '5.2000',
          'barcodes': <String>['123'],
        },
      );
    });

    test('create: never sends a purchase price without product_cost:read', () {
      expect(createProductPayload(v(purchase: '5'), canSeeCost: false).containsKey('purchase_price'), isFalse);
    });

    ProductFormValues fromStored(dynamic p, {String? selling}) => v(
      name: p.name as String,
      description: (p.description as String?) ?? '',
      sku: (p.sku as String?) ?? '',
      unit: p.unit as String,
      categoryId: (p.category?.id as String?) ?? '',
      selling: selling ?? p.sellingPrice as String,
      purchase: (p.purchasePrice as String?) ?? '',
    );

    test('update: nothing changed → null; prices compared as decimals', () {
      final stored = product();
      expect(updateProductPayload(stored, fromStored(stored), canSeeCost: true), isNull);
      expect(updateProductPayload(stored, fromStored(stored, selling: '7'), canSeeCost: true), isNull);
    });

    test('update: changed fields only, cleared optional fields as null, always the version', () {
      final stored = product(<String, Object?>{'version': 4, 'description': 'Old'});
      expect(updateProductPayload(stored, v(name: stored.name, selling: '7.50'), canSeeCost: true), <String, Object?>{
        'description': null,
        'sku': null,
        'category_id': null,
        'selling_price': '7.50',
        'purchase_price': null,
        'version': 4,
      });
    });

    test('update: never touches the purchase price without product_cost:read', () {
      final stored = product(<String, Object?>{'purchase_price': null});
      final values = fromStored(stored);
      expect(
        updateProductPayload(
          stored,
          ProductFormValues(
            name: 'Renamed',
            description: values.description,
            sku: values.sku,
            unit: values.unit,
            categoryId: values.categoryId,
            sellingPrice: values.sellingPrice,
            purchasePrice: '1',
            barcodes: const <String>[],
          ),
          canSeeCost: false,
        ),
        <String, Object?>{'name': 'Renamed', 'version': 1},
      );
    });
  });

  group('safeReturnPath (open-redirect protection)', () {
    test('accepts in-app paths', () {
      expect(Paths.safeReturnPath('/account'), '/account');
      expect(Paths.safeReturnPath('/b/123/products?x=1'), '/b/123/products?x=1');
    });
    for (final String? bad in <String?>[
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      'javascript:alert(1)',
      null,
      '',
      '/login',
    ]) {
      test('rejects $bad', () => expect(Paths.safeReturnPath(bad), isNull));
    }
    test('isUuid', () {
      expect(Paths.isUuid(businessId), isTrue);
      expect(Paths.isUuid('not-a-uuid'), isFalse);
      expect(Paths.isUuid(null), isFalse);
    });
  });

  group('dates', () {
    setUpAll(initTimeZones);
    test('formats in the business time zone and format', () {
      // 2026-11-26T22:30Z is already 27 Nov in Dushanbe (UTC+5).
      expect(formatBusinessDate('2026-11-26T22:30:00Z', 'DD.MM.YYYY', 'Asia/Dushanbe'), '27.11.2026');
      expect(formatBusinessDate('2026-11-26T22:30:00Z', 'YYYY-MM-DD', 'UTC'), '2026-11-26');
      expect(formatBusinessDate('2026-11-26T22:30:00Z', 'MM/DD/YYYY', 'Asia/Dushanbe'), '11/27/2026');
      expect(isKnownTimeZone('Asia/Dushanbe'), isTrue);
      expect(isKnownTimeZone('Mars/Base'), isFalse);
    });
  });
}
