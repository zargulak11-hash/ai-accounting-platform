import '../../../core/validation/validators.dart';
import 'business.dart';

/// Request bodies built strictly from the documented fields (unknown fields → 422).
/// Port of frontend/src/features/business/payloads.ts.

const List<String> profileFields = <String>[
  'name',
  'legal_name',
  'registration_number',
  'tax_identification_number',
  'country_code',
  'city',
  'address',
  'phone',
  'email',
  'website',
  'logo_url',
];

/// Fields in the collapsible "More details" part of the create form.
final List<String> optionalProfileFields = profileFields.where((String f) => f != 'name').toList(growable: false);

const List<String> settingsFields = <String>['base_currency', 'timezone', 'language', 'date_format'];

/// Normalizes a form value the way the backend does (whitespace collapsed; email also trimmed).
String normalizeProfileValue(String field, String value) =>
    field == 'country_code' ? value : (field == 'email' ? value.trim() : collapseWhitespace(value));

/// The form's view of a stored business (null → "").
Map<String, String> profileFormValues(Business business) => <String, String>{
  'name': business.name,
  'legal_name': business.legalName ?? '',
  'registration_number': business.registrationNumber ?? '',
  'tax_identification_number': business.taxIdentificationNumber ?? '',
  'country_code': business.countryCode,
  'city': business.city ?? '',
  'address': business.address ?? '',
  'phone': business.phone ?? '',
  'email': business.email ?? '',
  'website': business.website ?? '',
  'logo_url': business.logoUrl ?? '',
};

/// POST /businesses: name + country + settings always; optional profile fields only when filled in.
/// [values] are already normalized.
Map<String, Object?> createBusinessPayload(Map<String, String> values) {
  final Map<String, Object?> body = <String, Object?>{
    'name': values['name'],
    'country_code': values['country_code'],
    'base_currency': values['base_currency'],
    'timezone': values['timezone'],
    'language': values['language'],
    'date_format': values['date_format'],
  };
  for (final String field in optionalProfileFields) {
    if (field == 'country_code') continue;
    final String value = values[field] ?? '';
    if (value.isNotEmpty) body[field] = value;
  }
  return body;
}

/// PATCH /businesses/{id}: only changed fields; an emptied optional field is sent as null (clears it).
/// Always carries the BUSINESS version. Returns null when nothing changed. [values] are already normalized.
Map<String, Object?>? updateBusinessPayload(Business business, Map<String, String> values) {
  final Map<String, String> stored = profileFormValues(business);
  final Map<String, Object?> body = <String, Object?>{};
  for (final String field in profileFields) {
    final String value = values[field] ?? '';
    if (value == stored[field]) continue;
    if (field == 'email' && value.toLowerCase() == stored['email']!.toLowerCase()) continue;
    if (field == 'name' || field == 'country_code') {
      body[field] = value;
    } else {
      body[field] = value.isEmpty ? null : value;
    }
  }
  if (body.isEmpty) return null;
  return <String, Object?>{...body, 'version': business.version};
}

/// PATCH /businesses/{id}/settings: changed values only + the SETTINGS version.
Map<String, Object?>? settingsPayload(BusinessSettings settings, Map<String, String> values) {
  final Map<String, Object?> body = <String, Object?>{};
  if (values['base_currency'] != settings.baseCurrency) body['base_currency'] = values['base_currency'];
  if (values['timezone'] != settings.timezone) body['timezone'] = values['timezone'];
  if (values['language'] != settings.language.name) body['language'] = values['language'];
  if (values['date_format'] != settings.dateFormat) body['date_format'] = values['date_format'];
  if (body.isEmpty) return null;
  return <String, Object?>{...body, 'version': settings.version};
}

/// The parts of a `GET /me` membership that decide what the account may open.
typedef MembershipRef = ({String businessId, String status, String businessStatus});

/// What an account may open under the product rule ONE ACCOUNT = ONE SHOP.
///
/// FRONTEND RULE ONLY: the backend still accepts several memberships per user and more than one
/// `POST /businesses` per account. This decides navigation in the app; it is not server-side enforcement.
enum ShopAccess {
  /// No membership yet: the account creates its one shop (the registration flow).
  none,

  /// Exactly one membership with access: that shop, also while the shop is deactivated (it can be restored).
  single,

  /// Exactly one membership, but the access to it was deactivated.
  accessEnded,

  /// More than one membership: the app never picks a shop silently and never offers a switcher.
  multiple,
}

/// Decision for the memberships of `GET /me`. [businessId] is set for [ShopAccess.single] and
/// [ShopAccess.accessEnded] (the one membership), null otherwise.
({ShopAccess access, String? businessId}) shopAccessFor(Iterable<MembershipRef> memberships) {
  final List<MembershipRef> all = memberships.toList(growable: false);
  if (all.isEmpty) return (access: ShopAccess.none, businessId: null);
  if (all.length > 1) return (access: ShopAccess.multiple, businessId: null);
  final MembershipRef only = all.single;
  return (access: only.status == 'active' ? ShopAccess.single : ShopAccess.accessEnded, businessId: only.businessId);
}
