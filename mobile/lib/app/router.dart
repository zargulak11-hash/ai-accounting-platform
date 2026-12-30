import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../core/api/api_client.dart';
import '../core/auth/session_controller.dart';
import '../features/account/presentation/account_page.dart';
import '../features/auth/domain/user.dart';
import '../features/auth/presentation/login_page.dart';
import '../features/auth/presentation/register_page.dart';
import '../features/auth/presentation/set_password_page.dart';
import '../features/auth/presentation/splash_page.dart';
import '../features/businesses/domain/business_payloads.dart';
import '../features/businesses/presentation/business_shell.dart';
import '../features/businesses/presentation/create_business_page.dart';
import '../features/businesses/presentation/more_page.dart';
import '../features/businesses/presentation/overview_page.dart';
import '../features/businesses/presentation/profile_page.dart';
import '../features/businesses/presentation/settings_page.dart';
import '../features/businesses/presentation/shop_access_blocked_page.dart';
import '../features/categories/presentation/categories_page.dart';
import '../features/products/presentation/product_detail_page.dart';
import '../features/products/presentation/product_form_page.dart';
import '../features/products/presentation/products_page.dart';
import 'not_found_page.dart';
import 'paths.dart';

/// Bridges Riverpod session state to go_router: re-runs [redirect] when the session or `/me` changes.
class _RouterRefresh extends ChangeNotifier {
  _RouterRefresh(Ref ref) {
    ref.listen<SessionState>(sessionProvider, (_, _) => notifyListeners());
    ref.listen<AsyncValue<Me>>(meProvider, (AsyncValue<Me>? previous, AsyncValue<Me> next) {
      // Only a change that can move the user matters (not every reload of the same data).
      final Me? before = previous?.value;
      final Me? after = next.value;
      if ((before == null) != (after == null) ||
          before?.mustChangePassword != after?.mustChangePassword ||
          before?.id != after?.id ||
          (before != null && after != null && _membershipsKey(before) != _membershipsKey(after)) ||
          (after == null && next.hasError)) {
        notifyListeners();
      }
    });
  }
}

/// Everything of the memberships that the single-shop guard looks at.
String _membershipsKey(Me me) =>
    me.businesses.map((Membership m) => '${m.businessId}:${m.status}:${m.businessStatus}').join(',');

Iterable<MembershipRef> _membershipRefs(Me me) =>
    me.businesses.map((Membership m) => (businessId: m.businessId, status: m.status, businessStatus: m.businessStatus));

/// Start page under ONE ACCOUNT = ONE SHOP: no membership → create the shop; one membership → that shop (also when
/// it is deactivated: the restore banner is there); access ended or more than one membership → a blocking page.
/// Never a shop list and never a silent choice between shops.
String startPathForMemberships(Iterable<MembershipRef> memberships) {
  final ({ShopAccess access, String? businessId}) shop = shopAccessFor(memberships);
  return switch (shop.access) {
    ShopAccess.none => Paths.newBusiness,
    ShopAccess.single => Paths.business(shop.businessId!),
    ShopAccess.accessEnded => Paths.shopAccessEnded,
    ShopAccess.multiple => Paths.shopAccessMultiple,
  };
}

/// Keeps a signed-in account inside what the single-shop rule allows (null = stay). Frontend rule only: the
/// backend does not enforce one shop per account yet.
String? singleShopRedirect(String loc, Iterable<MembershipRef> memberships) {
  final ({ShopAccess access, String? businessId}) shop = shopAccessFor(memberships);
  final String start = startPathForMemberships(memberships);
  if (loc == Paths.home) return start;
  switch (shop.access) {
    case ShopAccess.none:
      // Creating the one shop; the personal account page holds no shop data.
      return loc == Paths.newBusiness || loc == Paths.account ? null : start;
    case ShopAccess.accessEnded:
    case ShopAccess.multiple:
      return loc == start ? null : start;
    case ShopAccess.single:
      if (loc == Paths.newBusiness || Paths.isShopAccessPage(loc)) return start;
      final String? id = Paths.businessIdOf(loc);
      if (id != null && id.toLowerCase() != shop.businessId!.toLowerCase()) return start;
      return null;
  }
}

