import '../../../core/format/money.dart';
import 'product.dart';

/// Product form values after normalization (Web: ProductValues). Money stays a string throughout.
class ProductFormValues {
  const ProductFormValues({
    required this.name,
    required this.description,
    required this.sku,
    required this.unit,
    required this.categoryId,
    required this.sellingPrice,
    required this.purchasePrice,
    required this.barcodes,
  });

  final String name;
  final String description;
  final String sku;
  final String unit;

  /// '' = no category.
  final String categoryId;
  final String sellingPrice;

  /// '' = not set.
  final String purchasePrice;

  /// Trimmed rows; empty rows are already removed.
  final List<String> barcodes;
}

const String defaultUnit = 'pcs';

/// POST {b}/products: name, unit and selling price always; optional fields only when filled in; the purchase
/// price only for callers allowed to see it. Port of products/payloads.ts.
Map<String, Object?> createProductPayload(ProductFormValues values, {required bool canSeeCost}) {
  final Map<String, Object?> body = <String, Object?>{
    'name': values.name,
    'unit': values.unit,
    'selling_price': values.sellingPrice,
  };
  if (values.description.isNotEmpty) body['description'] = values.description;
  if (values.sku.isNotEmpty) body['sku'] = values.sku;
  if (values.categoryId.isNotEmpty) body['category_id'] = values.categoryId;
  if (canSeeCost && values.purchasePrice.isNotEmpty) body['purchase_price'] = values.purchasePrice;
  if (values.barcodes.isNotEmpty) body['barcodes'] = values.barcodes;
  return body;
}

/// PATCH {b}/products/{id}: only fields that differ; a cleared optional field is sent as null. Prices are compared
/// as decimals ("7" equals "7.00"), without floats. Always carries `version`. Null when nothing changed.
Map<String, Object?>? updateProductPayload(Product product, ProductFormValues values, {required bool canSeeCost}) {
  final Map<String, Object?> body = <String, Object?>{};
  if (values.name != product.name) body['name'] = values.name;
  if (values.description != (product.description ?? '')) {
    body['description'] = values.description.isEmpty ? null : values.description;
  }
  if (values.sku != (product.sku ?? '')) body['sku'] = values.sku.isEmpty ? null : values.sku;
  if (values.unit != product.unit) body['unit'] = values.unit;
  if (values.categoryId != (product.category?.id ?? '')) {
    body['category_id'] = values.categoryId.isEmpty ? null : values.categoryId;
  }
  if (!sameAmount(values.sellingPrice, product.sellingPrice)) body['selling_price'] = values.sellingPrice;
  if (canSeeCost) {
    final String? stored = product.purchasePrice;
    if (values.purchasePrice.isEmpty) {
      if (stored != null) body['purchase_price'] = null;
    } else if (stored == null || !sameAmount(values.purchasePrice, stored)) {
      body['purchase_price'] = values.purchasePrice;
    }
  }
  if (body.isEmpty) return null;
  return <String, Object?>{...body, 'version': product.version};
}

/// Backend `details[].field` → form field (`barcodes.N` → row N, `barcode` → the barcode list).
/// Returns null for fields the form does not show (and for `request`): those go to the form-level alert.
String? productFieldPath(String field) {
  final RegExpMatch? row = RegExp(r'^barcodes\.(\d+)$').firstMatch(field);
  if (row != null) return 'barcodes.${int.parse(row.group(1)!)}';
  if (field == 'barcode') return 'barcodes';
  const Set<String> known = <String>{
    'name',
    'description',
    'sku',
    'unit',
    'category_id',
    'selling_price',
    'purchase_price',
    'barcodes',
  };
  return known.contains(field) ? field : null;
}
