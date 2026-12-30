import 'package:flutter/widgets.dart' show BuildContext;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show ProviderOrFamily;

import '../../features/businesses/domain/business.dart';
import '../../features/categories/domain/category.dart';
import '../../features/products/domain/product.dart';
import '../api/json.dart';
import '../auth/session_controller.dart';
import 'providers.dart';

/// Server data, cached per session (every provider watches [sessionEpochProvider]). Equivalent of the Web's
/// TanStack Query keys (lib/query-keys.ts).

final businessProvider = FutureProvider.autoDispose.family<Business, String>((Ref ref, String businessId) {
  ref.watch(sessionEpochProvider);
  return ref.watch(businessRepositoryProvider).get(businessId);
});

final businessSettingsProvider = FutureProvider.autoDispose.family<BusinessSettings, String>((
  Ref ref,
  String businessId,
) {
  ref.watch(sessionEpochProvider);
  return ref.watch(businessRepositoryProvider).getSettings(businessId);
});

/// Units never change during a session: cached for the whole session.
final FutureProvider<List<ProductUnit>> productUnitsProvider = FutureProvider<List<ProductUnit>>((Ref ref) {
  ref.watch(sessionEpochProvider);
  return ref.watch(productRepositoryProvider).units();
});

typedef CategoryListKey = ({String businessId, String status});

final categoriesProvider = FutureProvider.autoDispose.family<List<Category>, CategoryListKey>((
  Ref ref,
  CategoryListKey key,
) {
  ref.watch(sessionEpochProvider);
  return ref.watch(categoryRepositoryProvider).list(key.businessId, key.status);
});

typedef ProductListKey = ({String businessId, ProductListQuery query, bool canSeeCost});

final productListProvider = FutureProvider.autoDispose.family<PagedList<Product>, ProductListKey>((
  Ref ref,
  ProductListKey key,
) {
  ref.watch(sessionEpochProvider);
  return ref.watch(productRepositoryProvider).list(key.businessId, key.query, canSeeCost: key.canSeeCost);
});

/// Whether the business has at least one product, active or deactivated (Module 01 contract §3.8: once it does, a
/// different `base_currency` is refused with 409 BASE_CURRENCY_LOCKED and the currency field should be disabled).
/// One documented call: `GET {b}/products?status=all&page_size=1`, reading only `total`. Needs `product:read`.
final businessHasProductsProvider = FutureProvider.autoDispose.family<bool, String>((Ref ref, String businessId) async {
  ref.watch(sessionEpochProvider);
  final PagedList<Product> page = await ref
      .watch(productRepositoryProvider)
      .list(businessId, const ProductListQuery(pageSize: 1, status: 'all'), canSeeCost: false);
  return page.total > 0;
});

typedef ProductKey = ({String businessId, String productId, bool canSeeCost});

final productProvider = FutureProvider.autoDispose.family<Product, ProductKey>((Ref ref, ProductKey key) {
  ref.watch(sessionEpochProvider);
  return ref.watch(productRepositoryProvider).get(key.businessId, key.productId, canSeeCost: key.canSeeCost);
});

/// Keeps every cached view consistent after a change (Web: useBusinessCache / useProductsCache /
/// useCategoriesCache). Works with a [WidgetRef] or a [Ref] through [invalidate].
class DataCache {
  const DataCache(this.invalidate);

  final void Function(ProviderOrFamily provider) invalidate;

  /// Business detail (with my_permissions/version) and /me (memberships carry name and status). There is no
  /// business list to refresh: ONE ACCOUNT = ONE SHOP.
  void businessChanged(String businessId) {
    invalidate(businessProvider(businessId));
    invalidate(meProvider);
  }

  /// Settings also refresh the detail (base_currency and timezone are part of BusinessResponse).
  void settingsChanged(String businessId) {
    invalidate(businessSettingsProvider(businessId));
    businessChanged(businessId);
  }

  /// Product writes return the whole product: refresh the detail, lists and category counts.
  void productsChanged() {
    invalidate(productProvider);
    invalidate(productListProvider);
    invalidate(categoriesProvider);
    invalidate(businessHasProductsProvider);
  }

  /// Category changes show up in category lists and in products (embedded name, list filter).
  void categoriesChanged() {
    invalidate(categoriesProvider);
    invalidate(productListProvider);
    invalidate(productProvider);
  }
}

extension DataCacheOnWidgetRef on WidgetRef {
  DataCache get cache => DataCache(invalidate);
}

/// The app's [ProviderContainer]. It lives as long as the app, unlike a widget's `ref`: Riverpod 3 throws a
/// StateError when a widget's `ref` is used after the widget is unmounted (e.g. the user left the screen while a
/// request was running). Async UI code takes what it needs from here BEFORE its first `await`.
ProviderContainer appContainer(BuildContext context) => ProviderScope.containerOf(context, listen: false);

/// A [DataCache] that stays usable after the widget that started a write is gone, so a write that succeeded on the
/// server still refreshes every cached view. Take it before the first `await`; use `ref.cache` only synchronously.
DataCache containerCache(BuildContext context) => DataCache(appContainer(context).invalidate);
