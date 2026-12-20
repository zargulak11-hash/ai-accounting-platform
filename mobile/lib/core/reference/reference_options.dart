import '../../features/auth/domain/user.dart';
import '../widgets/fin_fields.dart';
import 'reference_data.g.dart';

/// Defaults of a new business (Web `DEFAULTS`).
abstract final class BusinessDefaults {
  static const String country = 'TJ';
  static const String currency = 'TJS';
  static const String timezone = 'Asia/Dushanbe';
  static const String language = 'tg';
  static const String dateFormat = 'DD.MM.YYYY';
}

/// Always keep the stored value selectable, even if the bundled list does not have it.
List<String> _withCurrent(List<String> values, String? current, [List<String> extra = const <String>[]]) {
  final Set<String> set = <String>{...values, ...extra};
  if (current != null && current.isNotEmpty) set.add(current);
  return set.toList();
}

/// "Country name (CODE)", sorted by label. Dart has no locale collator: the sort is by lower-cased code points,
/// which matches the Web's Intl.Collator order for Latin and Russian but can differ for the Tajik letters
/// Ғ Ӣ Қ Ӯ Ҳ Ҷ (documented limitation).
List<FinOption<String>> countryOptions(AppLanguage language, [String? current]) {
  final Map<String, String> names = kCountryNames[language.name] ?? const <String, String>{};
  final List<FinOption<String>> options = _withCurrent(
    kCountryCodes,
    current,
  ).map((String code) => FinOption<String>(code, '${names[code] ?? code} ($code)')).toList();
  options.sort((FinOption<String> a, FinOption<String> b) => a.label.toLowerCase().compareTo(b.label.toLowerCase()));
  return options;
}

/// "CODE — Name", sorted by code.
List<FinOption<String>> currencyOptions(AppLanguage language, [String? current]) {
  final Map<String, String> names = kCurrencyNames[language.name] ?? const <String, String>{};
  final List<String> codes = _withCurrent(kCurrencyCodes, current, <String>[BusinessDefaults.currency])..sort();
  return codes.map((String code) {
    final String? name = names[code];
    return FinOption<String>(code, name != null && name != code ? '$code — $name' : code);
  }).toList();
}

/// IANA zones with "_" shown as spaces, sorted.
List<FinOption<String>> timezoneOptions([String? current]) {
  final List<String> zones = _withCurrent(kTimeZones, current, <String>['UTC', BusinessDefaults.timezone])..sort();
  return zones.map((String zone) => FinOption<String>(zone, zone.replaceAll('_', ' '))).toList();
}
