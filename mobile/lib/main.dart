import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/app.dart';
import 'core/app/providers.dart';
import 'core/config/app_config.dart';
import 'core/format/dates.dart';
import 'core/preferences/preferences.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Checked once, before the app starts: an invalid FINLEDIQ_API_BASE_URL used to surface only inside the router's
  // redirect, which showed the "page not found" screen instead of saying what is wrong.
  final AppConfig config;
  try {
    config = AppConfig.fromEnvironment();
  } on ArgumentError catch (error) {
    runApp(ConfigErrorApp(message: '${error.message}'));
    return;
  }
  initTimeZones();
  final PreferencesStore preferences = await SharedPreferencesStore.create();
  runApp(
    ProviderScope(
      retry: finRetry,
      overrides: [preferencesProvider.overrideWithValue(preferences), configProvider.overrideWithValue(config)],
      child: const FinApp(),
    ),
  );
}

/// Shown instead of the app when the build was given an unusable API address (a build-configuration error for
/// developers, so it is not translated).
class ConfigErrorApp extends StatelessWidget {
  const ConfigErrorApp({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'FINLEDIQ',
    debugShowCheckedModeBanner: false,
    home: Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const Text(
                  'FINLEDIQ cannot start: invalid API address',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 12),
                Text(message, textAlign: TextAlign.center),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
