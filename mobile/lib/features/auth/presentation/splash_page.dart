import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_background.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_page.dart';
import '../domain/user.dart';
import 'brand_splash.dart';
import 'sign_out_button.dart';

/// Shown while the saved session is restored and `/me` loads, as the animated [BrandSplash]. If `/me` fails (network,
/// server), the user can retry or sign out; the router moves on as soon as `/me` is known.
class SplashPage extends ConsumerWidget {
  const SplashPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final SessionStatus status = ref.watch(sessionProvider.select((SessionState s) => s.status));
    final AsyncValue<Me>? me = status == SessionStatus.signedIn ? ref.watch(meProvider) : null;
    final bool failed = me != null && me.hasError && !me.isLoading && me.value == null;
    // Loading: the animated brand splash, continuing the native Android launch screen. A failure switches (with a
    // cross-fade) to the usual themed page with retry and sign-out.
    return AnimatedSwitcher(
      duration: FinMotion.themeSwitch,
      switchInCurve: FinMotion.easeOutSoft,
      child: failed
          ? FinBackground(
              key: const ValueKey<String>('splash-failed'),
              child: Scaffold(
                backgroundColor: Colors.transparent,
                body: SafeArea(
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 440),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            const Center(child: RiseIn(offset: 10, child: FinLogo())),
                            const SizedBox(height: 28),
                            LoadFailedState(error: me.error!, onRetry: () => ref.invalidate(meProvider)),
                            const SizedBox(height: 12),
                            const SignOutButton(variant: FinButtonVariant.ghost),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : BrandSplash(key: const ValueKey<String>('splash-loading'), semanticsLabel: tr('common.loading')),
    );
  }
}
