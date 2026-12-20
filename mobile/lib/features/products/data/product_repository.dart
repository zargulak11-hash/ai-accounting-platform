import '../../../core/api/api_client.dart';
import '../../../core/api/json.dart';
import '../../../core/api/parse.dart';
import '../domain/product.dart';

/// Units and products (Module 02 contract §1, §3, §4). `{b}` = /businesses/{business_id}:
///   GET    /product-units                                 signed in
///   GET    {b}/products                                   product:read (page, page_size, q, status, category_id,
///                                                         has_barcode, sort)
///   POST   {b}/products                                   product:manage → 201
///   GET    {b}/products/lookup?barcode=                   product:read (404 BARCODE_NOT_FOUND)
///   GET    {b}/products/{product_id}                      product:read
///   PATCH  {b}/products/{product_id}                      product:manage (changed fields + version)
///   POST   {b}/products/{product_id}/deactivate|restore   product:manage, no body
///   POST   {b}/products/{product_id}/barcodes             product:manage { barcode } → 201 product
///   DELETE {b}/products/{product_id}/barcodes/{bid}       product:manage → 200 product
///
/// Purchase price: the backend returns null to callers without `product_cost:read`. As a second line of defence
/// the purchase price is dropped here for such callers before the data reaches the app state.
class ProductRepository {
  ProductRepository(this._api);

  final ApiClient _api;

  String _products(String businessId) => '/businesses/${seg(businessId)}/products';
  String _product(String businessId, String productId) => '${_products(businessId)}/${seg(productId)}';

  Product _protect(Product product, bool canSeeCost) => canSeeCost ? product : product.withoutCost();

  Future<List<ProductUnit>> units() async {
    final Object? body = await _api.get('/product-units');
    return parseBody(body, (Json json) => reqList(json, 'items').map(ProductUnit.fromJson).toList(growable: false));
  }

  Future<PagedList<Product>> list(String businessId, ProductListQuery query, {required bool canSeeCost}) async {
    final Object? body = await _api.get(_products(businessId), query: query.toQuery());
    final PagedList<Product> page = parseBody(body, (Json json) => PagedList<Product>.fromJson(json, Product.fromJson));
    if (canSeeCost) return page;
    return PagedList<Product>(
      items: page.items.map((Product p) => p.withoutCost()).toList(growable: false),
      page: page.page,
      pageSize: page.pageSize,
      total: page.total,
    );
  }

  Future<Product> get(String businessId, String productId, {required bool canSeeCost}) async =>
      _protect(parseBody(await _api.get(_product(businessId, productId)), Product.fromJson), canSeeCost);

  /// Exact, case-sensitive match. Dio URL-encodes the code.
  Future<Product> lookup(String businessId, String barcode, {required bool canSeeCost}) async {
    final Object? body = await _api.get(
      '${_products(businessId)}/lookup',
      query: <String, Object?>{'barcode': barcode},
    );
    return _protect(parseBody(body, Product.fromJson), canSeeCost);
  }

  Future<Product> create(String businessId, Map<String, Object?> body, {required bool canSeeCost}) async =>
      _protect(parseBody(await _api.post(_products(businessId), data: body), Product.fromJson), canSeeCost);

  Future<Product> update(
    String businessId,
    String productId,
    Map<String, Object?> body, {
    required bool canSeeCost,
  }) async =>
      _protect(parseBody(await _api.patch(_product(businessId, productId), data: body), Product.fromJson), canSeeCost);

  Future<Product> deactivate(String businessId, String productId, {required bool canSeeCost}) async => _protect(
    parseBody(await _api.post('${_product(businessId, productId)}/deactivate'), Product.fromJson),
    canSeeCost,
  );

  Future<Product> restore(String businessId, String productId, {required bool canSeeCost}) async =>
      _protect(parseBody(await _api.post('${_product(businessId, productId)}/restore'), Product.fromJson), canSeeCost);

  Future<Product> addBarcode(String businessId, String productId, String barcode, {required bool canSeeCost}) async {
    final Object? body = await _api.post(
      '${_product(businessId, productId)}/barcodes',
      data: <String, String>{'barcode': barcode},
    );
    return _protect(parseBody(body, Product.fromJson), canSeeCost);
  }

  Future<Product> removeBarcode(
    String businessId,
    String productId,
    String barcodeId, {
    required bool canSeeCost,
  }) async {
    final Object? body = await _api.delete('${_product(businessId, productId)}/barcodes/${seg(barcodeId)}');
    return _protect(parseBody(body, Product.fromJson), canSeeCost);
  }
}
