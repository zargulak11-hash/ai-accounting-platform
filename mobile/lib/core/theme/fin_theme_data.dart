import 'package:cupertino_ui/cupertino_ui.dart' show CupertinoPageTransitionsBuilder;
import 'package:material_ui/material_ui.dart';

import 'fin_theme_id.dart';
import 'fin_theme_sets.dart';
import 'fin_tokens.dart';

/// Builds Flutter's [ThemeData] from one FINLEDIQ token set. Interface text uses Inter everywhere (the approved
/// font: its Cyrillic covers the full Tajik alphabet Ғғ Ӣӣ Ққ Ӯӯ Ҳҳ Ҷҷ).
ThemeData buildFinTheme(FinThemeId id) {
  final FinTokens t = finTokensFor(id);
  final bool dark = t.brightness == Brightness.dark;
  final ColorScheme scheme = ColorScheme(
    brightness: t.brightness,
    primary: t.brand400,
    onPrimary: t.fgInverse,
    secondary: t.c(FinColor.goldFill),
    onSecondary: t.c(FinColor.fgOnGold),
    error: t.danger,
    onError: t.fgInverse,
    surface: t.surface,
    onSurface: t.fg,
    onSurfaceVariant: t.fgMuted,
    outline: t.lineStrong,
    outlineVariant: t.line,
    surfaceContainerHighest: t.surfaceRaised,
    surfaceContainerHigh: t.surfaceOverlay,
    surfaceContainer: t.surface,
    surfaceContainerLow: t.surface,
    surfaceContainerLowest: t.canvas,
    scrim: t.c(FinColor.scrim),
    shadow: const Color(0xFF000000),
  );

  final TextTheme base = (dark ? Typography.material2021().white : Typography.material2021().black).apply(
    fontFamily: 'Inter',
    bodyColor: t.fg,
    displayColor: t.fg,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: t.brightness,
    colorScheme: scheme,
    fontFamily: 'Inter',
    textTheme: base,
    scaffoldBackgroundColor: const Color(0x00000000),
    canvasColor: t.surfaceOverlay,
    dividerColor: t.line,
    splashFactory: InkSparkle.splashFactory,
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: <TargetPlatform, PageTransitionsBuilder>{
        TargetPlatform.android: FinPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.fuchsia: FinPageTransitionsBuilder(),
        TargetPlatform.linux: FinPageTransitionsBuilder(),
        TargetPlatform.windows: FinPageTransitionsBuilder(),
        TargetPlatform.macOS: FinPageTransitionsBuilder(),
      },
    ),
    highlightColor: t.tint.withValues(alpha: 0.04),
    splashColor: t.tint.withValues(alpha: 0.06),
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: t.brand400,
      selectionColor: t.c(FinColor.selection),
      selectionHandleColor: t.brand400,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: t.brand400),
    iconTheme: IconThemeData(color: t.fgNav),
    appBarTheme: AppBarTheme(
      backgroundColor: const Color(0x00000000),
      surfaceTintColor: const Color(0x00000000),
      foregroundColor: t.fg,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: 'Inter', fontSize: 17, fontWeight: FontWeight.w700, color: t.fg),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: t.surfaceOverlay,
      surfaceTintColor: const Color(0x00000000),
      modalBarrierColor: t.c(FinColor.backdrop),
      showDragHandle: true,
      dragHandleColor: t.lineStrong,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(FinRadius.card))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: t.surfaceOverlay,
      surfaceTintColor: const Color(0x00000000),
      barrierColor: t.c(FinColor.backdrop),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(FinRadius.card),
        side: BorderSide(color: t.line),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: t.surfaceOverlay,
      behavior: SnackBarBehavior.floating,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(FinRadius.xl2),
        side: BorderSide(color: t.line),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: t.c(FinColor.sidebar),
      surfaceTintColor: const Color(0x00000000),
      indicatorColor: t.c(FinColor.navActive),
      indicatorShape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(FinRadius.lg),
        side: BorderSide(color: t.c(FinColor.navActiveLine)),
      ),
      height: 68,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (Set<WidgetState> states) => TextStyle(
          fontFamily: 'Inter',
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w600,
          color: states.contains(WidgetState.selected) ? t.fg : t.fgNav,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (Set<WidgetState> states) =>
            IconThemeData(size: 21, color: states.contains(WidgetState.selected) ? t.c(FinColor.navActiveFg) : t.fgNav),
      ),
    ),
    extensions: <ThemeExtension<dynamic>>[t],
  );
}

/// Page change in the Web motion language (`animate-rise-in`, ease-out-soft), sized for a full screen: the new page
/// fades in while rising 18 px; the page underneath fades back a little. With reduced motion the
/// route's animations still run but are not drawn as movement (opacity only).
class FinPageTransitionsBuilder extends PageTransitionsBuilder {
  const FinPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final bool reduce = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final Animation<double> enter = CurvedAnimation(
      parent: animation,
      curve: FinMotion.easeOutSoft,
      reverseCurve: Curves.easeInCubic,
    );
    final Animation<double> under = CurvedAnimation(parent: secondaryAnimation, curve: FinMotion.easeOutSoft);
    return AnimatedBuilder(
      animation: Listenable.merge(<Listenable>[enter, under]),
      child: child,
      builder: (BuildContext context, Widget? child) => Opacity(
        opacity: enter.value * (1 - 0.35 * under.value),
        child: Transform.translate(offset: Offset(0, reduce ? 0 : 18 * (1 - enter.value)), child: child),
      ),
    );
  }
}
