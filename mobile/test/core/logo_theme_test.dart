import 'dart:math' as math;

import 'package:finlediq_mobile/core/theme/fin_brand.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_id.dart';
import 'package:finlediq_mobile/core/theme/fin_theme_sets.dart';
import 'package:finlediq_mobile/core/theme/fin_tokens.dart';
import 'package:finlediq_mobile/core/widgets/fin_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

/// The adaptive FINLEDIQ logo: "FINLED" and the "IQ" gradient come from the active theme's logo tokens (Web
/// `--color-logo-*`, scripts/logo-tokens.test.ts checks the same values), the symbol artwork is never recoloured.
void main() {
  double luminance(Color c) {
    double ch(double v) => v <= 0.04045 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  double contrast(Color a, Color b) {
    final double la = luminance(a);
    final double lb = luminance(b);
    return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
  }

  group('adaptive logo', () {
    test('the wordmark fill follows each of the five themes, not one universal colour', () {
      expect(FinThemeId.values, hasLength(5));
      for (final FinThemeId id in FinThemeId.values) {
        final FinTokens t = finTokensFor(id);
        expect(FinLogo.wordmarkColors(t), <Color>[
          t.fg,
          t.fg,
          t.c(FinColor.logoIqFrom),
          t.c(FinColor.logoIqTo),
        ], reason: id.id);
      }
      expect(FinThemeId.values.map((FinThemeId id) => finTokensFor(id).c(FinColor.logoWordmark)).toSet(), hasLength(5));
      expect(FinLogo.wordmarkStops, <double>[0, 0.745, 0.76, 1]);
    });

    test('Notebook keeps the artwork\'s original violet → blue IQ', () {
      for (final FinThemeId id in <FinThemeId>[FinThemeId.notebook]) {
        final FinTokens t = finTokensFor(id);
        expect(t.c(FinColor.logoIqFrom), FinLogo.iqFrom, reason: id.id);
        expect(t.c(FinColor.logoIqTo), FinLogo.iqTo, reason: id.id);
      }
      expect(FinLogo.iqFrom, const Color(0xFF8B3FF0));
      expect(FinLogo.iqTo, const Color(0xFF2F7BF5));
    });

    test('dark Violet and Emerald get a lighter IQ, the warm cream themes a deeper one (same hues, Web values)', () {
      for (final FinThemeId id in <FinThemeId>[FinThemeId.violet, FinThemeId.emerald]) {
        final FinTokens dark = finTokensFor(id);
        expect(dark.c(FinColor.logoIqFrom), const Color(0xFFA78BFA), reason: id.id);
        expect(dark.c(FinColor.logoIqTo), const Color(0xFF60A5FA), reason: id.id);
      }
      for (final FinThemeId id in <FinThemeId>[FinThemeId.champagne, FinThemeId.emeraldChampagne]) {
        final FinTokens t = finTokensFor(id);
        expect(t.c(FinColor.logoIqFrom), const Color(0xFF7432E0), reason: id.id);
        expect(t.c(FinColor.logoIqTo), FinBrand.blueStrong, reason: id.id);
      }
    });

    test('stays legible on the surfaces the logo sits on (sidebar / brand panel and canvas)', () {
      for (final FinThemeId id in FinThemeId.values) {
        final FinTokens t = finTokensFor(id);
        for (final FinColor surface in <FinColor>[FinColor.sidebar, FinColor.canvas]) {
          final Color bg = t.c(surface);
          final String where = '${id.id} on ${surface.name}';
          expect(contrast(t.c(FinColor.logoWordmark), bg), greaterThanOrEqualTo(7), reason: 'wordmark $where');
          expect(contrast(t.c(FinColor.logoIqFrom), bg), greaterThanOrEqualTo(3.5), reason: 'IQ start $where');
          expect(contrast(t.c(FinColor.logoIqTo), bg), greaterThanOrEqualTo(3.5), reason: 'IQ end $where');
        }
      }
    });
  });
}
