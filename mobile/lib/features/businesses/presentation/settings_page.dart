import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/dates.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../data/business_repository.dart';
import '../domain/business.dart';
import '../domain/business_payloads.dart';
import 'business_form_fields.dart';
import 'business_shell.dart';

/// Business settings (GET/PATCH /businesses/{id}/settings — the settings have their OWN `version`) and the
/// owner's danger zone (DELETE /businesses/{id}?confirm_name=…). Restoring is offered by the banner.
class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final AsyncValue<BusinessSettings> settings = ref.watch(businessSettingsProvider(business.id));
    final BusinessSettings? data = settings.value;
    return BusinessPage(
      title: tr('page.settings.title'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(title: tr('page.settings.title'), description: business.name),
          if (data == null)
            settings.hasError
                ? LoadFailedState(
                    error: settings.error!,
                    onRetry: () => ref.invalidate(businessSettingsProvider(business.id)),
                  )
                : const FinCard(
                    padding: EdgeInsets.all(20),
                    child: Column(
                      children: <Widget>[
                        Skeleton(height: 20, width: 160),
                        SizedBox(height: 12),
                        Skeleton(height: 55, radius: 14),
                        SizedBox(height: 12),
                        Skeleton(height: 55, radius: 14),
                      ],
                    ),
                  )
          else if (business.canChange(Permission.businessSettingsUpdate))
            // Re-seeded whenever a new settings version arrives (after save or reload).
            _SettingsEditor(key: ValueKey<int>(data.version), settings: data)
          else
            _SettingsView(settings: data, showOwnerNote: !business.can(Permission.businessSettingsUpdate)),
          if (business.canChange(Permission.businessDeactivate)) ...<Widget>[
            const SizedBox(height: 18),
            _DeactivateCard(business: business),
          ],
        ],
      ),
    );
  }
}

class _SettingsView extends ConsumerWidget {
  const _SettingsView({required this.settings, required this.showOwnerNote});

  final BusinessSettings settings;
  final bool showOwnerNote;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final String notSet = tr('overview.contacts.notSet');
    return FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: tr('settings.regional.title'), description: tr('settings.regional.description')),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 15, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                if (showOwnerNote) ...<Widget>[FinAlert(message: tr('settings.ownerOnly')), const SizedBox(height: 12)],
                DetailRow(label: tr('business.field.currency'), value: settings.baseCurrency, emptyText: notSet),
                const SizedBox(height: 12),
                DetailRow(label: tr('business.field.timezone'), value: settings.timezone, emptyText: notSet),
                const SizedBox(height: 12),
                DetailRow(label: tr('business.field.language'), value: settings.language.nativeName, emptyText: notSet),
                const SizedBox(height: 12),
                DetailRow(label: tr('business.field.dateFormat'), value: settings.dateFormat, emptyText: notSet),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Today's date in the chosen format and time zone ("" if the zone is unknown).
String _safeExample(String dateFormat, String timezone) {
  if (!isKnownTimeZone(timezone)) return '';
  try {
    return formatBusinessDate(DateTime.now().toUtc().toIso8601String(), dateFormat, timezone);
  } on Object {
    return '';
  }
}

class _SettingsEditor extends ConsumerStatefulWidget {
  const _SettingsEditor({super.key, required this.settings});

  final BusinessSettings settings;

  @override
  ConsumerState<_SettingsEditor> createState() => _SettingsEditorState();
}

class _SettingsEditorState extends ConsumerState<_SettingsEditor> {
  late final SettingsValues _values = SettingsValues.of(widget.settings);
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _conflict = false;
  bool _busy = false;

  bool get _dirty => settingsPayload(widget.settings, _values.toMap()) != null;

