import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../core/auth/session_controller.dart';
import '../core/localization/language_controller.dart';
import '../core/localization/platform_localizations.dart';
import '../core/theme/fin_theme_data.dart';
import '../core/theme/fin_theme_id.dart';
import '../core/theme/fin_tokens.dart';
import '../core/theme/theme_controller.dart';
import '../core/widgets/fin_feedback.dart';
import '../features/auth/domain/user.dart';
import 'router.dart';

class FinApp extends ConsumerStatefulWidget {
  const FinApp({super.key});

  @override
  ConsumerState<FinApp> createState() => _FinAppState();
}

class _FinAppState extends ConsumerState<FinApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Back in the foreground: refresh who the user is (memberships or a forced password change may have changed).
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && ref.read(sessionProvider).status == SessionStatus.signedIn) {
      ref.invalidate(meProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Session ended for a reason other than sign-out → tell the user once.
    ref.listen<int>(sessionProvider.select((SessionState s) => s.endedNotice), (int? previous, int next) {
      if (previous != null && next > previous) {
        showFinToast(ref.read(translatorProvider)('session.ended'), tone: ToastTone.info);
      }
    });
    // Each signed-in user gets their own saved appearance (never another account's).
    ref.listen<AsyncValue<Me>>(meProvider, (_, AsyncValue<Me> next) {
      final Me? me = next.value;
      if (me != null) ref.read(themeProvider.notifier).bindUser(me.id);
    });
    ref.listen<SessionStatus>(sessionProvider.select((SessionState s) => s.status), (_, SessionStatus status) {
      if (status == SessionStatus.signedOut) ref.read(themeProvider.notifier).bindUser(null);
    });

    final GoRouter router = ref.watch(routerProvider);
    final FinThemeId storedTheme = ref.watch(themeProvider);
    // Theme switch hidden: always the Violet (dark violet / white) appearance.
    final FinThemeId themeId = FinThemeId.switcherEnabled ? storedTheme : FinThemeId.defaultTheme;
    final AppLanguage language = ref.watch(languageProvider);
    return MaterialApp.router(
      title: 'FINLEDIQ',
      debugShowCheckedModeBanner: false,
      routerConfig: router,
      scaffoldMessengerKey: finMessengerKey,
      theme: buildFinTheme(themeId),
      themeAnimationDuration: FinMotion.themeSwitch,
      themeAnimationCurve: FinMotion.easeOutSoft,
      locale: Locale(language.name),
      supportedLocales: const <Locale>[Locale('tg'), Locale('ru'), Locale('en')],
      localizationsDelegates: platformLocalizationsDelegates,
    );
  }
}
