import '../preferences/preferences.dart';
import 'fin_theme_id.dart';

/// Theme preferences, kept on this device only and never sent to the API (same keys and logic as the Web,
/// lib/theme/theme.ts):
///  - per signed-in user, under a key derived from a one-way hash of the user id, so one person's choice never
///    changes another person's appearance on a shared device;
///  - the last appearance shown on this device, used before sign-in and to paint the first frame.
/// The default (Emerald) is never stored explicitly.
const String deviceThemeKey = 'finlediq.theme';
const String _userThemeKeyPrefix = 'finlediq.theme.u.';

int _imul(int a, int b) => ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)).toSigned(32);
int _u32(int value) => value & 0xFFFFFFFF;

/// cyrb53 — identical to the Web implementation (Math.imul / >>> semantics), so a user's key is the same string
/// the Web app would produce.
String cyrb53(String value) {
  int h1 = 0xdeadbeef.toSigned(32);
  int h2 = 0x41c6ce57.toSigned(32);
  for (int i = 0; i < value.length; i++) {
    final int ch = value.codeUnitAt(i);
    h1 = _imul(h1 ^ ch, 2654435761);
    h2 = _imul(h2 ^ ch, 1597334677);
  }
  h1 = (_imul(h1 ^ (_u32(h1) >> 16), 2246822507) ^ _imul(h2 ^ (_u32(h2) >> 13), 3266489909)).toSigned(32);
  h2 = (_imul(h2 ^ (_u32(h2) >> 16), 2246822507) ^ _imul(h1 ^ (_u32(h1) >> 13), 3266489909)).toSigned(32);
  return (4294967296 * (0x1FFFFF & h2) + _u32(h1)).toRadixString(36);
}

String userThemeKey(String userId) => '$_userThemeKeyPrefix${cyrb53(userId)}';

FinThemeId? readStoredTheme(PreferencesStore store, [String key = deviceThemeKey]) =>
    FinThemeId.tryParse(store.getString(key));

Future<void> storeTheme(PreferencesStore store, FinThemeId theme, [String key = deviceThemeKey]) =>
    store.setString(key, theme.id);

Future<void> clearStoredTheme(PreferencesStore store, [String key = deviceThemeKey]) => store.remove(key);
