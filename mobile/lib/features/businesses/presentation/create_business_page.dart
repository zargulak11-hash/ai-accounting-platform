import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/presentation/sign_out_button.dart';
import '../data/business_repository.dart';
import '../domain/business.dart';
import '../domain/business_payloads.dart';
import 'business_form_fields.dart';

/// POST /businesses — only `name` is required; the caller becomes the owner.
/// Errors: 409 DUPLICATE_BUSINESS (tax_identification_number | registration_number), 422 field errors.
///
/// ONE ACCOUNT = ONE SHOP: the router opens this page only while the account has no membership (right after
/// registration). There is no Cancel back to a shop list; the way out is Sign out. One page instance never sends
/// a second POST: after a success it only waits for `/me` to list the new shop. (The backend does not limit the
/// number of shops per account yet; this is a frontend rule only.)
class CreateBusinessPage extends ConsumerStatefulWidget {
  const CreateBusinessPage({super.key});

  @override
  ConsumerState<CreateBusinessPage> createState() => _CreateBusinessPageState();
}

class _CreateBusinessPageState extends ConsumerState<CreateBusinessPage> {
  final BusinessProfileControllers _form = BusinessProfileControllers();
  final SettingsValues _settings = SettingsValues();
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _detailsOpen = false;
  bool _busy = false;

  /// Set once the shop exists: a retry then only reloads `/me` and never creates a second shop.
  String? _createdId;

  static final Set<String> _allFields = <String>{...profileFields, ...settingsFields};

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  void _openDetailsIfNeeded(Iterable<String> fields) {
    if (fields.any(optionalProfileFields.contains)) _detailsOpen = true;
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = validateBusinessProfile(_form);
    setState(() {
      _errors = problems;
      _formError = null;
      _openDetailsIfNeeded(problems.keys);
    });
    if (problems.isNotEmpty) return;
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final ProviderContainer container = appContainer(context);
    final DataCache cache = containerCache(context);
    final Translator tr = ref.read(translatorProvider);
    final BusinessRepository repository = ref.read(businessRepositoryProvider);
    setState(() => _busy = true);
    try {
      if (_createdId == null) {
        final Business business = await repository.create(
          createBusinessPayload(<String, String>{..._form.values(), ..._settings.toMap()}),
        );
        _createdId = business.id;
        cache.businessChanged(business.id);
        showFinToast(tr('createBusiness.done'));
      } else {
        container.invalidate(meProvider);
      }
      // The single-shop guard opens the shop once `/me` lists it: wait for that instead of navigating ahead.
      await container.read(meProvider.future);
      if (mounted) context.go(Paths.home);
    } catch (error) {
      final ApiError api = ApiError.from(error);
      final FieldErrors fields = apiFieldErrors(api, fields: _allFields);
      if (mounted) {
        setState(() {
          _openDetailsIfNeeded(api.fieldErrors().keys);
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
    final t = context.tokens;
    return FinPage(
      title: tr('page.createBusiness.title'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(title: tr('page.createBusiness.title'), description: tr('createBusiness.description')),
          if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 18)],
          FinCard(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                FinFormField(
                  label: tr('business.field.name'),
                  error: _errors['name'],
                  child: FinTextField(
                    controller: _form['name'],
                    autofocus: true,
                    invalid: _errors['name'] != null,
                    textCapitalization: TextCapitalization.sentences,
                    autofillHints: const <String>[AutofillHints.organizationName],
                    semanticLabel: tr('business.field.name'),
                  ),
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: Semantics(
                    expanded: _detailsOpen,
                    button: true,
                    child: TextButton.icon(
                      style: TextButton.styleFrom(foregroundColor: t.link, padding: EdgeInsets.zero),
                      onPressed: () => setState(() => _detailsOpen = !_detailsOpen),
                      icon: AnimatedRotation(
                        turns: _detailsOpen ? 0.5 : 0,
                        duration: const Duration(milliseconds: 150),
                        child: const Icon(Icons.expand_more_rounded, size: 18),
                      ),
                      label: Text(tr('createBusiness.moreDetails'), style: FinText.s13(t.link, FontWeight.w700)),
                    ),
                  ),
                ),
                // Kept mounted (only hidden) so typed values survive collapsing, like the Web `hidden` section.
                Offstage(
                  offstage: !_detailsOpen,
                  child: Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: BusinessProfileFields(
                      form: _form,
                      errors: _errors,
                      onCountryChanged: (String code) => setState(() => _form.country = code),
                    ),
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
                FinCardHeader(title: tr('createBusiness.settings'), description: tr('createBusiness.settingsHint')),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 2),
                  child: SettingsFields(values: _settings, errors: _errors, onChanged: () => setState(() {})),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          FinButton(label: tr('createBusiness.submit'), fullWidth: true, loading: _busy, onPressed: _submit),
          const SizedBox(height: 10),
          const SignOutButton(variant: FinButtonVariant.secondary, fullWidth: true),
        ],
      ),
    );
  }
}
