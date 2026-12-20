import 'package:material_ui/material_ui.dart';

import '../theme/fin_tokens.dart';
import 'fin_context.dart';

/// Button variants of the Web (components/ui/button-classes.ts).
enum FinButtonVariant { primary, secondary, ghost, gold, cream, link, documentLink, danger }

/// Sizes: sm 34 px (radius 8, 13 px), md 45 px (radius 12, 14 px), lg 48 px (radius 12, 15 px),
/// icon 38 px square (radius 10), inline (text only).
enum FinButtonSize { sm, md, lg, icon, inline }

class FinButton extends StatelessWidget {
  const FinButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = FinButtonVariant.primary,
    this.size = FinButtonSize.md,
    this.icon,
    this.trailingIcon,
    this.loading = false,
    this.fullWidth = false,
    this.foreground,
    this.tooltip,
  });

  /// Icon-only button.
  const FinButton.icon({
    super.key,
    required IconData this.icon,
    required this.onPressed,
    required String this.tooltip,
    this.variant = FinButtonVariant.ghost,
    this.foreground,
    this.loading = false,
  }) : label = '',
       size = FinButtonSize.icon,
       trailingIcon = null,
       fullWidth = false;

  final String label;
  final VoidCallback? onPressed;
  final FinButtonVariant variant;
  final FinButtonSize size;
  final IconData? icon;
  final IconData? trailingIcon;
  final bool loading;
  final bool fullWidth;

  /// Overrides the text/icon colour (e.g. danger-tinted ghost buttons).
  final Color? foreground;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final bool disabled = onPressed == null || loading;

    final ({Color bg, Color fg, Color? pressed, FontWeight weight}) style = switch (variant) {
      FinButtonVariant.primary => (
        bg: disabled && !loading ? t.brand800 : t.brand400,
        fg: disabled && !loading ? t.fgSubtle : t.fgInverse,
        pressed: t.c(FinColor.brandPress),
        weight: FontWeight.w700,
      ),
      FinButtonVariant.secondary => (
        bg: t.field,
        fg: disabled ? t.fgSubtle : t.fg,
        pressed: t.c(FinColor.surfaceHover),
        weight: FontWeight.w600,
      ),
      FinButtonVariant.ghost => (
        bg: const Color(0x00000000),
        fg: disabled ? t.fgSubtle : t.fgNav,
        pressed: t.tint.withValues(alpha: 0.06),
        weight: FontWeight.w600,
      ),
      FinButtonVariant.gold => (
        bg: t.c(FinColor.goldFill),
        fg: t.c(FinColor.fgOnGold),
        pressed: t.c(FinColor.goldFillPress),
        weight: FontWeight.w700,
      ),
      FinButtonVariant.cream => (
        bg: t.c(FinColor.cream),
        fg: t.fgInverse,
        pressed: t.c(FinColor.cream),
        weight: FontWeight.w600,
      ),
      FinButtonVariant.link => (
        bg: const Color(0x00000000),
        fg: disabled ? t.fgSubtle : t.link,
        pressed: null,
        weight: FontWeight.w600,
      ),
      FinButtonVariant.documentLink => (
        bg: const Color(0x00000000),
        fg: t.c(FinColor.documentLink),
        pressed: null,
        weight: FontWeight.w600,
      ),
      FinButtonVariant.danger => (
        bg: t.c(FinColor.dangerStrong),
        fg: t.fgInverse,
        pressed: t.c(FinColor.dangerStrong),
        weight: FontWeight.w700,
      ),
    };
    // gold / cream / danger use 50 % opacity when disabled (Web: disabled:opacity-50).
    final bool fadeWhenDisabled = <FinButtonVariant>{
      FinButtonVariant.gold,
      FinButtonVariant.cream,
      FinButtonVariant.danger,
      FinButtonVariant.documentLink,
    }.contains(variant);

    final ({double height, double radius, double font, double padding}) metrics = switch (size) {
      FinButtonSize.sm => (height: 34, radius: FinRadius.md, font: 13, padding: 12),
      FinButtonSize.md => (height: 45, radius: FinRadius.xl, font: 14, padding: 16),
      FinButtonSize.lg => (height: 48, radius: FinRadius.xl, font: 15, padding: 24),
      FinButtonSize.icon => (height: 38, radius: FinRadius.lg, font: 14, padding: 0),
      FinButtonSize.inline => (height: 32, radius: FinRadius.sm, font: 13, padding: 0),
    };

    final Color fg = foreground ?? style.fg;
    final double iconSize = size == FinButtonSize.icon ? 18 : 15;
    final Widget content = loading
        ? SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: fg))
        : Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (icon != null) Icon(icon, size: iconSize, color: fg),
              if (icon != null && label.isNotEmpty) const SizedBox(width: 6),
              if (label.isNotEmpty)
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontFamily: 'Inter', fontSize: metrics.font, fontWeight: style.weight, color: fg),
                  ),
                ),
              if (trailingIcon != null) ...<Widget>[
                const SizedBox(width: 6),
                Icon(trailingIcon, size: iconSize, color: fg),
              ],
            ],
          );

    Widget button = Opacity(
      opacity: fadeWhenDisabled && disabled && !loading ? 0.5 : 1,
      child: Material(
        color: style.bg,
        borderRadius: BorderRadius.circular(metrics.radius),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: disabled ? null : onPressed,
          highlightColor: style.pressed?.withValues(alpha: 0.6),
          splashColor: style.pressed?.withValues(alpha: 0.4) ?? const Color(0x00000000),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: metrics.height,
              minWidth: size == FinButtonSize.icon ? metrics.height : 0,
            ),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: metrics.padding),
              child: Center(widthFactor: fullWidth ? null : 1, child: content),
            ),
          ),
        ),
      ),
    );
    if (fullWidth) button = SizedBox(width: double.infinity, child: button);
    if (tooltip != null) button = Tooltip(message: tooltip, child: button);
    return Semantics(button: true, enabled: !disabled, label: label.isEmpty ? tooltip : null, child: button);
  }
}
