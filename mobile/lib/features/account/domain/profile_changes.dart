import '../../auth/domain/user.dart';

/// Only the fields the user actually changed (PATCH /me). An emptied email is sent as null (clears it). The backend
/// stores emails lower-case, so compare that way. Port of features/account/profile-changes.ts.
/// [fullName] is already whitespace-collapsed, [email] trimmed.
Map<String, Object?> profileChanges(
  Me me, {
  required String fullName,
  required String email,
  required AppLanguage language,
}) {
  final Map<String, Object?> changes = <String, Object?>{};
  if (fullName != me.fullName) changes['full_name'] = fullName;
  final String? newEmail = email.isEmpty ? null : email;
  if (newEmail?.toLowerCase() != me.email) changes['email'] = newEmail;
  if (language != me.preferredLanguage) changes['preferred_language'] = language.name;
  return changes;
}
