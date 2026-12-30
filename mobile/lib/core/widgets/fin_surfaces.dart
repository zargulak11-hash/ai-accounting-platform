import 'package:material_ui/material_ui.dart';

import '../theme/fin_tokens.dart';
import 'fin_context.dart';

/// Reference card: 140° surface gradient, hairline `line` border, 18 px radius, card shadow (+ inset highlight).
class FinCard extends StatelessWidget {
  const FinCard({super.key, required this.child, this.padding = EdgeInsets.zero, this.onTap, this.borderColor});

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final Color? highlight = t.insetHighlight(FinElevation.card);
    final BorderRadius radius = BorderRadius.circular(FinRadius.card);
    Widget content = Padding(padding: padding, child: child);
    if (onTap != null) {
      content = Material(
        type: MaterialType.transparency,
        child: InkWell(borderRadius: radius, onTap: onTap, child: content),
      );
    }
    final Widget card = DecoratedBox(
      decoration: BoxDecoration(borderRadius: radius, boxShadow: t.boxShadows(FinElevation.card)),
      child: ClipRRect(
        borderRadius: radius,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: t.surface,
            gradient: t.cardGradient,
            borderRadius: radius,
            border: Border.all(color: borderColor ?? t.line),
          ),
          position: DecorationPosition.background,
          child: Stack(
            children: <Widget>[
              content,
              if (highlight != null)
                Positioned(left: 0, right: 0, top: 0, height: 1, child: ColoredBox(color: highlight)),
            ],
          ),
        ),
      ),
    );
    return onTap == null ? card : PressScale(child: card);
  }
}

/// Card title row: 17 px bold title, optional 13 px muted description, actions on the right (24 px padding).
class FinCardHeader extends StatelessWidget {
  const FinCardHeader({super.key, required this.title, this.description, this.actions});

  final String title;
  final String? description;
  final Widget? actions;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Semantics(header: true, child: Text(title, style: FinText.cardTitle(t.fg))),
                if (description != null) ...<Widget>[
                  const SizedBox(height: 4),
                  Text(description!, style: FinText.s13(t.fgMuted, FontWeight.w400)),
                ],
              ],
            ),
          ),
          if (actions != null) ...<Widget>[const SizedBox(width: 12), actions!],
        ],
      ),
    );
  }
}

/// Darker panel inside a card (14 px radius).
class InsetPanel extends StatelessWidget {
  const InsetPanel({super.key, required this.child, this.padding = EdgeInsets.zero});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: BoxDecoration(color: context.tokens.surfaceInset, borderRadius: BorderRadius.circular(FinRadius.xl2)),
    child: child,
  );
}

enum FinTone { brand, neutral, gold, danger, info, muted }

/// Pill badge (md 27 px / sm 22 px, bold, fully rounded).
class FinBadge extends StatelessWidget {
  const FinBadge({super.key, required this.label, this.tone = FinTone.brand, this.small = false, this.dot = false});

  final String label;
  final FinTone tone;
  final bool small;
  final bool dot;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final (Color bg, Color fg) = switch (tone) {
      FinTone.brand => (t.brand900, t.brand500),
      FinTone.neutral || FinTone.muted => (t.tint.withValues(alpha: 0.06), t.fgNav),
      FinTone.gold => (t.gold900, t.gold400),
      FinTone.danger => (t.danger.withValues(alpha: 0.12), t.danger),
      FinTone.info => (t.info.withValues(alpha: 0.12), t.info),
    };
    return Container(
      height: small ? 22 : 27,
      padding: EdgeInsets.symmetric(horizontal: small ? 10 : 14),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (dot) ...<Widget>[
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
            ),
            const SizedBox(width: 6),
          ],
          Text(
            label,
            style: TextStyle(fontFamily: 'Inter', fontSize: small ? 11 : 12, fontWeight: FontWeight.w700, color: fg),
          ),
        ],
      ),
    );
  }
}

/// First letter of a name (handles Cyrillic and surrogate pairs).
String initialOf(String name) {
  final String trimmed = name.trim();
  if (trimmed.isEmpty) return '?';
  return String.fromCharCode(trimmed.runes.first).toUpperCase();
}

/// 36 px circle with the initial (brand or gold tone).
class FinAvatar extends StatelessWidget {
  const FinAvatar({super.key, required this.name, this.tone = FinTone.brand});

  final String name;
  final FinTone tone;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final (Color bg, Color fg) = switch (tone) {
      FinTone.gold => (t.gold900, t.gold400),
      FinTone.neutral || FinTone.muted => (t.tint.withValues(alpha: 0.06), t.fgNav),
      _ => (t.brand800, t.brand500),
    };
    return ExcludeSemantics(
      child: Container(
        width: 36,
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
        child: Text(
          initialOf(name),
          style: TextStyle(fontFamily: 'Inter', fontSize: 13, fontWeight: FontWeight.w700, color: fg),
        ),
      ),
    );
  }
}

/// Read-only label/value row (surface-raised, min 55 px, radius 14).
class DetailRow extends StatelessWidget {
  const DetailRow({super.key, required this.label, this.value, this.valueWidget, required this.emptyText});

  final String label;
  final String? value;
  final Widget? valueWidget;
  final String emptyText;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final bool empty = valueWidget == null && (value == null || value!.isEmpty);
    return Container(
      constraints: const BoxConstraints(minHeight: 55),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 16,
        runSpacing: 4,
        children: <Widget>[
          Text(label, style: FinText.s13(t.fgMuted)),
          if (empty)
            Text(emptyText, style: FinText.s13(t.fgSubtle))
          else
            valueWidget ?? Text(value!, style: FinText.s13(t.fg, FontWeight.w700)),
        ],
      ),
    );
  }
}

