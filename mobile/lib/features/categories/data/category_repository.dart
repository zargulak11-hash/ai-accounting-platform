import '../../../core/api/api_client.dart';
import '../../../core/api/json.dart';
import '../../../core/api/parse.dart';
import '../domain/category.dart';

/// Product categories (Module 02 contract §2). `{b}` = /businesses/{business_id}:
///   GET   {b}/product-categories?status=active|deactivated|all   product:read (not paginated, sorted by name)
///   POST  {b}/product-categories                                product:manage → 201 (no Location header)
///   PATCH {b}/product-categories/{category_id}                  product:manage { name, version? }
///   POST  {b}/product-categories/{category_id}/deactivate|restore   product:manage, no body
/// There is no GET for a single category: take it from the list (status=all).
class CategoryRepository {
  CategoryRepository(this._api);

  final ApiClient _api;

  String _categories(String businessId) => '/businesses/${seg(businessId)}/product-categories';
  String _category(String businessId, String categoryId) => '${_categories(businessId)}/${seg(categoryId)}';

  Future<List<Category>> list(String businessId, String status) async {
    final Object? body = await _api.get(_categories(businessId), query: <String, Object?>{'status': status});
    return parseBody(body, (Json json) => reqList(json, 'items').map(Category.fromJson).toList(growable: false));
  }

  Future<Category> create(String businessId, String name) async =>
      parseBody(await _api.post(_categories(businessId), data: <String, String>{'name': name}), Category.fromJson);

  Future<Category> rename(String businessId, String categoryId, {required String name, int? version}) async =>
      parseBody(
        await _api.patch(_category(businessId, categoryId), data: <String, Object>{'name': name, 'version': ?version}),
        Category.fromJson,
      );

  Future<Category> deactivate(String businessId, String categoryId) async =>
      parseBody(await _api.post('${_category(businessId, categoryId)}/deactivate'), Category.fromJson);

  Future<Category> restore(String businessId, String categoryId) async =>
      parseBody(await _api.post('${_category(businessId, categoryId)}/restore'), Category.fromJson);
}
