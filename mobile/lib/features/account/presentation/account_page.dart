import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/data/auth_repository.dart';
import '../../auth/domain/user.dart';
import '../../auth/presentation/change_password_form.dart';
import '../../auth/presentation/sign_out_button.dart';
import '../domain/profile_changes.dart';

/// My account: profile (GET/PATCH /me), password change (POST /me/change-password), sign out.
class AccountPage extends ConsumerWidget {
  const AccountPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AsyncValue<Me> me = ref.watch(meProvider);
    final Me? data = me.value;
    return FinPage(
      title: tr('page.account.title'),
      body: data == null
          ? (me.hasError
                ? LoadFailedState(error: me.error!, onRetry: () => ref.invalidate(meProvider))
                : const PageSkeleton(cards: 2))
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                PageHeader(
                  title: tr('page.account.title'),
                  description: '${data.fullName} · ${data.phone}',
                  actions: const SignOutButton(),
                ),
                FinCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      FinCardHeader(title: tr('account.profile.title'), description: tr('account.profile.description')),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
                        // Keyed by the saved data so a successful save re-seeds the form.
                        child: _ProfileForm(
                          key: ValueKey<Object>(Object.hash(data.fullName, data.email, data.preferredLanguage)),
                          me: data,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                FinCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      FinCardHeader(
                        title: tr('account.password.title'),
                        description: tr('account.password.description'),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
                        child: ChangePasswordForm(
                          mode: ChangePasswordMode.regular,
                          phone: data.phone,
                          onChanged: () async => showFinToast(tr('account.password.saved')),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

class _ProfileForm extends ConsumerStatefulWidget {
  const _ProfileForm({super.key, required this.me});

  final Me me;

  @override
  ConsumerState<_ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends ConsumerState<_ProfileForm> {
  late final TextEditingController _name = TextEditingController(text: widget.me.fullName);
  late final TextEditingController _email = TextEditingController(text: widget.me.email ?? '');
  late final TextEditingController _phone = TextEditingController(text: widget.me.phone);
  late AppLanguage _language = widget.me.preferredLanguage;
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _name.addListener(_changed);
    _email.addListener(_changed);
  }

  void _changed() => setState(() {});

  bool get _dirty =>
      _name.text != widget.me.fullName ||
      _email.text != (widget.me.email ?? '') ||
      _language != widget.me.preferredLanguage;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = collectProblems(<String, String?>{
      'full_name': fullNameProblem(_name.text),
      'email': optionalEmailProblem(_email.text),
    });
    setState(() {
      _errors = problems;
      _formError = null;
    });
    if (problems.isNotEmpty) return;
    final Map<String, Object?> changes = profileChanges(
      widget.me,
      fullName: collapseWhitespace(_name.text),
      email: _email.text.trim(),
      language: _language,
    );
    if (changes.isEmpty) {
      _name.text = widget.me.fullName;
      _email.text = widget.me.email ?? '';
      setState(() => _language = widget.me.preferredLanguage);
      return;
    }
    // Taken before the request: the user may leave the screen while it runs (see appContainer). The saved
    // profile must still reach the app (language, /me) even then.
    final ProviderContainer container = appContainer(context);
    final AuthRepository repository = ref.read(authRepositoryProvider);
    setState(() => _busy = true);
    try {
      final Me updated = await repository.updateMe(changes);
      // Approved: the language saved in My account also becomes the interface language.
      container.read(languageProvider.notifier).setLanguage(updated.preferredLanguage);
      container.invalidate(meProvider);
      showFinToast(container.read(translatorProvider)('account.profile.saved'));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      final FieldErrors fields = apiFieldErrors(
        api,
        fields: const <String>{'full_name', 'email', 'preferred_language'},
      );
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 20)],
        FinFormField(
          label: tr('field.fullName'),
          error: _errors['full_name'],
          child: FinTextField(
            controller: _name,
            invalid: _errors['full_name'] != null,
            textCapitalization: TextCapitalization.words,
            autofillHints: const <String>[AutofillHints.name],
            semanticLabel: tr('field.fullName'),
          ),
        ),
        const SizedBox(height: 20),
        FinFormField(
          label: tr('field.phone'),
          hint: tr('field.phoneReadOnly'),
          child: FinTextField(controller: _phone, readOnly: true, semanticLabel: tr('field.phone')),
        ),
        const SizedBox(height: 20),
        FinFormField(
          label: tr('field.email'),
          optional: true,
          error: _errors['email'],
          child: FinTextField(
            controller: _email,
            invalid: _errors['email'] != null,
            keyboardType: TextInputType.emailAddress,
            autofillHints: const <String>[AutofillHints.email],
            semanticLabel: tr('field.email'),
          ),
        ),
        const SizedBox(height: 20),
        FinFormField(
          label: tr('field.language'),
          error: _errors['preferred_language'],
          child: FinSelectField<AppLanguage>(
            value: _language,
            sheetTitle: tr('field.language'),
            options: <FinOption<AppLanguage>>[
              for (final AppLanguage lang in AppLanguage.values) FinOption<AppLanguage>(lang, lang.nativeName),
            ],
            onChanged: (AppLanguage lang) => setState(() => _language = lang),
          ),
        ),
        const SizedBox(height: 24),
        Align(
          alignment: Alignment.centerLeft,
          child: FinButton(label: tr('common.save'), loading: _busy, onPressed: _dirty ? _submit : null),
        ),
      ],
    );
  }
}
