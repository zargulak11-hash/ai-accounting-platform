import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/session_controller.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/widgets/fin_button.dart';

/// Sign out: ends the server session (best effort), then always clears the local session (refresh token in
/// secure storage, access token in memory, every cached server response).
class SignOutButton extends ConsumerStatefulWidget {
  const SignOutButton({super.key, this.variant = FinButtonVariant.secondary, this.fullWidth = false});

  final FinButtonVariant variant;
  final bool fullWidth;

  @override
  ConsumerState<SignOutButton> createState() => _SignOutButtonState();
}

class _SignOutButtonState extends ConsumerState<SignOutButton> {
  bool _pending = false;

  Future<void> _signOut() async {
    setState(() => _pending = true);
    await ref.read(sessionProvider.notifier).signOut();
    if (mounted) setState(() => _pending = false);
  }

  @override
  Widget build(BuildContext context) => FinButton(
    label: ref.watch(translatorProvider)('nav.signOut'),
    icon: Icons.logout_rounded,
    variant: widget.variant,
    fullWidth: widget.fullWidth,
    loading: _pending,
    onPressed: _pending ? null : _signOut,
  );
}
