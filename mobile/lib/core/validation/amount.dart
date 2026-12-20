import '../format/money.dart';

/// Price field rule (Web: products/schemas.ts amountSchema). Returns a message key or null.
/// Selling price: required, ≤ 2 decimals. Purchase price: optional, ≤ 4 decimals.
String? amountFieldProblem(String raw, {required int decimals, required bool required}) {
  final String value = normalizeAmountInput(raw);
  if (value.isEmpty) return required ? 'validation.required' : null;
  return switch (amountProblem(value, decimals)) {
    AmountProblem.format => 'validation.amount.format',
    AmountProblem.tooLarge => 'validation.amount.tooLarge',
    AmountProblem.decimals => decimals == 2 ? 'validation.amount.decimals2' : 'validation.amount.decimals4',
    null => null,
  };
}
