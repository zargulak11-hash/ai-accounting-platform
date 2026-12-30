import 'package:finlediq_mobile/core/api/api_error.dart';
import 'package:finlediq_mobile/core/localization/messages.g.dart';
import 'package:finlediq_mobile/core/localization/mobile_messages.dart';
import 'package:finlediq_mobile/core/localization/translator.dart';
import 'package:finlediq_mobile/core/preferences/preferences.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_data.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_id.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_sets.dart';
import 'package:finlediq_mobile/core/theme/fin_tokens.dart';
import 'package:finlediq_mobile/core/theme/theme_storage.dart';
import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('themes', () {
    test('five themes with the Web ids; Violet is the default, Emerald an alternative', () {
      expect(FinThemeId.values.map((FinThemeId t) => t.id), <String>[
        'violet',
        'emerald',
        'champagne',
        'emerald-champagne',
        'notebook',
      ]);
      expect(FinThemeId.defaultTheme, FinThemeId.violet);
      expect(FinThemeId.tryParse('notebook'), FinThemeId.notebook);
      expect(FinThemeId.tryParse('purple'), isNull);
    });

    for (final FinThemeId id in FinThemeId.values) {
      test('${id.id}: every token is defined and ThemeData builds', () {
        final FinTokens tokens = finTokensFor(id);
        for (final FinColor color in FinColor.values) {
          expect(tokens.colors.containsKey(color), isTrue, reason: '${id.id} misses $color');
        }
        final ThemeData theme = buildFinTheme(id);
        expect(theme.extension<FinTokens>(), isNotNull);
        expect(theme.textTheme.bodyMedium?.fontFamily, 'Inter');
        expect(themePreviews.containsKey(id), isTrue);
      });
    }

    test('Violet (dark violet) and Emerald are dark, the other three are light (as on the Web)', () {
      expect(finTokensFor(FinThemeId.violet).brightness, Brightness.dark);
      expect(finTokensFor(FinThemeId.emerald).brightness, Brightness.dark);
      for (final FinThemeId id in <FinThemeId>[
        FinThemeId.champagne,
        FinThemeId.emeraldChampagne,
        FinThemeId.notebook,
      ]) {
        expect(finTokensFor(id).brightness, Brightness.light, reason: id.id);
      }
    });

    test('Violet is the dark violet / white set (Web :root[data-theme="violet"])', () {
      final FinTokens v = finTokensFor(FinThemeId.violet);
      expect(v.c(FinColor.brand400), const Color(0xFF6D4AFF)); // primary violet
      expect(v.c(FinColor.fg), const Color(0xFFF5F3FF)); // white text
      expect(v.c(FinColor.sidebar), const Color(0xFF0A0822)); // deep navy-violet sidebar
      expect(v.c(FinColor.surface), const Color(0xFF181545)); // dark violet cards
      expect(v.c(FinColor.gold600), const Color(0xFF3B82F6)); // blue accent
      expect(themeChromeColor(FinThemeId.violet), const Color(0xFF0A0822));
    });

    test('the theme switch is hidden: the app always shows Violet', () {
      expect(FinThemeId.switcherEnabled, isFalse);
      expect(FinThemeId.defaultTheme, FinThemeId.violet);
    });

    test('only Mathematics Notebook has the squared-paper grid', () {
      expect(finTokensFor(FinThemeId.notebook).pageGrid, isNotNull);
      expect(finTokensFor(FinThemeId.emerald).pageGrid, isNull);
      expect(finTokensFor(FinThemeId.violet).pageGrid, isNull);
    });

    test('cyrb53 gives exactly the Web (JavaScript) hash, so per-user keys match', () {
      // Reference values computed with the JS implementation from frontend/src/lib/theme/theme.ts.
      expect(cyrb53(''), 'wvjl67o803');
      expect(cyrb53('a'), '262p94epp1d');
      expect(cyrb53('7b1f0c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f'), 'krsx1ee37v');
      expect(cyrb53('Тоҷикӣ'), '1w35f9tnn2j');
    });

    test('theme choice storage: device key and per-user key; unknown values ignored', () async {
      final MemoryPreferencesStore store = MemoryPreferencesStore();
      expect(readStoredTheme(store), isNull);
      await storeTheme(store, FinThemeId.notebook);
      expect(readStoredTheme(store), FinThemeId.notebook);
      final String key = userThemeKey('user-1');
      expect(key, startsWith('finlediq.theme.u.'));
      expect(key, isNot(contains('user-1')));
      await storeTheme(store, FinThemeId.champagne, key);
      expect(readStoredTheme(store, key), FinThemeId.champagne);
      await store.setString(deviceThemeKey, 'purple');
      expect(readStoredTheme(store), isNull);
    });
  });

  group('localization', () {
    test('tg, ru and en have exactly the same keys as the Web catalogs (489)', () {
      expect(kMessagesEn.length, 489);
      expect(kMessagesRu.keys.toSet(), kMessagesEn.keys.toSet());
      expect(kMessagesTg.keys.toSet(), kMessagesEn.keys.toSet());
    });

    test('placeholders match in every language', () {
      final RegExp placeholder = RegExp(r'\{(\w+)\}');
      Set<String> names(String s) => placeholder.allMatches(s).map((Match m) => m.group(1)!).toSet();
      for (final String key in kMessagesEn.keys) {
        expect(names(kMessagesRu[key]!), names(kMessagesEn[key]!), reason: 'ru $key');
        expect(names(kMessagesTg[key]!), names(kMessagesEn[key]!), reason: 'tg $key');
      }
    });

    test('mobile-only keys exist in all three languages and are flagged for review', () {
      final Set<String> en = kMobileMessages[AppLanguage.en]!.keys.toSet();
      expect(kMobileMessages[AppLanguage.ru]!.keys.toSet(), en);
      expect(kMobileMessages[AppLanguage.tg]!.keys.toSet(), en);
      expect(kUnreviewedMobileKeys, en);
      for (final String key in en) {
        expect(kMessagesEn.containsKey(key), isFalse, reason: 'must not shadow a Web key: $key');
      }
    });

    test('Tajik is the default; interpolation and unknown keys', () {
      expect(defaultLanguage, AppLanguage.tg);
      const Translator en = Translator(AppLanguage.en);
      expect(en('greeting.morning', <String, Object?>{'name': 'Rustam'}), 'Good morning, Rustam');
      expect(en('no.such.key'), 'no.such.key');
      expect(const Translator(AppLanguage.tg)('mobile.nav.more'), isNotEmpty);
    });

    test('API errors: translated code, then backend message; lock minutes from Retry-After', () {
      const Translator en = Translator(AppLanguage.en);
      expect(
        en.error(const ApiError(status: 401, code: 'INVALID_CREDENTIALS', message: 'x')),
        'The phone number or password is incorrect.',
      );
      expect(en.error(const ApiError(status: 400, code: 'SOMETHING_NEW', message: 'Backend text')), 'Backend text');
      expect(
        en.error(const ApiError(status: 429, code: 'ACCOUNT_TEMPORARILY_LOCKED', message: 'x', retryAfterSeconds: 61)),
        'Too many failed sign-in attempts. Try again in 2 minute(s).',
      );
    });
  });
}
