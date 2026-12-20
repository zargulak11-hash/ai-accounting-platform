# FINLEDIQ Mobile (Flutter: Android and iOS)

This is the mobile client for **Module 01** (accounts, sign-in, businesses) and **Module 02** (product units, products, barcodes, categories). It reproduces the approved FINLEDIQ Web app: same API contract, the same four themes, and the same Tajik, Russian and English texts.

## Prerequisites

| Tool | Version used | Notes |
| --- | --- | --- |
| Flutter | 3.50.2 (Dart 3.14.2) | `flutter doctor` must pass for the target platform |
| Android | Android SDK and JDK 17+ | Needed for `flutter build apk` / `flutter run` on Android |
| iOS | macOS with Xcode | iOS builds cannot be made on Windows |
| Node.js | 20+ | Only for the generator scripts in `tool/` |

## Running

```sh
flutter pub get
flutter run --dart-define=FINLEDIQ_API_BASE_URL=https://<api-host>/api/v1
```

- `FINLEDIQ_API_BASE_URL` must include `/api/v1`. It must be `https://`, except for a local backend, where plain `http://` is accepted for `localhost`, `127.0.0.1` and `10.0.2.2`. Any other value stops the app at start-up.
- Without the define, the app uses `http://10.0.2.2:8000/api/v1`, which is the host machine as seen from the Android emulator. Release builds must pass an https address.
- **Android:** cleartext http is allowed only in the **debug** build and only for these three hosts (`android/app/src/debug/res/xml/network_security_config.xml`). Release builds allow https only.
- **iOS:** App Transport Security is left at its secure default, so the iOS app talks to `https://` backends only. To use a local http backend on a Mac simulator during development, add a local, uncommitted ATS exception (`NSAllowsLocalNetworking`) to `ios/Runner/Info.plist`. It was deliberately not committed.

## Quality checks

```sh
dart format lib test tool      # page width 120 (analysis_options.yaml)
flutter analyze
flutter test
```

The tests run without a backend:

- `test/core`: the API client, token refresh, error mapping and config, ported from the Web `client.test.ts` and `errors.test.ts`. Also themes, language parity and the cyrb53 hash.
- `test/domain`: money, validation, payloads, start path, return path and dates.
- `test/widget/app_flow_test.dart`: boots the whole app (router, session, theme, language) against a fake backend (`test/support/`).

## Generated sources

Texts and reference lists come from the Web app and must not be edited by hand:

```sh
# 1. Web message catalogs -> lib/l10n/app_{en,ru,tg}.arb
node tool/import_web_messages.mjs <web-frontend>/src/lib/i18n/messages
# 2. ARB -> lib/core/localization/messages.g.dart
dart run tool/generate_messages.dart
# 3. Countries / currencies / time zones -> lib/core/reference/reference_data.g.dart
node tool/generate_reference_data.mjs
```

Text that exists only on mobile lives in `lib/core/localization/mobile_messages.dart`.

## Security notes

- The refresh token is kept only in platform secure storage (`flutter_secure_storage`; on iOS the Keychain with `first_unlock_this_device`). The access token is kept in memory only. Neither is written to SharedPreferences or logged, and the token object's `toString()` is redacted.
- Signing out, or a rejected refresh, clears the stored session and drops all cached business data.
- Android `allowBackup` is disabled.
- These measures reduce risk; they do not make the app "absolutely secure". A security review is still recommended before release.

## Unresolved translations

The following mobile-only keys have Russian and Tajik values that were written for this app and **have not been reviewed** by a native speaker or the product owner. They must be confirmed before release. They are listed in `kUnreviewedMobileKeys`, and a test checks that the list matches the code.

| Key | en | ru | tg |
| --- | --- | --- | --- |
| `mobile.nav.more` | More | Ещё | Боз |
| `mobile.more.business` | Business | Бизнес | Тиҷорат |
| `mobile.more.personal` | You | Вы | Шумо |

## Known limitations and open decisions

- **Staff / sellers: not implemented.** This waits for the Team Lead's decision on PR-01 (ONE SHOP = ONE SHOP ACCOUNT). The app has no Staff screen, no staff statistics, no "Add seller" button and no seller sign-in hint. The seller *role* is still respected when a membership has it: read-only screens, no purchase price.
- **No camera barcode scanning.** Barcodes are typed in, or entered by a USB/Bluetooth (HID) scanner that sends Enter.
- **No offline mode.** Every screen needs the backend.
- **No Module 01.1 features:** no session management, no `X-Client-Type`, no password recovery.
- **No marketing landing page.** The app starts at sign-in or at the user's business.
- Business website links are shown as selectable text. They are not opened in a browser, because no url_launcher is used.
- Filters and pagination are kept per screen. They are not in the URL as they are on the Web.
- Countries are sorted by lowercase code points, not a locale collator. This can differ from the Web order for some Tajik letters.
- Category names are folded the same way as on the Web (JS) for the duplicate check. One edge case, `ẞ`, differs from the Python backend; the backend's answer wins.
- **Not verified against a live backend.** All flows are tested only against the fake backend in `test/support/`.
- **Android/iOS builds not verified** on the development machine (no Android SDK/JDK; iOS needs a Mac).
