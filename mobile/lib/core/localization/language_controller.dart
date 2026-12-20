import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/user.dart';
import '../app/providers.dart';
import 'translator.dart';

/// The interface language. Stored on the device (not sensitive) so the sign-in screen opens in the user's
/// language; after sign-in the account's `preferred_language` wins (approved Web behaviour).
const String languageStorageKey = 'finlediq.language';

class LanguageController extends Notifier<AppLanguage> {
  @override
  AppLanguage build() =>
      AppLanguage.tryParse(ref.read(preferencesProvider).getString(languageStorageKey)) ?? defaultLanguage;

  void setLanguage(AppLanguage language) {
    state = language;
    ref.read(preferencesProvider).setString(languageStorageKey, language.name);
  }
}

final NotifierProvider<LanguageController, AppLanguage> languageProvider =
    NotifierProvider<LanguageController, AppLanguage>(LanguageController.new);

/// The translator for the current language.
final Provider<Translator> translatorProvider = Provider<Translator>(
  (Ref ref) => Translator(ref.watch(languageProvider)),
);
