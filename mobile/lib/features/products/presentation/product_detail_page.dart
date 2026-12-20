import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/dates.dart';
import '../../../core/format/money.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../businesses/domain/business.dart';
import '../../businesses/presentation/business_shell.dart';
import '../../categories/domain/category.dart';
import '../data/product_repository.dart';
import '../domain/product.dart';
import 'catalog_bits.dart';
import 'product_not_found.dart';

const Set<String> _lifecycleConflicts = <String>{'PRODUCT_ALREADY_DEACTIVATED', 'PRODUCT_NOT_DEACTIVATED'};

/// GET {b}/products/{id} — details for owners and sellers (sellers: read-only, never a purchase price).
/// Owners on an active business: Edit · Deactivate / Restore (confirmed) · add/remove barcodes.
class ProductDetailPage extends ConsumerStatefulWidget {
  const ProductDetailPage({super.key, required this.productId});

  final String productId;

  @override
  ConsumerState<ProductDetailPage> createState() => _ProductDetailPageState();
}

class _ProductDetailPageState extends ConsumerState<ProductDetailPage> {
  bool _statusPending = false;
  ApiError? _actionError;

  Future<void> _changeStatus(Business business, Product product, bool canSeeCost) async {
    final Translator tr = ref.read(translatorProvider);
    final bool active = product.isActive;
    final bool confirmed = await showConfirmSheet(
      context,
      title: tr(active ? 'product.deactivate.title' : 'product.restore.title', <String, Object?>{'name': product.name}),
      description: tr(active ? 'product.deactivate.description' : 'product.restore.description'),
      confirmLabel: tr(active ? 'product.deactivate.action' : 'product.restore.action'),
      cancelLabel: tr('common.cancel'),
      danger: active,
    );
    if (!confirmed || !mounted) return;
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final ProductRepository repository = ref.read(productRepositoryProvider);
    setState(() {
      _actionError = null;
      _statusPending = true;
    });
    try {
      final Product saved = active
          ? await repository.deactivate(business.id, product.id, canSeeCost: canSeeCost)
          : await repository.restore(business.id, product.id, canSeeCost: canSeeCost);
      cache.productsChanged();
      showFinToast(
        tr(active ? 'product.deactivate.done' : 'product.restore.done', <String, Object?>{'name': saved.name}),
      );
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (_lifecycleConflicts.contains(api.code)) {
        // Someone else already did it: show the current state.
        cache.productsChanged();
        showFinToast(tr('catalog.stateChanged'), tone: ToastTone.info);
      } else {
        if (api.code == 'BUSINESS_DEACTIVATED') cache.businessChanged(business.id);
        if (api.code == 'NOT_FOUND') cache.productsChanged();
        if (mounted) setState(() => _actionError = api);
      }
    } finally {
      if (mounted) setState(() => _statusPending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    if (!Paths.isUuid(widget.productId)) {
      return BusinessPage(title: tr('page.products.title'), body: const ProductNotFound());
    }
    final bool canSeeCost = business.can(Permission.productCostRead);
    final bool canManage = business.canChange(Permission.productManage);
    final ProductKey key = (businessId: business.id, productId: widget.productId, canSeeCost: canSeeCost);
    final AsyncValue<Product> query = ref.watch(productProvider(key));
    final String dateFormat = ref.watch(businessSettingsProvider(business.id)).value?.dateFormat ?? 'DD.MM.YYYY';
    String formatDate(String iso) => formatBusinessDate(iso, dateFormat, business.timezone);
    final String Function(String) unitLabel = watchUnitLabel(ref);
    final Map<String, Category> categoryIndex = watchCategoryIndex(ref, business.id);

    final Product? product = query.value;
    if (product == null) {
      if (query.hasError) {
        final ApiError error = ApiError.from(query.error!);
        return BusinessPage(
          title: tr('page.products.title'),
          body: error.status == 404
              ? const ProductNotFound()
              : LoadFailedState(error: error, onRetry: () => ref.invalidate(productProvider(key))),
        );
      }
      return BusinessPage(title: tr('page.products.title'), body: const PageSkeleton());
    }

    final FinTokens t = context.tokens;
    final bool active = product.isActive;
    final String notSet = tr('product.detail.notSet');
    Widget card(String title, Widget child, {Widget? actions}) => FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: title, actions: actions),
          Padding(padding: const EdgeInsets.fromLTRB(20, 18, 20, 20), child: child),
        ],
      ),
    );
    Widget price(String label, String value, Color color) => Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(label, style: FinText.s12(t.fgMuted)),
          const SizedBox(height: 4),
          Text(value, style: FinText.price(color).copyWith(fontFeatures: FinText.tabular)),
        ],
      ),
    );

    return BusinessPage(
      title: product.name,
      onRefresh: () async => ref.invalidate(productProvider(key)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(
            title: product.name,
            description: product.sku != null
                ? tr('products.sku', <String, Object?>{'sku': product.sku})
                : tr('page.products.title'),
            actions: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                FinButton(
                  label: tr('product.backToList'),
                  icon: Icons.arrow_back_rounded,
                  variant: FinButtonVariant.secondary,
                  onPressed: () => context.go(Paths.products(business.id)),
                ),
                if (canManage) ...<Widget>[
                  FinButton(
                    label: tr('product.edit'),
                    icon: Icons.edit_outlined,
                    onPressed: () => context.go(Paths.editProduct(business.id, product.id)),
                  ),
                  FinButton(
                    label: tr(active ? 'product.deactivate.action' : 'product.restore.action'),
                    icon: active ? Icons.remove_shopping_cart_outlined : Icons.inventory_rounded,
                    variant: active ? FinButtonVariant.secondary : FinButtonVariant.gold,
                    foreground: active ? t.danger : null,
                    loading: _statusPending,
                    onPressed: () => _changeStatus(business, product, canSeeCost),
                  ),
                ],
              ],
            ),
          ),
          if (!active) ...<Widget>[
            FinAlert(
              tone: AlertTone.warning,
              title: tr('status.deactivated'),
              message: tr('product.detail.deactivatedNotice'),
            ),
            const SizedBox(height: 18),
          ],
          if (_actionError != null) ...<Widget>[ErrorAlert(error: _actionError!), const SizedBox(height: 18)],
          card(
            tr('product.detail.prices'),
            Column(
              children: <Widget>[
                price(tr('product.field.sellingPrice'), formatMoney(product.sellingPrice, product.currency), t.fg),
                if (canSeeCost) ...<Widget>[
                  const SizedBox(height: 12),
                  price(
                    tr('product.field.purchasePrice'),
                    product.purchasePrice == null ? notSet : formatMoney(product.purchasePrice!, product.currency),
                    t.fgMuted,
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 18),
          card(
            tr('product.detail.details'),
            actions: ProductStatusBadge(status: product.status, small: false),
            Column(
              children: <Widget>[
                DetailRow(label: tr('product.field.sku'), value: product.sku, emptyText: notSet),
                const SizedBox(height: 8),
                DetailRow(label: tr('product.field.unit'), value: unitLabel(product.unit), emptyText: notSet),
                const SizedBox(height: 8),
                DetailRow(
                  label: tr('product.field.category'),
                  valueWidget: CategoryLabel(category: product.category, index: categoryIndex),
                  emptyText: notSet,
                ),
                const SizedBox(height: 8),
                DetailRow(
                  label: tr('product.field.description'),
                  valueWidget: product.description == null
                      ? null
                      : Text(product.description!, style: FinText.s13(t.fg, FontWeight.w700)),
                  emptyText: notSet,
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          BarcodeManager(
            business: business,
            product: product,
            canManage: canManage,
            canSeeCost: canSeeCost,
            formatDate: formatDate,
          ),
          const SizedBox(height: 18),
          card(
            tr('product.detail.record'),
            Column(
              children: <Widget>[
                DetailRow(
                  label: tr('product.detail.createdAt'),
                  value: formatDate(product.createdAt),
                  emptyText: notSet,
                ),
                const SizedBox(height: 8),
                DetailRow(
                  label: tr('product.detail.updatedAt'),
                  value: formatDate(product.updatedAt),
                  emptyText: notSet,
                ),
                if (product.deactivatedAt != null) ...<Widget>[
                  const SizedBox(height: 8),
                  DetailRow(
                    label: tr('product.detail.deactivatedAt'),
                    value: formatDate(product.deactivatedAt!),
                    emptyText: notSet,
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Barcodes of one product.
///   POST   {b}/products/{id}/barcodes { barcode }  → 201 whole product (409 DUPLICATE_BARCODE, 422 TOO_MANY_BARCODES)
///   DELETE {b}/products/{id}/barcodes/{barcode_id} → 200 whole product
/// Both work on deactivated products. Read-only without product:manage on an active business.
class BarcodeManager extends ConsumerStatefulWidget {
  const BarcodeManager({
    super.key,
    required this.business,
    required this.product,
    required this.canManage,
    required this.canSeeCost,
    required this.formatDate,
  });

  final Business business;
  final Product product;
  final bool canManage;
  final bool canSeeCost;
  final String Function(String iso) formatDate;

  @override
  ConsumerState<BarcodeManager> createState() => _BarcodeManagerState();
}

class _BarcodeManagerState extends ConsumerState<BarcodeManager> {
  final TextEditingController _input = TextEditingController();
  final FocusNode _focus = FocusNode();
  bool _pending = false;
  String? _inputError;
  ApiError? _formError;

  @override
  void dispose() {
    _input.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _handleWriteError(ApiError api, DataCache cache) {
    if (api.code == 'BUSINESS_DEACTIVATED') cache.businessChanged(widget.business.id);
    if (api.code == 'NOT_FOUND' || api.code == 'TOO_MANY_BARCODES') cache.productsChanged();
  }

  Future<void> _add() async {
    if (_pending) return;
    final String? problem = barcodeInputProblem(_input.text);
    setState(() {
      _inputError = problem;
      _formError = null;
    });
    if (problem != null) return;
    final String barcode = _input.text.trim();
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final Translator tr = ref.read(translatorProvider);
    final ProductRepository repository = ref.read(productRepositoryProvider);
    setState(() => _pending = true);
    try {
      await repository.addBarcode(widget.business.id, widget.product.id, barcode, canSeeCost: widget.canSeeCost);
      cache.productsChanged();
      showFinToast(tr('barcodes.added', <String, Object?>{'barcode': barcode}));
      if (mounted) {
        _input.clear();
        _focus.requestFocus();
      }
    } catch (error) {
      final ApiError api = ApiError.from(error);
      _handleWriteError(api, cache);
      final FieldErrors fields = apiFieldErrors(
        api,
        mapField: (String f) => f == 'barcode' ? 'barcode' : null,
        translateCode: true,
      );
      if (mounted) {
        setState(() {
          _inputError = fields['barcode'];
          _formError = fields.isEmpty ? api : null;
        });
      }
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  Future<void> _remove(ProductBarcode item) async {
    final Translator tr = ref.read(translatorProvider);
    final bool confirmed = await showConfirmSheet(
      context,
      title: tr('barcodes.removeTitle', <String, Object?>{'barcode': item.barcode}),
      description: tr('barcodes.removeDescription'),
      confirmLabel: tr('barcodes.removeConfirm'),
      cancelLabel: tr('common.cancel'),
      danger: true,
    );
    if (!confirmed || !mounted) return;
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final ProductRepository repository = ref.read(productRepositoryProvider);
    try {
      await repository.removeBarcode(widget.business.id, widget.product.id, item.id, canSeeCost: widget.canSeeCost);
      cache.productsChanged();
      showFinToast(tr('barcodes.removed', <String, Object?>{'barcode': item.barcode}));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      _handleWriteError(api, cache);
      if (mounted) setState(() => _formError = api);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final FinTokens t = context.tokens;
    final List<ProductBarcode> barcodes = widget.product.barcodes;
    final bool full = barcodes.length >= maxBarcodes;
    return FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(
            title: tr('barcodes.title'),
            actions: Text(
              tr('barcodes.count', <String, Object?>{'count': barcodes.length, 'max': maxBarcodes}),
              style: FinText.s12(t.fgSubtle, FontWeight.w600).copyWith(fontFeatures: FinText.tabular),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 12)],
                if (barcodes.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: t.surfaceRaised,
                      borderRadius: BorderRadius.circular(FinRadius.xl2),
                    ),
                    child: Text(tr('barcodes.empty'), style: FinText.s13(t.fgMuted, FontWeight.w400)),
                  )
                else
                  for (final ProductBarcode item in barcodes)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 55),
                        padding: const EdgeInsets.fromLTRB(16, 8, 6, 8),
                        decoration: BoxDecoration(
                          color: t.surfaceRaised,
                          borderRadius: BorderRadius.circular(FinRadius.xl2),
                        ),
                        child: Row(
                          children: <Widget>[
                            Icon(Icons.qr_code_2_rounded, size: 16, color: t.fgSubtle),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    item.barcode,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontFamily: 'monospace',
                                      fontSize: 14,
                                      fontWeight: FontWeight.w700,
                                      color: t.fg,
                                      fontFeatures: FinText.tabular,
                                    ),
                                  ),
                                  Text(
                                    tr('barcodes.addedOn', <String, Object?>{
                                      'date': widget.formatDate(item.createdAt),
                                    }),
                                    style: FinText.s11(t.fgSubtle, FontWeight.w400),
                                  ),
                                ],
                              ),
                            ),
                            if (widget.canManage)
                              FinButton.icon(
                                icon: Icons.delete_outline_rounded,
                                tooltip: tr('barcodes.remove', <String, Object?>{'barcode': item.barcode}),
                                foreground: t.danger,
                                onPressed: () => _remove(item),
                              ),
                          ],
                        ),
                      ),
                    ),
                if (widget.canManage) ...<Widget>[
                  const SizedBox(height: 8),
                  if (full)
                    Text(tr('barcodes.limit'), style: FinText.s12(t.fgSubtle))
                  else
                    FinFormField(
                      label: tr('barcodes.input'),
                      error: _inputError,
                      child: Row(
                        children: <Widget>[
                          Expanded(
                            child: FinTextField(
                              controller: _input,
                              focusNode: _focus,
                              monospace: true,
                              maxLength: 74,
                              hintText: tr('lookup.placeholder'),
                              invalid: _inputError != null,
                              textInputAction: TextInputAction.done,
                              semanticLabel: tr('barcodes.input'),
                              onSubmitted: (_) => _add(),
                            ),
                          ),
                          const SizedBox(width: 8),
                          FinButton(
                            label: tr('barcodes.add'),
                            icon: Icons.add_rounded,
                            variant: FinButtonVariant.secondary,
                            loading: _pending,
                            onPressed: _add,
                          ),
                        ],
                      ),
                    ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
