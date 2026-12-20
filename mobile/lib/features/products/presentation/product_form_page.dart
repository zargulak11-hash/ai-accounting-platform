import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/money.dart';
import '../../../core/forms/form_errors.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/validation/amount.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/domain/user.dart';
import '../../businesses/domain/business.dart';
import '../../businesses/presentation/business_shell.dart';
import '../../categories/domain/category.dart';
import '../data/product_repository.dart';
import '../domain/product.dart';
import '../domain/product_payloads.dart';
import 'product_not_found.dart';

/// Create (POST {b}/products) and edit (PATCH {b}/products/{id}: changed fields + `version`).
/// `?barcode=` (from "Create product with this barcode") pre-fills the first barcode row.
/// Requires product:manage on an active business.
class ProductFormPage extends ConsumerWidget {
  const ProductFormPage({super.key, this.productId, this.initialBarcode});

  /// Null = create.
  final String? productId;
  final String? initialBarcode;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final bool create = productId == null;
    final String title = tr(create ? 'page.productNew.title' : 'page.productEdit.title');

    if (!business.can(Permission.productManage)) {
      return BusinessPage(
        title: title,
        body: StatusState(
          icon: Icons.lock_outline_rounded,
          title: tr('state.forbidden.title'),
          description: tr('state.forbidden.description'),
          action: FinButton(
            label: tr('product.backToList'),
            variant: FinButtonVariant.secondary,
            onPressed: () => context.go(Paths.products(business.id)),
          ),
        ),
      );
    }
    if (!business.isActive) {
      return BusinessPage(
        title: title,
        body: FinAlert(tone: AlertTone.warning, message: tr('errors.BUSINESS_DEACTIVATED')),
      );
    }
    if (create) {
      return BusinessPage(
        title: title,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            PageHeader(title: title, description: tr('product.create.description')),
            _ProductForm(business: business, product: null, initialBarcode: cleanBarcode(initialBarcode ?? '')),
          ],
        ),
      );
    }

    if (!Paths.isUuid(productId)) return BusinessPage(title: title, body: const ProductNotFound());
    final bool canSeeCost = business.can(Permission.productCostRead);
    final ProductKey key = (businessId: business.id, productId: productId!, canSeeCost: canSeeCost);
    final AsyncValue<Product> query = ref.watch(productProvider(key));
    final Product? product = query.value;
    if (product == null) {
      if (query.hasError) {
        final ApiError error = ApiError.from(query.error!);
        return BusinessPage(
          title: title,
          body: error.status == 404
              ? const ProductNotFound()
              : LoadFailedState(error: error, onRetry: () => ref.invalidate(productProvider(key))),
        );
      }
      return BusinessPage(title: title, body: const PageSkeleton());
    }
    return BusinessPage(
      title: title,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(title: title, description: product.name),
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Text(tr('product.edit.description'), style: FinText.s12(context.tokens.fgMuted, FontWeight.w400)),
          ),
          // Remount the form when a newer version is loaded (after "Reload" on a version conflict).
          _ProductForm(key: ValueKey<int>(product.version), business: business, product: product),
        ],
      ),
    );
  }
}

class _ProductForm extends ConsumerStatefulWidget {
  const _ProductForm({super.key, required this.business, required this.product, this.initialBarcode});

  final Business business;
  final Product? product;
  final String? initialBarcode;

  @override
  ConsumerState<_ProductForm> createState() => _ProductFormState();
}

class _ProductFormState extends ConsumerState<_ProductForm> {
  late final TextEditingController _name = TextEditingController(text: widget.product?.name ?? '');
  late final TextEditingController _description = TextEditingController(text: widget.product?.description ?? '');
  late final TextEditingController _sku = TextEditingController(text: widget.product?.sku ?? '');
  late final TextEditingController _selling = TextEditingController(text: widget.product?.sellingPrice ?? '');
  late final TextEditingController _purchase = TextEditingController(text: widget.product?.purchasePrice ?? '');
  late String _unit = widget.product?.unit ?? defaultUnit;
  late String _categoryId = widget.product?.category?.id ?? '';
  final List<TextEditingController> _barcodes = <TextEditingController>[];
  final List<FocusNode> _barcodeFocus = <FocusNode>[];
  FieldErrors _errors = const <String, String>{};
  ApiError? _formError;
  bool _conflict = false;
  bool _busy = false;

  bool get _create => widget.product == null;
  bool get _canSeeCost => widget.business.can(Permission.productCostRead);

