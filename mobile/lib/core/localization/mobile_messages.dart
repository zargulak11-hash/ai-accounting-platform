import '../../features/auth/domain/user.dart';

/// Messages that exist only in the mobile app (the Web has no equivalent text). All other text comes unchanged
/// from the Web catalogs (messages.g.dart).
///
/// TRANSLATION STATUS: the Russian and Tajik values below were written for this app and are NOT yet reviewed
/// by a native speaker / the product owner. They are listed in mobile/README.md under "Unresolved translations"
/// and must be confirmed before release.
const Map<AppLanguage, Map<String, String>> kMobileMessages = <AppLanguage, Map<String, String>>{
  AppLanguage.en: <String, String>{
    'mobile.nav.more': 'More',
    'mobile.more.business': 'Business',
    'mobile.more.personal': 'You',
  },
  AppLanguage.ru: <String, String>{
    'mobile.nav.more': 'Ещё',
    'mobile.more.business': 'Бизнес',
    'mobile.more.personal': 'Вы',
  },
  AppLanguage.tg: <String, String>{
    'mobile.nav.more': 'Боз',
    'mobile.more.business': 'Тиҷорат',
    'mobile.more.personal': 'Шумо',
  },
};

/// Keys whose ru/tg values await review (shown in the README and checked by a test).
const Set<String> kUnreviewedMobileKeys = <String>{'mobile.nav.more', 'mobile.more.business', 'mobile.more.personal'};
