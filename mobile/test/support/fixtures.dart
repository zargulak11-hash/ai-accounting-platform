import 'package:finlediq_mobile/features/auth/domain/user.dart';
import 'package:finlediq_mobile/features/businesses/domain/business.dart';
import 'package:finlediq_mobile/features/categories/domain/category.dart';
import 'package:finlediq_mobile/features/products/domain/product.dart';

/// Same fixtures as frontend/src/test/fixtures.ts (JSON shapes from the contract).
const String businessId = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const String productId = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
const String categoryId = '0c9b8a7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d';
const String barcodeId = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const String userId = '3f1d2c4b-8a9e-4c1d-9b2a-1e2f3a4b5c6d';

const List<String> ownerPermissions = <String>[
  'business:read',
  'business:update',
  'business_settings:update',
  'business:deactivate',
  'business:restore',
  'member:read',
  'member:manage',
  'product:read',
  'product:manage',
  'product_cost:read',
];
const List<String> sellerPermissions = <String>['business:read', 'product:read'];

Map<String, Object?> meJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'id': userId,
  'phone': '+992901234567',
  'full_name': 'Rustam Karimov',
  'email': null,
  'preferred_language': 'tg',
  'must_change_password': false,
  'created_at': '2026-11-26T10:00:00Z',
  'businesses': <Object>[],
  ...overrides,
};

Me me([Map<String, Object?> overrides = const <String, Object?>{}]) => Me.fromJson(meJson(overrides));

Map<String, Object?> membershipJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'business_id': businessId,
  'business_name': 'Dilshod Market',
  'business_status': 'active',
  'role': 'owner',
  'status': 'active',
  ...overrides,
};

Map<String, Object?> businessJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'id': businessId,
  'name': 'Dilshod Market',
  'legal_name': null,
  'registration_number': null,
  'tax_identification_number': '510012345',
  'country_code': 'TJ',
  'city': 'Dushanbe',
  'address': 'Rudaki Avenue 10',
  'phone': '+992 37 221 00 00',
  'email': null,
  'website': null,
  'logo_url': null,
  'base_currency': 'TJS',
  'timezone': 'Asia/Dushanbe',
  'status': 'active',
  'deactivated_at': null,
  'my_role': 'owner',
  'my_permissions': ownerPermissions,
  'version': 1,
  'created_at': '2026-11-26T10:05:00Z',
  'updated_at': '2026-11-26T10:05:00Z',
  ...overrides,
};

Business business([Map<String, Object?> overrides = const <String, Object?>{}]) =>
    Business.fromJson(businessJson(overrides));

Map<String, Object?> sellerBusinessJson([Map<String, Object?> overrides = const <String, Object?>{}]) =>
    businessJson(<String, Object?>{'my_role': 'seller', 'my_permissions': sellerPermissions, ...overrides});

Map<String, Object?> settingsJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'business_id': businessId,
  'base_currency': 'TJS',
  'timezone': 'Asia/Dushanbe',
  'language': 'tg',
  'date_format': 'DD.MM.YYYY',
  'version': 1,
  'updated_at': '2026-11-26T10:05:00Z',
  ...overrides,
};

BusinessSettings settings([Map<String, Object?> overrides = const <String, Object?>{}]) =>
    BusinessSettings.fromJson(settingsJson(overrides));

Map<String, Object?> categoryJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'id': categoryId,
  'name': 'Drinks',
  'status': 'active',
  'product_count': 1,
  'deactivated_at': null,
  'version': 1,
  'created_at': '2026-12-01T08:00:00Z',
  'updated_at': '2026-12-01T08:00:00Z',
  ...overrides,
};

Category category([Map<String, Object?> overrides = const <String, Object?>{}]) =>
    Category.fromJson(categoryJson(overrides));

Map<String, Object?> productJson([Map<String, Object?> overrides = const <String, Object?>{}]) => <String, Object?>{
  'id': productId,
  'name': 'Sparkling water 0.5 L',
  'description': null,
  'sku': 'WATER-05',
  'unit': 'pcs',
  'category': <String, String>{'id': categoryId, 'name': 'Drinks'},
  'purchase_price': '5.20',
  'selling_price': '7.00',
  'currency': 'TJS',
  'barcodes': <Object>[
    <String, String>{'id': barcodeId, 'barcode': '4870000000011', 'created_at': '2026-12-01T09:00:00Z'},
  ],
  'status': 'active',
  'deactivated_at': null,
  'version': 1,
  'created_at': '2026-12-01T09:00:00Z',
  'updated_at': '2026-12-01T09:00:00Z',
  ...overrides,
};

Product product([Map<String, Object?> overrides = const <String, Object?>{}]) =>
    Product.fromJson(productJson(overrides));

Map<String, Object?> page(List<Map<String, Object?>> items, {int pageSize = 25, int? total, int page = 1}) =>
    <String, Object?>{'items': items, 'page': page, 'page_size': pageSize, 'total': total ?? items.length};

Map<String, Object?> unitsJson() => <String, Object?>{
  'items': <Object>[
    <String, Object?>{
      'code': 'pcs',
      'fractional': false,
      'quantity_decimals': 0,
      'labels': <String, String>{'tg': 'дона', 'ru': 'шт.', 'en': 'pcs'},
    },
    <String, Object?>{
      'code': 'kg',
      'fractional': true,
      'quantity_decimals': 3,
      'labels': <String, String>{'tg': 'кг', 'ru': 'кг', 'en': 'kg'},
    },
  ],
};

AppLanguage get tg => AppLanguage.tg;
