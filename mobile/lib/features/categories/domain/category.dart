import '../../../core/api/json.dart';

/// Category object (contract §2). `productCount` = ACTIVE products in the category.
class Category {
  const Category({
    required this.id,
    required this.name,
    required this.status,
    required this.productCount,
    required this.deactivatedAt,
    required this.version,
    required this.createdAt,
    required this.updatedAt,
  });

  factory Category.fromJson(Json json) => Category(
    id: reqString(json, 'id'),
    name: reqString(json, 'name'),
    status: reqString(json, 'status'),
    productCount: reqInt(json, 'product_count'),
    deactivatedAt: optString(json, 'deactivated_at'),
    version: reqInt(json, 'version'),
    createdAt: reqString(json, 'created_at'),
    updatedAt: reqString(json, 'updated_at'),
  );

  final String id;
  final String name;
  final String status;
  final int productCount;
  final String? deactivatedAt;
  final int version;
  final String createdAt;
  final String updatedAt;

  bool get isActive => status == 'active';
}
