import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_page.dart';
import '../../../core/widgets/fin_surfaces.dart';

/// Sign-in / sign-up / set-password layout (the Web AuthLayout's form column on a phone): logo and the
/// appearance/language button at the top, then a centred card (max 440 px).
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, required this.description, required this.child, this.footer});

  final String title;
  final String description;
  final Widget child;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return FinPage(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      body: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: FinCard(
          padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Semantics(header: true, child: Text(title, style: FinText.pageTitle(t.fg))),
                const SizedBox(height: 6),
                Text(description, style: FinText.s13(t.fgMuted, FontWeight.w400)),
                const SizedBox(height: 24),
                child,
                if (footer != null) ...<Widget>[
                  const SizedBox(height: 20),
                  Divider(color: t.line, height: 1),
                  const SizedBox(height: 16),
                  DefaultTextStyle(style: FinText.s13(t.fgMuted), child: footer!),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
