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

- `FINLEDIQ_API_BASE_URL` must include `/api/v1`. It must be `https://`, except for a development backend in debug and profile builds, where plain `http://` is accepted for `localhost`, `127.0.0.1`, `10.0.2.2` and private local-network addresses (`10.x.x.x`, `172.16–31.x.x`, `192.168.x.x`, e.g. `http://192.168.100.59:8000/api/v1`). Any other value stops the app at start-up with the screen "FINLEDIQ cannot start: invalid API address".
- Without the define, debug and profile builds use `http://10.0.2.2:8000/api/v1`, which is the host machine as seen from the Android emulator. **Release builds** (`flutter build apk --release`, `flutter build ipa`) accept only an explicitly defined `https://` address: an empty define or any plain `http://` address stops the app at start-up.
- `FINLEDIQ_MOBILE_CLIENT_TYPE` (optional, **off by default in every build**): `--dart-define=FINLEDIQ_MOBILE_CLIENT_TYPE=true` makes every request declare `X-Client-Type: mobile` (backend Module 01.1). Turn it on only for a backend deployed with `FINLEDIQ_MOBILE_CLIENTS_ENABLED=true`. A backend with mobile clients disabled answers this header with `404 FEATURE_NOT_AVAILABLE`. The app then shows "Access from the mobile app is not enabled on the FINLEDIQ server yet." and keeps the stored sign-in. Without the define, the app works with today's backend and with Module 01.1 in its default `body` mode.
- **Android:** cleartext http is allowed only in the **debug** build (`android/app/src/debug/res/xml/network_security_config.xml`); which http addresses the app uses at all is limited by the rule above. Release builds allow https only.
- **Web (Chrome):** `flutter run -d chrome --web-port 5000 --dart-define=FINLEDIQ_API_BASE_URL=http://<backend>/api/v1`. The backend must list the page's exact origin (here `http://localhost:5000`) in `FINLEDIQ_CORS_ORIGINS`; otherwise the browser blocks every API request. A fixed `--web-port` keeps the origin stable. `flutter build web` is a release build, so it needs an `https://` address.
- **iOS:** App Transport Security is left at its secure default, so the iOS app talks to `https://` backends only. To use a local http backend on a Mac simulator during development, add a local, uncommitted ATS exception (`NSAllowsLocalNetworking`) to `ios/Runner/Info.plist`. It was deliberately not committed.

## Quality checks

```sh
dart format lib test tool      # page width 120 (analysis_options.yaml)
flutter analyze
flutter test
```

The tests run without a backend:

- `test/core`: the API client, token refresh, error mapping and config, ported from the Web `client.test.ts` and `errors.test.ts`. Also themes, language parity and the cyrb53 hash.
- `test/core/api_contract_test.dart`: every repository call checked against `docs/api/` (method, path, query, exact body, Authorization header, response parsing), plus a source guard (no staff endpoints, no `X-Client-Type`, no camera scanning).
- `test/domain`: money, validation, payloads, the single-shop start page and guard, return path and dates.
- `test/widget/app_flow_test.dart`: boots the whole app (router, session, theme, language) against a fake backend (`test/support/`).
- `test/widget/single_shop_test.dart`: the single-shop rule end to end. It covers the blocking pages, the deactivated shop, no "My businesses", no second shop and no other shop's pages, and creating the one shop with a single POST.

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

## Single-shop account rule (ONE ACCOUNT = ONE SHOP)

Each shop registers and uses its own separate account, and an account belongs to exactly one shop. The app follows this rule from `GET /me` memberships (`shopAccessFor` in `lib/features/businesses/domain/business_payloads.dart`, guard `singleShopRedirect` in `lib/app/router.dart`):

| Memberships in `GET /me` | What the app opens |
| --- | --- |
| none (new account) | "Create business", the account's one shop. This is the registration flow. Sign out is the only other way out. |
| exactly one, access active | That shop. A deactivated shop still opens, with its restore banner. |
| exactly one, access deactivated | A blocking page ("Your access has ended") with Sign out |
| more than one | A blocking page with a support message and Sign out. The app never picks a shop silently. |

- There is no shop list, no switcher, no "My businesses" entry and no "add another shop" option. `GET /businesses` (the list) is not called, and a source test checks this.
- Creating a shop is allowed only while the account has no membership. One create page never sends a second `POST /businesses`: after a success it waits for `/me` to list the new shop.
- With a shop, links to another shop's pages and to "Create business" lead back to the own shop.
- Each shop's data stays separated: every request names the shop, cached data is keyed by shop id, and signing out clears all of it.

**Frontend rule only, with no server-side enforcement.** The backend currently still allows several memberships per user and more than one `POST /businesses` per account. Someone calling the API directly is not stopped by the app. Real enforcement needs a backend change (a limit of one shop per account, with an error code added to the contract). No error code was invented here.

**Purchase / subscription per shop: not implemented.** The API contract the app uses has no purchase or subscription endpoint.

## Brand and motion

