import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/domain/user.dart';
import '../localization/language_controller.dart';
import '../localization/translator.dart';
import '../theme/fin_brand.dart';
import '../theme/fin_theme_id.dart';
import '../theme/fin_theme_sets.dart';
import '../theme/fin_tokens.dart';
import '../theme/theme_controller.dart';
import 'fin_background.dart';
import 'fin_button.dart';
import 'fin_context.dart';

/// The FINLEDIQ logo, as the Web `components/layout/Logo.tsx` draws it from the approved artwork:
/// the violet → blue symbol (assets/brand/finlediq-symbol.webp, 35 px high) and the artwork's own FINLEDIQ
/// lettering (assets/brand/finlediq-wordmark-mask.webp, 16 px high). The logo adapts to the active theme (Web
/// `--color-logo-*`): "FINLED" in [FinColor.logoWordmark] (the theme's text colour), "IQ" from
/// [FinColor.logoIqFrom] to [FinColor.logoIqTo]. Violet and Notebook keep the artwork's own [iqFrom] → [iqTo];
/// Emerald (dark) uses a lighter tint of the same hues and the warm cream themes a deeper one. The symbol is
/// never recoloured. [compact] scales it for app bars.
class FinLogo extends StatelessWidget {
  const FinLogo({super.key, this.compact = false});

  final bool compact;

  /// Paths of the logo artwork (byte-identical copies of the Web files).
  static const String symbolAsset = 'assets/brand/finlediq-symbol.webp';
  static const String wordmarkAsset = 'assets/brand/finlediq-wordmark-mask.webp';

  /// The artwork's original "IQ" gradient (Web `--fq-logo-iq-from` / `--fq-logo-iq-to`). The logo draws the active
  /// theme's [FinColor.logoIqFrom] / [FinColor.logoIqTo], which equal these in Violet and Notebook.
  static const Color iqFrom = FinBrand.logoIqFrom;
  static const Color iqTo = FinBrand.logoIqTo;

  /// The wordmark fill for theme [t] at [wordmarkStops] (Web `brand-wordmark`): "FINLED" in the theme's wordmark
  /// colour up to 74.5 %, then "IQ" from the theme's IQ start to its IQ end.
  static List<Color> wordmarkColors(FinTokens t) => <Color>[
    t.c(FinColor.logoWordmark),
    t.c(FinColor.logoWordmark),
    t.c(FinColor.logoIqFrom),
    t.c(FinColor.logoIqTo),
  ];
  static const List<double> wordmarkStops = <double>[0, 0.745, 0.76, 1];

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final double scale = compact ? 0.86 : 1;
    final double wordHeight = 16 * scale;
    return Semantics(
      label: 'FINLEDIQ',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          FinLogoMark(size: 35 * scale),
          SizedBox(width: 10 * scale),
          SizedBox(
            key: const ValueKey<String>('finlediq-wordmark'),
            height: wordHeight,
            width: wordHeight * 570 / 83,
            child: ShaderMask(
              blendMode: BlendMode.srcIn,
              shaderCallback: (Rect bounds) =>
                  LinearGradient(colors: wordmarkColors(t), stops: wordmarkStops).createShader(bounds),
              child: Image.asset(wordmarkAsset, fit: BoxFit.fill, filterQuality: FilterQuality.medium),
            ),
          ),
        ],
      ),
    );
  }
}

/// The logo symbol alone (Web `LogoMark`): the artwork's violet → blue "F" with the rising chart, [size] high,
/// artwork proportions 357 × 272.
class FinLogoMark extends StatelessWidget {
  const FinLogoMark({super.key, this.size = 35});

  final double size;

  @override
  Widget build(BuildContext context) => Image.asset(
    FinLogo.symbolAsset,
    height: size,
    width: size * 357 / 272,
    fit: BoxFit.contain,
    filterQuality: FilterQuality.medium,
    excludeFromSemantics: true,
  );
}

