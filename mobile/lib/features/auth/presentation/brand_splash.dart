import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/fin_brand.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_page.dart';

/// The animated FINLEDIQ start screen, shown while the saved session is restored and `/me` loads.
///
/// Its first frame is exactly the native Android launch screen (android/app/src/main/res: `finlediq_splash` colour,
/// `launch_logo` symbol 120 dp wide, centred on the whole screen), so the hand-over from Android to Flutter shows no
/// change. From there the splash plays once ([_introDuration]): a violet / blue light rises behind the symbol, the
/// symbol settles slightly larger, the FINLEDIQ wordmark fades up beneath it and a slim light line starts to glide
/// (only if loading is still going on). A slow, quiet loop then keeps the light breathing. With reduced motion the
/// final state is shown at once and nothing loops.
class BrandSplash extends StatefulWidget {
  const BrandSplash({super.key, required this.semanticsLabel});

  /// Read out instead of the artwork (e.g. "Loading…").
  final String semanticsLabel;

  /// Splash background: deep violet-navy (Android `@color/finlediq_splash`).
  static const Color base = Color(0xFF0C0A2B);

  /// Width of the logo symbol: Android's `launch_logo.png` (360 px at xxhdpi = 120 dp), artwork ratio 357 × 272.
  static const double markWidth = 120;
  static const double markHeight = markWidth * 272 / 357;

  @override
  State<BrandSplash> createState() => _BrandSplashState();
}

const Duration _introDuration = Duration(milliseconds: 1100);
const Duration _loopDuration = Duration(milliseconds: 2800);

/// Wordmark height (artwork ratio 570 × 83) and its distance below the symbol.
const double _wordHeight = 20;
const double _wordGap = 30;
const double _lineGap = 34;
const double _lineWidth = 72;

class _BrandSplashState extends State<BrandSplash> with TickerProviderStateMixin {
  late final AnimationController _intro = AnimationController(vsync: this, duration: _introDuration);
  late final AnimationController _loop = AnimationController(vsync: this, duration: _loopDuration);

  late final Animation<double> _glow = CurvedAnimation(
    parent: _intro,
    curve: const Interval(0, 0.7, curve: FinMotion.easeOutSoft),
  );
  late final Animation<double> _settle = CurvedAnimation(
    parent: _intro,
    curve: const Interval(0, 0.75, curve: FinMotion.easeOutSoft),
  );
  late final Animation<double> _word = CurvedAnimation(
    parent: _intro,
    curve: const Interval(0.25, 0.8, curve: FinMotion.easeOutSoft),
  );
  late final Animation<double> _line = CurvedAnimation(parent: _intro, curve: const Interval(0.55, 1));

