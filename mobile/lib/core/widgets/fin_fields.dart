import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../localization/language_controller.dart';
import '../localization/translator.dart';
import '../theme/fin_tokens.dart';
import 'fin_context.dart';

/// Label + control + hint + error (Web: components/forms/FormField.tsx). [error] may be a message key (client
/// validation) or backend text (server validation); it replaces the hint while shown.
class FinFormField extends ConsumerWidget {
  const FinFormField({
    super.key,
    required this.label,
    required this.child,
    this.hint,
    this.error,
    this.optional = false,
  });

  final String label;
  final String? hint;
  final String? error;
  final bool optional;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FinTokens t = context.tokens;
    final Translator tr = ref.watch(translatorProvider);
    final String? errorText = error == null ? null : tr.field(error!);
    return Semantics(
      label: label,
      hint: errorText ?? hint,
      container: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: <Widget>[
              Expanded(child: Text(label, style: FinText.label(t.fg))),
              if (optional) Text(tr('common.optional'), style: FinText.xs(t.fgSubtle)),
            ],
          ),
          const SizedBox(height: 6),
          child,
          if (errorText != null) ...<Widget>[
            const SizedBox(height: 6),
            Text(errorText, style: FinText.xs(t.danger)),
          ] else if (hint != null) ...<Widget>[const SizedBox(height: 6), Text(hint!, style: FinText.xs(t.fgSubtle))],
        ],
      ),
    );
  }
}

