import 'package:flutter/foundation.dart' show kReleaseMode;

/// Runtime configuration. Contains no secrets by design.
///
/// The API address is given at build time:
///   flutter run --dart-define=FINLEDIQ_API_BASE_URL=https://api.example.tj/api/v1
///
/// Mirrors the Web rule (frontend/src/lib/config.ts): an https:// address, or plain http only for a local
/// development backend (localhost / 127.0.0.1, and 10.0.2.2 = the host machine from the Android emulator). Debug and
/// profile builds also accept plain http to a private local-network address (10.x.x.x, 172.16–31.x.x,
/// 192.168.x.x), e.g. a team member's development backend:
///   flutter run --dart-define=FINLEDIQ_API_BASE_URL=http://192.168.100.59:8000/api/v1
/// Release builds accept only https://.
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    this.apiTimeout = const Duration(seconds: 20),
    this.accessTokenRefreshMargin = const Duration(seconds: 30),
    this.logoutTimeout = const Duration(seconds: 5),
    this.sendMobileClientType = false,
  });

  /// Base URL including `/api/v1`, without a trailing slash.
  final String apiBaseUrl;

  /// Request timeout for API calls (Web: 20 s).
  final Duration apiTimeout;

  /// Refresh the access token this long before it expires (Web: 30 s).
  final Duration accessTokenRefreshMargin;

  /// Sign-out is best effort (Web: 5 s).
  final Duration logoutTimeout;

  /// Whether every request declares `X-Client-Type: mobile` (Module 01.1 contract §4).
  ///
  /// OFF by default, in every build. Turn it on only for a backend that runs Module 01.1 with
  /// `FINLEDIQ_MOBILE_CLIENTS_ENABLED=true`: such a backend answers this header with 404 FEATURE_NOT_AVAILABLE while
  /// mobile clients are disabled, which would block sign-in. Without the header the backend treats the app as a
  /// body-token client, which works with today's backend and with Module 01.1 in its default `body` mode.
  ///   flutter run --dart-define=FINLEDIQ_MOBILE_CLIENT_TYPE=true
  final bool sendMobileClientType;

  static const String _defineName = 'FINLEDIQ_API_BASE_URL';
  static const String _fromEnvironment = String.fromEnvironment(_defineName);

  /// Exactly `true` enables the header; anything else (or no define) leaves it off.
  static const String mobileClientTypeDefine = 'FINLEDIQ_MOBILE_CLIENT_TYPE';
  static const bool _mobileClientTypeFromEnvironment = bool.fromEnvironment(mobileClientTypeDefine);

  /// Development default when nothing is defined: the backend on the host machine, as seen from the Android
  /// emulator. Release builds must pass an https:// address.
  static const String developmentDefault = 'http://10.0.2.2:8000/api/v1';

  static AppConfig fromEnvironment() => AppConfig(
    apiBaseUrl: resolveApiBaseUrl(_fromEnvironment),
    sendMobileClientType: _mobileClientTypeFromEnvironment,
  );

  static final RegExp _localHttp = RegExp(r'^http://(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/');

  /// Plain http to a private IPv4 address of the local network (RFC 1918), development builds only.
  static final RegExp _privateNetworkHttp = RegExp(
    r'^http://(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?/',
  );

  /// Validates and normalises the base URL; throws [ArgumentError] for anything but https or local / private-network
  /// http.
  /// In a [release] build only an explicitly defined https:// address is accepted: no development default and no
  /// plain http (Android release builds block cleartext anyway, so such a build could never reach the backend).
  static String resolveApiBaseUrl(String raw, {bool release = kReleaseMode}) {
    if (release && raw.trim().isEmpty) {
      throw ArgumentError('$_defineName must be set to an https:// URL for a release build.');
    }
    final String value = raw.trim().isEmpty ? developmentDefault : raw.trim();
    final bool isHttps = value.startsWith('https://');
    final String withSlash = value.endsWith('/') ? value : '$value/';
    final bool isLocalHttp = !release && (_localHttp.hasMatch(withSlash) || _privateNetworkHttp.hasMatch(withSlash));
    if (!isHttps && !isLocalHttp) {
      throw ArgumentError(
        release
            ? '$_defineName must be an https:// URL for a release build.'
            : '$_defineName must be an https:// URL (plain http only for a local or private-network backend).',
      );
    }
    return value.replaceAll(RegExp(r'/+$'), '');
  }
}