/// Web `animate-rise-in` (opacity 0 → 1, 6 px → 0, 220 ms ease-out-soft) played once when the widget first
/// appears. [delay] staggers several of them. Skipped when the system asks for reduced motion.
class RiseIn extends StatefulWidget {
  const RiseIn({super.key, required this.child, this.delay = Duration.zero, this.offset = 6});

  final Widget child;
  final Duration delay;
  final double offset;

  @override
  State<RiseIn> createState() => _RiseInState();
}

class _RiseInState extends State<RiseIn> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: FinMotion.riseIn + widget.delay,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_controller.isAnimating || _controller.isCompleted) return;
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      _controller.value = 1;
    } else {
      _controller.forward();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final double start = widget.delay.inMicroseconds / _controller.duration!.inMicroseconds;
    final Animation<double> progress = CurvedAnimation(
      parent: _controller,
      curve: Interval(start, 1, curve: FinMotion.easeOutSoft),
    );
    return AnimatedBuilder(
      animation: progress,
      child: widget.child,
      builder: (BuildContext context, Widget? child) => Opacity(
        opacity: progress.value,
        child: Transform.translate(offset: Offset(0, widget.offset * (1 - progress.value)), child: child),
      ),
    );
  }
}

/// Opens the appearance + language sheet.
class PreferencesButton extends ConsumerWidget {
  const PreferencesButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final FinThemeId theme = ref.watch(themeProvider);
    // Theme switch hidden: the sheet offers only the language.
    if (!FinThemeId.switcherEnabled) {
      return FinButton.icon(
        icon: Icons.translate_rounded,
        tooltip: tr('language.label'),
        onPressed: () => showPreferencesSheet(context),
      );
    }
    return FinButton.icon(
      icon: Icons.palette_outlined,
      tooltip: tr('theme.open', <String, Object?>{'theme': tr('theme.${theme.id}')}),
      onPressed: () => showPreferencesSheet(context),
    );
  }
}

Future<void> showPreferencesSheet(BuildContext context) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  backgroundColor: context.tokens.surfaceOverlay,
  builder: (_) => const _PreferencesSheet(),
);

