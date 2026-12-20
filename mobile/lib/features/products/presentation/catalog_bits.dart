import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/app/data_providers.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../../auth/domain/user.dart';
import '../../categories/domain/category.dart';
import '../domain/product.dart';

class ProductStatusBadge extends ConsumerWidget {
  const ProductStatusBadge({super.key, required this.status, this.small = true});

  final String status;
  final bool small;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final bool active = status == 'active';
    return FinBadge(
      small: small,
      dot: true,
      tone: active ? FinTone.brand : FinTone.danger,
      label: tr(active ? 'status.active' : 'status.deactivated'),
    );
  }
}

/// `label(code)` for the current language: the unit's label from the API, the code until the list has loaded.
String Function(String code) watchUnitLabel(WidgetRef ref) {
  final AppLanguage language = ref.watch(languageProvider);
  final List<ProductUnit>? units = ref.watch(productUnitsProvider).value;
  return (String code) {
    for (final ProductUnit unit in units ?? const <ProductUnit>[]) {
      if (unit.code == code) return unit.label(language);
    }
    return code;
  };
}

/// All categories (status=all) by id — the embedded product category has no status, so it is looked up here.
Map<String, Category> watchCategoryIndex(WidgetRef ref, String businessId) {
  final List<Category> items =
      ref.watch(categoriesProvider((businessId: businessId, status: 'all'))).value ?? const <Category>[];
  return <String, Category>{for (final Category c in items) c.id: c};
}

/// A product's category name; marked when the category is deactivated.
class CategoryLabel extends ConsumerWidget {
  const CategoryLabel({super.key, required this.category, required this.index});

  final CategoryRef? category;
  final Map<String, Category> index;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final t = context.tokens;
    if (category == null) return Text(tr('products.noCategory'), style: FinText.s13(t.fgSubtle));
    final bool deactivated = index[category!.id]?.status == 'deactivated';
    return Wrap(
      spacing: 6,
      runSpacing: 4,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        Text(category!.name, style: FinText.s13(t.fg, FontWeight.w700)),
        if (deactivated) FinBadge(small: true, tone: FinTone.neutral, label: tr('products.categoryDeactivated')),
      ],
    );
  }
}
