import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import 'auth_scaffold.dart';

/// POST /auth/login. Errors: 401 INVALID_CREDENTIALS, 429 ACCOUNT_TEMPORARILY_LOCKED, 422 field errors.
///
/// The Web "Sellers: ask your owner…" hint is intentionally not shown: seller accounts are not part of this
/// mobile scope until the Team Lead resolves the PR-01 staff question (one shop = one shop account).
class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _password = TextEditingController();
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _busy = false;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = collectProblems(<String, String?>{
      'phone': signInPhoneProblem(_phone.text),
      'password': existingPasswordProblem(_password.text),
    });
    setState(() {
      _errors = problems;
      _formError = null;
    });
    if (problems.isNotEmpty) return;
    // Taken before the request: once the server has signed the user in, the session must start even if this page
    // is no longer shown (a widget's `ref` throws after unmount).
    final SessionController session = ref.read(sessionProvider.notifier);
    setState(() => _busy = true);
    try {
      final result = await ref.read(authRepositoryProvider).login(phone: _phone.text.trim(), password: _password.text);
      await session.start(result);
      TextInput.finishAutofillContext();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      final FieldErrors fields = apiFieldErrors(api, fields: const <String>{'phone', 'password'});
      if (mounted) {
        setState(() {
          _errors = fields;
          _formError = fields.isEmpty ? api : null;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final String? from = GoRouterState.of(context).uri.queryParameters['from'];
    return AuthScaffold(
      title: tr('page.login.title'),
      description: tr('auth.login.description'),
      footer: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        children: <Widget>[
          Text('${tr('auth.login.noAccount')} '),
          FinButton(
            label: tr('auth.login.createAccount'),
            variant: FinButtonVariant.link,
            size: FinButtonSize.inline,
            onPressed: () =>
                context.go(from == null ? Paths.register : '${Paths.register}?from=${Uri.encodeQueryComponent(from)}'),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 20)],
          FinFormField(
            label: tr('field.phone'),
            error: _errors['phone'],
            child: FinTextField(
              controller: _phone,
              hintText: '+992 90 123 45 67',
              invalid: _errors['phone'] != null,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.username, AutofillHints.telephoneNumber],
              semanticLabel: tr('field.phone'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.password'),
            error: _errors['password'],
            child: FinTextField(
              controller: _password,
              obscure: true,
              invalid: _errors['password'] != null,
              textInputAction: TextInputAction.done,
              autofillHints: const <String>[AutofillHints.password],
              onSubmitted: (_) => _submit(),
              semanticLabel: tr('field.password'),
            ),
          ),
          const SizedBox(height: 24),
          FinButton(
            label: tr('auth.login.submit'),
            size: FinButtonSize.lg,
            fullWidth: true,
            loading: _busy,
            onPressed: _submit,
          ),
        ],
      ),
    );
  }
}
