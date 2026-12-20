import 'package:material_ui/material_ui.dart';

import '../theme/fin_tokens.dart';

extension FinContext on BuildContext {
  FinTokens get tokens => FinTokens.of(this);
}

/// Type scale of the Web components (Tailwind classes → px). Letter spacing in em is converted to px.
abstract final class FinText {
  static TextStyle _s(double size, FontWeight weight, {double? height, double em = 0, Color? color}) => TextStyle(
    fontFamily: 'Inter',
    fontSize: size,
    fontWeight: weight,
    height: height == null ? null : height / size,
    letterSpacing: em * size,
    color: color,
  );

  /// PageHeader h1 (mobile: 26 px / 34 px, extra-bold, −0.02em).
  static TextStyle pageTitle(Color color) => _s(26, FontWeight.w800, height: 34, em: -0.02, color: color);

  /// CardHeader title: 17 px / 24 px bold, −0.01em.
  static TextStyle cardTitle(Color color) => _s(17, FontWeight.w700, height: 24, em: -0.01, color: color);

  static TextStyle hero(Color color) => _s(36, FontWeight.w800, height: 48, em: -0.03, color: color);
  static TextStyle statValue(Color color) => _s(25, FontWeight.w800, height: 32, em: -0.02, color: color);
  static TextStyle price(Color color) => _s(24, FontWeight.w800, height: 32, em: -0.01, color: color);

  static TextStyle s17Bold(Color color) => _s(17, FontWeight.w700, height: 24, color: color);
  static TextStyle s15Bold(Color color) => _s(15, FontWeight.w700, color: color);
  static TextStyle s16ExtraBold(Color color) => _s(16, FontWeight.w800, color: color);

  /// text-sm font-medium (form labels).
  static TextStyle label(Color color) => _s(14, FontWeight.w500, height: 20, color: color);
  static TextStyle input(Color color) => _s(14, FontWeight.w400, height: 20, color: color);

  static TextStyle s13(Color color, [FontWeight weight = FontWeight.w500]) => _s(13, weight, height: 20, color: color);
  static TextStyle s12(Color color, [FontWeight weight = FontWeight.w500]) => _s(12, weight, height: 16, color: color);
  static TextStyle s11(Color color, [FontWeight weight = FontWeight.w500]) => _s(11, weight, height: 16, color: color);

  /// text-xs (hints / errors).
  static TextStyle xs(Color color) => _s(12, FontWeight.w400, height: 16, color: color);

  static const List<FontFeature> tabular = <FontFeature>[FontFeature.tabularFigures()];
}
