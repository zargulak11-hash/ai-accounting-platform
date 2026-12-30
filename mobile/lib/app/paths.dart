/// All application paths in one place (same shape as the Web `paths`). Business routes carry the business id.
abstract final class Paths {
  static const String splash = '/splash';
  static const String home = '/';
  static const String login = '/login';
  static const String register = '/register';
  static const String setPassword = '/set-password';

  /// Creating the account's one shop (only while the account has no membership; ONE ACCOUNT = ONE SHOP).
  static const String newBusiness = '/businesses/new';
  static const String account = '/account';

  /// Blocking pages of the single-shop rule: the account has more than one membership, or its access ended.
  static const String shopAccessMultiple = '/shop-access/multiple';
  static const String shopAccessEnded = '/shop-access/ended';

  static String _id(String id) => Uri.encodeComponent(id);

  static String business(String businessId) => '/b/${_id(businessId)}';
  static String businessProfile(String businessId) => '${business(businessId)}/profile';
  static String businessSettings(String businessId) => '${business(businessId)}/settings';
  static String businessMore(String businessId) => '${business(businessId)}/more';
  static String products(String businessId) => '${business(businessId)}/products';
  static String newProduct(String businessId, {String? barcode}) => barcode == null || barcode.isEmpty
      ? '${products(businessId)}/new'
      : '${products(businessId)}/new?barcode=${Uri.encodeQueryComponent(barcode)}';
  static String product(String businessId, String productId) => '${products(businessId)}/${_id(productId)}';
  static String editProduct(String businessId, String productId) => '${product(businessId, productId)}/edit';
  static String categories(String businessId) => '${business(businessId)}/categories';

  static final RegExp _uuid = RegExp(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    caseSensitive: false,
  );

  static bool isUuid(String? value) => value != null && _uuid.hasMatch(value);

  /// The business id of a `/b/:businessId/...` location (decoded), or null for any other location.
  static String? businessIdOf(String location) {
    if (!location.startsWith('/b/')) return null;
    final String segment = location.substring(3).split('/').first;
    if (segment.isEmpty) return null;
    try {
      return Uri.decodeComponent(segment);
    } on Object {
      return segment;
    }
  }

  static bool isShopAccessPage(String location) => location == shopAccessMultiple || location == shopAccessEnded;

  static const Set<String> _guestOnly = <String>{login, register};

  static bool isGuestOnly(String location) => _guestOnly.contains(location);

  /// A "return to" path is accepted only if it is an in-app absolute path (never `//host`, never a guest page).
  static String? safeReturnPath(String? from) {
    if (from == null || from.isEmpty) return null;
    if (!from.startsWith('/') || from.startsWith('//') || from.contains('\\')) return null;
    final String path = Uri.tryParse(from)?.path ?? '';
    if (path.isEmpty || _guestOnly.contains(path) || path == splash || path == setPassword || isShopAccessPage(path)) {
      return null;
    }
    return from;
  }
}
