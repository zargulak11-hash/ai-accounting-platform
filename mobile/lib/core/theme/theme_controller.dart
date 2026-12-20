import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/providers.dart';
import 'fin_theme_id.dart';
import 'theme_storage.dart';

/// The active appearance (port of the Web ThemeProvider). Storage is written only for real choices
/// ([setTheme] / [bindUser]), never for the default.
class ThemeController extends Notifier<FinThemeId> {
  String? _userKey;

  @override
  FinThemeId build() => readStoredTheme(ref.read(preferencesProvider)) ?? FinThemeId.defaultTheme;

  void setTheme(FinThemeId theme) {
    final store = ref.read(preferencesProvider);
    final String? userKey = _userKey;
    if (userKey != null) storeTheme(store, theme, userKey);
    storeTheme(store, theme);
    state = theme;
  }

  /// Called while a signed-in user's screens are shown ([userId]) and when leaving them (null).
  void bindUser(String? userId) {
    if (userId == null) {
      // Leaving the signed-in area: keep what is on screen; the next user loads their own choice.
      _userKey = null;
      return;
    }
    final String key = userThemeKey(userId);
    if (_userKey == key) return;
    _userKey = key;
    final store = ref.read(preferencesProvider);
    final FinThemeId? saved = readStoredTheme(store, key);
    // The device key mirrors this user so the next start paints their appearance first.
    if (saved != null) {
      storeTheme(store, saved);
    } else {
      clearStoredTheme(store);
    }
    state = saved ?? FinThemeId.defaultTheme;
  }
}

final NotifierProvider<ThemeController, FinThemeId> themeProvider = NotifierProvider<ThemeController, FinThemeId>(
  ThemeController.new,
);