  @override
  void initState() {
    super.initState();
    if (widget.initialBarcode != null) _addRow(widget.initialBarcode!);
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[
      _name,
      _description,
      _sku,
      _selling,
      _purchase,
      ..._barcodes,
    ]) {
      c.dispose();
    }
    for (final FocusNode f in _barcodeFocus) {
      f.dispose();
    }
    super.dispose();
  }

  void _addRow([String value = '', bool focus = false]) {
    final FocusNode node = FocusNode();
    _barcodes.add(TextEditingController(text: value));
    _barcodeFocus.add(node);
    if (focus) WidgetsBinding.instance.addPostFrameCallback((_) => node.requestFocus());
  }

  void _removeRow(int index) {
    final TextEditingController c = _barcodes.removeAt(index);
    final FocusNode f = _barcodeFocus.removeAt(index);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      c.dispose();
      f.dispose();
    });
    // Row errors are positional: clear them so they do not jump to another row.
    _errors = Map<String, String>.of(_errors)..removeWhere((String k, _) => k.startsWith('barcodes'));
  }

  FieldErrors _validate() {
    final FieldErrors problems = collectProblems(<String, String?>{
      'name': productNameProblem(_name.text),
      'description': descriptionProblem(_description.text),
      'sku': skuProblem(_sku.text),
      'unit': _unit.isEmpty ? 'validation.required' : null,
      'selling_price': amountFieldProblem(_selling.text, decimals: 2, required: true),
      if (_canSeeCost) 'purchase_price': amountFieldProblem(_purchase.text, decimals: 4, required: false),
    });
    if (_create) {
      final Set<String> seen = <String>{};
      int filled = 0;
      for (int i = 0; i < _barcodes.length; i++) {
        final String value = _barcodes[i].text.trim();
        if (value.isEmpty) continue;
        filled++;
        final String? rowProblem = barcodeRowProblem(value);
        if (rowProblem != null) {
          problems['barcodes.$i'] = rowProblem;
        } else if (!seen.add(value)) {
          // Barcodes are case-sensitive: "abc" and "ABC" are different codes.
          problems['barcodes.$i'] = 'validation.barcode.duplicate';
        }
      }
      if (filled > maxBarcodes) problems['barcodes'] = 'validation.barcodes.max';
    }
    return problems;
  }

  ProductFormValues _values() => ProductFormValues(
    name: collapseWhitespace(_name.text),
    description: _description.text.trim(),
    sku: _sku.text.trim(),
    unit: _unit,
    categoryId: _categoryId,
    sellingPrice: normalizeAmountInput(_selling.text),
    purchasePrice: normalizeAmountInput(_purchase.text),
    barcodes: <String>[
      for (final TextEditingController c in _barcodes)
        if (c.text.trim().isNotEmpty) c.text.trim(),
    ],
  );

  /// Cache refresh happens even if the form is gone; the form itself is only touched while mounted.
  void _onApiError(ApiError api, DataCache cache) {
    if (api.code == 'BUSINESS_DEACTIVATED') cache.businessChanged(widget.business.id);
    if (api.code == 'CATEGORY_DEACTIVATED' || api.code == 'CATEGORY_NOT_FOUND') cache.categoriesChanged();
    if (api.code == 'NOT_FOUND' && !_create) cache.productsChanged();
    if (!mounted) return;
    // `field: "request"` (a required field cleared) is not a form field → form-level alert.
    final FieldErrors fields = apiFieldErrors(api, mapField: productFieldPath, translateCode: true);
    setState(() {
      _errors = fields;
      _formError = fields.isEmpty ? api : null;
    });
  }

  Future<void> _submit() async {
    if (_busy) return;
    final FieldErrors problems = _validate();
    setState(() {
      _errors = problems;
      _formError = null;
      _conflict = false;
    });
    if (problems.isNotEmpty) return;
    final Translator tr = ref.read(translatorProvider);
    final String businessId = widget.business.id;
    final ProductFormValues values = _values();
    Map<String, Object?>? body;
    if (!_create) {
      body = updateProductPayload(widget.product!, values, canSeeCost: _canSeeCost);
      if (body == null) {
        showFinToast(tr('product.noChanges'), tone: ToastTone.info);
        return;
      }
    }
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final ProductRepository repository = ref.read(productRepositoryProvider);
    setState(() => _busy = true);
    try {
      final Product saved = _create
          ? await repository.create(
              businessId,
              createProductPayload(values, canSeeCost: _canSeeCost),
              canSeeCost: _canSeeCost,
            )
          : await repository.update(businessId, widget.product!.id, body!, canSeeCost: _canSeeCost);
      cache.productsChanged();
      showFinToast(_create ? tr('product.created', <String, Object?>{'name': saved.name}) : tr('product.saved'));
      if (mounted) context.go(Paths.product(businessId, saved.id));
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'VERSION_CONFLICT' && !_create) {
        // Never overwrite the newer data: the user reloads and re-applies the change.
        if (mounted) setState(() => _conflict = true);
      } else {
        _onApiError(api, cache);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _cancel() {
    final String id = widget.business.id;
    context.go(_create ? Paths.products(id) : Paths.product(id, widget.product!.id));
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final AppLanguage language = ref.watch(languageProvider);
    final List<ProductUnit>? units = ref.watch(productUnitsProvider).value;
    final List<Category> categories =
        ref.watch(categoriesProvider((businessId: widget.business.id, status: 'all'))).value ?? const <Category>[];
    final CategoryRef? current = widget.product?.category;
    final String currency = widget.product?.currency ?? widget.business.baseCurrency;
    final t = context.tokens;

    final List<FinOption<String>> unitOptions = units == null
        ? <FinOption<String>>[FinOption<String>(_unit, _unit)]
        : <FinOption<String>>[
            for (final ProductUnit u in units)
              FinOption<String>(u.code, (u.labels[language.name] ?? "").isNotEmpty ? u.labels[language.name]! : u.code),
          ];
    if (!unitOptions.any((FinOption<String> o) => o.value == _unit)) unitOptions.add(FinOption<String>(_unit, _unit));

    // Active categories can be chosen; the product's own deactivated category can only be kept.
    final bool currentDeactivated =
        current != null && categories.any((Category c) => c.id == current.id && c.status == 'deactivated');
    final List<FinOption<String>> categoryOptions = <FinOption<String>>[
      FinOption<String>('', tr('product.field.noCategory')),
      for (final Category c in categories)
        if (c.status == 'active' || c.id == current?.id)
          FinOption<String>(
            c.id,
            c.status == 'active' ? c.name : tr('product.field.categoryDeactivated', <String, Object?>{'name': c.name}),
          ),
    ];
    if (current != null && !categoryOptions.any((FinOption<String> o) => o.value == current.id)) {
      categoryOptions.add(FinOption<String>(current.id, current.name));
    }

    Widget card(String title, List<Widget> children, {String? description, Widget? actions}) => FinCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FinCardHeader(title: title, description: description, actions: actions),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
          ),
        ],
      ),
    );
    Widget gap() => const SizedBox(height: 20);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (_conflict) ...<Widget>[
          FinAlert(
            tone: AlertTone.warning,
            message: tr('errors.VERSION_CONFLICT'),
            action: FinButton(
              label: tr('common.reload'),
              variant: FinButtonVariant.secondary,
              size: FinButtonSize.sm,
              // Loads the newest version; the form remounts with it (keyed by version).
              onPressed: () => ref.cache.productsChanged(),
            ),
          ),
          const SizedBox(height: 18),
        ],
        if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 18)],
        card(tr('product.form.basics'), <Widget>[
          FinFormField(
            label: tr('product.field.name'),
            error: _errors['name'],
            child: FinTextField(
              controller: _name,
              autofocus: _create,
              invalid: _errors['name'] != null,
              maxLength: productNameMax + 50,
              textCapitalization: TextCapitalization.sentences,
              semanticLabel: tr('product.field.name'),
            ),
          ),
          gap(),
          FinFormField(
            label: tr('product.field.sku'),
            hint: tr('product.field.skuHint'),
            optional: true,
            error: _errors['sku'],
            child: FinTextField(
              controller: _sku,
              monospace: true,
              invalid: _errors['sku'] != null,
              maxLength: skuMax + 10,
              semanticLabel: tr('product.field.sku'),
            ),
          ),
          gap(),
          FinFormField(
            label: tr('product.field.unit'),
            error: _errors['unit'],
            child: FinSelectField<String>(
              value: _unit,
              sheetTitle: tr('product.field.unit'),
              invalid: _errors['unit'] != null,
              options: unitOptions,
              onChanged: (String v) => setState(() => _unit = v),
            ),
          ),
          gap(),
          FinFormField(
            label: tr('product.field.category'),
            optional: true,
            hint: currentDeactivated ? tr('product.field.categoryDeactivatedHint') : null,
            error: _errors['category_id'],
            child: FinSelectField<String>(
              value: _categoryId,
              sheetTitle: tr('product.field.category'),
              invalid: _errors['category_id'] != null,
              options: categoryOptions,
              onChanged: (String v) => setState(() => _categoryId = v),
            ),
          ),
          gap(),
          FinFormField(
            label: tr('product.field.description'),
            optional: true,
            error: _errors['description'],
            child: FinTextField(
              controller: _description,
              minLines: 3,
              maxLines: 6,
              invalid: _errors['description'] != null,
              maxLength: descriptionMax + 50,
              keyboardType: TextInputType.multiline,
              textCapitalization: TextCapitalization.sentences,
              semanticLabel: tr('product.field.description'),
            ),
          ),
          gap(),
        ]),
        const SizedBox(height: 18),
        card(tr('product.form.pricing'), <Widget>[
          FinFormField(
            label: tr('product.field.sellingPrice'),
            hint: tr('product.field.sellingPriceHint', <String, Object?>{'currency': currency}),
            error: _errors['selling_price'],
            child: FinTextField(
              controller: _selling,
              invalid: _errors['selling_price'] != null,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              semanticLabel: tr('product.field.sellingPrice'),
            ),
          ),
          gap(),
          if (_canSeeCost) ...<Widget>[
            FinFormField(
              label: tr('product.field.purchasePrice'),
              hint: tr('product.field.purchasePriceHint', <String, Object?>{'currency': currency}),
              optional: true,
              error: _errors['purchase_price'],
              child: FinTextField(
                controller: _purchase,
                invalid: _errors['purchase_price'] != null,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                semanticLabel: tr('product.field.purchasePrice'),
              ),
            ),
            gap(),
          ],
        ]),
        if (_create) ...<Widget>[
          const SizedBox(height: 18),
          card(
            tr('product.form.barcodes'),
            description: tr('product.field.barcodesHint'),
            actions: Text(
              tr('barcodes.count', <String, Object?>{'count': _barcodes.length, 'max': maxBarcodes}),
              style: FinText.s12(t.fgSubtle, FontWeight.w600).copyWith(fontFeatures: FinText.tabular),
            ),
            <Widget>[
              for (int i = 0; i < _barcodes.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: FinTextField(
                              key: ObjectKey(_barcodes[i]),
                              controller: _barcodes[i],
                              focusNode: _barcodeFocus[i],
                              monospace: true,
                              maxLength: 74,
                              hintText: tr('lookup.placeholder'),
                              invalid: _errors['barcodes.$i'] != null,
                              textInputAction: TextInputAction.next,
                              semanticLabel: tr('product.field.barcodeRow', <String, Object?>{'index': i + 1}),
                              // Scanners press Enter after the code: move on instead of submitting the form.
                              onSubmitted: (_) {
                                if (_barcodes.length < maxBarcodes && i == _barcodes.length - 1) {
                                  setState(() => _addRow('', true));
                                } else if (i + 1 < _barcodes.length) {
                                  _barcodeFocus[i + 1].requestFocus();
                                }
                              },
                            ),
                          ),
                          const SizedBox(width: 4),
                          FinButton.icon(
                            icon: Icons.delete_outline_rounded,
                            tooltip: tr('product.field.removeBarcodeRow', <String, Object?>{'index': i + 1}),
                            foreground: t.danger,
                            onPressed: () => setState(() => _removeRow(i)),
                          ),
                        ],
                      ),
                      if (_errors['barcodes.$i'] != null) ...<Widget>[
                        const SizedBox(height: 6),
                        Text(tr.field(_errors['barcodes.$i']!), style: FinText.xs(t.danger)),
                      ],
                    ],
                  ),
                ),
              if (_errors['barcodes'] != null) ...<Widget>[
                Semantics(liveRegion: true, child: Text(tr.field(_errors['barcodes']!), style: FinText.xs(t.danger))),
                const SizedBox(height: 12),
              ],
              Align(
                alignment: Alignment.centerLeft,
                child: FinButton(
                  label: tr('product.field.addBarcode'),
                  icon: Icons.add_rounded,
                  variant: FinButtonVariant.secondary,
                  size: FinButtonSize.sm,
                  onPressed: _barcodes.length >= maxBarcodes ? null : () => setState(() => _addRow('', true)),
                ),
              ),
              const SizedBox(height: 18),
            ],
          ),
        ],
        const SizedBox(height: 20),
        FinButton(
          label: tr(_create ? 'product.create.submit' : 'common.save'),
          fullWidth: true,
          loading: _busy,
          onPressed: _submit,
        ),
        const SizedBox(height: 10),
        FinButton(
          label: tr('common.cancel'),
          variant: FinButtonVariant.secondary,
          fullWidth: true,
          onPressed: _busy ? null : _cancel,
        ),
      ],
    );
  }
}
