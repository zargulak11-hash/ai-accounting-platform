import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/app/data_providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import 'auth_scaffold.dart';
import 'change_password_form.dart';
import 'sign_out_button.dart';

/// Forced password change (BR-05), reached when /me says `must_change_password: true`. Until it is done the
/// backend answers 403 PASSWORD_CHANGE_REQUIRED elsewhere. On success /me is reloaded and the guard opens the
/// start page.
class SetPasswordPage extends ConsumerWidget {
  const SetPasswordPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final String? phone = ref.watch(meProvider).value?.phone;
    final ProviderContainer container = appContainer(context);
    return AuthScaffold(
      title: tr('page.setPassword.title'),
      description: tr('auth.setPassword.description'),
      footer: const Align(
        alignment: Alignment.centerLeft,
        child: SignOutButton(variant: FinButtonVariant.ghost),
      ),
      child: ChangePasswordForm(
        phone: phone,
        mode: ChangePasswordMode.forced,
        // Runs after the request: uses the app container, because this page (and its `ref`) may be gone by then.
        onChanged: () async {
          showFinToast(tr('auth.setPassword.saved'));
          container.invalidate(meProvider);
          try {
            await container.read(meProvider.future);
          } on Object {
            // A failed reload shows on the splash page (retry / sign out); nothing to do here.
          }
        },
      ),
    );
  }
}