class _PreferencesSheet extends ConsumerWidget {
  const _PreferencesSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FinTokens t = context.tokens;
    final Translator tr = ref.watch(translatorProvider);
    final FinThemeId current = ref.watch(themeProvider);
    final AppLanguage language = ref.watch(languageProvider);
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (FinThemeId.switcherEnabled) ...<Widget>[
              Text(tr('theme.title'), style: FinText.cardTitle(t.fg)),
              const SizedBox(height: 12),
              for (final FinThemeId theme in FinThemeId.values) ...<Widget>[
                _ThemeOption(
                  theme: theme,
                  selected: theme == current,
                  title: tr('theme.${theme.id}'),
                  description: tr('theme.${theme.id}.description'),
                  onTap: () => ref.read(themeProvider.notifier).setTheme(theme),
                ),
                const SizedBox(height: 8),
              ],
              Text(tr('theme.note'), style: FinText.xs(t.fgSubtle)),
              const SizedBox(height: 22),
            ],
            Text(tr('language.label'), style: FinText.cardTitle(t.fg)),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                for (final AppLanguage lang in AppLanguage.values)
                  ChoiceChip(
                    label: Text(lang.nativeName),
                    selected: lang == language,
                    onSelected: (_) => ref.read(languageProvider.notifier).setLanguage(lang),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ThemeOption extends StatelessWidget {
  const _ThemeOption({
    required this.theme,
    required this.selected,
    required this.title,
    required this.description,
    required this.onTap,
  });

  final FinThemeId theme;
  final bool selected;
  final String title;
  final String description;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final ThemePreview p = themePreviews[theme]!;
    // The selected row sits on the nav-active fill, so its text follows the nav-active foreground
    // (a dark fill in Emerald + Champagne would otherwise swallow the dark body text).
    final Color onActive = t.c(FinColor.navActiveFg);
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: selected ? t.c(FinColor.navActive) : t.surfaceRaised,
        borderRadius: BorderRadius.circular(FinRadius.xl2),
        child: InkWell(
          borderRadius: BorderRadius.circular(FinRadius.xl2),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(FinRadius.xl2),
              border: Border.all(color: selected ? t.c(FinColor.navActiveLine) : t.line),
            ),
            child: Row(
              children: <Widget>[
                _Swatch(preview: p),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(title, style: FinText.s13(selected ? onActive : t.fg, FontWeight.w700)),
                      Text(
                        description,
                        style: FinText.s12(selected ? onActive.withValues(alpha: 0.78) : t.fgMuted, FontWeight.w400),
                      ),
                    ],
                  ),
                ),
                if (selected) Icon(Icons.check_rounded, color: onActive, size: 20),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Swatch extends StatelessWidget {
  const _Swatch({required this.preview});

  final ThemePreview preview;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: ClipRRect(
      borderRadius: BorderRadius.circular(FinRadius.md),
      child: SizedBox(
        width: 56,
        height: 40,
        child: Row(
          children: <Widget>[
            Container(width: 14, color: preview.sidebar),
            Expanded(
              child: Container(
                color: preview.canvas,
                padding: const EdgeInsets.all(5),
                child: Container(
                  decoration: BoxDecoration(color: preview.card, borderRadius: BorderRadius.circular(3)),
                  padding: const EdgeInsets.all(4),
                  alignment: Alignment.bottomLeft,
                  child: Row(
                    children: <Widget>[
                      Container(width: 8, height: 4, color: preview.primary),
                      const SizedBox(width: 3),
                      Container(width: 5, height: 4, color: preview.accent),
                    ],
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

/// Page scaffold: themed background, transparent app bar (back + preferences), safe padded scroll body.
class FinPage extends StatelessWidget {
  const FinPage({
    super.key,
    this.title,
    required this.body,
    this.actions = const <Widget>[],
    this.showPreferences = true,
    this.scrollable = true,
    this.padding = const EdgeInsets.fromLTRB(16, 8, 16, 32),
    this.floatingActionButton,
    this.leading,
    this.onRefresh,
  });

  final String? title;
  final Widget body;
  final List<Widget> actions;
  final bool showPreferences;
  final bool scrollable;
  final EdgeInsetsGeometry padding;
  final Widget? floatingActionButton;
  final Widget? leading;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    Widget content = Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 720), child: body),
    );
    if (scrollable) {
      content = SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), padding: padding, child: content);
      if (onRefresh != null) {
        content = RefreshIndicator(color: t.brand500, onRefresh: onRefresh!, child: content);
      }
    } else {
      content = Padding(padding: padding, child: content);
    }
    return FinBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        floatingActionButton: floatingActionButton,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          surfaceTintColor: Colors.transparent,
          scrolledUnderElevation: 0,
          elevation: 0,
          foregroundColor: t.fg,
          leading: leading,
          titleSpacing: leading == null && !(ModalRoute.of(context)?.canPop ?? false) ? 16 : 0,
          title: title == null
              ? const FinLogo(compact: true)
              : Text(title!, maxLines: 1, overflow: TextOverflow.ellipsis, style: FinText.s17Bold(t.fg)),
          actions: <Widget>[...actions, if (showPreferences) const PreferencesButton(), const SizedBox(width: 8)],
        ),
        body: SafeArea(top: false, child: content),
      ),
    );
  }
}

/// Page header: eyebrow, 26 px title, description and actions (wraps under on narrow screens).
class PageHeader extends StatelessWidget {
  const PageHeader({super.key, required this.title, this.eyebrow, this.description, this.actions});

  final String title;
  final String? eyebrow;
  final String? description;
  final Widget? actions;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          if (eyebrow != null) ...<Widget>[
            Text(eyebrow!, style: FinText.s13(t.fgTeal, FontWeight.w600)),
            const SizedBox(height: 4),
          ],
          Semantics(header: true, child: Text(title, style: FinText.pageTitle(t.fg))),
          if (description != null) ...<Widget>[
            const SizedBox(height: 6),
            Text(description!, style: FinText.s13(t.fgMuted, FontWeight.w400)),
          ],
          if (actions != null) ...<Widget>[const SizedBox(height: 14), actions!],
        ],
      ),
    );
  }
}

