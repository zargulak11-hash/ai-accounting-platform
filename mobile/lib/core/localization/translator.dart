import '../../features/auth/domain/user.dart';
import '../api/api_error.dart';
import 'messages.g.dart';
import 'mobile_messages.dart';

/// Message catalogs. English is the source of every key and the fallback for missing translations
/// (Web: `catalog[key] ?? en[key]`).
const Map<AppLanguage, Map<String, String>> kCatalogs = <AppLanguage, Map<String, String>>{
  AppLanguage.en: kMessagesEn,
  AppLanguage.ru: kMessagesRu,
  AppLanguage.tg: kMessagesTg,
};

const AppLanguage defaultLanguage = AppLanguage.tg;

/// Translates message keys for one language. Placeholders use `{name}`.
class Translator {
  const Translator(this.language);

  final AppLanguage language;

  static bool isMessageKey(String key) =>
      kMessagesEn.containsKey(key) || kMobileMessages[AppLanguage.en]!.containsKey(key);

  /// The text for [key] with [params] filled in. An unknown key is returned as-is (never crashes).
  String call(String key, [Map<String, Object?> params = const <String, Object?>{}]) {
    final String template =
        kCatalogs[language]![key] ??
        kMobileMessages[language]![key] ??
        kMessagesEn[key] ??
        kMobileMessages[AppLanguage.en]![key] ??
        key;
    if (params.isEmpty) return template;
    return template.replaceAllMapped(RegExp(r'\{(\w+)\}'), (Match match) {
      final Object? value = params[match.group(1)];
      return value == null ? match.group(0)! : value.toString();
    });
  }

  /// A field message: a message key (client validation) is translated; backend text is shown as-is.
  String field(String message) => isMessageKey(message) ? call(message) : message;

  /// User-facing text for an API error. Order: translated text for the code → the backend's own message →
  /// generic text. Port of lib/i18n/error-message.ts.
  String error(ApiError error) {
    if (error.code == 'ACCOUNT_TEMPORARILY_LOCKED') {
      final int? seconds = error.retryAfterSeconds;
      if (seconds == null) return error.message;
      final int minutes = (seconds / 60).ceil();
      return call('errors.ACCOUNT_TEMPORARILY_LOCKED', <String, Object>{'minutes': minutes < 1 ? 1 : minutes});
    }
    if (error.code == 'RATE_LIMITED') {
      // Module 01.1: wait Retry-After seconds. Under a minute in seconds, otherwise in whole minutes (rounded up).
      final int? seconds = error.retryAfterSeconds;
      if (seconds == null) return call('mobile.errors.rateLimited');
      if (seconds < 60) {
        return call('mobile.errors.rateLimited.seconds', <String, Object>{'seconds': seconds < 1 ? 1 : seconds});
      }
      return call('mobile.errors.rateLimited.minutes', <String, Object>{'minutes': (seconds / 60).ceil()});
    }
    if (error.code == ClientErrorCodes.mobileSignInUnavailable) return call('mobile.errors.signInUnavailable');
    final String key = 'errors.${error.code}';
    if (isMessageKey(key)) return call(key);
    return error.message.isNotEmpty ? error.message : call('errors.CLIENT_UNEXPECTED_RESPONSE');
  }

  /// Keys of English that [language] does not translate.
  static List<String> missingKeys(AppLanguage language) =>
      kMessagesEn.keys.where((String key) => !kCatalogs[language]!.containsKey(key)).toList(growable: false);
}
