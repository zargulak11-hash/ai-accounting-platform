import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/data/auth_repository.dart';
import '../../features/businesses/data/business_repository.dart';
import '../../features/categories/data/category_repository.dart';
import '../../features/products/data/product_repository.dart';
import '../api/api_client.dart';
import '../api/api_error.dart';
import '../auth/token_store.dart';
import '../config/app_config.dart';
import '../preferences/preferences.dart';

/// Infrastructure providers. [preferencesProvider] and [secureStoreProvider] are overridden in main() (and in
/// tests with in-memory fakes).
final Provider<AppConfig> configProvider = Provider<AppConfig>((Ref ref) => AppConfig.fromEnvironment());

final Provider<PreferencesStore> preferencesProvider = Provider<PreferencesStore>(
  (Ref ref) => MemoryPreferencesStore(),
);

final Provider<SecureStore> secureStoreProvider = Provider<SecureStore>((Ref ref) => PlatformSecureStore());

final Provider<TokenStore> tokenStoreProvider = Provider<TokenStore>((Ref ref) {
  final TokenStore store = TokenStore(ref.watch(secureStoreProvider));
  ref.onDispose(store.dispose);
  return store;
});

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((Ref ref) {
  final ApiClient client = ApiClient(config: ref.watch(configProvider), tokenStore: ref.watch(tokenStoreProvider));
  ref.onDispose(client.dispose);
  return client;
});

final Provider<AuthRepository> authRepositoryProvider = Provider<AuthRepository>(
  (Ref ref) => AuthRepository(ref.watch(apiClientProvider)),
);

final Provider<BusinessRepository> businessRepositoryProvider = Provider<BusinessRepository>(
  (Ref ref) => BusinessRepository(ref.watch(apiClientProvider)),
);

final Provider<ProductRepository> productRepositoryProvider = Provider<ProductRepository>(
  (Ref ref) => ProductRepository(ref.watch(apiClientProvider)),
);

final Provider<CategoryRepository> categoryRepositoryProvider = Provider<CategoryRepository>(
  (Ref ref) => CategoryRepository(ref.watch(apiClientProvider)),
);

/// Retry policy for reads (Web query client): only network errors and 5xx, at most twice. Writes are never
/// retried (they are not providers).
Duration? finRetry(int retryCount, Object error) {
  if (retryCount >= 2) return null;
  if (error is ApiError && error.isNetworkOrServerError) return Duration(milliseconds: 400 * (retryCount + 1));
  return null;
}
