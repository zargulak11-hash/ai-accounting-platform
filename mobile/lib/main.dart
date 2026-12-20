import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/app.dart';
import 'core/app/providers.dart';
import 'core/format/dates.dart';
import 'core/preferences/preferences.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  initTimeZones();
  final PreferencesStore preferences = await SharedPreferencesStore.create();
  runApp(
    ProviderScope(
      retry: finRetry,
      overrides: [preferencesProvider.overrideWithValue(preferences)],
      child: const FinApp(),
    ),
  );
}
