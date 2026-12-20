import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/json.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/domain/user.dart';
import '../domain/business.dart';

const int _searchMax = 100;
const List<(String, String)> _statuses = <(String, String)>[
  ('active', 'businesses.filter.active'),
  ('deactivated', 'businesses.filter.deactivated'),
  ('all', 'businesses.filter.all'),
];
const List<(String, String)> _sorts = <(String, String)>[
  ('-created_at', 'businesses.sort.newest'),
  ('created_at', 'businesses.sort.oldest'),
  ('name', 'businesses.sort.nameAsc'),
  ('-name', 'businesses.sort.nameDesc'),
  ('-updated_at', 'businesses.sort.updated'),
  ('updated_at', 'businesses.sort.updatedOldest'),
];

/// GET /businesses — the caller's businesses with ACTIVE membership (search, status, sort, paging). Memberships
/// an owner deactivated are not listed by the backend; /me reports them (info alert).
class BusinessListPage extends ConsumerStatefulWidget {
  const BusinessListPage({super.key});

  @override
  ConsumerState<BusinessListPage> createState() => _BusinessListPageState();
}

class _BusinessListPageState extends ConsumerState<BusinessListPage> {
  final TextEditingController _search = TextEditingController();
  Timer? _debounce;
  BusinessListQuery _query = const BusinessListQuery();
  PagedList<BusinessSummary>? _last;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  /// Debounced search (300 ms), resets to page 1.
  void _onSearch(String text) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      final String trimmed = text.trim();
      if (trimmed == _query.q) return;
      setState(() => _query = BusinessListQuery(q: trimmed, status: _query.status, sort: _query.sort));
    });
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final AsyncValue<PagedList<BusinessSummary>> list = ref.watch(businessListProvider(_query));
    final List<Membership> revoked = (ref.watch(meProvider).value?.businesses ?? const <Membership>[])
        .where((Membership m) => m.status == 'deactivated')
        .toList();
    if (list.hasValue) _last = list.value;
    final PagedList<BusinessSummary>? data = list.value ?? (list.isLoading ? _last : null);
    final bool filtered = _query.q.isNotEmpty || _query.status != 'active';

    return FinPage(
      title: tr('page.businesses.title'),
      actions: <Widget>[
        FinButton.icon(
          icon: Icons.person_outline_rounded,
          tooltip: tr('nav.account'),
          onPressed: () => context.push(Paths.account),
        ),
      ],
      onRefresh: () async => ref.invalidate(businessListProvider(_query)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(
            title: tr('page.businesses.title'),
            description: tr('businesses.description'),
            actions: FinButton(
              label: tr('businesses.create'),
              icon: Icons.add_rounded,
              fullWidth: true,
              onPressed: () => context.push(Paths.newBusiness),
            ),
          ),
          if (revoked.isNotEmpty) ...<Widget>[
            FinAlert(
              message: tr('businesses.revoked', <String, Object?>{
                'names': revoked.map((Membership m) => m.businessName).join(', '),
              }),
            ),
            const SizedBox(height: 18),
          ],
          FinTextField(
            controller: _search,
            hintText: tr('businesses.search'),
            maxLength: _searchMax,
            prefixIcon: Icons.search_rounded,
            textInputAction: TextInputAction.search,
            onChanged: _onSearch,
            semanticLabel: tr('businesses.search'),
          ),
          const SizedBox(height: 12),
          SegmentedFilter<String>(
            label: tr('businesses.filter.label'),
            value: _query.status,
            options: <(String, String)>[for (final (String v, String k) in _statuses) (v, tr(k))],
            onChanged: (String status) =>
                setState(() => _query = BusinessListQuery(q: _query.q, status: status, sort: _query.sort)),
          ),
          const SizedBox(height: 12),
          FinSelectField<String>(
            value: _query.sort,
            sheetTitle: tr('businesses.sort.label'),
            options: <FinOption<String>>[for (final (String v, String k) in _sorts) FinOption<String>(v, tr(k))],
            onChanged: (String sort) =>
                setState(() => _query = BusinessListQuery(q: _query.q, status: _query.status, sort: sort)),
          ),
          const SizedBox(height: 18),
          if (data == null && list.hasError)
            ErrorAlert(error: list.error!, onRetry: () => ref.invalidate(businessListProvider(_query)))
          else if (data == null)
            const Column(
              children: <Widget>[
                Skeleton(height: 120, radius: 18),
                SizedBox(height: 14),
                Skeleton(height: 120, radius: 18),
              ],
            )
          else if (data.items.isEmpty)
            FinCard(
              child: filtered
                  ? EmptyState(
                      icon: Icons.search_off_rounded,
                      title: tr('businesses.noResults.title'),
                      description: tr('businesses.noResults.description'),
                    )
                  : EmptyState(
                      icon: Icons.storefront_outlined,
                      title: tr('businesses.empty.title'),
                      description: tr('businesses.empty.description'),
                      action: FinButton(
                        label: tr('businesses.create'),
                        icon: Icons.add_rounded,
                        onPressed: () => context.push(Paths.newBusiness),
                      ),
                    ),
            )
          else ...<Widget>[
            AnimatedOpacity(
              duration: const Duration(milliseconds: 150),
              opacity: list.isLoading ? 0.7 : 1,
              child: Column(
                children: <Widget>[
                  for (final BusinessSummary item in data.items) ...<Widget>[
                    _BusinessCard(business: item),
                    const SizedBox(height: 14),
                  ],
                ],
              ),
            ),
            Text(
              '${tr('businesses.total', <String, Object?>{'count': data.total})} · '
              '${tr('businesses.pagination', <String, Object?>{'page': _query.page, 'pages': data.pages})}',
              style: FinText.s12(context.tokens.fgSubtle),
            ),
            PaginationBar(
              page: _query.page,
              pages: data.pages,
              labelKey: 'businesses.pagination',
              onPage: (int page) => setState(
                () => _query = BusinessListQuery(page: page, q: _query.q, status: _query.status, sort: _query.sort),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _BusinessCard extends ConsumerWidget {
  const _BusinessCard({required this.business});

  final BusinessSummary business;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final t = context.tokens;
    final bool owner = business.myRole == 'owner';
    final Widget avatar = FinAvatar(name: business.name, tone: owner ? FinTone.gold : FinTone.brand);
    return Semantics(
      button: true,
      label: business.name,
      child: FinCard(
        padding: const EdgeInsets.all(20),
        onTap: () => context.go(Paths.business(business.id)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                if (business.logoUrl != null)
                  ClipOval(
                    child: Image.network(
                      business.logoUrl!,
                      width: 36,
                      height: 36,
                      fit: BoxFit.contain,
                      errorBuilder: (_, _, _) => avatar,
                    ),
                  )
                else
                  avatar,
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(business.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: FinText.s17Bold(t.fg)),
                      Text.rich(
                        TextSpan(
                          children: <InlineSpan>[
                            TextSpan(text: '${business.city ?? '—'} · '),
                            TextSpan(
                              text: business.baseCurrency,
                              style: TextStyle(fontWeight: FontWeight.w700, color: t.gold400),
                            ),
                          ],
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: FinText.s12(t.fgSubtle),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: t.fgSubtle),
              ],
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                FinBadge(small: true, tone: FinTone.neutral, label: tr(owner ? 'role.owner' : 'role.seller')),
                FinBadge(
                  small: true,
                  tone: business.status == 'active' ? FinTone.brand : FinTone.gold,
                  label: tr(business.status == 'active' ? 'status.active' : 'status.deactivated'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