  Future<void> _submit() async {
    if (_busy) return;
    final Map<String, Object?>? body = settingsPayload(widget.settings, _values.toMap());
    setState(() {
      _errors = const <String, String>{};
      _formError = null;
      _conflict = false;
    });
    if (body == null) return;
    setState(() => _busy = true);
    final String id = widget.settings.businessId;
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final Translator tr = ref.read(translatorProvider);
    final BusinessRepository repository = ref.read(businessRepositoryProvider);
    try {
      await repository.updateSettings(id, body);
      cache.settingsChanged(id);
      showFinToast(tr('settings.saved'));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'VERSION_CONFLICT') {
        if (mounted) setState(() => _conflict = true);
      } else if (api.code == 'BUSINESS_DEACTIVATED') {
        cache.businessChanged(id);
      } else {
        if (api.code == 'BASE_CURRENCY_LOCKED') {
          // Products were added since this screen checked: lock the field and put the stored currency back, so the
          // other changes can still be saved.
          cache.invalidate(businessHasProductsProvider(id));
          _values.baseCurrency = widget.settings.baseCurrency;
        }
        // Module 02: 409 BASE_CURRENCY_LOCKED (field base_currency) shows its translated text on the currency field.
        final FieldErrors fields = apiFieldErrors(
          api,
          mapField: (String f) => settingsFields.contains(f) ? f : null,
          translateCode: true,
        );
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

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    // Contract §3.8: disable the currency field once the business has products. If the check cannot be made, the
    // field stays enabled and the backend's 409 BASE_CURRENCY_LOCKED is shown instead.
    final bool currencyLocked =
        business.can(Permission.productRead) && (ref.watch(businessHasProductsProvider(business.id)).value ?? false);
    final String example = _safeExample(_values.dateFormat, _values.timezone);
    return FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: tr('settings.regional.title'), description: tr('settings.regional.description')),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
            child: Column(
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
                      // A new version re-keys this editor with the latest values.
                      onPressed: () => ref.invalidate(businessSettingsProvider(widget.settings.businessId)),
                    ),
                  ),
                  const SizedBox(height: 18),
                ],
                if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 18)],
                SettingsFields(
                  values: _values,
                  errors: _errors,
                  current: widget.settings,
                  currencyLocked: currencyLocked,
                  onChanged: () => setState(() => _errors = const <String, String>{}),
                ),
                if (example.isNotEmpty) ...<Widget>[
                  Text(
                    tr('settings.example', <String, Object?>{'date': example}),
                    style: FinText.s12(context.tokens.fgTeal).copyWith(fontFeatures: FinText.tabular),
                  ),
                  const SizedBox(height: 20),
                ],
                Align(
                  alignment: Alignment.centerLeft,
                  child: FinButton(label: tr('common.save'), loading: _busy, onPressed: _dirty ? _submit : null),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DeactivateCard extends ConsumerWidget {
  const _DeactivateCard({required this.business});

  final Business business;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    return FinCard(
      borderColor: context.tokens.danger.withValues(alpha: 0.2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: tr('business.deactivate.title'), description: tr('business.deactivate.description')),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
            child: Align(
              alignment: Alignment.centerLeft,
              child: FinButton(
                label: tr('business.deactivate.action'),
                variant: FinButtonVariant.danger,
                onPressed: () => showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  showDragHandle: true,
                  backgroundColor: context.tokens.surfaceOverlay,
                  builder: (_) => BusinessScope(business: business, child: const _DeactivateSheet()),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Typed-name confirmation; the backend compares whitespace-collapsed, case-insensitively.
class _DeactivateSheet extends ConsumerStatefulWidget {
  const _DeactivateSheet();

  @override
  ConsumerState<_DeactivateSheet> createState() => _DeactivateSheetState();
}

class _DeactivateSheetState extends ConsumerState<_DeactivateSheet> {
  final TextEditingController _typed = TextEditingController();
  String? _fieldError;
  ApiError? _formError;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _typed.addListener(() => setState(() => _fieldError = null));
  }

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  Future<void> _confirm(Business business) async {
    setState(() {
      _busy = true;
      _formError = null;
    });
    final NavigatorState navigator = Navigator.of(context);
    // The sheet's own route (showModalBottomSheet pushes it on [navigator]): see [closeSheet].
    final ModalRoute<Object?>? sheetRoute = ModalRoute.of(context);
    // Close the sheet only while it is still the top route. A dismissed sheet stays mounted during its exit
    // animation (so `mounted` is not enough), and pop() would then close the page underneath.
    void closeSheet() {
      if (mounted && (sheetRoute?.isCurrent ?? false)) navigator.pop();
    }

    // Taken before the request: the sheet may be closed while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final Translator tr = ref.read(translatorProvider);
    final BusinessRepository repository = ref.read(businessRepositoryProvider);
    try {
      await repository.deactivate(business.id, _typed.text);
      closeSheet();
      cache.businessChanged(business.id);
      showFinToast(tr('business.deactivate.done'));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'CONFIRMATION_MISMATCH') {
        if (mounted) setState(() => _fieldError = api.fieldErrors()['confirm_name'] ?? api.message);
      } else if (api.code == 'BUSINESS_ALREADY_DEACTIVATED') {
        closeSheet();
        cache.businessChanged(business.id);
      } else if (mounted) {
        setState(() => _formError = api);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final t = context.tokens;
    final bool matches = confirmationMatches(_typed.text, business.name);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                tr('business.deactivate.confirmTitle', <String, Object?>{'name': business.name}),
                style: FinText.cardTitle(t.fg),
              ),
              const SizedBox(height: 8),
              Text(tr('business.deactivate.description'), style: FinText.s13(t.fgMuted, FontWeight.w400)),
              const SizedBox(height: 18),
              if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 16)],
              FinFormField(
                label: tr('business.deactivate.confirmLabel'),
                hint: tr('business.deactivate.confirmHint', <String, Object?>{'name': business.name}),
                error: _fieldError,
                child: FinTextField(
                  controller: _typed,
                  autofocus: true,
                  invalid: _fieldError != null,
                  semanticLabel: tr('business.deactivate.confirmLabel'),
                ),
              ),
              const SizedBox(height: 20),
              FinButton(
                label: tr('business.deactivate.action'),
                variant: FinButtonVariant.danger,
                fullWidth: true,
                loading: _busy,
                onPressed: matches && !_busy ? () => _confirm(business) : null,
              ),
              const SizedBox(height: 8),
              FinButton(
                label: tr('common.cancel'),
                variant: FinButtonVariant.ghost,
                fullWidth: true,
                onPressed: _busy ? null : () => Navigator.of(context).pop(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
