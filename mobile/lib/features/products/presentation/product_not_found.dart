import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../businesses/presentation/business_shell.dart';

/// 404 NOT_FOUND for a product (does not exist, or belongs to another business — never revealed).
class ProductNotFound extends ConsumerWidget {
  const ProductNotFound({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final String businessId = BusinessScope.of(context).id;
    return StatusState(
      icon: Icons.inventory_outlined,
      title: tr('product.notFound.title'),
      description: tr('product.notFound.description'),
      action: FinButton(
        label: tr('product.backToList'),
        variant: FinButtonVariant.secondary,
        onPressed: () => context.go(Paths.products(businessId)),
      ),
    );
  }
}
