import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/format/dates.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/domain/user.dart';
import '../domain/business.dart';
import 'business_shell.dart';

/// Business overview — the reference dashboard layout filled ONLY with Module 01 data: GET /me (name),
/// GET /businesses/{id}, GET /businesses/{id}/settings. No financial figures, charts, AI or activity data.
///
/// Mobile scope: the Web's staff statistics, staff card and "Add seller" button are not shown (Staff is out of
/// scope until PR-01 is resolved). Every role sees the role/status statistics and the settings card instead.
class OverviewPage extends ConsumerWidget {
  const OverviewPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    final Business business = BusinessScope.of(context);
    final String name = ref.watch(meProvider).value?.fullName ?? '';
    final AsyncValue<BusinessSettings> settings = ref.watch(businessSettingsProvider(business.id));
    final String title = name.isNotEmpty
        ? tr(greetingKey(business.timezone), <String, Object?>{'name': name})
        : tr('page.overview.title');
    final String subtitle = '${formatLongDate(language, business.timezone)} · ${business.name}';

    return BusinessPage(
      title: tr('page.overview.title'),
      onRefresh: () async {
        ref.invalidate(businessProvider(business.id));
        ref.invalidate(businessSettingsProvider(business.id));
        ref.invalidate(meProvider);
      },
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(title: title, description: subtitle),
          _HeroCard(business: business),
          const SizedBox(height: 15),
          _StatGrid(
            children: <Widget>[
              StatCard(
                label: tr('overview.stat.role'),
                value: tr(business.myRole == 'owner' ? 'role.owner' : 'role.seller'),
                note: business.myRole == 'owner' ? null : tr('overview.stat.roleNote'),
              ),
              StatCard(
                label: tr('overview.stat.status'),
                value: tr(business.isActive ? 'status.active' : 'status.deactivated'),
                note: tr('overview.stat.statusNote', <String, Object?>{
                  'date': formatBusinessDate(business.createdAt, 'DD.MM.YYYY', business.timezone),
                }),
                noteTone: FinTone.muted,
              ),
              ..._settingsStats(tr, settings, () => ref.invalidate(businessSettingsProvider(business.id))),
            ],
          ),
          const SizedBox(height: 18),
          _ContactsCard(business: business),
          const SizedBox(height: 18),
          _SettingsCard(settings: settings, onRetry: () => ref.invalidate(businessSettingsProvider(business.id))),
        ],
      ),
    );
  }

  List<Widget> _settingsStats(Translator tr, AsyncValue<BusinessSettings> settings, VoidCallback retry) {
    final BusinessSettings? data = settings.value;
    if (data == null) {
      if (settings.hasError) return <Widget>[ErrorAlert(error: settings.error!, onRetry: retry)];
      return const <Widget>[Skeleton(height: 130, radius: 18), Skeleton(height: 130, radius: 18)];
    }
    return <Widget>[
      StatCard(
        label: tr('overview.stat.currency'),
        value: data.baseCurrency,
        gold: true,
        note: tr('overview.stat.currencyNote'),
      ),
      StatCard(
        label: tr('overview.stat.timezone'),
        value: data.timezone,
        note: tr('overview.stat.timezoneNote', <String, Object?>{'format': data.dateFormat}),
        noteTone: FinTone.gold,
      ),
    ];
  }
}

/// Two columns on phones (one on very narrow screens); an error alert spans the full width.
class _StatGrid extends StatelessWidget {
  const _StatGrid({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (BuildContext context, BoxConstraints c) {
      final bool two = c.maxWidth >= 340;
      final double w = two ? (c.maxWidth - 14) / 2 : c.maxWidth;
      return Wrap(
        spacing: 14,
        runSpacing: 14,
        children: <Widget>[
          for (final Widget child in children) SizedBox(width: child is ErrorAlert ? c.maxWidth : w, child: child),
        ],
      );
    },
  );
}

class _HeroCard extends ConsumerWidget {
  const _HeroCard({required this.business});

