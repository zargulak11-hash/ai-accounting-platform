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

/// POST /auth/register → 201, signed in immediately (no business yet → "Create a business").
/// Errors: 409 PHONE_ALREADY_REGISTERED (phone), 422 WEAK_PASSWORD (password), 422 field errors.
/// "Repeat password" is checked here only and never sent. The interface language becomes the account's language.
class RegisterPage extends ConsumerStatefulWidget {
  const RegisterPage({super.key});

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _password = TextEditingController();
  final TextEditingController _repeat = TextEditingController();
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _password.dispose();
    _repeat.dispose();
    super.dispose();
  }

  FieldErrors _validate() {
    final FieldErrors problems = collectProblems(<String, String?>{
      'full_name': fullNameProblem(_name.text),
      'phone': loginPhoneProblem(_phone.text),
      'password': passwordProblem(_password.text),
    });
    // Cross-field rules run once each field is valid on its own (same as the Web schema).
    if (problems.isEmpty) {
      final String? cross = passwordProblem(_password.text, normalizeLoginPhone(_phone.text.trim()));
      if (cross != null) problems['password'] = cross;
    }
    if (_repeat.text != _password.text) problems['password_repeat'] = 'validation.password.mismatch';
    return problems;
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = _validate();
    setState(() {
      _errors = problems;
      _formError = null;
    });
    if (problems.isNotEmpty) return;
    // Taken before the request: once the account exists the session must start even if this page is no longer
    // shown (a widget's `ref` throws after unmount).
    final SessionController session = ref.read(sessionProvider.notifier);
    setState(() => _busy = true);
    try {
      final result = await ref
          .read(authRepositoryProvider)
          .register(
            phone: normalizeLoginPhone(_phone.text.trim())!,
            password: _password.text,
            fullName: collapseWhitespace(_name.text),
            preferredLanguage: ref.read(languageProvider),
          );
      await session.start(result);
      TextInput.finishAutofillContext();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      final FieldErrors fields = apiFieldErrors(api, fields: const <String>{'full_name', 'phone', 'password'});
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
      title: tr('page.register.title'),
      description: tr('auth.register.description'),
      footer: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        children: <Widget>[
          Text('${tr('auth.register.haveAccount')} '),
          FinButton(
            label: tr('auth.register.signIn'),
            variant: FinButtonVariant.link,
            size: FinButtonSize.inline,
            onPressed: () =>
                context.go(from == null ? Paths.login : '${Paths.login}?from=${Uri.encodeQueryComponent(from)}'),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 20)],
          FinFormField(
            label: tr('field.fullName'),
            error: _errors['full_name'],
            child: FinTextField(
              controller: _name,
              invalid: _errors['full_name'] != null,
              textInputAction: TextInputAction.next,
              textCapitalization: TextCapitalization.words,
              autofillHints: const <String>[AutofillHints.name],
              semanticLabel: tr('field.fullName'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.phone'),
            error: _errors['phone'],
            child: FinTextField(
              controller: _phone,
              hintText: '+992 90 123 45 67',
              invalid: _errors['phone'] != null,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.telephoneNumber],
              semanticLabel: tr('field.phone'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.password'),
            hint: tr('validation.password.hint'),
            error: _errors['password'],
            child: FinTextField(
              controller: _password,
              obscure: true,
              invalid: _errors['password'] != null,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.newPassword],
              semanticLabel: tr('field.password'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.passwordRepeat'),
            error: _errors['password_repeat'],
            child: FinTextField(
              controller: _repeat,
              obscure: true,
              invalid: _errors['password_repeat'] != null,
              textInputAction: TextInputAction.done,
              autofillHints: const <String>[AutofillHints.newPassword],
              onSubmitted: (_) => _submit(),
              semanticLabel: tr('field.passwordRepeat'),
            ),
          ),
          const SizedBox(height: 24),
          FinButton(
            label: tr('auth.register.submit'),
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
