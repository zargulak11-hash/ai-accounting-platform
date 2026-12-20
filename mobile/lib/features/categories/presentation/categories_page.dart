import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_error.dart';
import '../../../core/app/data_providers.dart';
import '../../../core/app/providers.dart';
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
import '../data/category_repository.dart';
import '../domain/category.dart';

const List<(String, String)> _statuses = <(String, String)>[
  ('active', 'catalog.filter.active'),
  ('deactivated', 'catalog.filter.deactivated'),
  ('all', 'catalog.filter.all'),
];
const Set<String> _lifecycleConflicts = <String>{'CATEGORY_ALREADY_DEACTIVATED', 'CATEGORY_NOT_DEACTIVATED'};

/// GET {b}/product-categories (owner and seller; sellers see it read-only). Owners on an active business create,
/// rename (with `version`), deactivate and restore. Categories are never deleted.
class CategoriesPage extends ConsumerStatefulWidget {
  const CategoriesPage({super.key});

  @override
  ConsumerState<CategoriesPage> createState() => _CategoriesPageState();
}

class _CategoriesPageState extends ConsumerState<CategoriesPage> {
  String _status = 'active';
  ApiError? _actionError;
  final Set<String> _pending = <String>{};

  Future<void> _openDialog(Business business, Category? category) => showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: context.tokens.surfaceOverlay,
    builder: (_) => _CategorySheet(businessId: business.id, category: category),
  );

  Future<void> _changeStatus(Business business, Category category) async {
    final Translator tr = ref.read(translatorProvider);
    final bool deactivating = category.status == 'active';
    final bool confirmed = await showConfirmSheet(
      context,
      title: tr(deactivating ? 'categories.deactivate.title' : 'categories.restore.title', <String, Object?>{
        'name': category.name,
      }),
      description: tr(deactivating ? 'categories.deactivate.description' : 'categories.restore.description'),
      confirmLabel: tr(deactivating ? 'categories.deactivate.confirm' : 'categories.restore.confirm'),
      cancelLabel: tr('common.cancel'),
      danger: deactivating,
    );
    if (!confirmed || !mounted) return;
    // Taken before the request: the user may leave the screen while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    setState(() {
      _actionError = null;
      _pending.add(category.id);
    });
    try {
      final CategoryRepositoryCall call = deactivating
          ? ref.read(categoryRepositoryProvider).deactivate
          : ref.read(categoryRepositoryProvider).restore;
      final Category saved = await call(business.id, category.id);
      showFinToast(
        tr(deactivating ? 'categories.deactivated' : 'categories.restored', <String, Object?>{'name': saved.name}),
      );
      cache.categoriesChanged();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (_lifecycleConflicts.contains(api.code)) {
        showFinToast(tr('catalog.stateChanged'), tone: ToastTone.info);
        cache.categoriesChanged();
      } else {
        if (api.code == 'BUSINESS_DEACTIVATED') cache.businessChanged(business.id);
        if (api.code == 'NOT_FOUND') cache.categoriesChanged();
        if (mounted) setState(() => _actionError = api);
      }
    } finally {
      if (mounted) setState(() => _pending.remove(category.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final Business business = BusinessScope.of(context);
    final bool canManage = business.canChange(Permission.productManage);
    final CategoryListKey key = (businessId: business.id, status: _status);
    final AsyncValue<List<Category>> list = ref.watch(categoriesProvider(key));
    final List<Category>? items = list.value;
    final FinTokens t = context.tokens;

    return BusinessPage(
      title: tr('page.categories.title'),
      onRefresh: () async => ref.invalidate(categoriesProvider(key)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          PageHeader(
            title: tr('page.categories.title'),
            description: items != null
                ? tr('categories.summary', <String, Object?>{'total': items.length})
                : tr('categories.description'),
            actions: canManage
                ? FinButton(
                    label: tr('categories.new'),
                    icon: Icons.add_rounded,
                    fullWidth: true,
                    onPressed: () => _openDialog(business, null),
                  )
                : null,
          ),
          if (!business.can(Permission.productManage)) ...<Widget>[
            FinAlert(message: tr('categories.ownerOnly')),
            const SizedBox(height: 18),
          ],
          if (_actionError != null) ...<Widget>[ErrorAlert(error: _actionError!), const SizedBox(height: 18)],
          SegmentedFilter<String>(
            label: tr('catalog.filter.label'),
            value: _status,
            options: <(String, String)>[for (final (String v, String k) in _statuses) (v, tr(k))],
            onChanged: (String v) => setState(() => _status = v),
          ),
          const SizedBox(height: 8),
          Text(tr('categories.description'), style: FinText.s12(t.fgSubtle, FontWeight.w400)),
          const SizedBox(height: 18),
          if (items == null)
            list.hasError
                ? LoadFailedState(error: list.error!, onRetry: () => ref.invalidate(categoriesProvider(key)))
                : const FinCard(
                    padding: EdgeInsets.all(18),
                    child: Column(
                      children: <Widget>[
                        Skeleton(height: 55, radius: 14),
                        SizedBox(height: 12),
                        Skeleton(height: 55, radius: 14),
                      ],
                    ),
                  )
          else if (items.isEmpty)
            FinCard(
              child: _status == 'active'
                  ? EmptyState(
                      icon: Icons.account_tree_outlined,
                      title: tr('categories.empty.title'),
                      description: tr(
                        canManage ? 'categories.empty.ownerDescription' : 'categories.empty.sellerDescription',
                      ),
                      action: canManage
                          ? FinButton(
                              label: tr('categories.new'),
                              icon: Icons.add_rounded,
                              onPressed: () => _openDialog(business, null),
                            )
                          : null,
                    )
                  : EmptyState(
                      icon: Icons.sell_outlined,
                      title: tr('categories.noResults.title'),
                      description: tr('categories.noResults.description'),
                    ),
            )
          else
            FinCard(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 2),
              child: Column(
                children: <Widget>[
                  for (final Category category in items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: _CategoryRow(
                        category: category,
                        canManage: canManage,
                        pending: _pending.contains(category.id),
                        onRename: () => _openDialog(business, category),
                        onStatus: () => _changeStatus(business, category),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

typedef CategoryRepositoryCall = Future<Category> Function(String businessId, String categoryId);

class _CategoryRow extends ConsumerWidget {
  const _CategoryRow({
    required this.category,
    required this.canManage,
    required this.pending,
    required this.onRename,
    required this.onStatus,
  });

  final Category category;
  final bool canManage;
  final bool pending;
  final VoidCallback onRename;
  final VoidCallback onStatus;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final FinTokens t = context.tokens;
    final bool active = category.status == 'active';
    return Container(
      constraints: const BoxConstraints(minHeight: 60),
      padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
      decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  category.name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: FinText.s13(t.fg, FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: <Widget>[
                    FinBadge(
                      small: true,
                      dot: true,
                      tone: active ? FinTone.brand : FinTone.danger,
                      label: tr(active ? 'status.active' : 'status.deactivated'),
                    ),
                    Text(
                      '${tr('categories.col.products')}: ${category.productCount}',
                      style: FinText.s12(t.fgMuted).copyWith(fontFeatures: FinText.tabular),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (canManage) ...<Widget>[
            FinButton.icon(
              icon: Icons.edit_outlined,
              tooltip: tr('categories.renameFor', <String, Object?>{'name': category.name}),
              onPressed: pending ? null : onRename,
            ),
            FinButton.icon(
              icon: active ? Icons.block_rounded : Icons.unarchive_outlined,
              tooltip: tr(active ? 'categories.deactivateFor' : 'categories.restoreFor', <String, Object?>{
                'name': category.name,
              }),
              foreground: active ? t.danger : t.brand500,
              loading: pending,
              onPressed: pending ? null : onStatus,
            ),
          ],
        ],
      ),
    );
  }
}

/// Create (`category` = null) or rename a category.
///   POST  {b}/product-categories { name }                  → 201
///   PATCH {b}/product-categories/{id} { name, version }    → 200 (409 VERSION_CONFLICT when stale)
/// 409 DUPLICATE_CATEGORY lands on the name field. On a version conflict the typed name is kept and "Reload"
/// fetches the latest category (there is no single-category GET: it comes from the list).
class _CategorySheet extends ConsumerStatefulWidget {
  const _CategorySheet({required this.businessId, required this.category});

  final String businessId;
  final Category? category;

  @override
  ConsumerState<_CategorySheet> createState() => _CategorySheetState();
}

class _CategorySheetState extends ConsumerState<_CategorySheet> {
  late final TextEditingController _name = TextEditingController(text: widget.category?.name ?? '');
  late Category? _base = widget.category;
  bool _pending = false;
  bool _conflict = false;
  String? _nameError;
  ApiError? _formError;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _reloadLatest() async {
    final Category? base = _base;
    if (base == null) return;
    final DataCache cache = containerCache(context);
    try {
      final List<Category> all = await ref.read(categoryRepositoryProvider).list(widget.businessId, 'all');
      Category? latest;
      for (final Category c in all) {
        if (c.id == base.id) latest = c;
      }
      cache.categoriesChanged();
      if (mounted) {
        setState(() {
          if (latest != null) _base = latest;
          _conflict = false;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _formError = ApiError.from(error));
    }
  }

  Future<void> _submit() async {
    if (_pending) return;
    final String? problem = categoryNameProblem(_name.text);
    setState(() {
      _nameError = problem;
      _formError = null;
    });
    if (problem != null) return;
    final String name = collapseWhitespace(_name.text);
    final Translator tr = ref.read(translatorProvider);
    final NavigatorState navigator = Navigator.of(context);
    // The sheet's own route (showModalBottomSheet pushes it on [navigator]): see the pop below.
    final ModalRoute<Object?>? sheetRoute = ModalRoute.of(context);
    // Taken before the request: the sheet may be closed while it runs (see appContainer).
    final DataCache cache = containerCache(context);
    final CategoryRepository repository = ref.read(categoryRepositoryProvider);
    setState(() => _pending = true);
    try {
      final Category? base = _base;
      if (base != null) {
        final Category saved = await repository.rename(widget.businessId, base.id, name: name, version: base.version);
        showFinToast(tr('categories.renamed', <String, Object?>{'name': saved.name}));
      } else {
        final Category saved = await repository.create(widget.businessId, name);
        showFinToast(tr('categories.created', <String, Object?>{'name': saved.name}));
      }
      cache.categoriesChanged();
      // Close the sheet only while it is still the top route. A dismissed sheet stays mounted during its exit
      // animation (so `mounted` is not enough), and pop() would then close the page underneath.
      if (mounted && (sheetRoute?.isCurrent ?? false)) navigator.pop();
    } catch (error) {
      final ApiError api = ApiError.from(error);
      if (api.code == 'VERSION_CONFLICT') {
        if (mounted) setState(() => _conflict = true);
        return;
      }
      if (api.code == 'BUSINESS_DEACTIVATED') cache.businessChanged(widget.businessId);
      if (api.code == 'NOT_FOUND') cache.categoriesChanged();
      final FieldErrors fields = apiFieldErrors(
        api,
        mapField: (String f) => f == 'name' ? 'name' : null,
        translateCode: true,
      );
      if (mounted) {
        setState(() {
          _nameError = fields['name'];
          _formError = fields.isEmpty ? api : null;
        });
      }
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final FinTokens t = context.tokens;
    final Category? category = widget.category;
    return PopScope(
      canPop: !_pending,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  category != null
                      ? tr('categories.rename.title', <String, Object?>{'name': category.name})
                      : tr('categories.create.title'),
                  style: FinText.cardTitle(t.fg),
                ),
                const SizedBox(height: 6),
                Text(tr('categories.create.description'), style: FinText.s13(t.fgMuted, FontWeight.w400)),
                const SizedBox(height: 18),
                if (_conflict) ...<Widget>[
                  FinAlert(
                    tone: AlertTone.warning,
                    message: tr('errors.VERSION_CONFLICT'),
                    action: FinButton(
                      label: tr('common.reload'),
                      variant: FinButtonVariant.secondary,
                      size: FinButtonSize.sm,
                      onPressed: _reloadLatest,
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                if (_formError != null) ...<Widget>[ErrorAlert(error: _formError!), const SizedBox(height: 16)],
                FinFormField(
                  label: tr('categories.field.name'),
                  error: _nameError,
                  child: FinTextField(
                    controller: _name,
                    autofocus: true,
                    maxLength: categoryNameMax + 20,
                    invalid: _nameError != null,
                    textInputAction: TextInputAction.done,
                    textCapitalization: TextCapitalization.sentences,
                    semanticLabel: tr('categories.field.name'),
                    onSubmitted: (_) => _submit(),
                  ),
                ),
                const SizedBox(height: 20),
                FinButton(
                  label: tr(category != null ? 'categories.rename.submit' : 'categories.create.submit'),
                  fullWidth: true,
                  loading: _pending,
                  onPressed: _submit,
                ),
                const SizedBox(height: 8),
                FinButton(
                  label: tr('common.cancel'),
                  variant: FinButtonVariant.ghost,
                  fullWidth: true,
                  onPressed: _pending ? null : () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
