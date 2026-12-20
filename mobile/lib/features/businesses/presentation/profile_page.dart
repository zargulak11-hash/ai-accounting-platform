import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/dates.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/domain/user.dart';
import '../data/business_repository.dart';
import '../domain/business.dart';
import '../domain/business_payloads.dart';
import 'business_form_fields.dart';
import 'business_shell.dart';

/// Business profile: everyone with business:read sees it; the owner (business:update) edits it while the
/// business is active. PATCH /businesses/{id} sends only changed fields + the BUSINESS version.
class ProfilePage extends ConsumerStatefulWidget {
  const ProfilePage({super.key});

  @override
  ConsumerState<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends ConsumerState<ProfilePage> {
  bool _editing = false;

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final bool canEdit = business.canChange(Permission.businessUpdate);
    final bool editing = _editing && canEdit;
    return BusinessPage(
      title: tr('page.profile.title'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(
            title: tr('page.profile.title'),
            description: business.name,
            actions: canEdit && !editing
                ? FinButton(
                    label: tr('profile.edit'),
                    icon: Icons.edit_outlined,
                    variant: FinButtonVariant.secondary,
                    onPressed: () => setState(() => _editing = true),
                  )
                : null,
          ),
          if (editing)
            _ProfileEditor(business: business, onDone: () => setState(() => _editing = false))
          else
            _ProfileView(business: business, showOwnerNote: !business.can(Permission.businessUpdate)),
        ],
      ),
    );
  }
}

class _ProfileView extends ConsumerWidget {
  const _ProfileView({required this.business, required this.showOwnerNote});

  final Business business;
  final bool showOwnerNote;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    final FinTokens t = context.tokens;
    final String notSet = tr('overview.contacts.notSet');
    Widget card(String title, List<Widget> rows) => FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: title),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 15, 20, 8),
            child: Column(
              children: <Widget>[
                for (final Widget r in rows) Padding(padding: const EdgeInsets.only(bottom: 12), child: r),
              ],
            ),
          ),
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (showOwnerNote) ...<Widget>[FinAlert(message: tr('profile.ownerOnly')), const SizedBox(height: 18)],
        card(tr('profile.identity'), <Widget>[
          DetailRow(label: tr('business.field.name'), value: business.name, emptyText: notSet),
          DetailRow(label: tr('business.field.legalName'), value: business.legalName, emptyText: notSet),
          DetailRow(label: tr('business.field.taxId'), value: business.taxIdentificationNumber, emptyText: notSet),
          DetailRow(
            label: tr('business.field.registrationNumber'),
            value: business.registrationNumber,
            emptyText: notSet,
          ),
          DetailRow(
            label: tr('business.field.country'),
            value: '${countryName(business.countryCode, language)} (${business.countryCode})',
            emptyText: notSet,
          ),
        ]),
        const SizedBox(height: 18),
        card(tr('profile.contacts'), <Widget>[
          DetailRow(label: tr('business.field.city'), value: business.city, emptyText: notSet),
          DetailRow(label: tr('business.field.address'), value: business.address, emptyText: notSet),
          DetailRow(label: tr('business.field.phone'), value: business.phone, emptyText: notSet),
          DetailRow(label: tr('business.field.email'), value: business.email, emptyText: notSet),
          // No browser hand-off in this build (no url_launcher): the address is shown as selectable text.
          DetailRow(
            label: tr('business.field.website'),
            valueWidget: business.website == null
                ? null
                : SelectableText(business.website!, style: FinText.s13(t.link, FontWeight.w700)),
            emptyText: notSet,
          ),
          DetailRow(
            label: tr('business.field.logoUrl'),
            valueWidget: business.logoUrl == null
                ? null
                : ClipRRect(
                    borderRadius: BorderRadius.circular(FinRadius.md),
                    child: Container(
                      color: t.surfaceInset,
                      width: 36,
                      height: 36,
                      child: Image.network(
                        business.logoUrl!,
                        fit: BoxFit.contain,
                        errorBuilder: (_, _, _) => Icon(Icons.broken_image_outlined, size: 18, color: t.fgSubtle),
                      ),
                    ),
                  ),
            emptyText: notSet,
          ),
        ]),
      ],
    );
  }
}

