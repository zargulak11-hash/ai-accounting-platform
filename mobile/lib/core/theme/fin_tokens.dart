import 'package:material_ui/material_ui.dart';

import 'fin_theme_id.dart';

/// Every colour token of the Web design system (frontend/src/styles/index.css), same names in camelCase
/// (`--color-surface-raised` → [FinColor.surfaceRaised]). Components use these tokens only — no raw colours.
enum FinColor {
  // surfaces
  sidebar,
  canvas,
  canvasGlow,
  canvasMid,
  surface,
  surfaceFrom,
  surfaceMid,
  surfaceTo,
  surfaceRaised,
  surfaceInset,
  surfaceOverlay,
  surfaceHover,
  field,
  fieldHover,
  fieldLine,
  cream,
  creamHover,
  // document card
  document,
  documentFrom,
  documentTo,
  documentFg,
  documentMuted,
  documentAccent,
  documentDanger,
  documentLine,
  documentLink,
  documentLinkHover,
  // overlays & interaction
  tint,
  scrim,
  backdrop,
  selection,
  focus,
  // lines
  line,
  lineStrong,
  navActive,
  navActiveLine,
  navActiveFg,
  // text
  fg,
  fgNav,
  fgMuted,
  fgSubtle,
  fgTeal,
  fgInverse,
  fgOnGold,
  // brand
  brand50,
  brand100,
  brand200,
  brand300,
  brand400,
  brand500,
  brand600,
  brand700,
  brand800,
  brand900,
  brand950,
  brandPress,
  link,
  linkHover,
  brandText,
  // gold
  gold300,
  gold400,
  gold500,
  gold600,
  gold900,
  goldFill,
  goldFillHover,
  goldFillPress,
  // status
  success,
  warning,
  danger,
  dangerStrong,
  dangerHover,
  info,
  // chart (not used by Module 01/02 screens; kept for parity)
  chartMuted,
  chartLegendMuted,
  // logo (FinLogo): "FINLED" and the "IQ" gradient of the wordmark, per theme (Web --color-logo-*)
  logoWordmark,
  logoIqFrom,
  logoIqTo,
}

/// A CSS box-shadow layer. `inset` layers are drawn as a 1 px inner top highlight by the card widget, because
/// Flutter's [BoxShadow] has no inset form.
@immutable
class FinShadow {
  const FinShadow(this.dx, this.dy, this.blur, this.spread, this.color, {this.inset = false});

  final double dx;
  final double dy;
  final double blur;
  final double spread;
  final Color color;
  final bool inset;

  BoxShadow toBoxShadow() => BoxShadow(offset: Offset(dx, dy), blurRadius: blur, spreadRadius: spread, color: color);

  FinShadow lerpTo(FinShadow other, double t) => FinShadow(
    _l(dx, other.dx, t),
    _l(dy, other.dy, t),
    _l(blur, other.blur, t),
    _l(spread, other.spread, t),
    Color.lerp(color, other.color, t)!,
    inset: t < 0.5 ? inset : other.inset,
  );

  static double _l(double a, double b, double t) => a + (b - a) * t;
}

enum FinElevation { card, overlay, document, glow, glowSm }

/// Radial gradient layer of `--sidebar-art` (Emerald + Champagne only).
@immutable
class FinRadialLayer {
  const FinRadialLayer({
    required this.widthFactor,
    required this.heightFactor,
    required this.alignment,
    required this.color,
    required this.stop,
  });

  /// Ellipse size as a fraction of the box (CSS `140% 26%`).
  final double widthFactor;
  final double heightFactor;
  final Alignment alignment;
  final Color color;

  /// Where the colour fades to transparent (CSS `transparent 72%`).
  final double stop;
}

/// The design tokens of one theme, available as `FinTokens.of(context)`.
@immutable
class FinTokens extends ThemeExtension<FinTokens> {
  const FinTokens({
    required this.id,
    required this.brightness,
    required this.colors,
    required this.shadows,
    this.pageGrid,
    this.sidebarArt = const <FinRadialLayer>[],
  });

  final FinThemeId id;
  final Brightness brightness;
  final Map<FinColor, Color> colors;
  final Map<FinElevation, List<FinShadow>> shadows;

  /// Notebook grid line colour (`--color-page-grid`); null in themes 1–3 (no grid).
  final Color? pageGrid;

  /// Size of one notebook square (`--page-grid-size`).
  static const double pageGridSize = 26;

  final List<FinRadialLayer> sidebarArt;

  static FinTokens of(BuildContext context) => Theme.of(context).extension<FinTokens>()!;

  Color c(FinColor color) => colors[color]!;

  List<BoxShadow> boxShadows(FinElevation elevation) =>
      shadows[elevation]!.where((FinShadow s) => !s.inset).map((FinShadow s) => s.toBoxShadow()).toList();

