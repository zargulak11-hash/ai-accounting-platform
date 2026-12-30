import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/widgets/fin_button.dart';
import '../../auth/domain/user.dart';
import '../../auth/presentation/auth_scaffold.dart';
import '../../auth/presentation/sign_out_button.dart';

/// Why the single-shop rule blocks the signed-in account.
enum ShopBlockReason {
  /// `GET /me` lists more than one membership.
  multiple,

  /// The account's one membership was deactivated (no access any more).
  accessEnded,
}

/// Blocking page of the product rule ONE ACCOUNT = ONE SHOP. The only action is Sign out: the app never picks one
/// of several shops silently and offers no switcher. The router keeps the account here while the reason holds.
///
/// Frontend rule only: the backend still allows several memberships per account.
class ShopAccessBlockedPage extends ConsumerWidget {
  const ShopAccessBlockedPage({super.key, required this.reason});

  final ShopBlockReason reason;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final List<Membership> memberships = ref.watch(meProvider).value?.businesses ?? const <Membership>[];
    final String title;
    final String description;
    switch (reason) {
      case ShopBlockReason.multiple:
        title = tr('mobile.shopAccess.multiple.title');
        description = tr('mobile.shopAccess.multiple.description');
      case ShopBlockReason.accessEnded:
        title = tr('mobile.shopAccess.ended.title');
        description = tr('mobile.shopAccess.ended.description', <String, Object?>{
          'name': memberships.length == 1 ? memberships.single.businessName : 'FINLEDIQ',
        });
    }
    return AuthScaffold(
      title: title,
      description: description,
      child: const SignOutButton(variant: FinButtonVariant.primary, fullWidth: true),
    );
  }
}
