import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_error.dart';
import '../../../core/app/providers.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';

enum ChangePasswordMode { forced, regular }

/// POST /me/change-password { current_password, new_password } → 204.
/// Used for the forced change (current = temporary password) and the regular change.
/// Errors: 422 INVALID_CURRENT_PASSWORD (current_password), 422 WEAK_PASSWORD (new_password).
/// The backend keeps this session, signs out other devices and returns no new tokens.
class ChangePasswordForm extends ConsumerStatefulWidget {
  const ChangePasswordForm({super.key, required this.phone, required this.mode, required this.onChanged});

  /// The user's phone (from /me), for the "not your phone number" rule.
  final String? phone;
  final ChangePasswordMode mode;
  final Future<void> Function() onChanged;

  @override
  ConsumerState<ChangePasswordForm> createState() => _ChangePasswordFormState();
}

class _ChangePasswordFormState extends ConsumerState<ChangePasswordForm> {
  final TextEditingController _current = TextEditingController();
  final TextEditingController _new = TextEditingController();
  final TextEditingController _repeat = TextEditingController();
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _busy = false;

  @override
  void dispose() {
    _current.dispose();
    _new.dispose();
    _repeat.dispose();
    super.dispose();
  }

  FieldErrors _validate() {
    final FieldErrors problems = collectProblems(<String, String?>{
      'current_password': existingPasswordProblem(_current.text),
      'new_password': passwordProblem(_new.text),
    });
    if (!problems.containsKey('new_password')) {
      final String? phone = widget.phone == null ? null : normalizeLoginPhone(widget.phone!);
      final String? cross = passwordProblem(_new.text, phone);
      if (cross != null) {
        problems['new_password'] = cross;
      } else if (_current.text.isNotEmpty && _new.text == _current.text) {
        problems['new_password'] = 'validation.password.sameAsCurrent';
      }
    }
    if (_repeat.text != _new.text) problems['new_password_repeat'] = 'validation.password.mismatch';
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
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).changePassword(currentPassword: _current.text, newPassword: _new.text);
      // The controllers are disposed with the form; [onChanged] must not depend on this form's `ref`.
      if (mounted) {
        _current.clear();
        _new.clear();
        _repeat.clear();
      }
      await widget.onChanged();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      final FieldErrors fields = apiFieldErrors(api, fields: const <String>{'current_password', 'new_password'});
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
    final bool forced = widget.mode == ChangePasswordMode.forced;
    return AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 20)],
          FinFormField(
            label: tr(forced ? 'field.temporaryPassword' : 'field.currentPassword'),
            error: _errors['current_password'],
            child: FinTextField(
              controller: _current,
              obscure: true,
              autofocus: forced,
              invalid: _errors['current_password'] != null,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.password],
              semanticLabel: tr(forced ? 'field.temporaryPassword' : 'field.currentPassword'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.newPassword'),
            hint: tr('validation.password.hint'),
            error: _errors['new_password'],
            child: FinTextField(
              controller: _new,
              obscure: true,
              invalid: _errors['new_password'] != null,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.newPassword],
              semanticLabel: tr('field.newPassword'),
            ),
          ),
          const SizedBox(height: 20),
          FinFormField(
            label: tr('field.newPasswordRepeat'),
            error: _errors['new_password_repeat'],
            child: FinTextField(
              controller: _repeat,
              obscure: true,
              invalid: _errors['new_password_repeat'] != null,
              textInputAction: TextInputAction.done,
              autofillHints: const <String>[AutofillHints.newPassword],
              onSubmitted: (_) => _submit(),
              semanticLabel: tr('field.newPasswordRepeat'),
            ),
          ),
          const SizedBox(height: 24),
          Align(
            alignment: Alignment.centerLeft,
            child: FinButton(
              label: tr(forced ? 'auth.setPassword.submit' : 'account.password.submit'),
              size: forced ? FinButtonSize.lg : FinButtonSize.md,
              fullWidth: forced,
              loading: _busy,
              onPressed: _submit,
            ),
          ),
        ],
      ),
    );
  }
}