/// Filled text control (Web: field-classes.ts): field fill, field-line border, radius 12, 45 px; focus = brand
/// border at 60 % + a 3 px brand ring at 15 %; invalid = danger border at 60 %.
class FinTextField extends ConsumerStatefulWidget {
  const FinTextField({
    super.key,
    this.controller,
    this.focusNode,
    this.hintText,
    this.invalid = false,
    this.obscure = false,
    this.readOnly = false,
    this.enabled = true,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.maxLength,
    this.maxLines = 1,
    this.minLines,
    this.prefixIcon,
    this.onChanged,
    this.onSubmitted,
    this.autofocus = false,
    this.monospace = false,
    this.textCapitalization = TextCapitalization.none,
    this.inputFormatters,
    this.semanticLabel,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? hintText;
  final bool invalid;

  /// Password field with a show/hide toggle.
  final bool obscure;
  final bool readOnly;
  final bool enabled;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final int? maxLength;
  final int? maxLines;
  final int? minLines;
  final IconData? prefixIcon;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final bool autofocus;

  /// Codes (SKU, barcodes): tabular figures.
  final bool monospace;
  final TextCapitalization textCapitalization;
  final List<TextInputFormatter>? inputFormatters;
  final String? semanticLabel;

  @override
  ConsumerState<FinTextField> createState() => _FinTextFieldState();
}

class _FinTextFieldState extends ConsumerState<FinTextField> {
  late FocusNode _focus = widget.focusNode ?? FocusNode();
  bool _hidden = true;

  @override
  void initState() {
    super.initState();
    _focus.addListener(_onFocus);
  }

  @override
  void didUpdateWidget(FinTextField old) {
    super.didUpdateWidget(old);
    if (old.focusNode != widget.focusNode) {
      _focus.removeListener(_onFocus);
      if (old.focusNode == null) _focus.dispose();
      _focus = widget.focusNode ?? FocusNode();
      _focus.addListener(_onFocus);
    }
  }

  void _onFocus() => setState(() {});

  @override
  void dispose() {
    _focus.removeListener(_onFocus);
    if (widget.focusNode == null) _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final Translator tr = ref.watch(translatorProvider);
    final bool focused = _focus.hasFocus && !widget.readOnly;
    final Color border = widget.invalid
        ? t.danger.withValues(alpha: 0.6)
        : focused
        ? t.brand400.withValues(alpha: 0.6)
        : t.fieldLine;
    final List<BoxShadow> ring = focused
        ? <BoxShadow>[
            BoxShadow(color: (widget.invalid ? t.danger : t.brand400).withValues(alpha: 0.15), spreadRadius: 3),
          ]
        : const <BoxShadow>[];
    final bool multiline = (widget.maxLines ?? 2) > 1;

    return AnimatedContainer(
      duration: FinMotion.control,
      curve: FinMotion.easeOutSoft,
      decoration: BoxDecoration(
        color: t.field,
        borderRadius: BorderRadius.circular(FinRadius.xl),
        border: Border.all(color: border),
        boxShadow: ring,
      ),
      child: Opacity(
        opacity: widget.enabled ? 1 : 0.6,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 43),
          child: Row(
            crossAxisAlignment: multiline ? CrossAxisAlignment.start : CrossAxisAlignment.center,
            children: <Widget>[
              if (widget.prefixIcon != null)
                Padding(
                  padding: const EdgeInsets.only(left: 14),
                  child: Icon(widget.prefixIcon, size: 16, color: t.fgSubtle),
                ),
              Expanded(
                child: TextField(
                  controller: widget.controller,
                  focusNode: _focus,
                  obscureText: widget.obscure && _hidden,
                  enableSuggestions: !widget.obscure && !widget.monospace,
                  autocorrect: !widget.obscure && !widget.monospace,
                  readOnly: widget.readOnly,
                  enabled: widget.enabled,
                  keyboardType: widget.obscure ? TextInputType.visiblePassword : widget.keyboardType,
                  textInputAction: widget.textInputAction,
                  autofillHints: widget.autofillHints,
                  maxLength: widget.maxLength,
                  maxLengthEnforcement: MaxLengthEnforcement.enforced,
                  maxLines: widget.obscure ? 1 : widget.maxLines,
                  minLines: widget.minLines,
                  autofocus: widget.autofocus,
                  onChanged: widget.onChanged,
                  onSubmitted: widget.onSubmitted,
                  textCapitalization: widget.textCapitalization,
                  inputFormatters: widget.inputFormatters,
                  style: FinText.input(widget.readOnly ? t.fgMuted : t.fg)
                      .copyWith(fontFeatures: widget.monospace ? FinText.tabular : null),
                  cursorColor: t.brand400,
                  decoration: InputDecoration(
                    isDense: true,
                    counterText: '',
                    hintText: widget.hintText,
                    hintStyle: FinText.input(t.fgSubtle),
                    border: InputBorder.none,
                    contentPadding: EdgeInsets.fromLTRB(widget.prefixIcon != null ? 10 : 16, 12, 16, 12),
                  ),
                ),
              ),
              if (widget.obscure)
                IconButton(
                  tooltip: tr(_hidden ? 'common.showPassword' : 'common.hidePassword'),
                  onPressed: () => setState(() => _hidden = !_hidden),
                  icon: Icon(
                    _hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    size: 18,
                    color: t.fgSubtle,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One choice of a [FinSelectField].
class FinOption<T> {
  const FinOption(this.value, this.label);

  final T value;
  final String label;
}

/// A select control that opens a bottom sheet (searchable for long lists such as countries, currencies and time
/// zones). Native `<select>` on the Web.
class FinSelectField<T> extends ConsumerWidget {
  const FinSelectField({
    super.key,
    required this.value,
    required this.options,
    required this.onChanged,
    required this.sheetTitle,
    this.invalid = false,
    this.enabled = true,
    this.searchable,
  });

  final T value;
  final List<FinOption<T>> options;
  final ValueChanged<T>? onChanged;
  final String sheetTitle;
  final bool invalid;
  final bool enabled;

  /// Defaults to true for more than 12 options.
  final bool? searchable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FinTokens t = context.tokens;
    FinOption<T>? selected;
    for (final FinOption<T> option in options) {
      if (option.value == value) selected = option;
    }
    final bool active = enabled && onChanged != null;
    return Opacity(
      opacity: active ? 1 : 0.6,
      child: Material(
        color: t.field,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(FinRadius.xl),
          side: BorderSide(color: invalid ? t.danger.withValues(alpha: 0.6) : t.fieldLine),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: active
              ? () async {
                  final T? picked = await showFinOptionSheet<T>(
                    context,
                    title: sheetTitle,
                    options: options,
                    selected: value,
                    searchable: searchable ?? options.length > 12,
                  );
                  if (picked != null) onChanged!(picked);
                }
              : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 45),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      selected?.label ?? value.toString(),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: FinText.input(t.fg),
                    ),
                  ),
                  Icon(Icons.expand_more_rounded, size: 20, color: t.fgSubtle),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom sheet with a list of options (and a search field when [searchable]). Returns the picked value.
Future<T?> showFinOptionSheet<T>(
  BuildContext context, {
  required String title,
  required List<FinOption<T>> options,
  required T selected,
  bool searchable = false,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (BuildContext context) =>
        _OptionSheet<T>(title: title, options: options, selected: selected, searchable: searchable),
  );
}

class _OptionSheet<T> extends ConsumerStatefulWidget {
  const _OptionSheet({required this.title, required this.options, required this.selected, required this.searchable});

  final String title;
  final List<FinOption<T>> options;
  final T selected;
  final bool searchable;

  @override
  ConsumerState<_OptionSheet<T>> createState() => _OptionSheetState<T>();
}

class _OptionSheetState<T> extends ConsumerState<_OptionSheet<T>> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final FinTokens t = context.tokens;
    final String q = _query.trim().toLowerCase();
    final List<FinOption<T>> visible = q.isEmpty
        ? widget.options
        : widget.options.where((FinOption<T> o) => o.label.toLowerCase().contains(q)).toList();
    final double maxHeight = MediaQuery.sizeOf(context).height * (widget.searchable ? 0.85 : 0.7);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
              child: Text(widget.title, style: FinText.cardTitle(t.fg)),
            ),
            if (widget.searchable)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: FinTextField(
                  prefixIcon: Icons.search_rounded,
                  hintText: widget.title,
                  autofocus: true,
                  onChanged: (String value) => setState(() => _query = value),
                ),
              ),
            Flexible(
              child: ListView.builder(
                shrinkWrap: true,
                padding: const EdgeInsets.fromLTRB(8, 0, 8, 16),
                itemCount: visible.length,
                itemBuilder: (BuildContext context, int index) {
                  final FinOption<T> option = visible[index];
                  final bool isSelected = option.value == widget.selected;
                  return Material(
                    color: isSelected ? t.surfaceRaised : const Color(0x00000000),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(FinRadius.xl2),
                      side: BorderSide(color: isSelected ? t.c(FinColor.navActiveLine) : const Color(0x00000000)),
                    ),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(FinRadius.xl2),
                      onTap: () => Navigator.of(context).pop(option.value),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                        child: Row(
                          children: <Widget>[
                            Expanded(child: Text(option.label, style: FinText.s13(t.fg, FontWeight.w600))),
                            if (isSelected) Icon(Icons.check_rounded, size: 18, color: t.brand500),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