/// Navigation guards. They shape navigation only — the backend enforces authentication, forced password change,
/// permissions and tenant isolation on every request.
String? finRedirect(Ref ref, GoRouterState state) {
  final String loc = state.matchedLocation;
  final Uri uri = state.uri;
  final SessionState session = ref.read(sessionProvider);
  String? fromParam() => uri.queryParameters['from'];
  String withFrom(String path, String? from) {
    final String? safe = Paths.safeReturnPath(from);
    return safe == null || safe == Paths.home ? path : '$path?from=${Uri.encodeQueryComponent(safe)}';
  }

  switch (session.status) {
    case SessionStatus.restoring:
      return loc == Paths.splash ? null : withFrom(Paths.splash, uri.toString());
    case SessionStatus.signedOut:
      if (Paths.isGuestOnly(loc)) return null;
      // After a deliberate sign-out, do not remember a page: the next person on a shared device starts fresh.
      if (session.lastEndReason == SessionEndReason.signedOut) return Paths.login;
      return withFrom(Paths.login, loc == Paths.splash ? fromParam() : uri.toString());
    case SessionStatus.signedIn:
      final Me? me = ref.read(meProvider).value;
      if (me == null) {
        if (loc == Paths.splash) return null;
        return withFrom(Paths.splash, Paths.isGuestOnly(loc) ? fromParam() : uri.toString());
      }
      if (me.mustChangePassword) return loc == Paths.setPassword ? null : Paths.setPassword;
      if (loc == Paths.setPassword) return Paths.home;
      if (Paths.isGuestOnly(loc) || loc == Paths.splash) return Paths.safeReturnPath(fromParam()) ?? Paths.home;
      return singleShopRedirect(loc, _membershipRefs(me));
  }
}

final Provider<GoRouter> routerProvider = Provider<GoRouter>((Ref ref) {
  final _RouterRefresh refresh = _RouterRefresh(ref);
  final GoRouter router = GoRouter(
    initialLocation: Paths.splash,
    refreshListenable: refresh,
    redirect: (BuildContext context, GoRouterState state) => finRedirect(ref, state),
    errorBuilder: (BuildContext context, GoRouterState state) => const NotFoundPage(),
    routes: <RouteBase>[
      GoRoute(path: Paths.splash, builder: (_, _) => const SplashPage()),
      GoRoute(path: Paths.login, builder: (_, _) => const LoginPage()),
      GoRoute(path: Paths.register, builder: (_, _) => const RegisterPage()),
      GoRoute(path: Paths.setPassword, builder: (_, _) => const SetPasswordPage()),
      // "/" always redirects to the start page; this builder is only a fallback.
      GoRoute(path: Paths.home, builder: (_, _) => const SplashPage()),
      // ONE ACCOUNT = ONE SHOP: there is no shop list. Creating a shop is allowed only without any membership.
      GoRoute(path: Paths.newBusiness, builder: (_, _) => const CreateBusinessPage()),
      GoRoute(
        path: Paths.shopAccessMultiple,
        builder: (_, _) => const ShopAccessBlockedPage(reason: ShopBlockReason.multiple),
      ),
      GoRoute(
        path: Paths.shopAccessEnded,
        builder: (_, _) => const ShopAccessBlockedPage(reason: ShopBlockReason.accessEnded),
      ),
      GoRoute(path: Paths.account, builder: (_, _) => const AccountPage()),
      ShellRoute(
        builder: (BuildContext context, GoRouterState state, Widget child) => BusinessShell(
          businessId: state.pathParameters['businessId'] ?? '',
          location: state.matchedLocation,
          child: child,
        ),
        routes: <RouteBase>[
          GoRoute(
            path: '/b/:businessId',
            builder: (_, _) => const OverviewPage(),
            routes: <RouteBase>[
              GoRoute(path: 'profile', builder: (_, _) => const ProfilePage()),
              GoRoute(path: 'settings', builder: (_, _) => const SettingsPage()),
              GoRoute(path: 'more', builder: (_, _) => const MorePage()),
              GoRoute(path: 'categories', builder: (_, _) => const CategoriesPage()),
              GoRoute(
                path: 'products',
                builder: (_, _) => const ProductsPage(),
                routes: <RouteBase>[
                  GoRoute(
                    path: 'new',
                    builder: (_, GoRouterState state) =>
                        ProductFormPage(initialBarcode: state.uri.queryParameters['barcode']),
                  ),
                  GoRoute(
                    path: ':productId',
                    builder: (_, GoRouterState state) =>
                        ProductDetailPage(productId: state.pathParameters['productId']!),
                    routes: <RouteBase>[
                      GoRoute(
                        path: 'edit',
                        builder: (_, GoRouterState state) =>
                            ProductFormPage(productId: state.pathParameters['productId']),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});
