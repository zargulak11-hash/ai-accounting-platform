import 'package:shared_preferences/shared_preferences.dart';

/// Device preferences that are NOT sensitive (interface language, appearance). Tokens never go here.
/// Synchronous reads so the saved theme and language apply before the first frame.
abstract interface class PreferencesStore {
  String? getString(String key);
  Future<void> setString(String key, String value);
  Future<void> remove(String key);
}

/// Production store (shared_preferences, cached so reads are synchronous).
class SharedPreferencesStore implements PreferencesStore {
  SharedPreferencesStore._(this._prefs);

  final SharedPreferencesWithCache _prefs;

  static Future<SharedPreferencesStore> create() async {
    final SharedPreferencesWithCache prefs = await SharedPreferencesWithCache.create(
      cacheOptions: const SharedPreferencesWithCacheOptions(),
    );
    return SharedPreferencesStore._(prefs);
  }

  @override
  String? getString(String key) {
    try {
      return _prefs.getString(key);
    } on Object {
      return null;
    }
  }

  @override
  Future<void> setString(String key, String value) async {
    try {
      await _prefs.setString(key, value);
    } on Object {
      // Storage unavailable: the choice simply lasts for this run.
    }
  }

  @override
  Future<void> remove(String key) async {
    try {
      await _prefs.remove(key);
    } on Object {
      // Nothing to clear.
    }
  }
}

/// In-memory store (tests, or when the platform store cannot be opened).
class MemoryPreferencesStore implements PreferencesStore {
  MemoryPreferencesStore([Map<String, String>? initial]) : values = <String, String>{...?initial};

  final Map<String, String> values;

  @override
  String? getString(String key) => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;

  @override
  Future<void> remove(String key) async => values.remove(key);
}
