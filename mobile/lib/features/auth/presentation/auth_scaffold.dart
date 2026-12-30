import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_theme_id.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_background.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../domain/user.dart';

/// Sign-in / sign-up / set-password layout, following the Web `AuthLayout`:
///
/// - Phones: the form column only — full logo on the left, language selector and appearance button on the right,
///   then the card (max 440 px) centred in the remaining height, entering with `animate-rise-in`.
/// - Wide screens (≥ 1024 px, the Web `lg` breakpoint, e.g. tablets in landscape): the brand panel on the left
///   (sidebar surface + sidebar art, panel title, points, tagline) and the form column on the right.
///
/// The panel's second Web point ("add sellers with their own sign-in") is intentionally left out: separate seller
/// accounts are not part of the mobile scope (one shop = one account).
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, required this.description, required this.child, this.footer});

  final String title;
  final String description;
  final Widget child;
  final Widget? footer;

  static const double wideBreakpoint = 1024;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final Widget card = FinCard(
      padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
      child: AutofillGroup(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Semantics(header: true, child: Text(title, style: FinText.pageTitle(t.fg))),
            const SizedBox(height: 6),
            Text(description, style: FinText.s13(t.fgMuted)),
            const SizedBox(height: 24),
            child,
            if (footer != null) ...<Widget>[
              const SizedBox(height: 24),
              Divider(color: t.line, height: 1),
              const SizedBox(height: 16),
              DefaultTextStyle(style: FinText.s13(t.fgMuted), child: footer!),
            ],
          ],
        ),
      ),
    );

    return FinBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: LayoutBuilder(
          builder: (BuildContext context, BoxConstraints constraints) {
            final bool wide = constraints.maxWidth >= wideBreakpoint;
            final Widget column = _FormColumn(showLogo: !wide, card: card);
            if (!wide) return column;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                SizedBox(width: (constraints.maxWidth * 0.46).clamp(380, 560), child: const _BrandPanel()),
                Expanded(child: column),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _FormColumn extends StatelessWidget {
  const _FormColumn({required this.showLogo, required this.card});

  final bool showLogo;
  final Widget card;

  @override
  Widget build(BuildContext context) {
    const double headerHeight = 45;
    return SafeArea(
      // Fills the screen so the card sits in the middle (Web: flex-1 items-center), and scrolls when the card is
      // taller than the screen or the keyboard needs the room. The flex is given at least the viewport height, and
      // `spaceBetween` with a header-sized spacer at the bottom centres the card in it.
      child: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints constraints) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: (constraints.maxHeight - 38).clamp(0, double.infinity)),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: <Widget>[
                SizedBox(
                  height: headerHeight,
                  child: Row(
                    children: <Widget>[
                      if (showLogo) const Flexible(child: FittedBox(child: FinLogo())),
                      const Spacer(),
                      const LanguageMenuButton(),
                      // Theme switch hidden: the language menu is the only preference here.
                      if (FinThemeId.switcherEnabled) ...const <Widget>[SizedBox(width: 4), PreferencesButton()],
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 32),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 440),
                      child: RiseIn(child: card),
                    ),
                  ),
                ),
                const SizedBox(height: headerHeight),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The Web auth brand panel (wide screens only).
class _BrandPanel extends ConsumerWidget {
  const _BrandPanel();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FinTokens t = context.tokens;
    final Translator tr = ref.watch(translatorProvider);
    final List<(IconData, String)> points = <(IconData, String)>[
      (Icons.key_rounded, tr('auth.panel.point1')),
      (Icons.verified_user_outlined, tr('auth.panel.point3')),
    ];
    return FinBackground(
      surface: t.c(FinColor.sidebar),
      sidebarArt: true,
      child: SafeArea(
        right: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(40, 25, 40, 40),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              const FinLogo(),
              RiseIn(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 448),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        tr('auth.panel.title'),
                        style: TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 30,
                          height: 38 / 30,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -0.6,
                          color: t.fg,
                        ),
                      ),
                      const SizedBox(height: 32),
                      for (final (IconData icon, String text) in points) ...<Widget>[
                        Container(
                          constraints: const BoxConstraints(minHeight: 55),
                          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
                          decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(16)),
                          child: Row(
                            children: <Widget>[
                              Container(
                                width: 36,
                                height: 36,
                                decoration: BoxDecoration(color: t.c(FinColor.brand800), shape: BoxShape.circle),
                                child: Icon(icon, size: 16, color: t.brand500),
                              ),
                              const SizedBox(width: 12),
                              Expanded(child: Text(text, style: FinText.s13(t.fg, FontWeight.w600))),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                    ],
                  ),
                ),
              ),
              Text(tr('app.tagline'), style: FinText.s12(t.fgTeal)),
            ],
          ),
        ),
      ),
    );
  }
}

/// The Web auth header's language selector, as a touch-friendly pill that opens a menu of the three languages
/// (each written in its own language).
class LanguageMenuButton extends ConsumerWidget {
  const LanguageMenuButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FinTokens t = context.tokens;
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage current = ref.watch(languageProvider);
    return PopupMenuButton<AppLanguage>(
      tooltip: tr('language.label'),
      initialValue: current,
      position: PopupMenuPosition.under,
      color: t.surfaceOverlay,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(FinRadius.xl),
        side: BorderSide(color: t.line),
      ),
      onSelected: (AppLanguage lang) => ref.read(languageProvider.notifier).setLanguage(lang),
      itemBuilder: (_) => <PopupMenuEntry<AppLanguage>>[
        for (final AppLanguage lang in AppLanguage.values)
          PopupMenuItem<AppLanguage>(
            value: lang,
            child: Row(
              children: <Widget>[
                Expanded(child: Text(lang.nativeName, style: FinText.s13(t.fg, FontWeight.w600))),
                if (lang == current) Icon(Icons.check_rounded, size: 18, color: t.brand500),
              ],
            ),
          ),
      ],
      child: Container(
        height: 38,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(color: t.field, borderRadius: BorderRadius.circular(FinRadius.xl)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.language_rounded, size: 16, color: t.fgMuted),
            const SizedBox(width: 6),
            Text(current.nativeName, style: FinText.s13(t.fg, FontWeight.w600)),
            const SizedBox(width: 2),
            Icon(Icons.expand_more_rounded, size: 18, color: t.fgMuted),
          ],
        ),
      ),
    );
  }
}