/// Segmented pill filter (Web `SegmentedFilter`).
class SegmentedFilter<T> extends StatelessWidget {
  const SegmentedFilter({
    super.key,
    required this.label,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String label;
  final T value;
  final List<(T, String)> options;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return Semantics(
      label: label,
      container: true,
      child: Container(
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          color: t.surfaceInset,
          borderRadius: BorderRadius.circular(FinRadius.xl),
          border: Border.all(color: t.line),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            for (final (T v, String text) in options)
              Flexible(
                child: Semantics(
                  selected: v == value,
                  button: true,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => onChanged(v),
                    child: AnimatedContainer(
                      duration: FinMotion.control,
                      constraints: const BoxConstraints(minHeight: 36),
                      alignment: Alignment.center,
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      decoration: BoxDecoration(
                        color: v == value ? t.c(FinColor.navActive) : Colors.transparent,
                        borderRadius: BorderRadius.circular(FinRadius.lg),
                      ),
                      child: Text(
                        text,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: FinText.s13(v == value ? t.c(FinColor.navActiveFg) : t.fgMuted, FontWeight.w600),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Previous / "Page x of y" / Next. Hidden when there is a single page.
class PaginationBar extends ConsumerWidget {
  const PaginationBar({
    super.key,
    required this.page,
    required this.pages,
    required this.onPage,
    required this.labelKey,
  });

  final int page;
  final int pages;
  final ValueChanged<int> onPage;
  final String labelKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (pages <= 1) return const SizedBox.shrink();
    final Translator tr = ref.watch(translatorProvider);
    final FinTokens t = context.tokens;
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Row(
        children: <Widget>[
          FinButton(
            label: tr('common.previous'),
            icon: Icons.chevron_left_rounded,
            variant: FinButtonVariant.secondary,
            size: FinButtonSize.sm,
            onPressed: page > 1 ? () => onPage(page - 1) : null,
          ),
          Expanded(
            child: Text(
              tr(labelKey, <String, Object?>{'page': page, 'pages': pages}),
              textAlign: TextAlign.center,
              style: FinText.s13(t.fgMuted),
            ),
          ),
          FinButton(
            label: tr('common.next'),
            trailingIcon: Icons.chevron_right_rounded,
            variant: FinButtonVariant.secondary,
            size: FinButtonSize.sm,
            onPressed: page < pages ? () => onPage(page + 1) : null,
          ),
        ],
      ),
    );
  }
}

/// Bottom-sheet confirmation. Returns true when confirmed. [body] can hold extra content (e.g. a typed name field).
Future<bool> showConfirmSheet(
  BuildContext context, {
  required String title,
  String? description,
  required String confirmLabel,
  required String cancelLabel,
  bool danger = false,
}) async {
  final bool? result = await showModalBottomSheet<bool>(
    context: context,
    showDragHandle: true,
    backgroundColor: context.tokens.surfaceOverlay,
    builder: (BuildContext context) {
      final FinTokens t = context.tokens;
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(title, style: FinText.cardTitle(t.fg)),
              if (description != null) ...<Widget>[
                const SizedBox(height: 8),
                Text(description, style: FinText.s13(t.fgMuted, FontWeight.w400)),
              ],
              const SizedBox(height: 20),
              FinButton(
                label: confirmLabel,
                variant: danger ? FinButtonVariant.danger : FinButtonVariant.primary,
                fullWidth: true,
                onPressed: () => Navigator.of(context).pop(true),
              ),
              const SizedBox(height: 8),
              FinButton(
                label: cancelLabel,
                variant: FinButtonVariant.ghost,
                fullWidth: true,
                onPressed: () => Navigator.of(context).pop(false),
              ),
            ],
          ),
        ),
      );
    },
  );
  return result ?? false;
}
