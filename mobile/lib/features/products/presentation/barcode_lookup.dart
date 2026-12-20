import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/paths.dart';
import '../../../core/api/api_error.dart';
import '../../../core/app/providers.dart';
import '../../../core/format/money.dart';
import '../../../core/localization/language_controller.dart';
import '../../../core/localization/translator.dart';
import '../../../core/theme/fin_tokens.dart';
import '../../../core/validation/validators.dart';
import '../../../core/widgets/fin_button.dart';
import '../../../core/widgets/fin_context.dart';
import '../../../core/widgets/fin_feedback.dart';
import '../../../core/widgets/fin_fields.dart';
import '../../../core/widgets/fin_surfaces.dart';
import '../data/product_repository.dart';
import '../domain/product.dart';
import 'catalog_bits.dart';

sealed class _Result {
  const _Result();
}

class _Found extends _Result {
  const _Found(this.barcode, this.product);
  final String barcode;
  final Product product;
}

class _NotFound extends _Result {
  const _NotFound(this.barcode);
  final String barcode;
}

class _Invalid extends _Result {
  const _Invalid();
}

class _Failed extends _Result {
  const _Failed(this.error);
  final ApiError error;
}

/// GET {b}/products/lookup?barcode= — a text field for USB/Bluetooth (HID) scanners, which type the code and
/// press Enter, or manual typing. Camera scanning is NOT part of this build.
///  - 200 → product summary (deactivated products are returned too, with a clear notice);
///  - 404 BARCODE_NOT_FOUND → message; owners (product:manage on an active business) may create the product;
///  - the format is checked before calling (`^[!-~]{1,64}$` after trimming).
class BarcodeLookup extends ConsumerStatefulWidget {
  const BarcodeLookup({super.key, required this.businessId, required this.canSeeCost, required this.canCreate});

  final String businessId;
  final bool canSeeCost;
  final bool canCreate;

  @override
  ConsumerState<BarcodeLookup> createState() => _BarcodeLookupState();
}

class _BarcodeLookupState extends ConsumerState<BarcodeLookup> {
  final TextEditingController _code = TextEditingController();
  final FocusNode _focus = FocusNode();
  bool _pending = false;
  _Result? _result;

  /// Increments with every lookup sent; only the answer to the latest one is shown.
  int _lookupSeq = 0;

  /// The barcode of the lookup in flight (null when none).
  String? _inFlight;

  @override
  void dispose() {
    _code.dispose();
    _focus.dispose();
    super.dispose();
  }

  /// HID scanners type the code into the focused field and press Enter. After each submit the whole text is
  /// selected and the field keeps focus, so the next scan REPLACES the previous code instead of being appended
  /// to it; the code stays visible and Enter / "Find" repeats the same lookup.
  void _readyForNextScan() {
    _code.selection = TextSelection(baseOffset: 0, extentOffset: _code.text.length);
    _focus.requestFocus();
  }

  Future<void> _submit() async {
    final String? barcode = cleanBarcode(_code.text);
    if (barcode == null) {
      setState(() => _result = const _Invalid());
      _readyForNextScan();
      return;
    }
    // The same code again while its lookup is still running (double Enter, repeated scan): nothing new to ask.
    if (_pending && barcode == _inFlight) {
      _readyForNextScan();
      return;
    }
    final int seq = ++_lookupSeq;
    final String submitted = _code.text;
    _inFlight = barcode;
    setState(() => _pending = true);
    // Selected right away, so a scan arriving while this lookup runs replaces the text too.
    _readyForNextScan();
    final ProductRepository repository = ref.read(productRepositoryProvider);
    _Result result;
    try {
      final Product product = await repository.lookup(widget.businessId, barcode, canSeeCost: widget.canSeeCost);
      result = _Found(barcode, product);
    } catch (error) {
      final ApiError api = ApiError.from(error);
      result = api.code == 'BARCODE_NOT_FOUND' ? _NotFound(barcode) : _Failed(api);
    }
    // Gone, or a newer scan was sent meanwhile: this answer is outdated and must not replace the newer one.
    if (!mounted || seq != _lookupSeq) return;
    setState(() {
      _result = result;
      _pending = false;
      _inFlight = null;
    });
    // Keep a code typed or scanned during the lookup as it is; otherwise select the submitted one again.
    if (_code.text == submitted) {
      _readyForNextScan();
    } else {
      _focus.requestFocus();
    }
  }

