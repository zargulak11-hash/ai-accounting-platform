/// Client-side validation that mirrors the backend rules (ports of the Web Zod schemas:
/// lib/validation/{password,phone}.ts, features/*/schemas.ts). Every function returns a MESSAGE KEY (translated
/// by the caller) or null. The backend stays the final authority; its field errors are shown too.
library;

// ------------------------------------------------------------------------------------------------ helpers

/// Python `len()` counts code points, so do we.
int codePointLength(String value) => value.runes.length;

/// Whitespace collapsed to single spaces, ends trimmed (backend normalization for names).
String collapseWhitespace(String value) => value.split(RegExp(r'\s+')).where((String s) => s.isNotEmpty).join(' ');

// ------------------------------------------------------------------------------------------------ password

const int passwordMinLength = 8;
const int passwordMaxLength = 128;

/// Transport limit of the backend `Password` field type (before the policy is applied).
const int passwordFieldMaxLength = 256;

/// Mirrors backend `password_problem`, in the same order.
String? passwordProblem(String password, [String? phone]) {
  final int length = codePointLength(password);
  if (length < passwordMinLength) return 'validation.password.tooShort';
  if (length > passwordMaxLength) return 'validation.password.tooLong';
  if (password.trim() != password || password.trim().isEmpty) return 'validation.password.spaces';
  if (password.runes.toSet().length < 3) return 'validation.password.tooSimple';
  if (phone != null && phone.isNotEmpty) {
    final String digits = phone.replaceAll(RegExp(r'\D'), '');
    if (digits.endsWith(password)) return 'validation.password.isPhone';
  }
  return null;
}

/// Existing password field (sign-in, current password): presence and transport size only.
String? existingPasswordProblem(String value) {
  if (value.isEmpty) return 'validation.required';
  if (codePointLength(value) > passwordFieldMaxLength) return 'validation.password.tooLong';
  return null;
}

// ------------------------------------------------------------------------------------------------ phone

final RegExp _phoneSeparators = RegExp(r'[\s\-().]');
final RegExp _e164 = RegExp(r'^\+[1-9][0-9]{7,14}$');

const String defaultPhonePrefix = '+992 ';

/// Mirrors backend `normalize_login_phone`: separators removed, leading "00" → "+", must be E.164.
String? normalizeLoginPhone(String value) {
  String phone = value.replaceAll(_phoneSeparators, '');
  if (phone.startsWith('00')) phone = '+${phone.substring(2)}';
  return _e164.hasMatch(phone) ? phone : null;
}

/// Registration phone: required, normalizable to E.164.
String? loginPhoneProblem(String value) {
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return 'validation.required';
  return normalizeLoginPhone(trimmed) == null ? 'validation.phone.format' : null;
}

/// Sign-in phone: the backend accepts any 1–32 characters and answers INVALID_CREDENTIALS itself.
String? signInPhoneProblem(String value) {
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return 'validation.required';
  return trimmed.length > 32 ? 'validation.phone.format' : null;
}

// ------------------------------------------------------------------------------------------------ people

/// Backend FullName: whitespace collapsed, 2–120 characters.
String? fullNameProblem(String value) {
  final int length = codePointLength(collapseWhitespace(value));
  if (length == 0) return 'validation.required';
  return length < 2 || length > 120 ? 'validation.fullName.length' : null;
}

final RegExp _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

/// Optional email: "" clears it; ≤ 254 characters; basic shape (the backend's EmailStr decides).
String? optionalEmailProblem(String value) {
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return null;
  if (trimmed.length > 254) return 'validation.email.tooLong';
  return _email.hasMatch(trimmed) ? null : 'validation.email.format';
}

// ------------------------------------------------------------------------------------------------ business

final RegExp _identifier = RegExp(r'^[0-9A-Za-z \-./]+$');
final RegExp _alnum = RegExp(r'[0-9A-Za-z]');
final RegExp _contactPhone = RegExp(r'^\+?[0-9 ()\-.]+$');

String? businessNameProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  if (collapsed.isEmpty) return 'validation.required';
  final int length = codePointLength(collapsed);
  return length < 2 || length > 200 ? 'validation.businessName.length' : null;
}

String? optionalTextProblem(String value, int max) =>
    codePointLength(collapseWhitespace(value)) > max ? 'validation.tooLong' : null;

/// Registration / tax number: ≤ 64 of letters, digits, space, "-./", with at least one letter or digit.
String? identifierProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  if (collapsed.isEmpty) return null;
  if (codePointLength(collapsed) > 64) return 'validation.tooLong';
  return !_identifier.hasMatch(collapsed) || !_alnum.hasMatch(collapsed) ? 'validation.identifier' : null;
}

