import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import '../../features/auth/domain/user.dart';
import '../reference/reference_data.g.dart';

/// Date helpers in the BUSINESS time zone (port of frontend/src/lib/format/date.ts). The IANA database comes from
/// the `timezone` package; call [initTimeZones] once at start-up.
bool _initialized = false;

void initTimeZones() {
  if (_initialized) return;
  tzdata.initializeTimeZones();
  _initialized = true;
}

/// The instant in [timeZone]; falls back to UTC for a zone the database does not know.
tz.TZDateTime inZone(DateTime instant, String timeZone) {
  initTimeZones();
  tz.Location location;
  try {
    location = tz.getLocation(timeZone);
  } on Object {
    location = tz.UTC;
  }
  return tz.TZDateTime.from(instant.toUtc(), location);
}

/// True when the time-zone database knows [timeZone] (Web: Intl throws for unknown zones).
bool isKnownTimeZone(String timeZone) {
  initTimeZones();
  try {
    tz.getLocation(timeZone);
    return true;
  } on Object {
    return false;
  }
}

/// Greeting message key by the business's local hour (morning 5–12, afternoon 12–18, evening otherwise).
String greetingKey(String timeZone, [DateTime? now]) {
  final int hour = inZone(now ?? DateTime.now(), timeZone).hour;
  if (hour >= 5 && hour < 12) return 'greeting.morning';
  if (hour >= 12 && hour < 18) return 'greeting.afternoon';
  return 'greeting.evening';
}

/// "Панҷшанбе, 26 Ноябр" / "четверг, 26 ноября" / "Thursday, November 26" — in the business time zone.
/// Weekday / month names come from the same CLDR data the browser uses (tool/generate_reference_data.mjs).
String formatLongDate(AppLanguage language, String timeZone, [DateTime? now]) {
  final tz.TZDateTime local = inZone(now ?? DateTime.now(), timeZone);
  final ({List<String> weekdays, List<String> months, String pattern}) names = kDateNames[language.name]!;
  return names.pattern
      .replaceAll('{weekday}', names.weekdays[local.weekday - 1])
      .replaceAll('{day}', '${local.day}')
      .replaceAll('{month}', names.months[local.month - 1]);
}

String _two(int value) => value.toString().padLeft(2, '0');

/// An ISO timestamp in one of the backend's business date formats (BusinessSettings.date_format).
String formatBusinessDate(String iso, String format, String timeZone) {
  final DateTime? parsed = DateTime.tryParse(iso);
  if (parsed == null) return iso;
  final tz.TZDateTime local = inZone(parsed, timeZone);
  return format
      .replaceFirst('DD', _two(local.day))
      .replaceFirst('MM', _two(local.month))
      .replaceFirst('YYYY', local.year.toString().padLeft(4, '0'));
}

/// Country name in the interface language, falling back to the ISO code.
String countryName(String code, AppLanguage language) => kCountryNames[language.name]?[code] ?? code;