- **Themes:** the four original FINLEDIQ appearances, the same as the website (`frontend/src/styles/index.css` in the website worktree): Emerald Green (the default for every new device and for the sign-in and sign-up screens), Champagne Gold, Emerald + Champagne and Mathematics Notebook. The tokens are in `lib/core/theme/fin_theme_sets.dart`.
- **Logo:** the approved FINLEDIQ artwork, the same in all four themes. `assets/brand/finlediq-symbol.webp` (the symbol) and `assets/brand/finlediq-wordmark-mask.webp` (the artwork's own FINLEDIQ lettering) are byte-identical copies of the website's `src/assets/brand` files. "FINLED" takes the active theme's text colour; "IQ" keeps the artwork's violet to blue (`FinLogo`, `FinLogoMark`). The logo never changes the app theme.
- **Android:** the launcher icon (adaptive, plus legacy PNGs for Android 7) and the launch-screen logo are rendered from the symbol artwork, which is scaled and never redrawn. The icon and the launch screen use the Emerald background `#07160f`, so there is no white flash.
- **Auth screens** follow the website `AuthLayout`: logo, language selector and appearance button on top, and a centred card that rises in (and scrolls when it is taller than the screen). Screens 1024 px and wider also show the brand panel, without its "sellers with their own sign-in" point (one shop = one account).
- **Motion** uses the website tokens (`ease-out-soft`, 150 ms controls, 220 ms rise-in). Desktop hover becomes touch feedback: buttons scale to 97 % while pressed (primary buttons also glow), and tappable cards scale to 98.5 %. Pages fade in while rising; iOS keeps the native swipe-back transition.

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
| `mobile.errors.signInUnavailable` | Access from the mobile app is not enabled on the FINLEDIQ server yet. Please try again later or contact FINLEDIQ support. | Доступ из мобильного приложения на сервере FINLEDIQ пока не включён. Повторите попытку позже или обратитесь в поддержку FINLEDIQ. | Дастрасӣ тавассути барномаи мобилӣ дар сервери FINLEDIQ ҳанӯз фаъол нашудааст. Лутфан, баъдтар дубора кӯшиш кунед ё ба хадамоти дастгирии FINLEDIQ муроҷиат кунед. |
| `mobile.errors.rateLimited` | Too many requests. Please wait a moment and try again. | Слишком много запросов. Подождите немного и повторите попытку. | Дархостҳо хеле зиёданд. Каме сабр карда, дубора кӯшиш кунед. |
| `mobile.errors.rateLimited.seconds` | Too many requests. Try again in {seconds} second(s). | Слишком много запросов. Повторите через {seconds} сек. | Дархостҳо хеле зиёданд. Пас аз {seconds} сония дубора кӯшиш кунед. |
| `mobile.errors.rateLimited.minutes` | Too many requests. Try again in {minutes} minute(s). | Слишком много запросов. Повторите через {minutes} мин. | Дархостҳо хеле зиёданд. Пас аз {minutes} дақиқа дубора кӯшиш кунед. |
| `mobile.shopAccess.multiple.title` | This account is linked to more than one business | Этот аккаунт связан с несколькими бизнесами | Ин ҳисоб ба зиёда аз як корхона пайваст аст |
| `mobile.shopAccess.multiple.description` | In FINLEDIQ, each business uses its own separate account, so this account cannot be used in the mobile app. Please contact FINLEDIQ support. | В FINLEDIQ у каждого бизнеса свой отдельный аккаунт, поэтому этот аккаунт нельзя использовать в мобильном приложении. Обратитесь в поддержку FINLEDIQ. | Дар FINLEDIQ ҳар корхона ҳисоби алоҳидаи худро дорад, аз ин рӯ ин ҳисобро дар барномаи мобилӣ истифода бурдан мумкин нест. Лутфан, ба хадамоти дастгирии FINLEDIQ муроҷиат кунед. |
| `mobile.shopAccess.ended.title` | Your access has ended | Ваш доступ закрыт | Дастрасии шумо қатъ шуд |
| `mobile.shopAccess.ended.description` | Your access to {name} has been deactivated. Please contact the business owner or FINLEDIQ support. | Ваш доступ к {name} отключён. Обратитесь к владельцу бизнеса или в поддержку FINLEDIQ. | Дастрасии шумо ба {name} қатъ карда шуд. Лутфан, ба соҳиби корхона ё ба хадамоти дастгирии FINLEDIQ муроҷиат кунед. |

## Known limitations and open decisions

- **Staff / sellers: not implemented.** This waits for the Team Lead's decision on PR-01 (ONE SHOP = ONE SHOP ACCOUNT). The app has no Staff screen, no staff statistics, no "Add seller" button and no seller sign-in hint. The seller *role* is still respected when a membership has it: read-only screens, no purchase price.
- **Base-currency lock (Module 01 contract §3.8):** the settings screen checks `GET {b}/products?status=all&page_size=1` and disables the currency field once the business has products. If that check fails, the field stays enabled and the backend's `409 BASE_CURRENCY_LOCKED` is shown on it.
- **No camera barcode scanning.** Barcodes are typed in, or entered by a USB/Bluetooth (HID) scanner that sends Enter.
- **No offline mode.** Every screen needs the backend.
- **Module 01.1 (backend review branch): compatibility only.** Already in place:
  - the switchable `X-Client-Type: mobile` header (off by default);
  - handling of `FEATURE_NOT_AVAILABLE` on sign-in and refresh;
  - `RATE_LIMITED` messages that use `Retry-After`;
  - tolerance of the new `csrf_token` and `/me` `features` fields.

  Not built: session management screens, password recovery and the `features` flags.
- **No marketing landing page.** The app starts at sign-in or at the account's one shop.
- **Single-shop rule: frontend only** (see "Single-shop account rule" above). There is no server-side enforcement and no purchase/subscription flow yet. The website still has its multi-business list.
- Business website links are shown as selectable text. They are not opened in a browser, because no url_launcher is used.
- Filters and pagination are kept per screen. They are not in the URL as they are on the Web.
- Countries are sorted by lowercase code points, not a locale collator. This can differ from the Web order for some Tajik letters.
- Category names are folded the same way as on the Web (JS) for the duplicate check. One edge case, `ẞ`, differs from the Python backend; the backend's answer wins.
- **Not verified against a live backend.** All flows are tested only against the fake backend in `test/support/`.
- **Android/iOS builds not verified** on the development machine (no Android SDK/JDK; iOS needs a Mac).
