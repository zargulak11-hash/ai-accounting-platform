import 'package:material_ui/material_ui.dart';

import '../theme/fin_tokens.dart';
import 'fin_context.dart';

/// Button variants of the Web (components/ui/button-classes.ts).
enum FinButtonVariant { primary, secondary, ghost, gold, cream, link, documentLink, danger }

/// Sizes: sm 34 px (radius 8, 13 px), md 45 px (radius 12, 14 px), lg 48 px (radius 12, 15 px),
/// icon 38 px square (radius 10), inline (text only).
enum FinButtonSize { sm, md, lg, icon, inline }

class FinButton extends StatefulWidget {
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
  State<FinButton> createState() => _FinButtonState();
}

/// Touch translation of the Web hover/active styles: while pressed the button scales to 97 % and a primary
/// button shows the brand `shadow-glow-sm`; colours change over 150 ms with `ease-out-soft`.
class _FinButtonState extends State<FinButton> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (value != _pressed) setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final bool disabled = widget.onPressed == null || widget.loading;

    final ({Color bg, Color fg, Color? pressed, FontWeight weight}) style = switch (widget.variant) {
      FinButtonVariant.primary => (
        bg: disabled && !widget.loading ? t.brand800 : t.brand400,
        fg: disabled && !widget.loading ? t.fgSubtle : t.fgInverse,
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
    }.contains(widget.variant);

    final ({double height, double radius, double font, double padding}) metrics = switch (widget.size) {
      FinButtonSize.sm => (height: 34, radius: FinRadius.md, font: 13, padding: 12),
      FinButtonSize.md => (height: 45, radius: FinRadius.xl, font: 14, padding: 16),
      FinButtonSize.lg => (height: 48, radius: FinRadius.xl, font: 15, padding: 24),
      FinButtonSize.icon => (height: 38, radius: FinRadius.lg, font: 14, padding: 0),
      FinButtonSize.inline => (height: 32, radius: FinRadius.sm, font: 13, padding: 0),
    };

    final Color fg = widget.foreground ?? style.fg;
    final double iconSize = widget.size == FinButtonSize.icon ? 18 : 15;
    final Widget content = widget.loading
        ? SizedBox.square(
            key: const ValueKey<String>('loading'),
            dimension: 16,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg),
          )
        : Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (widget.icon != null) Icon(widget.icon, size: iconSize, color: fg),
              if (widget.icon != null && widget.label.isNotEmpty) const SizedBox(width: 6),
              if (widget.label.isNotEmpty)
                Flexible(
                  child: Text(
                    widget.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontFamily: 'Inter', fontSize: metrics.font, fontWeight: style.weight, color: fg),
                  ),
                ),
              if (widget.trailingIcon != null) ...<Widget>[
                const SizedBox(width: 6),
                Icon(widget.trailingIcon, size: iconSize, color: fg),
              ],
            ],
          );

    final bool textOnly = widget.variant == FinButtonVariant.link || widget.variant == FinButtonVariant.documentLink;
    final bool pressed = _pressed && !disabled;
    final BorderRadius radius = BorderRadius.circular(metrics.radius);
    final bool glow = pressed && widget.variant == FinButtonVariant.primary;
    Widget button = AnimatedOpacity(
      duration: FinMotion.control,
      curve: FinMotion.easeOutSoft,
      // Text-only actions dim while pressed (Web: hover colour change); the rest fade when disabled.
      opacity: fadeWhenDisabled && disabled && !widget.loading ? 0.5 : (pressed && textOnly ? 0.7 : 1),
      child: AnimatedScale(
        duration: FinMotion.control,
        curve: FinMotion.easeOutSoft,
        scale: pressed && !textOnly ? 0.97 : 1,
        child: AnimatedContainer(
          duration: FinMotion.control,
          curve: FinMotion.easeOutSoft,
          decoration: BoxDecoration(
            color: pressed && style.pressed != null && !textOnly ? Color.lerp(style.bg, style.pressed, 0.5) : style.bg,
            borderRadius: radius,
            // Web `hover:shadow-glow-sm`: 0 6px 18px -10px brand-400 / 60 %.
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: t.brand400.withValues(alpha: glow ? 0.6 : 0),
                offset: const Offset(0, 6),
                blurRadius: 18,
                spreadRadius: -10,
              ),
            ],
          ),
          child: Material(
            type: MaterialType.transparency,
            borderRadius: radius,
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: disabled ? null : widget.onPressed,
              onHighlightChanged: _setPressed,
              highlightColor: const Color(0x00000000),
              splashColor: textOnly
                  ? const Color(0x00000000)
                  : (style.pressed ?? t.tint).withValues(alpha: style.pressed == null ? 0.06 : 0.35),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minHeight: metrics.height,
                  minWidth: widget.size == FinButtonSize.icon ? metrics.height : 0,
                ),
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: metrics.padding),
                  child: Center(
                    widthFactor: widget.fullWidth ? null : 1,
                    child: AnimatedSwitcher(duration: FinMotion.fadeIn, child: content),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    if (widget.fullWidth) button = SizedBox(width: double.infinity, child: button);
    if (widget.tooltip != null) button = Tooltip(message: widget.tooltip, child: button);
    return Semantics(
      button: true,
      enabled: !disabled,
      label: widget.label.isEmpty ? widget.tooltip : null,
      child: button,
    );
  }
}