  /// Colour of the inset highlight of [elevation], if it has one.
  Color? insetHighlight(FinElevation elevation) {
    for (final FinShadow shadow in shadows[elevation]!) {
      if (shadow.inset) return shadow.color;
    }
    return null;
  }

  // Shortcuts for the most used tokens.
  Color get canvas => c(FinColor.canvas);
  Color get surface => c(FinColor.surface);
  Color get surfaceRaised => c(FinColor.surfaceRaised);
  Color get surfaceInset => c(FinColor.surfaceInset);
  Color get surfaceOverlay => c(FinColor.surfaceOverlay);
  Color get field => c(FinColor.field);
  Color get fieldLine => c(FinColor.fieldLine);
  Color get line => c(FinColor.line);
  Color get lineStrong => c(FinColor.lineStrong);
  Color get fg => c(FinColor.fg);
  Color get fgNav => c(FinColor.fgNav);
  Color get fgMuted => c(FinColor.fgMuted);
  Color get fgSubtle => c(FinColor.fgSubtle);
  Color get fgTeal => c(FinColor.fgTeal);
  Color get fgInverse => c(FinColor.fgInverse);
  Color get brand400 => c(FinColor.brand400);
  Color get brand500 => c(FinColor.brand500);
  Color get brand800 => c(FinColor.brand800);
  Color get brand900 => c(FinColor.brand900);
  Color get gold400 => c(FinColor.gold400);
  Color get gold900 => c(FinColor.gold900);
  Color get link => c(FinColor.link);
  Color get success => c(FinColor.success);
  Color get warning => c(FinColor.warning);
  Color get danger => c(FinColor.danger);
  Color get info => c(FinColor.info);
  Color get tint => c(FinColor.tint);

  /// `bg-card`: 140° gradient surface-from → surface-mid (55 %) → surface-to.
  LinearGradient get cardGradient => LinearGradient(
    begin: _angle140Begin,
    end: _angle140End,
    colors: <Color>[c(FinColor.surfaceFrom), c(FinColor.surfaceMid), c(FinColor.surfaceTo)],
    stops: const <double>[0, 0.55, 1],
  );

  /// `bg-document-sheet`: 140° gradient document-from → document-to.
  LinearGradient get documentGradient => LinearGradient(
    begin: _angle140Begin,
    end: _angle140End,
    colors: <Color>[c(FinColor.documentFrom), c(FinColor.documentTo)],
  );

  /// CSS 140deg ≈ from top-left-ish to bottom-right-ish (0deg = to top, clockwise).
  static const Alignment _angle140Begin = Alignment(-0.643, -0.766);
  static const Alignment _angle140End = Alignment(0.643, 0.766);

  @override
  FinTokens copyWith({Map<FinColor, Color>? colors}) => FinTokens(
    id: id,
    brightness: brightness,
    colors: colors ?? this.colors,
    shadows: shadows,
    pageGrid: pageGrid,
    sidebarArt: sidebarArt,
  );

  /// Smooth cross-fade between themes (Web: 320 ms colour transition).
  @override
  FinTokens lerp(covariant FinTokens? other, double t) {
    if (other == null) return this;
    return FinTokens(
      id: t < 0.5 ? id : other.id,
      brightness: t < 0.5 ? brightness : other.brightness,
      colors: <FinColor, Color>{
        for (final FinColor color in FinColor.values) color: Color.lerp(colors[color], other.colors[color], t)!,
      },
      shadows: <FinElevation, List<FinShadow>>{
        for (final FinElevation e in FinElevation.values) e: _lerpShadows(shadows[e]!, other.shadows[e]!, t),
      },
      pageGrid: t < 0.5 ? pageGrid : other.pageGrid,
      sidebarArt: t < 0.5 ? sidebarArt : other.sidebarArt,
    );
  }

  static List<FinShadow> _lerpShadows(List<FinShadow> a, List<FinShadow> b, double t) {
    if (a.length != b.length) return t < 0.5 ? a : b;
    return <FinShadow>[for (int i = 0; i < a.length; i++) a[i].lerpTo(b[i], t)];
  }
}

/// Radii (index.css `--radius-*`): sm 6, md 8, lg 10, xl 12 (buttons, fields), 2xl 14 (rows), card 18.
abstract final class FinRadius {
  static const double sm = 6;
  static const double md = 8;
  static const double lg = 10;
  static const double xl = 12;
  static const double xl2 = 14;
  static const double card = 18;
}

/// Motion (index.css): `--ease-out-soft` cubic-bezier(0.22, 1, 0.36, 1); fade-in 160 ms; rise-in 220 ms;
/// theme switch 320 ms.
abstract final class FinMotion {
  static const Curve easeOutSoft = Cubic(0.22, 1, 0.36, 1);
  static const Duration fadeIn = Duration(milliseconds: 160);
  static const Duration riseIn = Duration(milliseconds: 220);
  static const Duration themeSwitch = Duration(milliseconds: 320);
  static const Duration control = Duration(milliseconds: 150);
}