  final Business business;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    final t = context.tokens;
    final String details = <String?>[
      business.city,
      business.address,
    ].whereType<String>().where((String s) => s.isNotEmpty).join(' · ');
    const String notSet = '—';
    final String profile = Paths.businessProfile(business.id);
    return FinCard(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(tr('overview.hero.label'), style: FinText.s13(t.fgMuted)),
          const SizedBox(height: 6),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: <Widget>[
              Flexible(
                child: Text(business.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: FinText.hero(t.fg)),
              ),
              const SizedBox(width: 12),
              Text(
                business.baseCurrency,
                style: TextStyle(fontFamily: 'Inter', fontSize: 20, fontWeight: FontWeight.w700, color: t.gold400),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              FinBadge(
                tone: business.isActive ? FinTone.brand : FinTone.gold,
                label: tr(business.isActive ? 'status.active' : 'status.deactivated'),
              ),
              FinBadge(tone: FinTone.neutral, label: tr(business.myRole == 'owner' ? 'role.owner' : 'role.seller')),
            ],
          ),
          const SizedBox(height: 17),
          InsetPanel(
            padding: const EdgeInsets.fromLTRB(18, 8, 8, 8),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 42),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      !business.isActive
                          ? tr('overview.hero.deactivated')
                          : (details.isNotEmpty ? details : tr('overview.hero.noDetails')),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: FinText.s13(t.fgMuted),
                    ),
                  ),
                  const SizedBox(width: 12),
                  FinButton.icon(
                    icon: Icons.north_east_rounded,
                    tooltip: tr('overview.hero.openProfile'),
                    variant: FinButtonVariant.gold,
                    onPressed: () => context.go(profile),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 22),
          DocumentCard(
            heading: '${tr('overview.document.heading')} · ${business.countryCode}',
            corner: formatBusinessDate(business.createdAt, 'DD.MM.YYYY', business.timezone),
            lines: <DocumentLine>[
              DocumentLine(
                tr('overview.document.legalName'),
                business.legalName ?? notSet,
                tone: business.legalName != null ? FinTone.neutral : FinTone.muted,
              ),
              DocumentLine(
                tr('overview.document.taxId'),
                business.taxIdentificationNumber ?? notSet,
                tone: business.taxIdentificationNumber != null ? FinTone.brand : FinTone.muted,
              ),
              DocumentLine(
                tr('overview.document.registrationNumber'),
                business.registrationNumber ?? notSet,
                tone: business.registrationNumber != null ? FinTone.brand : FinTone.muted,
              ),
              DocumentLine(tr('overview.document.country'), countryName(business.countryCode, language)),
            ],
            actions: Row(
              children: <Widget>[
                if (business.canChange(Permission.businessUpdate))
                  SizedBox(
                    width: 110,
                    child: FinButton(
                      label: tr('overview.document.edit'),
                      variant: FinButtonVariant.cream,
                      size: FinButtonSize.sm,
                      fullWidth: true,
                      onPressed: () => context.go(profile),
                    ),
                  ),
                const Spacer(),
                FinButton(
                  label: tr('overview.document.view'),
                  variant: FinButtonVariant.documentLink,
                  size: FinButtonSize.inline,
                  onPressed: () => context.go(profile),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ContactsCard extends ConsumerWidget {
  const _ContactsCard({required this.business});

  final Business business;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final List<(String, String?)> rows = <(String, String?)>[
      (tr('overview.contacts.city'), business.city),
      (tr('overview.contacts.address'), business.address),
      (tr('overview.contacts.phone'), business.phone),
      (tr('overview.contacts.email'), business.email),
      (tr('overview.contacts.website'), business.website),
    ];
    return FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: tr('overview.contacts.title')),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 15, 20, 20),
            child: Column(
              // Full-width rows, label left / value right (Web ContactsCard).
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                for (final (String label, String? value) in rows) ...<Widget>[
                  DetailRow(label: label, value: value, emptyText: tr('overview.contacts.notSet')),
                  const SizedBox(height: 12),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SettingsCard extends ConsumerWidget {
  const _SettingsCard({required this.settings, required this.onRetry});

  final AsyncValue<BusinessSettings> settings;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final BusinessSettings? data = settings.value;
    return FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: tr('overview.settings.title')),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 15, 20, 20),
            child: data == null
                ? (settings.hasError
                      ? ErrorAlert(error: settings.error!, onRetry: onRetry)
                      : const Skeleton(height: 55, radius: 14))
                : Column(
                    children: <Widget>[
                      ListRow(title: tr('overview.settings.language'), trailing: data.language.nativeName),
                      const SizedBox(height: 12),
                      ListRow(title: tr('overview.settings.dateFormat'), trailing: data.dateFormat),
                      const SizedBox(height: 12),
                      ListRow(
                        title: tr('overview.stat.currency'),
                        trailing: data.baseCurrency,
                        trailingTone: FinTone.gold,
                      ),
                      const SizedBox(height: 12),
                      ListRow(title: tr('overview.stat.timezone'), trailing: data.timezone),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
