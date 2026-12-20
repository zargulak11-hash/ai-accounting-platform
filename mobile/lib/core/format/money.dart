/// Money is a decimal STRING end to end (Module 02 contract §0). Nothing here converts money to a `double`:
/// every function works on the characters of the string, so no precision is ever lost.
/// Port of frontend/src/lib/format/money.ts.
library;

final RegExp _amount = RegExp(r'^(\d+)(?:\.(\d+))?$');

/// Most integer digits the backend accepts ("The amount is too large.").
const int maxIntegerDigits = 15;

/// What the user typed → the string to send. Trims, and accepts a comma as the decimal separator (Tajik/Russian
/// keyboards) by turning the first comma into a dot. Does not validate.
String normalizeAmountInput(String raw) => raw.trim().replaceFirst(',', '.');

enum AmountProblem { format, tooLarge, decimals }

/// Checks a normalized amount against the backend rule: ≥ 0, ≤ 15 integer digits, ≤ [decimals] fraction digits.
AmountProblem? amountProblem(String value, int decimals) {
  final RegExpMatch? match = _amount.firstMatch(value);
  if (match == null) return AmountProblem.format;
  final String whole = match.group(1) ?? '';
  final String fraction = match.group(2) ?? '';
  if (whole.replaceFirst(RegExp(r'^0+(?=\d)'), '').length > maxIntegerDigits) return AmountProblem.tooLarge;
  if (fraction.length > decimals) return AmountProblem.decimals;
  return null;
}

/// Canonical form for comparisons without floats: "007.50" → "7.5", "7.00" → "7", "0.000" → "0".
String canonicalAmount(String value) {
  final String trimmed = value.trim();
  final RegExpMatch? match = _amount.firstMatch(trimmed);
  if (match == null) return trimmed;
  final String whole = (match.group(1) ?? '0').replaceFirst(RegExp(r'^0+(?=\d)'), '');
  final String fraction = (match.group(2) ?? '').replaceFirst(RegExp(r'0+$'), '');
  return fraction.isEmpty ? whole : '$whole.$fraction';
}

/// True when two decimal strings are the same amount ("7" equals "7.00").
bool sameAmount(String a, String b) => canonicalAmount(a) == canonicalAmount(b);

/// Thousands separator (narrow no-break space) and the no-break space before the currency.
const String narrowNbsp = '\u202F';
const String nbsp = '\u00A0';

String _groupThousands(String whole) {
  final StringBuffer out = StringBuffer();
  for (int i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 == 0) out.write(narrowNbsp);
    out.write(whole[i]);
  }
  return out.toString();
}

/// Display form of an API amount with its currency: "1250.50" + "TJS" → "1 250.50 TJS". The fraction digits are
/// kept exactly as the API sent them; a string that is not a plain amount is shown unchanged.
String formatMoney(String amount, String currency) {
  final RegExpMatch? match = _amount.firstMatch(amount);
  if (match == null) return '$amount $currency';
  final String whole = _groupThousands(match.group(1) ?? '0');
  final String? fraction = match.group(2);
  return '${fraction == null ? whole : '$whole.$fraction'}$nbsp$currency';
}
