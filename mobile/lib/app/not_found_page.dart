import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../core/localization/language_controller.dart';
import '../core/localization/translator.dart';
import '../core/widgets/fin_button.dart';
import '../core/widgets/fin_feedback.dart';
import '../core/widgets/fin_page.dart';
import 'paths.dart';

class NotFoundPage extends ConsumerWidget {
  const NotFoundPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    return FinPage(
      body: StatusState(
        title: tr('state.notFound.title'),
        description: tr('state.notFound.description'),
        action: FinButton(label: tr('state.notFound.action'), onPressed: () => context.go(Paths.home)),
      ),
    );
  }
}
