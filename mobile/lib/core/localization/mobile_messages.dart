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
    // Module 01.1: 404 FEATURE_NOT_AVAILABLE on sign-in / refresh (backend does not accept mobile clients yet).
    'mobile.errors.signInUnavailable': 'Access from the mobile app is not enabled on the FINLEDIQ server yet. Please try again later or contact FINLEDIQ support.',
    // Module 01.1: 429 RATE_LIMITED, with or without a readable Retry-After.
    'mobile.errors.rateLimited': 'Too many requests. Please wait a moment and try again.',
    'mobile.errors.rateLimited.seconds': 'Too many requests. Try again in {seconds} second(s).',
    'mobile.errors.rateLimited.minutes': 'Too many requests. Try again in {minutes} minute(s).',
    // ONE ACCOUNT = ONE SHOP: blocking pages (more than one membership / the one membership was deactivated).
    'mobile.shopAccess.multiple.title': 'This account is linked to more than one business',
    'mobile.shopAccess.multiple.description': 'In FINLEDIQ, each business uses its own separate account, so this account cannot be used in the mobile app. Please contact FINLEDIQ support.',
    'mobile.shopAccess.ended.title': 'Your access has ended',
    'mobile.shopAccess.ended.description':
        'Your access to {name} has been deactivated. Please contact the business owner or FINLEDIQ support.',
  },
  AppLanguage.ru: <String, String>{
    'mobile.nav.more': 'Ещё',
    'mobile.more.business': 'Бизнес',
    'mobile.more.personal': 'Вы',
    'mobile.errors.signInUnavailable': 'Доступ из мобильного приложения на сервере FINLEDIQ пока не включён. Повторите попытку позже или обратитесь в поддержку FINLEDIQ.',
    'mobile.errors.rateLimited': 'Слишком много запросов. Подождите немного и повторите попытку.',
    'mobile.errors.rateLimited.seconds': 'Слишком много запросов. Повторите через {seconds} сек.',
    'mobile.errors.rateLimited.minutes': 'Слишком много запросов. Повторите через {minutes} мин.',
    'mobile.shopAccess.multiple.title': 'Этот аккаунт связан с несколькими бизнесами',
    'mobile.shopAccess.multiple.description': 'В FINLEDIQ у каждого бизнеса свой отдельный аккаунт, поэтому этот аккаунт нельзя использовать в мобильном приложении. Обратитесь в поддержку FINLEDIQ.',
    'mobile.shopAccess.ended.title': 'Ваш доступ закрыт',
    'mobile.shopAccess.ended.description':
        'Ваш доступ к {name} отключён. Обратитесь к владельцу бизнеса или в поддержку FINLEDIQ.',
  },
  AppLanguage.tg: <String, String>{
    'mobile.nav.more': 'Боз',
    'mobile.more.business': 'Тиҷорат',
    'mobile.more.personal': 'Шумо',
    'mobile.errors.signInUnavailable': 'Дастрасӣ тавассути барномаи мобилӣ дар сервери FINLEDIQ ҳанӯз фаъол нашудааст. Лутфан, баъдтар дубора кӯшиш кунед ё ба хадамоти дастгирии FINLEDIQ муроҷиат кунед.',
    'mobile.errors.rateLimited': 'Дархостҳо хеле зиёданд. Каме сабр карда, дубора кӯшиш кунед.',
    'mobile.errors.rateLimited.seconds': 'Дархостҳо хеле зиёданд. Пас аз {seconds} сония дубора кӯшиш кунед.',
    'mobile.errors.rateLimited.minutes': 'Дархостҳо хеле зиёданд. Пас аз {minutes} дақиқа дубора кӯшиш кунед.',
    'mobile.shopAccess.multiple.title': 'Ин ҳисоб ба зиёда аз як корхона пайваст аст',
    'mobile.shopAccess.multiple.description': 'Дар FINLEDIQ ҳар корхона ҳисоби алоҳидаи худро дорад, аз ин рӯ ин ҳисобро дар барномаи мобилӣ истифода бурдан мумкин нест. Лутфан, ба хадамоти дастгирии FINLEDIQ муроҷиат кунед.',
    'mobile.shopAccess.ended.title': 'Дастрасии шумо қатъ шуд',
    'mobile.shopAccess.ended.description': 'Дастрасии шумо ба {name} қатъ карда шуд. Лутфан, ба соҳиби корхона ё ба хадамоти дастгирии FINLEDIQ муроҷиат кунед.',
  },
};

/// Keys whose ru/tg values await review (shown in the README and checked by a test).
const Set<String> kUnreviewedMobileKeys = <String>{
  'mobile.nav.more',
  'mobile.more.business',
  'mobile.more.personal',
  'mobile.errors.signInUnavailable',
  'mobile.errors.rateLimited',
  'mobile.errors.rateLimited.seconds',
  'mobile.errors.rateLimited.minutes',
  'mobile.shopAccess.multiple.title',
  'mobile.shopAccess.multiple.description',
  'mobile.shopAccess.ended.title',
  'mobile.shopAccess.ended.description',
};
