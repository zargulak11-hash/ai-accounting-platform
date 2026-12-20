/// Small, strict readers for API JSON. A missing required field throws a [FormatException]; the caller turns
/// that into CLIENT_UNEXPECTED_RESPONSE.
typedef Json = Map<String, dynamic>;

Json asJson(Object? value) {
  if (value is Map) return Map<String, dynamic>.from(value);
  throw const FormatException('Expected a JSON object');
}

String reqString(Json json, String key) {
  final Object? value = json[key];
  if (value is String) return value;
  throw FormatException('Expected a string at "$key"');
}

String? optString(Json json, String key) {
  final Object? value = json[key];
  return value is String ? value : null;
}

int reqInt(Json json, String key) {
  final Object? value = json[key];
  if (value is int) return value;
  if (value is num) return value.toInt();
  throw FormatException('Expected a number at "$key"');
}

bool reqBool(Json json, String key) {
  final Object? value = json[key];
  if (value is bool) return value;
  throw FormatException('Expected a boolean at "$key"');
}

List<Json> reqList(Json json, String key) {
  final Object? value = json[key];
  if (value is List) return value.map(asJson).toList(growable: false);
  throw FormatException('Expected a list at "$key"');
}

List<String> stringList(Json json, String key) {
  final Object? value = json[key];
  if (value is List) return value.whereType<String>().toList(growable: false);
  return const <String>[];
}

/// A page of a paginated list (`items`, `page`, `page_size`, `total`).
class PagedList<T> {
  const PagedList({required this.items, required this.page, required this.pageSize, required this.total});

  factory PagedList.fromJson(Json json, T Function(Json) item) => PagedList<T>(
    items: reqList(json, 'items').map(item).toList(growable: false),
    page: reqInt(json, 'page'),
    pageSize: reqInt(json, 'page_size'),
    total: reqInt(json, 'total'),
  );

  final List<T> items;
  final int page;
  final int pageSize;
  final int total;

  /// Page count from `total` (at least 1), as the Web computes it.
  int get pages => total <= 0 || pageSize <= 0 ? 1 : ((total + pageSize - 1) ~/ pageSize);
}
