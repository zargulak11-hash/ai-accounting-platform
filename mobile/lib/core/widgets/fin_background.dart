import 'package:material_ui/material_ui.dart';

import '../theme/fin_tokens.dart';
import 'fin_context.dart';

/// The page background of the Web `body`: canvas colour, a radial light at the top
/// (130% 75% at 62% 0%: canvas-glow 0% → canvas-mid 48% → transparent 100%) and — only in Mathematics
/// Notebook — the squared-paper grid on top (1 px lines of `--color-page-grid` every 26 px).
class FinBackground extends StatelessWidget {
  const FinBackground({super.key, required this.child, this.sidebarArt = false, this.surface});

  final Widget child;

  /// Also paint the Emerald + Champagne `--sidebar-art` (navigation surfaces).
  final bool sidebarArt;

  /// Paint this solid colour instead of the canvas + top light (e.g. the `sidebar` surface of the auth panel).
  final Color? surface;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return CustomPaint(
      painter: _BackgroundPainter(
        canvas: surface ?? t.canvas,
        glow: surface ?? t.c(FinColor.canvasGlow),
        mid: surface ?? t.c(FinColor.canvasMid),
        grid: t.pageGrid,
        art: sidebarArt ? t.sidebarArt : const <FinRadialLayer>[],
      ),
      child: child,
    );
  }
}

class _BackgroundPainter extends CustomPainter {
  _BackgroundPainter({
    required this.canvas,
    required this.glow,
    required this.mid,
    required this.grid,
    required this.art,
  });

  final Color canvas;
  final Color glow;
  final Color mid;
  final Color? grid;
  final List<FinRadialLayer> art;

  @override
  void paint(Canvas c, Size size) {
    final Rect rect = Offset.zero & size;
    c.drawRect(rect, Paint()..color = canvas);

    // radial-gradient(130% 75% at 62% 0%, …): an ellipse 1.3 × width by 0.75 × height centred at (62 %, 0).
    final Offset centre = Offset(size.width * 0.62, 0);
    final double rx = size.width * 1.3;
    final double ry = (size.height * 0.75).clamp(1, double.infinity);
    c.save();
    c.translate(centre.dx, centre.dy);
    c.scale(1, ry / rx);
    c.drawCircle(
      Offset.zero,
      rx,
      Paint()
        ..shader = RadialGradient(
          colors: <Color>[glow, mid, mid.withValues(alpha: 0)],
          stops: const <double>[0, 0.48, 1],
        ).createShader(Rect.fromCircle(center: Offset.zero, radius: rx)),
    );
    c.restore();

    for (final FinRadialLayer layer in art) {
      final double lrx = size.width * layer.widthFactor;
      final double lry = (size.height * layer.heightFactor).clamp(1, double.infinity);
      final Offset at = layer.alignment.alongSize(size);
      c.save();
      c.translate(at.dx, at.dy);
      c.scale(1, lry / lrx);
      c.drawCircle(
        Offset.zero,
        lrx,
        Paint()
          ..shader = RadialGradient(
            colors: <Color>[layer.color, layer.color.withValues(alpha: 0)],
            stops: <double>[0, layer.stop],
          ).createShader(Rect.fromCircle(center: Offset.zero, radius: lrx)),
      );
      c.restore();
    }

    final Color? gridColor = grid;
    if (gridColor != null) {
      final Paint line = Paint()
        ..color = gridColor
        ..strokeWidth = 1;
      const double step = FinTokens.pageGridSize;
      // CSS: linear-gradient(to right, grid 1px, transparent 1px) → a 1 px line at the start of every square.
      for (double x = 0; x < size.width; x += step) {
        c.drawRect(Rect.fromLTWH(x, 0, 1, size.height), line);
      }
      for (double y = 0; y < size.height; y += step) {
        c.drawRect(Rect.fromLTWH(0, y, size.width, 1), line);
      }
    }
  }

  @override
  bool shouldRepaint(_BackgroundPainter old) =>
      old.canvas != canvas || old.glow != glow || old.mid != mid || old.grid != grid || old.art != art;
}