/// Activity-style row: leading · bold title + muted meta · coloured trailing value.
class ListRow extends StatelessWidget {
  const ListRow({
    super.key,
    required this.title,
    this.leading,
    this.meta,
    this.trailing,
    this.trailingTone = FinTone.brand,
  });

  final String title;
  final Widget? leading;
  final String? meta;
  final String? trailing;
  final FinTone trailingTone;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final Color trailingColor = switch (trailingTone) {
      FinTone.gold => t.gold400,
      FinTone.danger => t.danger,
      FinTone.muted || FinTone.neutral => t.fgSubtle,
      _ => t.brand500,
    };
    return Container(
      constraints: const BoxConstraints(minHeight: 55),
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
      decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
      child: Row(
        children: <Widget>[
          if (leading != null) ...<Widget>[leading!, const SizedBox(width: 12)],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: FinText.s13(t.fg, FontWeight.w700)),
                if (meta != null)
                  Text(meta!, maxLines: 1, overflow: TextOverflow.ellipsis, style: FinText.s11(t.fgSubtle)),
              ],
            ),
          ),
          if (trailing != null) ...<Widget>[
            const SizedBox(width: 12),
            Text(
              trailing!,
              style: TextStyle(
                fontFamily: 'Inter',
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: trailingColor,
                fontFeatures: FinText.tabular,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// KPI card: 13 px muted label, 25 px extra-bold value, 12 px coloured note.
class StatCard extends StatelessWidget {
  const StatCard({
    super.key,
    required this.label,
    required this.value,
    this.gold = false,
    this.note,
    this.noteTone = FinTone.brand,
  });

  final String label;
  final String value;
  final bool gold;
  final String? note;
  final FinTone noteTone;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final Color noteColor = switch (noteTone) {
      FinTone.gold => t.gold400,
      FinTone.danger => t.danger,
      FinTone.muted || FinTone.neutral => t.fgSubtle,
      _ => t.c(FinColor.brandText),
    };
    return FinCard(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 18),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 82),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: FinText.s13(t.fgMuted)),
            const SizedBox(height: 8),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: FinText.statValue(gold ? t.gold400 : t.fg).copyWith(fontFeatures: FinText.tabular),
            ),
            if (note != null) ...<Widget>[
              const SizedBox(height: 8),
              Text(note!, maxLines: 2, overflow: TextOverflow.ellipsis, style: FinText.s12(noteColor, FontWeight.w700)),
            ],
          ],
        ),
      ),
    );
  }
}

/// One line of the [DocumentCard].
class DocumentLine {
  const DocumentLine(this.label, this.value, {this.tone = FinTone.neutral});

  final String label;
  final String value;

  /// neutral = default text, brand = accent, danger, muted.
  final FinTone tone;
}

/// The "document" card of the overview hero: document-sheet gradient, 7 px radius, receipt-style lines with
/// hairline separators and two actions. Colours come from the document-* tokens of each theme.
class DocumentCard extends StatelessWidget {
  const DocumentCard({super.key, required this.heading, this.corner, required this.lines, this.actions});

  final String heading;
  final String? corner;
  final List<DocumentLine> lines;
  final Widget? actions;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final TextStyle meta = TextStyle(
      fontFamily: 'Inter',
      fontSize: 11,
      letterSpacing: 0.66,
      color: t.c(FinColor.documentMuted),
      fontFeatures: FinText.tabular,
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
      decoration: BoxDecoration(
        color: t.c(FinColor.document),
        gradient: t.documentGradient,
        borderRadius: BorderRadius.circular(7),
        boxShadow: t.boxShadows(FinElevation.document),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(heading.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: meta),
              ),
              if (corner != null) Text(corner!, style: meta),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: BoxDecoration(
              border: Border.symmetric(horizontal: BorderSide(color: t.c(FinColor.documentLine))),
            ),
            child: Column(
              children: <Widget>[
                for (int i = 0; i < lines.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(height: 7),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: <Widget>[
                      Expanded(
                        child: Text(
                          lines[i].label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontFamily: 'Inter', fontSize: 12, color: t.c(FinColor.documentMuted)),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Flexible(
                        child: Text(
                          lines[i].value,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.end,
                          style: TextStyle(
                            fontFamily: 'Inter',
                            fontSize: 12,
                            fontFeatures: FinText.tabular,
                            color: switch (lines[i].tone) {
                              FinTone.brand => t.c(FinColor.documentAccent),
                              FinTone.danger => t.c(FinColor.documentDanger),
                              FinTone.muted => t.c(FinColor.documentMuted).withValues(alpha: 0.7),
                              _ => t.c(FinColor.documentFg),
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
          if (actions != null) ...<Widget>[const SizedBox(height: 12), actions!],
        ],
      ),
    );
  }
}

/// Touch translation of the Web card hover: the child shrinks slightly (98.5 %) while a finger is down and springs
/// back with `ease-out-soft`. It only listens to pointers, so taps still reach the child's own InkWell.
class PressScale extends StatefulWidget {
  const PressScale({super.key, required this.child, this.scale = 0.985});

  final Widget child;
  final double scale;

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  void _set(bool value) {
    if (value != _down) setState(() => _down = value);
  }

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => _set(true),
    onPointerUp: (_) => _set(false),
    onPointerCancel: (_) => _set(false),
    child: AnimatedScale(
      scale: _down ? widget.scale : 1,
      duration: FinMotion.control,
      curve: FinMotion.easeOutSoft,
      child: widget.child,
    ),
  );
}