  void _clear() => setState(() {
    // An answer still on its way belongs to the cleared code: ignore it.
    _lookupSeq++;
    _pending = false;
    _inFlight = null;
    _result = null;
    _code.clear();
  });

  @override
  Widget build(BuildContext context) {
    final Translator tr = ref.watch(translatorProvider);
    final FinTokens t = context.tokens;
    final _Result? result = _result;
    Widget clearButton() => FinButton.icon(icon: Icons.close_rounded, tooltip: tr('lookup.clear'), onPressed: _clear);
    return FinCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: t.brand800, borderRadius: BorderRadius.circular(FinRadius.xl)),
                child: Icon(Icons.qr_code_scanner_rounded, color: t.brand500, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Semantics(header: true, child: Text(tr('lookup.title'), style: FinText.s15Bold(t.fg))),
                    Text(tr('lookup.description'), style: FinText.s12(t.fgMuted, FontWeight.w400)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: <Widget>[
              Expanded(
                child: FinTextField(
                  controller: _code,
                  focusNode: _focus,
                  hintText: tr('lookup.placeholder'),
                  maxLength: 256,
                  monospace: true,
                  invalid: result is _Invalid,
                  textInputAction: TextInputAction.search,
                  semanticLabel: tr('lookup.label'),
                  onChanged: (_) {
                    if (result is _Invalid) setState(() => _result = null);
                  },
                  onSubmitted: (_) => _submit(),
                ),
              ),
              const SizedBox(width: 8),
              FinButton(
                label: tr('lookup.submit'),
                variant: FinButtonVariant.secondary,
                loading: _pending,
                onPressed: _submit,
              ),
            ],
          ),
          Semantics(
            liveRegion: true,
            child: switch (result) {
              null => const SizedBox.shrink(),
              _Invalid() => Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(tr('validation.barcode.format'), style: FinText.xs(t.danger)),
              ),
              _Failed(:final ApiError error) => Padding(
                padding: const EdgeInsets.only(top: 14),
                child: ErrorAlert(error: error),
              ),
              _NotFound(:final String barcode) => Container(
                margin: const EdgeInsets.only(top: 14),
                padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
                decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: Text(
                            tr('lookup.notFound', <String, Object?>{'barcode': barcode}),
                            style: FinText.s13(t.fg),
                          ),
                        ),
                        clearButton(),
                      ],
                    ),
                    if (widget.canCreate) ...<Widget>[
                      const SizedBox(height: 8),
                      FinButton(
                        label: tr('lookup.create'),
                        icon: Icons.add_rounded,
                        size: FinButtonSize.sm,
                        onPressed: () => context.go(Paths.newProduct(widget.businessId, barcode: barcode)),
                      ),
                    ],
                  ],
                ),
              ),
              _Found(:final String barcode, :final Product product) => Container(
                margin: const EdgeInsets.only(top: 14),
                padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
                decoration: BoxDecoration(color: t.surfaceRaised, borderRadius: BorderRadius.circular(FinRadius.xl2)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                tr('lookup.found', <String, Object?>{'barcode': barcode}),
                                style: FinText.s11(t.fgSubtle),
                              ),
                              Text(
                                product.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: FinText.s15Bold(t.fg),
                              ),
                              const SizedBox(height: 4),
                              Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: <Widget>[
                                  Text(
                                    formatMoney(product.sellingPrice, product.currency),
                                    style: FinText.s15Bold(t.fg)
                                        .copyWith(fontWeight: FontWeight.w800, fontFeatures: FinText.tabular),
                                  ),
                                  ProductStatusBadge(status: product.status),
                                ],
                              ),
                            ],
                          ),
                        ),
                        clearButton(),
                      ],
                    ),
                    const SizedBox(height: 8),
                    FinButton(
                      label: tr('lookup.open'),
                      trailingIcon: Icons.arrow_forward_rounded,
                      variant: FinButtonVariant.secondary,
                      size: FinButtonSize.sm,
                      onPressed: () => context.go(Paths.product(widget.businessId, product.id)),
                    ),
                    if (!product.isActive) ...<Widget>[
                      const SizedBox(height: 10),
                      Row(
                        children: <Widget>[
                          Icon(Icons.warning_amber_rounded, size: 14, color: t.danger),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(tr('lookup.deactivated'), style: FinText.s12(t.danger, FontWeight.w600)),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            },
          ),
        ],
      ),
    );
  }
}
