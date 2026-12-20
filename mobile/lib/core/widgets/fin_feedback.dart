import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../api/api_error.dart';
import '../localization/language_controller.dart';
import '../localization/translator.dart';
import '../theme/fin_tokens.dart';
import 'fin_button.dart';
import 'fin_context.dart';
import 'fin_surfaces.dart';

enum AlertTone { info, success, warning, danger }

/// Inline alert (port of the Web `Alert`): tinted panel, icon, optional title, body and action.
class FinAlert extends StatelessWidget {
  const FinAlert({super.key, this.tone = AlertTone.info, this.title, required this.message, this.action, this.footer});

  final AlertTone tone;
  final String? title;
  final String message;
  final Widget? action;
  final String? footer;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final (Color color, IconData icon) = switch (tone) {
      AlertTone.info => (t.info, Icons.info_outline_rounded),
      AlertTone.success => (t.success, Icons.check_circle_outline_rounded),
      AlertTone.warning => (t.warning, Icons.warning_amber_rounded),
      AlertTone.danger => (t.danger, Icons.error_outline_rounded),
    };
    return Semantics(
      liveRegion: tone == AlertTone.danger,
      container: true,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(FinRadius.xl),
          border: Border.all(color: color.withValues(alpha: 0.28)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(icon, size: 20, color: color),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  if (title != null) ...<Widget>[
                    Text(title!, style: FinText.s13(t.fg, FontWeight.w700)),
                    const SizedBox(height: 2),
                  ],
                  Text(message, style: FinText.s13(t.fg, FontWeight.w400)),
                  if (footer != null) ...<Widget>[
                    const SizedBox(height: 4),
                    SelectableText(footer!, style: FinText.s11(t.fgSubtle, FontWeight.w400)),
                  ],
                  if (action != null) ...<Widget>[const SizedBox(height: 10), action!],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Danger alert for an [ApiError]: translated message plus the request id, so support can trace it.
class ErrorAlert extends ConsumerWidget {
  const ErrorAlert({super.key, required this.error, this.title, this.onRetry});

  final Object error;
  final String? title;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    final ApiError api = ApiError.from(error);
    return FinAlert(
      tone: AlertTone.danger,
      title: title,
      message: tr.error(api),
      footer: api.requestId == null ? null : tr('common.requestId', <String, Object?>{'id': api.requestId}),
      action: onRetry == null
          ? null
          : FinButton(
              label: tr('common.retry'),
              variant: FinButtonVariant.secondary,
              size: FinButtonSize.sm,
              onPressed: onRetry,
            ),
    );
  }
}

/// Global messenger so toasts survive navigation (Web: toast region, 5 s).
final GlobalKey<ScaffoldMessengerState> finMessengerKey = GlobalKey<ScaffoldMessengerState>();

enum ToastTone { success, info, danger }

void showFinToast(String message, {ToastTone tone = ToastTone.success}) {
  final ScaffoldMessengerState? messenger = finMessengerKey.currentState;
  if (messenger == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        duration: const Duration(seconds: 5),
        behavior: SnackBarBehavior.floating,
        elevation: 0,
        backgroundColor: Colors.transparent,
        padding: EdgeInsets.zero,
        content: _Toast(message: message, tone: tone),
      ),
    );
}

class _Toast extends StatelessWidget {
  const _Toast({required this.message, required this.tone});

  final String message;
  final ToastTone tone;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final (Color color, IconData icon) = switch (tone) {
      ToastTone.success => (t.success, Icons.check_circle_rounded),
      ToastTone.info => (t.info, Icons.info_rounded),
      ToastTone.danger => (t.danger, Icons.error_rounded),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: t.surfaceOverlay,
        borderRadius: BorderRadius.circular(FinRadius.xl2),
        border: Border.all(color: t.line),
        boxShadow: t.boxShadows(FinElevation.overlay),
      ),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 20, color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(message, style: FinText.s13(t.fg))),
        ],
      ),
    );
  }
}

/// Empty state: icon tile, title, description and optional action.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    this.description,
    this.icon = Icons.inventory_2_outlined,
    this.action,
  });

  final String title;
  final String? description;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 40),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(color: t.brand900, borderRadius: BorderRadius.circular(FinRadius.xl2)),
            child: Icon(icon, color: t.brand500, size: 26),
          ),
          const SizedBox(height: 16),
          Text(title, textAlign: TextAlign.center, style: FinText.s16ExtraBold(t.fg)),
          if (description != null) ...<Widget>[
            const SizedBox(height: 6),
            Text(description!, textAlign: TextAlign.center, style: FinText.s13(t.fgMuted, FontWeight.w400)),
          ],
          if (action != null) ...<Widget>[const SizedBox(height: 18), action!],
        ],
      ),
    );
  }
}

/// Pulsing placeholder block.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.height = 16, this.width, this.radius = FinRadius.md});

  final double height;
  final double? width;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1400),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Color base = context.tokens.tint;
    final bool reduce = MediaQuery.of(context).disableAnimations;
    return AnimatedBuilder(
      animation: _controller,
      builder: (BuildContext context, Widget? _) => Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(
          color: base.withValues(alpha: reduce ? 0.07 : 0.05 + 0.05 * _controller.value),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// A column of card-shaped skeletons used while a page loads.
class PageSkeleton extends ConsumerWidget {
  const PageSkeleton({super.key, this.cards = 3});

  final int cards;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    return Semantics(
      label: tr('common.loading'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const Skeleton(height: 28, width: 200),
          const SizedBox(height: 20),
          for (int i = 0; i < cards; i++) ...<Widget>[
            const Skeleton(height: 96, radius: FinRadius.card),
            const SizedBox(height: 14),
          ],
        ],
      ),
    );
  }
}

class FinSpinner extends StatelessWidget {
  const FinSpinner({super.key, this.size = 22});

  final double size;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: size,
    height: size,
    child: CircularProgressIndicator(strokeWidth: 2.4, color: context.tokens.brand500),
  );
}

/// Full-page status (not found / forbidden / load failed) with an optional action.
class StatusState extends StatelessWidget {
  const StatusState({
    super.key,
    required this.title,
    this.description,
    this.icon = Icons.search_off_rounded,
    this.action,
  });

  final String title;
  final String? description;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 440),
      child: FinCard(
        child: EmptyState(title: title, description: description, icon: icon, action: action),
      ),
    ),
  );
}

class LoadFailedState extends ConsumerWidget {
  const LoadFailedState({super.key, required this.error, required this.onRetry});

  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Translator tr = ref.watch(translatorProvider);
    return ErrorAlert(error: error, title: tr('state.loadFailed.title'), onRetry: onRetry);
  }
}
