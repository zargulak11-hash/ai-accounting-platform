import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/json.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/format/money.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../businesses/domain/business.dart';
import '../../businesses/presentation/business_shell.dart';
import '../../categories/domain/category.dart';
import '../domain/product.dart';
import 'barcode_lookup.dart';
import 'catalog_bits.dart';

const int _searchMax = 100;
const List<(String, String)> _statuses = <(String, String)>[
  ('active', 'catalog.filter.active'),
  ('deactivated', 'catalog.filter.deactivated'),
  ('all', 'catalog.filter.all'),
];
const List<(String, String)> _sorts = <(String, String)>[
  ('name', 'products.sort.nameAsc'),
  ('-name', 'products.sort.nameDesc'),
  ('-created_at', 'products.sort.newest'),
  ('created_at', 'products.sort.oldest'),
  ('-updated_at', 'products.sort.updated'),
  ('updated_at', 'products.sort.updatedOldest'),
  ('selling_price', 'products.sort.priceAsc'),
  ('-selling_price', 'products.sort.priceDesc'),
];

/// GET {b}/products — search (name contains · SKU prefix · exact barcode), status, category (incl. "none"),
/// barcode presence, sort and paging. Owners and sellers read; only `product_cost:read` shows the purchase
/// price, only `product:manage` on an active business shows "New product".
class ProductsPage extends ConsumerStatefulWidget {
  const ProductsPage({super.key});

  @override
  ConsumerState<ProductsPage> createState() => _ProductsPageState();
}

class _ProductsPageState extends ConsumerState<ProductsPage> {
  final TextEditingController _search = TextEditingController();
  Timer? _debounce;
  ProductListQuery _query = const ProductListQuery();
  PagedList<Product>? _last;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _set(ProductListQuery query) => setState(() => _query = query);

  void _onSearch(String text) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      final String trimmed = text.trim();
      if (trimmed != _query.q) _set(_query.copyWith(q: trimmed, page: 1));
    });
  }

  void _clearFilters() {
    _search.clear();
    _set(const ProductListQuery());
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final bool canSeeCost = business.can(Permission.productCostRead);
    final bool canManage = business.canChange(Permission.productManage);
    final String Function(String) unitLabel = watchUnitLabel(ref);
    final Map<String, Category> categoryIndex = watchCategoryIndex(ref, business.id);
    final ProductListKey key = (businessId: business.id, query: _query, canSeeCost: canSeeCost);
    final AsyncValue<PagedList<Product>> list = ref.watch(productListProvider(key));
    if (list.hasValue) _last = list.value;
    final PagedList<Product>? data = list.value ?? (list.isLoading ? _last : null);

    // A page after the last one is not an error (items: [], real total): jump to the last page.
    final PagedList<Product>? fresh = list.value;
    if (fresh != null && fresh.items.isEmpty && fresh.total > 0 && _query.page > fresh.pages) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _set(_query.copyWith(page: fresh.pages));
      });
    }

    final List<FinOption<String>> categoryOptions = <FinOption<String>>[
      FinOption<String>('', tr('products.filter.allCategories')),
      FinOption<String>('none', tr('products.filter.noCategory')),
      for (final Category c in categoryIndex.values)
        FinOption<String>(
          c.id,
          c.status == 'active' ? c.name : tr('product.field.categoryDeactivated', <String, Object?>{'name': c.name}),
        ),
    ];

    return BusinessPage(
      title: tr('page.products.title'),
      onRefresh: () async => ref.invalidate(productListProvider(key)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(
            title: tr('page.products.title'),
            description: tr('products.description'),
            actions: canManage
                ? FinButton(
                    label: tr('products.new'),
                    icon: Icons.add_rounded,
                    fullWidth: true,
                    onPressed: () => context.go(Paths.newProduct(business.id)),
                  )
                : null,
          ),
          BarcodeLookup(businessId: business.id, canSeeCost: canSeeCost, canCreate: canManage),
          const SizedBox(height: 18),
          FinTextField(
            controller: _search,
            hintText: tr('products.search'),
            maxLength: _searchMax,
            prefixIcon: Icons.search_rounded,
            textInputAction: TextInputAction.search,
            onChanged: _onSearch,
            semanticLabel: tr('products.search'),
          ),
          const SizedBox(height: 12),
          SegmentedFilter<String>(
            label: tr('catalog.filter.label'),
            value: _query.status,
            options: <(String, String)>[for (final (String v, String k) in _statuses) (v, tr(k))],
            onChanged: (String v) => _set(_query.copyWith(status: v, page: 1)),
          ),
          const SizedBox(height: 12),
          FinSelectField<String>(
            value: categoryOptions.any((FinOption<String> o) => o.value == _query.categoryId) ? _query.categoryId : '',
            sheetTitle: tr('products.filter.category'),
            options: categoryOptions,
            onChanged: (String v) => _set(_query.copyWith(categoryId: v, page: 1)),
          ),
          const SizedBox(height: 12),
          FinSelectField<String>(
            value: _query.hasBarcode,
            sheetTitle: tr('products.filter.barcode'),
            options: <FinOption<String>>[
              FinOption<String>('', tr('products.filter.anyBarcode')),
              FinOption<String>('true', tr('products.filter.withBarcode')),
              FinOption<String>('false', tr('products.filter.withoutBarcode')),
            ],
            onChanged: (String v) => _set(_query.copyWith(hasBarcode: v, page: 1)),
          ),
          const SizedBox(height: 12),
          FinSelectField<String>(
            value: _query.sort,
            sheetTitle: tr('products.sort.label'),
            options: <FinOption<String>>[for (final (String v, String k) in _sorts) FinOption<String>(v, tr(k))],
            onChanged: (String v) => _set(_query.copyWith(sort: v, page: 1)),
          ),
          const SizedBox(height: 18),
          if (data == null && list.hasError)
            ErrorAlert(error: list.error!, onRetry: () => ref.invalidate(productListProvider(key)))
          else if (data == null)
            const FinCard(
              padding: EdgeInsets.all(18),
              child: Column(
                children: <Widget>[
                  Skeleton(height: 55, radius: 14),
                  SizedBox(height: 12),
                  Skeleton(height: 55, radius: 14),
                  SizedBox(height: 12),
                  Skeleton(height: 55, radius: 14),
                ],
              ),
            )
          else if (data.items.isEmpty)
            FinCard(
              child: _query.isFiltered
                  ? EmptyState(
                      icon: Icons.search_off_rounded,
                      title: tr('products.noResults.title'),
                      description: tr('products.noResults.description'),
                      action: FinButton(
                        label: tr('products.clearFilters'),
                        variant: FinButtonVariant.secondary,
                        onPressed: _clearFilters,
                      ),
                    )
                  : EmptyState(
                      icon: Icons.inventory_2_outlined,
                      title: tr('products.empty.title'),
                      description: tr(
                        canManage ? 'products.empty.ownerDescription' : 'products.empty.sellerDescription',
                      ),
                      action: canManage
                          ? FinButton(
                              label: tr('products.empty.action'),
                              icon: Icons.add_rounded,
                              onPressed: () => context.go(Paths.newProduct(business.id)),
                            )
                          : null,
                    ),
            )
          else ...<Widget>[
            AnimatedOpacity(
              duration: const Duration(milliseconds: 150),
              opacity: list.isLoading ? 0.7 : 1,
              child: Column(
                children: <Widget>[
                  for (final Product product in data.items) ...<Widget>[
                    _ProductCard(
                      businessId: business.id,
                      product: product,
                      canSeeCost: canSeeCost,
                      unitLabel: unitLabel,
                    ),
                    const SizedBox(height: 12),
                  ],
                ],
              ),
            ),
            Text(
              '${tr('products.total', <String, Object?>{'count': data.total})} · '
              '${tr('products.pagination', <String, Object?>{'page': _query.page, 'pages': data.pages})}',
              style: FinText.s12(context.tokens.fgSubtle),
            ),
            PaginationBar(
              page: _query.page,
              pages: data.pages,
              labelKey: 'products.pagination',
              onPage: (int page) => _set(_query.copyWith(page: page)),
            ),
          ],
        ],
      ),
    );
  }
}