class _ProfileEditor extends ConsumerStatefulWidget {
  const _ProfileEditor({required this.business, required this.onDone});

  final Business business;
  final VoidCallback onDone;

  @override
  ConsumerState<_ProfileEditor> createState() => _ProfileEditorState();
}

class _ProfileEditorState extends ConsumerState<_ProfileEditor> {
  late BusinessProfileControllers _form = BusinessProfileControllers(profileFormValues(widget.business));
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _conflict = false;
  bool _busy = false;

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = validateBusinessProfile(_form);
    setState(() {
      _errors = problems;
      _formError = null;
      _conflict = false;
    });
    if (problems.isNotEmpty) return;
    final Translator tr = ref.read(translatorProvider);
    final Business business = BusinessScope.of(context);
    final Map<String, Object?>? body = updateBusinessPayload(business, _form.values());
    if (body == null) {
      showFinToast(tr('profile.noChanges'), tone: ToastTone.info);
      widget.onDone();
      return;
    }
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final BusinessRepository repository = ref.read(businessRepositoryProvider);
    setState(() => _busy = true);
    try {
      await repository.update(business.id, body);
      cache.businessChanged(business.id);
      showFinToast(tr('profile.saved'));
      // Switches the parent page back to view mode; only while this form is still shown.
      if (mounted) widget.onDone();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'VERSION_CONFLICT') {
        if (mounted) setState(() => _conflict = true);
      } else if (api.code == 'BUSINESS_DEACTIVATED') {
        // Deactivated meanwhile: reload → the page becomes read-only with the banner.
        cache.businessChanged(business.id);
      } else {
        final FieldErrors fields = apiFieldErrors(api, fields: profileFields.toSet());
        if (mounted) {
          setState(() {
            _errors = fields;
            _formError = fields.isEmpty ? api : null;
          });
        }
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Fetch the latest business and show it in the form (local edits are dropped, as the message says).
  Future<void> _reloadLatest() async {
    final String id = widget.business.id;
    ref.cache.businessChanged(id);
    try {
      final Business latest = await ref.read(businessProvider(id).future);
      if (!mounted) return;
      final BusinessProfileControllers old = _form;
      setState(() {
        _form = BusinessProfileControllers(profileFormValues(latest));
        _errors = const <String, String>{};
        _conflict = false;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
    } catch (error) {
      if (mounted) setState(() => _formError = ApiError.from(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (_conflict) ...<Widget>[
          FinAlert(
            tone: AlertTone.warning,
            message: tr('errors.VERSION_CONFLICT'),
            action: FinButton(
              label: tr('common.reload'),
              variant: FinButtonVariant.secondary,
              size: FinButtonSize.sm,
              onPressed: _reloadLatest,
            ),
          ),
          const SizedBox(height: 18),
        ],
        if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 18)],
        FinCard(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              FinFormField(
                label: tr('business.field.name'),
                error: _errors['name'],
                child: FinTextField(
                  controller: _form['name'],
                  invalid: _errors['name'] != null,
                  autofillHints: const <String>[AutofillHints.organizationName],
                  semanticLabel: tr('business.field.name'),
                ),
              ),
              const SizedBox(height: 20),
              BusinessProfileFields(
                form: _form,
                errors: _errors,
                currentCountry: widget.business.countryCode,
                onCountryChanged: (String code) => setState(() => _form.country = code),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        FinButton(label: tr('common.save'), fullWidth: true, loading: _busy, onPressed: _submit),
        const SizedBox(height: 10),
        FinButton(
          label: tr('common.cancel'),
          variant: FinButtonVariant.secondary,
          fullWidth: true,
          onPressed: _busy ? null : widget.onDone,
        ),
      ],
    );
  }
}
