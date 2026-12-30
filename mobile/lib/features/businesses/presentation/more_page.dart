import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_theme_id.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/presentation/sign_out_button.dart';
import '../domain/business.dart';
import 'business_shell.dart';

/// "More": business profile and settings, then My account, appearance/language and sign out. No Staff entry
/// (out of scope until PR-01 is resolved) and no "My businesses": ONE ACCOUNT = ONE SHOP, so there is no shop
/// list, switcher or "add another shop" here.
class MorePage extends ConsumerWidget {
  const MorePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final String? name = ref.watch(meProvider).value?.fullName;
    return BusinessPage(
      title: tr('mobile.nav.more'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _Section(
            title: business.name,
            children: <Widget>[
              _Tile(
                icon: Icons.badge_outlined,
                label: tr('nav.profile'),
                onTap: () => context.go(Paths.businessProfile(business.id)),
              ),
              _Tile(
                icon: Icons.tune_rounded,
                label: tr('nav.settings'),
                onTap: () => context.go(Paths.businessSettings(business.id)),
              ),
            ],
          ),
          const SizedBox(height: 18),
          _Section(
            title: name ?? tr('mobile.more.personal'),
            children: <Widget>[
              _Tile(
                icon: Icons.person_outline_rounded,
                label: tr('nav.account'),
                onTap: () => context.push(Paths.account),
              ),
              // Theme switch hidden: the sheet offers only the language.
              _Tile(
                icon: FinThemeId.switcherEnabled ? Icons.palette_outlined : Icons.translate_rounded,
                label: tr(FinThemeId.switcherEnabled ? 'theme.title' : 'language.label'),
                onTap: () => showPreferencesSheet(context),
              ),
            ],
          ),
          const SizedBox(height: 22),
          const SignOutButton(variant: FinButtonVariant.secondary, fullWidth: true),
        ],
      ),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return FinCard(
      padding: const EdgeInsets.fromLTRB(8, 14, 8, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: FinText.s12(t.fgSubtle, FontWeight.w700),
            ),
          ),
          ...children,
        ],
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    // Own transparent Material: the card's decoration would otherwise hide the ink ripple.
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        minTileHeight: 48,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(FinRadius.lg)),
        leading: Icon(icon, color: t.fgNav, size: 20),
        title: Text(label, style: FinText.s15Bold(t.fg).copyWith(fontWeight: FontWeight.w500)),
        trailing: Icon(Icons.chevron_right_rounded, color: t.fgSubtle),
        onTap: onTap,
      ),
    );
  }
}