/// One card per product (no sideways scrolling on a 375 px screen).
class _ProductCard extends ConsumerWidget {
  const _ProductCard({
    required this.businessId,
    required this.product,
    required this.canSeeCost,
    required this.unitLabel,
  });

  final String businessId;
  final Product product;
  final bool canSeeCost;
  final String Function(String) unitLabel;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final t = context.tokens;
    final String meta = <String>[
      product.category?.name ?? tr('products.noCategory'),
      unitLabel(product.unit),
      if (product.sku != null) tr('products.sku', <String, Object?>{'sku': product.sku}),
    ].join(' · ');
    return Semantics(
      button: true,
      label: product.name,
      child: FinCard(
        padding: const EdgeInsets.all(16),
        onTap: () => context.go(Paths.product(businessId, product.id)),
        child: Row(
          children: <Widget>[
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Expanded(
                        child: Text(
                          product.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: FinText.s15Bold(t.fg),
                        ),
                      ),
                      const SizedBox(width: 8),
                      ProductStatusBadge(status: product.status),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    meta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: FinText.s12(t.fgMuted, FontWeight.w400),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 12,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.end,
                    children: <Widget>[
                      Text(
                        formatMoney(product.sellingPrice, product.currency),
                        style: FinText.s16ExtraBold(t.fg).copyWith(fontFeatures: FinText.tabular),
                      ),
                      if (canSeeCost && product.purchasePrice != null)
                        Text(
                          '${tr('products.col.purchasePrice')}: ${formatMoney(product.purchasePrice!, product.currency)}',
                          style: FinText.s12(t.fgSubtle, FontWeight.w400).copyWith(fontFeatures: FinText.tabular),
                        ),
                      Text(
                        tr('products.barcodeCount', <String, Object?>{'count': product.barcodes.length}),
                        style: FinText.s12(t.fgSubtle, FontWeight.w400),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Icon(Icons.chevron_right_rounded, size: 18, color: t.fgSubtle),
          ],
        ),
      ),
    );
  }
}