  Brightness? _appBrightness;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _appBrightness = Theme.of(context).brightness;
    if (_intro.isAnimating || _intro.isCompleted) return;
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      _intro.value = 1;
    } else {
      _intro.forward();
      _loop.repeat();
    }
  }

  @override
  void dispose() {
    // Pages without an app bar set no status-bar style of their own: give back the style that suits the app theme,
    // as an app bar would, so the light icons used on this dark screen do not stay on a light page.
    SystemChrome.setSystemUIOverlayStyle(
      _appBrightness == Brightness.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
    );
    _intro.dispose();
    _loop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: const Color(0x00000000)),
      // A Scaffold (not a plain box): app-wide notices such as "session ended" are SnackBars and need one to show
      // on. It stays outside the Semantics below, so such a notice is still read out.
      child: Scaffold(
        backgroundColor: BrandSplash.base,
        body: Semantics(
          label: widget.semanticsLabel,
          container: true,
          excludeSemantics: true,
          child: Stack(
            fit: StackFit.expand,
            children: <Widget>[
              RepaintBoundary(
                child: CustomPaint(
                  painter: _BackdropPainter(glow: _glow, loop: _loop),
                ),
              ),
              // The symbol is centred on the whole screen, like the native splash (no safe-area shift).
              Center(
                child: AnimatedBuilder(
                  animation: _settle,
                  builder: (BuildContext context, Widget? child) =>
                      Transform.scale(scale: 1 + 0.05 * _settle.value, child: child),
                  child: const FinLogoMark(size: BrandSplash.markHeight),
                ),
              ),
              Center(
                child: Transform.translate(
                  offset: const Offset(0, BrandSplash.markHeight / 2 + _wordGap + _wordHeight / 2),
                  child: AnimatedBuilder(
                    animation: _word,
                    builder: (BuildContext context, Widget? child) => Opacity(
                      opacity: _word.value,
                      child: Transform.translate(offset: Offset(0, 10 * (1 - _word.value)), child: child),
                    ),
                    child: const _Wordmark(),
                  ),
                ),
              ),
              Center(
                child: Transform.translate(
                  offset: const Offset(0, BrandSplash.markHeight / 2 + _wordGap + _wordHeight + _lineGap),
                  child: FadeTransition(
                    opacity: _line,
                    child: RepaintBoundary(
                      child: CustomPaint(
                        size: const Size(_lineWidth, 2),
                        painter: _GlideLinePainter(loop: _loop),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The artwork's own FINLEDIQ lettering in white, "IQ" in the light violet → blue used on dark surfaces.
class _Wordmark extends StatelessWidget {
  const _Wordmark();

  @override
  Widget build(BuildContext context) => SizedBox(
    height: _wordHeight,
    width: _wordHeight * 570 / 83,
    child: ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (Rect bounds) => const LinearGradient(
        colors: <Color>[FinBrand.white, FinBrand.white, FinBrand.logoIqLightFrom, FinBrand.logoIqLightTo],
        stops: FinLogo.wordmarkStops,
      ).createShader(bounds),
      child: Image.asset(FinLogo.wordmarkAsset, fit: BoxFit.fill, filterQuality: FilterQuality.medium),
    ),
  );
}

/// Soft violet light from the top left, blue light from the bottom right, a halo behind the symbol and two faint
/// light arcs. Everything fades in with [glow]; [loop] lets the halo breathe and the arcs drift a little.
class _BackdropPainter extends CustomPainter {
  _BackdropPainter({required this.glow, required this.loop})
    : super(repaint: Listenable.merge(<Listenable>[glow, loop]));

  final Animation<double> glow;
  final Animation<double> loop;

  static const Color _violet = Color(0xFF6D3BFF);
  static const Color _blue = Color(0xFF2F7BF5);
  static const Color _halo = Color(0xFF5B5BFF);

  @override
  void paint(Canvas canvas, Size size) {
    final double g = glow.value;
    if (g <= 0) return;
    final double wave = math.sin(loop.value * 2 * math.pi);
    final double longest = math.max(size.width, size.height);
    final Rect all = Offset.zero & size;

    void light(Offset center, double radius, Color color, double alpha) {
      canvas.drawRect(
        all,
        Paint()
          ..shader = RadialGradient(
            colors: <Color>[
              color.withValues(alpha: alpha * g),
              color.withValues(alpha: 0),
            ],
          ).createShader(Rect.fromCircle(center: center, radius: radius)),
      );
    }

    light(Offset(size.width * 0.08, size.height * 0.04), longest * 0.75, _violet, 0.42);
    light(Offset(size.width * 0.96, size.height * 0.98), longest * 0.7, _blue, 0.3);
    final Offset center = size.center(Offset.zero);
    light(center, BrandSplash.markWidth * (1.35 + 0.05 * wave), _halo, 0.34 + 0.06 * wave);

    final Paint arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    final double drift = 6 * wave;
    arc.shader = LinearGradient(
      colors: <Color>[
        _violet.withValues(alpha: 0),
        _violet.withValues(alpha: 0.5 * g),
        _violet.withValues(alpha: 0),
      ],
    ).createShader(all);
    canvas.drawPath(
      Path()
        ..moveTo(-20, size.height * 0.62 + drift)
        ..quadraticBezierTo(size.width * 0.45, size.height * 0.38 + drift, size.width + 20, size.height * 0.02),
      arc,
    );
    arc.shader = LinearGradient(
      colors: <Color>[
        _blue.withValues(alpha: 0),
        _blue.withValues(alpha: 0.42 * g),
        _blue.withValues(alpha: 0),
      ],
    ).createShader(all);
    canvas.drawPath(
      Path()
        ..moveTo(size.width * 0.3, size.height + 20)
        ..quadraticBezierTo(size.width * 0.62, size.height * 0.72 - drift, size.width + 20, size.height * 0.56 - drift),
      arc,
    );
  }

  @override
  bool shouldRepaint(_BackdropPainter oldDelegate) => oldDelegate.glow != glow || oldDelegate.loop != loop;
}

/// A slim track with a violet → blue light gliding across it, in place of a spinner.
class _GlideLinePainter extends CustomPainter {
  _GlideLinePainter({required this.loop}) : super(repaint: loop);

  final Animation<double> loop;

  @override
  void paint(Canvas canvas, Size size) {
    final RRect track = RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(size.height));
    canvas.drawRRect(track, Paint()..color = const Color(0x1FFFFFFF));
    final double segment = size.width * 0.45;
    final double t = Curves.easeInOutSine.transform(loop.value);
    final double left = -segment + (size.width + segment) * t;
    final Rect glide = Rect.fromLTWH(left, 0, segment, size.height);
    canvas
      ..save()
      ..clipRRect(track)
      ..drawRect(
        glide,
        Paint()
          ..shader = const LinearGradient(
            colors: <Color>[Color(0x00A78BFA), FinBrand.lilac, Color(0xFF60A5FA), Color(0x0060A5FA)],
            stops: <double>[0, 0.35, 0.7, 1],
          ).createShader(glide),
      )
      ..restore();
  }

  @override
  bool shouldRepaint(_GlideLinePainter oldDelegate) => oldDelegate.loop != loop;
}
