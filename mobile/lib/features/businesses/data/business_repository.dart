import '../../../core/api/api_client.dart';
import '../../../core/api/parse.dart';
import '../domain/business.dart';

/// Business endpoints (Module 01 contract §3) used by the app:
///   POST   /businesses                     any signed-in user → 201 (the app calls it only without a membership)
///   GET    /businesses/{id}                business:read
///   PATCH  /businesses/{id}                business:update (+ business `version`)
///   DELETE /businesses/{id}?confirm_name=  business:deactivate → 204 (soft: nothing is deleted)
///   POST   /businesses/{id}/restore        business:restore
///   GET    /businesses/{id}/settings       business:read
///   PATCH  /businesses/{id}/settings       business_settings:update (+ settings `version`)
///
/// `GET /businesses` (the list of all businesses of the caller) is NOT used: ONE ACCOUNT = ONE SHOP, so the app
/// has no shop list or switcher. The backend still offers that endpoint and does not limit shops per account.
class BusinessRepository {
  BusinessRepository(this._api);

  final ApiClient _api;

  String _path(String id) => '/businesses/${seg(id)}';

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
