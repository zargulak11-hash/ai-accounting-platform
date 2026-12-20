import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The session's tokens.
///
/// MOBILE SESSION DESIGN (contract §0 "Token handling recipe"): the access token lives in memory only; the
/// refresh token (and its absolute expiry) is kept in the platform's secure storage (iOS Keychain, Android
/// Keystore-backed storage) so the session survives an app restart. Nothing is written to SharedPreferences
/// and tokens are never logged.
@immutable
class Tokens {
  const Tokens({
    required this.accessToken,
    required this.accessTokenExpiresAt,
    required this.refreshToken,
    required this.refreshTokenExpiresAt,
  });

  /// Empty after a restore from secure storage until the first refresh.
  final String accessToken;
  final DateTime accessTokenExpiresAt;
  final String refreshToken;

  /// Absolute end of the session (`refresh_token_expires_at`); null when it could not be read.
  final DateTime? refreshTokenExpiresAt;

  /// From a `TokenPair` response (`access_token_expires_in` is seconds).
  factory Tokens.fromPair(Map<String, dynamic> pair, DateTime now) {
    return Tokens(
      accessToken: pair['access_token'] as String,
      accessTokenExpiresAt: now.add(Duration(seconds: (pair['access_token_expires_in'] as num).toInt())),
      refreshToken: pair['refresh_token'] as String,
      refreshTokenExpiresAt: DateTime.tryParse(pair['refresh_token_expires_at'] as String? ?? ''),
    );
  }

  @override
  String toString() => 'Tokens(<redacted>)';
}

/// Minimal key-value interface over secure storage, so tests can use an in-memory fake.
abstract interface class SecureStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

/// Production [SecureStore] backed by flutter_secure_storage.
class PlatformSecureStore implements SecureStore {
  PlatformSecureStore()
    : _storage = const FlutterSecureStorage(
        // Readable after the first unlock, never migrated to another device by backups.
        iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
      );

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

/// Holds the current tokens and persists the refresh token. Notifies listeners when the session starts or ends.
class TokenStore extends ChangeNotifier {
  TokenStore(this._secure);

  static const String refreshTokenKey = 'finlediq.refresh_token';
  static const String refreshExpiryKey = 'finlediq.refresh_token_expires_at';

  final SecureStore _secure;
  Tokens? _current;

  Tokens? get current => _current;
  bool get hasSession => _current != null;

  /// Saves new tokens: the refresh token is written to secure storage BEFORE the tokens are used, so a rotated
  /// token is never lost while the previous one is already invalid on the server.
  Future<void> save(Tokens tokens) async {
    final bool started = _current == null;
    await _secure.write(refreshTokenKey, tokens.refreshToken);
    final DateTime? expiry = tokens.refreshTokenExpiresAt;
    if (expiry != null) {
      await _secure.write(refreshExpiryKey, expiry.toUtc().toIso8601String());
    } else {
      await _secure.delete(refreshExpiryKey);
    }
    _current = tokens;
    if (started) notifyListeners();
  }

  /// Reads a persisted session after an app start. The access token is empty and already "expired", so the
  /// first API request refreshes it.
  Future<Tokens?> restore() async {
    try {
      final String? refresh = await _secure.read(refreshTokenKey);
      if (refresh == null || refresh.isEmpty) return null;
      final String? expiry = await _secure.read(refreshExpiryKey);
      final Tokens tokens = Tokens(
        accessToken: '',
        accessTokenExpiresAt: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
        refreshToken: refresh,
        refreshTokenExpiresAt: expiry == null ? null : DateTime.tryParse(expiry),
      );
      _current = tokens;
      notifyListeners();
      return tokens;
    } on Object {
      // Unreadable storage (e.g. keys lost after a device restore): start signed out.
      await _wipe();
      return null;
    }
  }

  /// Ends the local session: memory and secure storage.
  Future<void> clear() async {
    final bool had = _current != null;
    _current = null;
    await _wipe();
    if (had) notifyListeners();
  }

  Future<void> _wipe() async {
    try {
      await _secure.delete(refreshTokenKey);
      await _secure.delete(refreshExpiryKey);
    } on Object {
      // Nothing more can be done; the server session still expires on its own.
    }
  }
}
