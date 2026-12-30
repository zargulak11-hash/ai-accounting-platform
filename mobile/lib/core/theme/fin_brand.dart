import 'package:material_ui/material_ui.dart';

/// FINLEDIQ brand palette: the violet / white identity of the public website, value for value from the shared
/// `--fq-*` tokens in frontend/src/styles/index.css (Web worktree). The Violet theme (fin_theme_sets.dart) is built
/// only from these colours, so the app and the website use one source. Do not use them directly in widgets: use
/// the active theme's tokens (FinColor) so every theme keeps working.
abstract final class FinBrand {
  static const Color violet = Color(0xFF6D4AFF); // primary
  static const Color violetBright = Color(0xFF7C5CFF);
  static const Color indigo = Color(0xFF5B5BFF);
  static const Color violetDeep = Color(0xFF5B3DF5); // pressed, violet text
  static const Color purple = Color(0xFF8B5CF6); // secondary violet
  static const Color lilac = Color(0xFFA78BFA);
  static const Color lilacSoft = Color(0xFFC4B5FD);
  static const Color violetDark = Color(0xFF5B2BD9);
  static const Color violetInk = Color(0xFF3D2FC2);

  static const Color blue = Color(0xFF3B82F6); // accent
  static const Color blueMid = Color(0xFF4F6BFF);
  static const Color blueStrong = Color(0xFF2563EB);
  static const Color blueSoft = Color(0xFF93C5FD);
  static const Color blueWash = Color(0xFFDBE7FF);

  static const Color ink = Color(0xFF0F1638); // primary text
  static const Color inkSoft = Color(0xFF1B2150);
  static const Color text2 = Color(0xFF4A5278); // secondary text
  static const Color text3 = Color(0xFF555D82);
  static const Color textMuted = Color(0xFF6B7396);
  static const Color textSubtle = Color(0xFF9AA0BD);

  static const Color white = Color(0xFFFFFFFF);
  static const Color canvas = Color(0xFFFBFBFF);
  static const Color canvasSoft = Color(0xFFF5F2FF);
  static const Color surfaceViolet = Color(0xFFF1EDFF); // light violet surface
  static const Color surfaceSoft = Color(0xFFF6F4FF);
  static const Color surfaceWash = Color(0xFFEDE7FF);
  static const Color line = Color(0xFFEFEDFA);
  static const Color line2 = Color(0xFFEBE8F8);
  static const Color lineStrong = Color(0xFFDCD6FB);

  static const Color success = Color(0xFF059669);
  static const Color successText = Color(0xFF0B7A50);
  static const Color warning = Color(0xFFD97706);
  static const Color warningText = Color(0xFFA15C00);
  static const Color danger = Color(0xFFF43F5E);
  static const Color dangerText = Color(0xFFBE123C);
  static const Color dangerStrong = Color(0xFF9F1239);
  static const Color dangerHover = Color(0xFFE11D48);

  // Logo "IQ" accent (Web --fq-logo-iq-*). The artwork's own violet → blue, and two tints of the same hues for
  // surfaces where the original reads too dim or too light. The lighter pair is for dark surfaces (Emerald); the
  // deeper pair is for warm cream surfaces (Champagne Gold, Emerald + Champagne). The symbol artwork is never
  // recoloured.
  static const Color logoIqFrom = Color(0xFF8B3FF0);
  static const Color logoIqTo = Color(0xFF2F7BF5);
  static const Color logoIqLightFrom = lilac;
  static const Color logoIqLightTo = Color(0xFF60A5FA);
  static const Color logoIqDeepFrom = Color(0xFF7432E0);
  static const Color logoIqDeepTo = blueStrong;
}
