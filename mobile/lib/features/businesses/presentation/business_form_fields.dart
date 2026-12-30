import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/reference/reference_options.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../auth/domain/user.dart';
import '../domain/business.dart';
import '../domain/business_payloads.dart';

/// Text controllers for the documented profile fields (country is a select, kept separately).
class BusinessProfileControllers {
  BusinessProfileControllers([Map<String, String> initial = const <String, String>{}])
    : country = initial['country_code'] ?? BusinessDefaults.country {
    for (final String field in profileFields) {
      if (field == 'country_code') continue;
      _controllers[field] = TextEditingController(text: initial[field] ?? '');
    }
  }

  final Map<String, TextEditingController> _controllers = <String, TextEditingController>{};
  String country;

  TextEditingController operator [](String field) => _controllers[field]!;

  /// Normalized values the way the backend does (whitespace collapsed; email trimmed).
  Map<String, String> values() => <String, String>{
    for (final MapEntry<String, TextEditingController> e in _controllers.entries)
      e.key: normalizeProfileValue(e.key, e.value.text),
    'country_code': country,
  };

  void dispose() {
    for (final TextEditingController c in _controllers.values) {
      c.dispose();
    }
  }
}

/// Client rules mirroring the backend (Web `businessProfileSchema`); the backend stays the final authority.
FieldErrors validateBusinessProfile(BusinessProfileControllers form) => collectProblems(<String, String?>{
  'name': businessNameProblem(form['name'].text),
  'legal_name': optionalTextProblem(form['legal_name'].text, 255),
  'registration_number': identifierProblem(form['registration_number'].text),
  'tax_identification_number': identifierProblem(form['tax_identification_number'].text),
  'country_code': form.country.length < 2 ? 'validation.required' : null,
  'city': optionalTextProblem(form['city'].text, 120),
  'address': optionalTextProblem(form['address'].text, 500),
  'phone': contactPhoneProblem(form['phone'].text),
  'email': optionalEmailProblem(form['email'].text),
  'website': webAddressProblem(form['website'].text),
  'logo_url': webAddressProblem(form['logo_url'].text),
});

/// The documented profile fields except `name` (each form places it itself).
class BusinessProfileFields extends ConsumerWidget {
  const BusinessProfileFields({
    super.key,
    required this.form,
    required this.errors,
    required this.onCountryChanged,
    this.currentCountry,
  });

  final BusinessProfileControllers form;
  final FieldErrors errors;
  final ValueChanged<String> onCountryChanged;
  final String? currentCountry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    Widget text(
      String field,
      String labelKey, {
      TextInputType? keyboard,
      List<String>? autofill,
      String? hint,
      String? hintText,
      bool mono = false,
    }) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 20),
        child: FinFormField(
          label: tr(labelKey),
          optional: true,
          hint: hint,
          error: errors[field],
          child: FinTextField(
            controller: form[field],
            invalid: errors[field] != null,
            keyboardType: keyboard,
            autofillHints: autofill,
            hintText: hintText,
            monospace: mono,
            semanticLabel: tr(labelKey),
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        text('legal_name', 'business.field.legalName', autofill: const <String>[AutofillHints.organizationName]),
        text('tax_identification_number', 'business.field.taxId', mono: true),
        text('registration_number', 'business.field.registrationNumber', mono: true),
        Padding(
          padding: const EdgeInsets.only(bottom: 20),
          child: FinFormField(
            label: tr('business.field.country'),
            error: errors['country_code'],
            child: FinSelectField<String>(
              value: form.country,
              sheetTitle: tr('business.field.country'),
              invalid: errors['country_code'] != null,
              options: countryOptions(language, currentCountry),
              onChanged: onCountryChanged,
            ),
          ),
        ),
        text('city', 'business.field.city', autofill: const <String>[AutofillHints.addressCity]),
        text('address', 'business.field.address', autofill: const <String>[AutofillHints.fullStreetAddress]),
        text('phone', 'business.field.phone', keyboard: TextInputType.phone, mono: true),
        text(
          'email',
          'business.field.email',
          keyboard: TextInputType.emailAddress,
          autofill: const <String>[AutofillHints.email],
        ),
        text('website', 'business.field.website', keyboard: TextInputType.url, hintText: 'https://'),
        text(
          'logo_url',
          'business.field.logoUrl',
          keyboard: TextInputType.url,
          hintText: 'https://',
          hint: tr('business.field.logoUrlHint'),
        ),
      ],
    );
  }
}

/// Currency, time zone, business language and date format (BusinessSettings fields).
class SettingsValues {
  SettingsValues({
    this.baseCurrency = BusinessDefaults.currency,
    this.timezone = BusinessDefaults.timezone,
    this.language = BusinessDefaults.language,
    this.dateFormat = BusinessDefaults.dateFormat,
  });

  factory SettingsValues.of(BusinessSettings s) => SettingsValues(
    baseCurrency: s.baseCurrency,
    timezone: s.timezone,
    language: s.language.name,
    dateFormat: s.dateFormat,
  );

  String baseCurrency;
  String timezone;
  String language;
  String dateFormat;

  Map<String, String> toMap() => <String, String>{
    'base_currency': baseCurrency,
    'timezone': timezone,
    'language': language,
    'date_format': dateFormat,
  };
}

class SettingsFields extends ConsumerWidget {
  const SettingsFields({
    super.key,
    required this.values,
    required this.errors,
    required this.onChanged,
    this.current,
    this.enabled = true,
    this.currencyLocked = false,
  });

  final SettingsValues values;
  final FieldErrors errors;
  final VoidCallback onChanged;

  /// Stored values, kept selectable even if the bundled lists do not have them.
  final BusinessSettings? current;
  final bool enabled;

  /// The business has products: the base currency cannot change (contract §3.8), so its field is disabled.
  final bool currencyLocked;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    Widget select(
      String field,
      String labelKey,
      String value,
      List<FinOption<String>> options,
      ValueChanged<String> set, {
      bool locked = false,
      String? hint,
    }) => Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: FinFormField(
        label: tr(labelKey),
        hint: hint,
        error: errors[field],
        child: FinSelectField<String>(
          value: value,
          sheetTitle: tr(labelKey),
          invalid: errors[field] != null,
          enabled: enabled && !locked,
          options: options,
          onChanged: (String v) {
            set(v);
            onChanged();
          },
        ),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        select(
          'base_currency',
          'business.field.currency',
          values.baseCurrency,
          currencyOptions(language, current?.baseCurrency),
          (String v) => values.baseCurrency = v,
          locked: currencyLocked,
          hint: currencyLocked ? tr('errors.BASE_CURRENCY_LOCKED') : null,
        ),
        select(
          'timezone',
          'business.field.timezone',
          values.timezone,
          timezoneOptions(current?.timezone),
          (String v) => values.timezone = v,
        ),
        select('language', 'business.field.language', values.language, <FinOption<String>>[
          for (final AppLanguage l in AppLanguage.values) FinOption<String>(l.name, l.nativeName),
        ], (String v) => values.language = v),
        select('date_format', 'business.field.dateFormat', values.dateFormat, <FinOption<String>>[
          for (final String f in kDateFormats) FinOption<String>(f, f),
        ], (String v) => values.dateFormat = v),
      ],
    );
  }
}