/// Business contact phone: ≤ 32 of "+0-9 ()-." with at least 6 digits.
String? contactPhoneProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  if (collapsed.isEmpty) return null;
  if (codePointLength(collapsed) > 32) return 'validation.tooLong';
  final int digits = collapsed.replaceAll(RegExp(r'\D'), '').length;
  return !_contactPhone.hasMatch(collapsed) || digits < 6 ? 'validation.contactPhone' : null;
}

/// Same acceptance rule as the backend's _check_url (scheme added when missing, http/https only, ≤ 2048).
bool isAcceptableUrl(String value) {
  final String candidate = value.contains('://') ? value : 'https://$value';
  final Uri? uri = Uri.tryParse(candidate);
  if (uri == null) return false;
  return (uri.scheme == 'http' || uri.scheme == 'https') && uri.host.isNotEmpty && candidate.length <= 2048;
}

String? webAddressProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  return collapsed.isNotEmpty && !isAcceptableUrl(collapsed) ? 'validation.url' : null;
}

/// Backend comparison for deactivation: whitespace collapsed, case-insensitive.
bool confirmationMatches(String typed, String businessName) =>
    typed.trim().isNotEmpty && collapseWhitespace(typed).toLowerCase() == businessName.toLowerCase();

// ------------------------------------------------------------------------------------------------ catalog

const int maxBarcodes = 10;
const int productNameMax = 200;
const int descriptionMax = 2000;
const int skuMax = 64;
const int categoryNameMax = 100;

final RegExp barcodePattern = RegExp(r'^[!-~]{1,64}$');
final RegExp _sku = RegExp(r'^[0-9A-Za-z\-_./]+$');

/// A scanned/typed barcode → its trimmed form, or null when it does not match the backend format.
String? cleanBarcode(String raw) {
  final String value = raw.trim();
  return barcodePattern.hasMatch(value) ? value : null;
}

String? productNameProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  if (collapsed.isEmpty) return 'validation.required';
  final int length = codePointLength(collapsed);
  return length < 2 || length > productNameMax ? 'validation.productName.length' : null;
}

String? descriptionProblem(String value) =>
    codePointLength(value.trim()) > descriptionMax ? 'validation.description.length' : null;

String? skuProblem(String value) {
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return null;
  return codePointLength(trimmed) > skuMax || !_sku.hasMatch(trimmed) ? 'validation.sku.format' : null;
}

/// Barcode row in the create form: empty rows are ignored on submit.
String? barcodeRowProblem(String value) {
  final String trimmed = value.trim();
  return trimmed.isNotEmpty && !barcodePattern.hasMatch(trimmed) ? 'validation.barcode.format' : null;
}

/// Single barcode input on the product page: required.
String? barcodeInputProblem(String value) {
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return 'validation.required';
  return barcodePattern.hasMatch(trimmed) ? null : 'validation.barcode.format';
}

/// Characters whose case-folded form (Python `str.casefold()`, JS `toUpperCase().toLowerCase()`) is longer than
/// one code point. Dart's `toUpperCase()` does not apply these special casings ("ß" stays "ß"), so they are listed
/// explicitly: rune → folded length. Covers the Latin ligatures and letters, Armenian ligatures and the common
/// Greek cases; the backend remains the final authority for anything rarer.
const Map<int, int> _foldExpansions = <int, int>{
  0x00DF: 2, // ß → ss
  0x1E9E: 2, // ẞ → ss
  0x0130: 2, // İ → i̇
  0x0149: 2, // ŉ → ʼn
  0x01F0: 2, // ǰ
  0x0390: 3, // ΐ
  0x03B0: 3, // ΰ
  0x0587: 2, // և → եւ
  0x1E96: 2, 0x1E97: 2, 0x1E98: 2, 0x1E99: 2, 0x1E9A: 2, // ẖ ẗ ẘ ẙ ẚ
  0xFB00: 2, 0xFB01: 2, 0xFB02: 2, 0xFB03: 3, 0xFB04: 3, 0xFB05: 2, 0xFB06: 2, // ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ
  0xFB13: 2, 0xFB14: 2, 0xFB15: 2, 0xFB16: 2, 0xFB17: 2, // Armenian ligatures
};

/// Length of the case-folded form in code points (for the category-name rule).
int foldedLength(String value) {
  int length = 0;
  for (final int rune in value.runes) {
    if (rune >= 0x1F80 && rune <= 0x1FAF) {
      length += 2; // Greek letters with ypogegrammeni fold to two code points.
    } else {
      length += _foldExpansions[rune] ?? 1;
    }
  }
  return length;
}

String? categoryNameProblem(String value) {
  final String collapsed = collapseWhitespace(value);
  if (collapsed.isEmpty) return 'validation.required';
  final int length = codePointLength(collapsed);
  if (length < 2 || length > categoryNameMax) return 'validation.categoryName.length';
  if (foldedLength(collapsed) > categoryNameMax) return 'validation.categoryName.folded';
  return null;
}
