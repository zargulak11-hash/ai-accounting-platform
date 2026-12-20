/// Runtime configuration. Contains no secrets by design.
///
/// The API address is given at build time:
///   flutter run --dart-define=FINLEDIQ_API_BASE_URL=https://api.example.tj/api/v1
///
/// Mirrors the Web rule (frontend/src/lib/config.ts): an https:// address, or plain http only for a local
/// development backend (localhost / 127.0.0.1, and 10.0.2.2 = the host machine from the Android emulator).
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    this.apiTimeout = const Duration(seconds: 20),
    this.accessTokenRefreshMargin = const Duration(seconds: 30),
    this.logoutTimeout = const Duration(seconds: 5),
  });

  /// Base URL including `/api/v1`, without a trailing slash.
  final String apiBaseUrl;

  /// Request timeout for API calls (Web: 20 s).
  final Duration apiTimeout;

  /// Refresh the access token this long before it expires (Web: 30 s).
  final Duration accessTokenRefreshMargin;

  /// Sign-out is best effort (Web: 5 s).
  final Duration logoutTimeout;

  static const String _defineName = 'FINLEDIQ_API_BASE_URL';
  static const String _fromEnvironment = String.fromEnvironment(_defineName);

  /// Development default when nothing is defined: the backend on the host machine, as seen from the Android
  /// emulator. Release builds must pass an https:// address.
  static const String developmentDefault = 'http://10.0.2.2:8000/api/v1';

  static AppConfig fromEnvironment() => AppConfig(apiBaseUrl: resolveApiBaseUrl(_fromEnvironment));

  static final RegExp _localHttp = RegExp(r'^http://(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/');

  /// Validates and normalises the base URL; throws [ArgumentError] for anything but https or local http.
  static String resolveApiBaseUrl(String raw) {
    final String value = raw.trim().isEmpty ? developmentDefault : raw.trim();
    final bool isHttps = value.startsWith('https://');
    final bool isLocalHttp = _localHttp.hasMatch(value.endsWith('/') ? value : '$value/');
    if (!isHttps && !isLocalHttp) {
      throw ArgumentError('$_defineName must be an https:// URL (plain http only for a local backend).');
    }
    return value.replaceAll(RegExp(r'/+$'), '');
  }
}
