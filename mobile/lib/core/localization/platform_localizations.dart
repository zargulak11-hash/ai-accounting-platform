import 'package:cupertino_ui/cupertino_ui.dart' show CupertinoLocalizations, GlobalCupertinoLocalizations;
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:material_ui/material_ui.dart';

/// Flutter ships no Material / Cupertino / Widgets localizations for Tajik (`tg`). For the platform's own strings
/// (text-selection menu, date pickers, "Back" tooltips…) Tajik falls back to Russian — the other Cyrillic
/// language FINLEDIQ supports. All FINLEDIQ texts come from the app's own catalogs (Translator), not from here.
class _TajikFallbackDelegate<T> extends LocalizationsDelegate<T> {
  const _TajikFallbackDelegate(this._inner);

  final LocalizationsDelegate<T> _inner;

  static const Locale _russian = Locale('ru');

  @override
  bool isSupported(Locale locale) => locale.languageCode == 'tg' || _inner.isSupported(locale);

  @override
  Future<T> load(Locale locale) => _inner.load(locale.languageCode == 'tg' ? _russian : locale);

  @override
  bool shouldReload(covariant LocalizationsDelegate<T> old) => false;

  @override
  Type get type => T;
}

const List<LocalizationsDelegate<dynamic>> platformLocalizationsDelegates = <LocalizationsDelegate<dynamic>>[
  _TajikFallbackDelegate<MaterialLocalizations>(GlobalMaterialLocalizations.delegate),
  _TajikFallbackDelegate<CupertinoLocalizations>(GlobalCupertinoLocalizations.delegate),
  _TajikFallbackDelegate<WidgetsLocalizations>(GlobalWidgetsLocalizations.delegate),
];
