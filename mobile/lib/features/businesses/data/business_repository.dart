import '../../../core/api/api_client.dart';
import '../../../core/api/json.dart';
import '../../../core/api/parse.dart';
import '../domain/business.dart';

/// Business endpoints (Module 01 contract §3):
///   GET    /businesses                     page, page_size, q, status, sort
///   POST   /businesses                     any signed-in user → 201
///   GET    /businesses/{id}                business:read
///   PATCH  /businesses/{id}                business:update (+ business `version`)
///   DELETE /businesses/{id}?confirm_name=  business:deactivate → 204 (soft: nothing is deleted)
///   POST   /businesses/{id}/restore        business:restore
///   GET    /businesses/{id}/settings       business:read
///   PATCH  /businesses/{id}/settings       business_settings:update (+ settings `version`)
class BusinessRepository {
  BusinessRepository(this._api);

  final ApiClient _api;

  String _path(String id) => '/businesses/${seg(id)}';

  Future<PagedList<BusinessSummary>> list(BusinessListQuery query) async {
    final Object? body = await _api.get('/businesses', query: query.toQuery());
    return parseBody(body, (Json json) => PagedList<BusinessSummary>.fromJson(json, BusinessSummary.fromJson));
  }

  Future<Business> get(String id) async => parseBody(await _api.get(_path(id)), Business.fromJson);

  Future<Business> create(Map<String, Object?> body) async =>
      parseBody(await _api.post('/businesses', data: body), Business.fromJson);

  Future<Business> update(String id, Map<String, Object?> body) async =>
      parseBody(await _api.patch(_path(id), data: body), Business.fromJson);

  Future<void> deactivate(String id, String confirmName) async {
    await _api.delete(_path(id), query: <String, Object?>{'confirm_name': confirmName});
  }

  Future<Business> restore(String id) async => parseBody(await _api.post('${_path(id)}/restore'), Business.fromJson);

  Future<BusinessSettings> getSettings(String id) async =>
      parseBody(await _api.get('${_path(id)}/settings'), BusinessSettings.fromJson);

  Future<BusinessSettings> updateSettings(String id, Map<String, Object?> body) async =>
      parseBody(await _api.patch('${_path(id)}/settings', data: body), BusinessSettings.fromJson);
}
