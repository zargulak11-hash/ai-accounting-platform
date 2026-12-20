import '../../../core/api/api_client.dart';
import '../../../core/api/json.dart';
import '../../../core/api/parse.dart';
import '../../../core/auth/token_store.dart';
import '../domain/user.dart';

/// Result of register / login (`AuthResponse`).
class AuthResult {
  const AuthResult({required this.user, required this.tokens});

  final Me user;
  final Tokens tokens;
}

/// Authentication and current-user calls (Module 01 contract §1–§2):
///   POST  /auth/register          public → 201 AuthResponse
///   POST  /auth/login             public → 200 AuthResponse
///   POST  /auth/logout            refresh token → 204 (always)
///   GET   /me                     Bearer (also during a forced password change)
///   PATCH /me                     Bearer
///   POST  /me/change-password     Bearer (also during a forced change) → 204, no new tokens
/// (`POST /auth/refresh` lives in [ApiClient].)
class AuthRepository {
  AuthRepository(this._api, {DateTime Function()? now}) : _now = now ?? DateTime.now;

  final ApiClient _api;
  final DateTime Function() _now;

  AuthResult _authResult(Json json) =>
      AuthResult(user: Me.fromJson(asJson(json['user'])), tokens: Tokens.fromPair(asJson(json['tokens']), _now()));

  Future<AuthResult> login({required String phone, required String password}) async {
    final Object? body = await _api.post(
      '/auth/login',
      data: <String, String>{'phone': phone, 'password': password},
      auth: false,
    );
    return parseBody(body, _authResult);
  }

  /// Only documented fields; [preferredLanguage] is the interface language at sign-up (as on the Web).
  Future<AuthResult> register({
    required String phone,
    required String password,
    required String fullName,
    required AppLanguage preferredLanguage,
  }) async {
    final Object? body = await _api.post(
      '/auth/register',
      data: <String, String>{
        'phone': phone,
        'password': password,
        'full_name': fullName,
        'preferred_language': preferredLanguage.name,
      },
      auth: false,
    );
    return parseBody(body, _authResult);
  }

  /// Best-effort server sign-out: the backend always answers 204; failures are ignored (the local session is
  /// cleared regardless and the server session expires on its own).
  Future<void> logoutOnServer(String refreshToken, Duration timeout) async {
    try {
      await _api.post(
        '/auth/logout',
        data: <String, String>{'refresh_token': refreshToken},
        auth: false,
        timeout: timeout,
      );
    } on Object {
      // Ignored on purpose.
    }
  }

  Future<Me> getMe() async => parseBody(await _api.get('/me'), Me.fromJson);

  /// Partial update. `email: null` clears it. Only include keys that changed.
  Future<Me> updateMe(Map<String, Object?> changes) async =>
      parseBody(await _api.patch('/me', data: changes), Me.fromJson);

  Future<void> changePassword({required String currentPassword, required String newPassword}) async {
    await _api.post(
      '/me/change-password',
      data: <String, String>{'current_password': currentPassword, 'new_password': newPassword},
    );
  }
}
