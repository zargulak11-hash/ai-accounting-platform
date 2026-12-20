import '../../../core/api/json.dart';

/// Interface / account languages (contract: `tg` default, `ru`, `en`).
enum AppLanguage {
  tg,
  ru,
  en;

  static AppLanguage? tryParse(Object? value) {
    for (final AppLanguage language in values) {
      if (language.name == value) return language;
    }
    return null;
  }

  /// Language names are always shown in their own language (Web: LANGUAGE_NAMES).
  String get nativeName => switch (this) {
    AppLanguage.tg => 'Тоҷикӣ',
    AppLanguage.ru => 'Русский',
    AppLanguage.en => 'English',
  };
}

/// `businesses[]` item of `GET /me`.
class Membership {
  const Membership({
    required this.businessId,
    required this.businessName,
    required this.businessStatus,
    required this.role,
    required this.status,
  });

  factory Membership.fromJson(Json json) => Membership(
    businessId: reqString(json, 'business_id'),
    businessName: reqString(json, 'business_name'),
    businessStatus: reqString(json, 'business_status'),
    role: reqString(json, 'role'),
    status: reqString(json, 'status'),
  );

  final String businessId;
  final String businessName;

  /// `active` | `deactivated`.
  final String businessStatus;

  /// `owner` | `seller` (plain string from the backend).
  final String role;

  /// `active` | `deactivated` (deactivated = no access any more).
  final String status;
}

/// `UserResponse` (register/login) and `MeResponse` (`GET /me`, `PATCH /me` — adds `businesses`).
class Me {
  const Me({
    required this.id,
    required this.phone,
    required this.fullName,
    required this.email,
    required this.preferredLanguage,
    required this.mustChangePassword,
    required this.createdAt,
    required this.businesses,
  });

  factory Me.fromJson(Json json) => Me(
    id: reqString(json, 'id'),
    phone: reqString(json, 'phone'),
    fullName: reqString(json, 'full_name'),
    email: optString(json, 'email'),
    preferredLanguage: AppLanguage.tryParse(json['preferred_language']) ?? AppLanguage.tg,
    mustChangePassword: reqBool(json, 'must_change_password'),
    createdAt: reqString(json, 'created_at'),
    businesses: json['businesses'] is List
        ? reqList(json, 'businesses').map(Membership.fromJson).toList(growable: false)
        : const <Membership>[],
  );

  final String id;
  final String phone;
  final String fullName;
  final String? email;
  final AppLanguage preferredLanguage;
  final bool mustChangePassword;
  final String createdAt;
  final List<Membership> businesses;
}
