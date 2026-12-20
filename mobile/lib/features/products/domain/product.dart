import '../../../core/api/json.dart';
import '../../auth/domain/user.dart';

/// `GET /product-units` item. Codes never change; labels are shown in the interface language.
class ProductUnit {
  const ProductUnit({
    required this.code,
    required this.fractional,
    required this.quantityDecimals,
    required this.labels,
  });

  factory ProductUnit.fromJson(Json json) {
    final Json labels = asJson(json['labels']);
    return ProductUnit(
      code: reqString(json, 'code'),
      fractional: reqBool(json, 'fractional'),
      quantityDecimals: reqInt(json, 'quantity_decimals'),
      labels: <String, String>{
        for (final MapEntry<String, dynamic> entry in labels.entries)
          if (entry.value is String) entry.key: entry.value as String,
      },
    );
  }

  final String code;
  final bool fractional;
  final int quantityDecimals;
  final Map<String, String> labels;

  /// Web: `unit.labels[language] || unit.labels.en || code`.
  String label(AppLanguage language) {
    final String? local = labels[language.name];
    if (local != null && local.isNotEmpty) return local;
    final String? english = labels['en'];
    return english != null && english.isNotEmpty ? english : code;
  }
}

/// Category as embedded in a product: only id and name (no status).
class CategoryRef {
  const CategoryRef({required this.id, required this.name});

  factory CategoryRef.fromJson(Json json) => CategoryRef(id: reqString(json, 'id'), name: reqString(json, 'name'));

  final String id;
  final String name;
}

class ProductBarcode {
  const ProductBarcode({required this.id, required this.barcode, required this.createdAt});

  factory ProductBarcode.fromJson(Json json) => ProductBarcode(
    id: reqString(json, 'id'),
    barcode: reqString(json, 'barcode'),
    createdAt: reqString(json, 'created_at'),
  );

  /// Use this id for `DELETE …/barcodes/{barcode_id}`.
  final String id;
  final String barcode;
  final String createdAt;
}

/// `ProductResponse`. Money values are decimal STRINGS, never numbers.
class Product {
  const Product({
    required this.id,
    required this.name,
    required this.description,
    required this.sku,
    required this.unit,
    required this.category,
    required this.purchasePrice,
    required this.sellingPrice,
    required this.currency,
    required this.barcodes,
    required this.status,
    required this.deactivatedAt,
    required this.version,
    required this.createdAt,
    required this.updatedAt,
  });

  factory Product.fromJson(Json json) => Product(
    id: reqString(json, 'id'),
    name: reqString(json, 'name'),
    description: optString(json, 'description'),
    sku: optString(json, 'sku'),
    unit: reqString(json, 'unit'),
    category: json['category'] is Map ? CategoryRef.fromJson(asJson(json['category'])) : null,
    purchasePrice: _money(json['purchase_price']),
    sellingPrice: _money(json['selling_price']) ?? (throw const FormatException('Expected selling_price')),
    currency: reqString(json, 'currency'),
    barcodes: reqList(json, 'barcodes').map(ProductBarcode.fromJson).toList(growable: false),
    status: reqString(json, 'status'),
    deactivatedAt: optString(json, 'deactivated_at'),
    version: reqInt(json, 'version'),
    createdAt: reqString(json, 'created_at'),
    updatedAt: reqString(json, 'updated_at'),
  );

  /// The contract sends strings; anything else is rejected rather than converted through a float.
  static String? _money(Object? value) {
    if (value == null) return null;
    if (value is String) return value;
    throw const FormatException('Money must be a decimal string');
  }

  final String id;
  final String name;
  final String? description;
  final String? sku;
  final String unit;
  final CategoryRef? category;

  /// Always null for callers without `product_cost:read`.
  final String? purchasePrice;
  final String sellingPrice;
  final String currency;
  final List<ProductBarcode> barcodes;
  final String status;
  final String? deactivatedAt;
  final int version;
  final String createdAt;
  final String updatedAt;

  bool get isActive => status == 'active';

  /// The product without its purchase price (second line of defence for callers without `product_cost:read`).
  Product withoutCost() => purchasePrice == null
      ? this
      : Product(
          id: id,
          name: name,
          description: description,
          sku: sku,
          unit: unit,
          category: category,
          purchasePrice: null,
          sellingPrice: sellingPrice,
          currency: currency,
          barcodes: barcodes,
          status: status,
          deactivatedAt: deactivatedAt,
          version: version,
          createdAt: createdAt,
          updatedAt: updatedAt,
        );
}

/// `GET {b}/products` query (contract §3.1).
class ProductListQuery {
  const ProductListQuery({
    this.page = 1,
    this.pageSize = 25,
    this.q = '',
    this.status = 'active',
    this.categoryId = '',
    this.hasBarcode = '',
    this.sort = 'name',
  });

  final int page;
  final int pageSize;
  final String q;

  /// `active` | `deactivated` | `all`.
  final String status;

  /// '' (any), a category UUID, or `none`.
  final String categoryId;

  /// '' (any), `true`, `false`.
  final String hasBarcode;
  final String sort;

  bool get isFiltered => q.isNotEmpty || status != 'active' || categoryId.isNotEmpty || hasBarcode.isNotEmpty;

  Map<String, Object?> toQuery() => <String, Object?>{
    'page': page,
    'page_size': pageSize,
    'status': status,
    'sort': sort,
    if (q.isNotEmpty) 'q': q,
    if (categoryId.isNotEmpty) 'category_id': categoryId,
    if (hasBarcode.isNotEmpty) 'has_barcode': hasBarcode,
  };

  ProductListQuery copyWith({
    int? page,
    String? q,
    String? status,
    String? categoryId,
    String? hasBarcode,
    String? sort,
  }) => ProductListQuery(
    page: page ?? this.page,
    pageSize: pageSize,
    q: q ?? this.q,
    status: status ?? this.status,
    categoryId: categoryId ?? this.categoryId,
    hasBarcode: hasBarcode ?? this.hasBarcode,
    sort: sort ?? this.sort,
  );

  @override
  bool operator ==(Object other) =>
      other is ProductListQuery &&
      other.page == page &&
      other.pageSize == pageSize &&
      other.q == q &&
      other.status == status &&
      other.categoryId == categoryId &&
      other.hasBarcode == hasBarcode &&
      other.sort == sort;

  @override
  int get hashCode => Object.hash(page, pageSize, q, status, categoryId, hasBarcode, sort);
}
