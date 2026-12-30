import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/dates.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_page.dart';
import '../../auth/presentation/sign_out_button.dart';
import '../data/business_repository.dart';
import '../domain/business.dart';

/// The loaded business (with the caller's permissions) for every page under `/b/:businessId`.
class BusinessScope extends InheritedWidget {
  const BusinessScope({super.key, required this.business, required super.child});

  final Business business;

  static Business of(BuildContext context) {
    final BusinessScope? scope = context.dependOnInheritedWidgetOfExactType<BusinessScope>();
    assert(scope != null, 'BusinessScope.of() used outside a business route');
    return scope!.business;
  }

  @override
  bool updateShouldNotify(BusinessScope oldWidget) => !identical(business, oldWidget.business);
}

class _NavItem {
  const _NavItem(this.path, this.label, this.icon, this.selectedIcon, {this.exact = false});

  final String path;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final bool exact;
}

/// Loads the business named in the URL and shows the business sections in a bottom navigation bar:
/// Overview · Products · Categories (with product:read) · More (profile, settings, my businesses, account,
/// sign out). There is no Staff section (PR-01 is unresolved; one shop = one shop account).
class BusinessShell extends ConsumerWidget {
  const BusinessShell({super.key, required this.businessId, required this.location, required this.child});

  final String businessId;
  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    if (!Paths.isUuid(businessId)) return const _BusinessNotFound();
    final AsyncValue<Business> query = ref.watch(businessProvider(businessId));
    final Business? business = query.value;
    if (business == null) {
      if (query.hasError) {
        final ApiError error = ApiError.from(query.error!);
        if (error.status == 404) return const _BusinessNotFound();
        // ONE ACCOUNT = ONE SHOP: there is no other shop to go to, so Sign out is offered next to Retry.
        return FinPage(
          title: tr('app.name'),
          body: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              LoadFailedState(error: error, onRetry: () => ref.invalidate(businessProvider(businessId))),
              const SizedBox(height: 12),
              const SignOutButton(variant: FinButtonVariant.ghost),
            ],
          ),
        );
      }
      return FinPage(
        body: Semantics(
          label: tr('common.loading'),
          child: const Center(child: FinSpinner(size: 26)),
        ),
      );
    }

    final List<_NavItem> items = <_NavItem>[
      _NavItem(
        Paths.business(business.id),
        tr('nav.overview'),
        Icons.space_dashboard_outlined,
        Icons.space_dashboard_rounded,
        exact: true,
      ),
      if (business.can(Permission.productRead)) ...<_NavItem>[
        _NavItem(
          Paths.products(business.id),
          tr('nav.products'),
          Icons.inventory_2_outlined,
          Icons.inventory_2_rounded,
        ),
        _NavItem(Paths.categories(business.id), tr('nav.categories'), Icons.folder_outlined, Icons.folder_rounded),
      ],
      _NavItem(Paths.businessMore(business.id), tr('mobile.nav.more'), Icons.menu_rounded, Icons.menu_open_rounded),
    ];
    // Profile and settings live under "More".
    final String path = Uri.decodeComponent(location);
    int selected = items.length - 1;
    for (int i = 0; i < items.length; i++) {
      final String p = Uri.decodeComponent(items[i].path);
      if (items[i].exact ? path == p : (path == p || path.startsWith('$p/'))) {
        selected = i;
        break;
      }
    }

    final FinTokens t = context.tokens;
    return BusinessScope(
      business: business,
      child: Scaffold(
        backgroundColor: t.canvas,
        body: child,
        bottomNavigationBar: NavigationBar(
          selectedIndex: selected,
          backgroundColor: t.c(FinColor.sidebar),
          indicatorColor: t.c(FinColor.navActive),
          surfaceTintColor: Colors.transparent,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          onDestinationSelected: (int i) => context.go(items[i].path),
          destinations: <Widget>[
            for (final _NavItem item in items)
              NavigationDestination(
                icon: Icon(item.icon, color: t.fgNav),
                selectedIcon: Icon(item.selectedIcon, color: t.c(FinColor.navActiveFg)),
                label: item.label,
              ),
          ],
        ),
      ),
    );
  }
}

class _BusinessNotFound extends ConsumerWidget {
  const _BusinessNotFound();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    return FinPage(
      body: StatusState(
        icon: Icons.store_mall_directory_outlined,
        title: tr('state.businessNotFound.title'),
        description: tr('state.businessNotFound.description'),
        // "Go home" opens the account's one shop again (ONE ACCOUNT = ONE SHOP), so Sign out is the way out.
        action: Wrap(
          alignment: WrapAlignment.center,
          spacing: 8,
          runSpacing: 8,
          children: <Widget>[
            FinButton(label: tr('state.notFound.action'), onPressed: () => context.go(Paths.home)),
            const SignOutButton(variant: FinButtonVariant.ghost),
          ],
        ),
      ),
    );
  }
}

/// [FinPage] for business sections: the deactivated-business banner on top of every page.
class BusinessPage extends StatelessWidget {
  const BusinessPage({
    super.key,
    required this.title,
    required this.body,
    this.actions = const <Widget>[],
    this.onRefresh,
  });

  final String title;
  final Widget body;
  final List<Widget> actions;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) => FinPage(
    title: title,
    actions: actions,
    onRefresh: onRefresh,
    body: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[const DeactivatedBanner(), body]),
  );
}

/// Shown on every page of a deactivated business. Owners (business:restore) can restore it here:
/// POST /businesses/{id}/restore → 200 (409 BUSINESS_NOT_DEACTIVATED if already active).
class DeactivatedBanner extends ConsumerStatefulWidget {
  const DeactivatedBanner({super.key});

  @override
  ConsumerState<DeactivatedBanner> createState() => _DeactivatedBannerState();
}

class _DeactivatedBannerState extends ConsumerState<DeactivatedBanner> {
  bool _busy = false;
  ApiError? _error;

  Future<void> _restore(Business business) async {
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final Translator tr = ref.read(translatorProvider);
    final BusinessRepository repository = ref.read(businessRepositoryProvider);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await repository.restore(business.id);
      cache.businessChanged(business.id);
      showFinToast(tr('business.restore.done'));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'BUSINESS_NOT_DEACTIVATED') cache.businessChanged(business.id);
      if (mounted) setState(() => _error = api);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Business business = BusinessScope.of(context);
    if (business.isActive) return const SizedBox.shrink();
    final Translator tr = ref.watch(translatorProvider);
    final String? since = business.deactivatedAt == null
        ? null
        : formatBusinessDate(business.deactivatedAt!, 'DD.MM.YYYY', business.timezone);
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinAlert(
            tone: AlertTone.warning,
            title: tr('business.deactivated.title'),
            message: since != null
                ? tr('business.deactivated.since', <String, Object?>{'date': since})
                : tr('business.deactivated.description'),
            action: business.can(Permission.businessRestore)
                ? FinButton(
                    label: tr('business.restore.action'),
                    icon: Icons.restore_rounded,
                    variant: FinButtonVariant.secondary,
                    size: FinButtonSize.sm,
                    loading: _busy,
                    onPressed: () => _restore(business),
                  )
                : null,
          ),
          if (_error != null) ...<Widget>[const SizedBox(height: 12), ErrorAlert(error: _error!)],
        ],
      ),
    );
  }
}
