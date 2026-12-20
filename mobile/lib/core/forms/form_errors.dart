import '../api/api_error.dart';
import '../localization/translator.dart';

/// Puts backend field errors (`error.details[].field`) onto form fields (Web `applyApiFieldErrors` /
/// `applyMappedApiFieldErrors`).
///
/// [mapField] returns the form field for a backend field, or null when the form does not show it (those — and
/// `field: "request"` — are left to the form-level alert). With [translateCode], a field shows the translated
/// `errors.<CODE>` text (DUPLICATE_SKU, CATEGORY_DEACTIVATED, …) instead of the backend's English detail.
///
/// Returns an empty map when no field matched: the caller then shows a form-level alert.
Map<String, String> apiFieldErrors(
  ApiError error, {
  Set<String>? fields,
  String? Function(String field)? mapField,
  bool translateCode = false,
}) {
  final String codeKey = 'errors.${error.code}';
  final String? translated = translateCode && error.code != 'VALIDATION_ERROR' && Translator.isMessageKey(codeKey)
      ? codeKey
      : null;
  final Map<String, String> result = <String, String>{};
  error.fieldErrors().forEach((String field, String message) {
    final String? target = mapField != null ? mapField(field) : (fields!.contains(field) ? field : null);
    if (target == null) return;
    result.putIfAbsent(target, () => translated ?? message);
  });
  return result;
}

/// Field-level validation result: field → message key (or a backend message).
typedef FieldErrors = Map<String, String>;

/// Runs `problems` (field → validator result) and drops nulls.
FieldErrors collectProblems(Map<String, String?> problems) => <String, String>{
  for (final MapEntry<String, String?> entry in problems.entries)
    if (entry.value != null) entry.key: entry.value!,
};
