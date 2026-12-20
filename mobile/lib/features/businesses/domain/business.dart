import '../../../core/api/json.dart';
import '../../auth/domain/user.dart';

/// Permission codes from `my_permissions` (contract). Check membership with [Business.can]; never compare lists.
abstract final class Permission {
  static const String businessRead = 'business:read';
  static const String businessUpdate = 'business:update';
  static const String businessSettingsUpdate = 'business_settings:update';
  static const String businessDeactivate = 'business:deactivate';
  static const String businessRestore = 'business:restore';
  static const String memberRead = 'member:read';
  static const String memberManage = 'member:manage';
  static const String productRead = 'product:read';
  static const String productManage = 'product:manage';
  static const String productCostRead = 'product_cost:read';
}

/// Business date formats accepted by the backend.
const List<String> kDateFormats = <String>['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'];

/// `BusinessResponse`.
class Business {
  const Business({
    required this.id,
    required this.name,
    required this.legalName,
    required this.registrationNumber,
    required this.taxIdentificationNumber,
    required this.countryCode,
    required this.city,
    required this.address,
    required this.phone,
    required this.email,
    required this.website,
    required this.logoUrl,
    required this.baseCurrency,
    required this.timezone,
    required this.status,
    required this.deactivatedAt,
    required this.myRole,
    required this.myPermissions,
    required this.version,
    required this.createdAt,
    required this.updatedAt,
  });

  factory Business.fromJson(Json json) => Business(
    id: reqString(json, 'id'),
    name: reqString(json, 'name'),
    legalName: optString(json, 'legal_name'),
    registrationNumber: optString(json, 'registration_number'),
    taxIdentificationNumber: optString(json, 'tax_identification_number'),
    countryCode: reqString(json, 'country_code'),
    city: optString(json, 'city'),
    address: optString(json, 'address'),
    phone: optString(json, 'phone'),
    email: optString(json, 'email'),
    website: optString(json, 'website'),
    logoUrl: optString(json, 'logo_url'),
    baseCurrency: reqString(json, 'base_currency'),
    timezone: reqString(json, 'timezone'),
    status: reqString(json, 'status'),
    deactivatedAt: optString(json, 'deactivated_at'),
    myRole: reqString(json, 'my_role'),
    myPermissions: stringList(json, 'my_permissions').toSet(),
    version: reqInt(json, 'version'),
    createdAt: reqString(json, 'created_at'),
    updatedAt: reqString(json, 'updated_at'),
  );

  final String id;
  final String name;
  final String? legalName;
  final String? registrationNumber;
  final String? taxIdentificationNumber;
  final String countryCode;
  final String? city;
  final String? address;
  final String? phone;
  final String? email;
  final String? website;
  final String? logoUrl;
  final String baseCurrency;
  final String timezone;
  final String status;
  final String? deactivatedAt;
  final String myRole;
  final Set<String> myPermissions;
  final int version;
  final String createdAt;
  final String updatedAt;

  bool get isActive => status == 'active';

  /// UI hint only (from `my_permissions`); the backend enforces every permission regardless.
  bool can(String permission) => myPermissions.contains(permission);

  /// A deactivated business is read-only: every write returns 409 BUSINESS_DEACTIVATED.
  bool canChange(String permission) => isActive && can(permission);
}

/// Item of `GET /businesses`.
class BusinessSummary {
  const BusinessSummary({
    required this.id,
    required this.name,
    required this.city,
    required this.logoUrl,
    required this.baseCurrency,
    required this.status,
    required this.myRole,
    required this.createdAt,
    required this.updatedAt,
  });

  factory BusinessSummary.fromJson(Json json) => BusinessSummary(
    id: reqString(json, 'id'),
    name: reqString(json, 'name'),
    city: optString(json, 'city'),
    logoUrl: optString(json, 'logo_url'),
    baseCurrency: reqString(json, 'base_currency'),
    status: reqString(json, 'status'),
    myRole: reqString(json, 'my_role'),
    createdAt: reqString(json, 'created_at'),
    updatedAt: reqString(json, 'updated_at'),
  );

  final String id;
  final String name;
  final String? city;
  final String? logoUrl;
  final String baseCurrency;
  final String status;
  final String myRole;
  final String createdAt;
  final String updatedAt;
}

/// `BusinessSettingsResponse` — has its OWN `version`, separate from the business.
class BusinessSettings {
  const BusinessSettings({
    required this.businessId,
    required this.baseCurrency,
    required this.timezone,
    required this.language,
    required this.dateFormat,
    required this.version,
    required this.updatedAt,
  });

  factory BusinessSettings.fromJson(Json json) => BusinessSettings(
    businessId: reqString(json, 'business_id'),
    baseCurrency: reqString(json, 'base_currency'),
    timezone: reqString(json, 'timezone'),
    language: AppLanguage.tryParse(json['language']) ?? AppLanguage.tg,
    dateFormat: reqString(json, 'date_format'),
    version: reqInt(json, 'version'),
    updatedAt: reqString(json, 'updated_at'),
  );

  final String businessId;
  final String baseCurrency;
  final String timezone;
  final AppLanguage language;
  final String dateFormat;
  final int version;
  final String updatedAt;
}

/// `GET /businesses` query (contract §3.2).
class BusinessListQuery {
  const BusinessListQuery({
    this.page = 1,
    this.pageSize = 12,
    this.q = '',
    this.status = 'active',
    this.sort = '-created_at',
  });

  final int page;
  final int pageSize;
  final String q;
  final String status;
  final String sort;

  Map<String, Object?> toQuery() => <String, Object?>{
    'page': page,
    'page_size': pageSize,
    'status': status,
    'sort': sort,
    if (q.isNotEmpty) 'q': q,
  };

  @override
  bool operator ==(Object other) =>
      other is BusinessListQuery &&
      other.page == page &&
      other.pageSize == pageSize &&
      other.q == q &&
      other.status == status &&
      other.sort == sort;

  @override
  int get hashCode => Object.hash(page, pageSize, q, status, sort);
}
