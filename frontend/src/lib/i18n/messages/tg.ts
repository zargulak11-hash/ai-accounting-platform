import type { PartialMessages } from "./en";

/**
 * Tajik (тоҷикӣ) — default language of FINLEDIQ Mini.
 * Translations are provided and reviewed by the FINLEDIQ team. Until a key is added here,
 * the English text is shown. Run `npm run i18n:check` to list missing keys.
 *
 * Terminology: business → корхона, owner → соҳиб, seller → фурӯшанда, staff → кормандон,
 * password → парол, sign in / sign out → ворид шудан / баромадан,
 * deactivate / restore → ғайрифаъол / барқарор кардан.
 * "nav.overview", "nav.settings", "common.viewAll" and "greeting.evening" appear in the approved
 * design reference (2026-11-28).
 */
export const tg: PartialMessages = {
  // ------------------------------------------------------------------ app
  "app.name": "FINLEDIQ",
  "app.product": "FINLEDIQ Mini",
  "app.tagline": "Баҳисобгирии тиҷоратӣ барои мағозаҳо ва корхонаҳои хурд",
  "app.skipToContent": "Гузариш ба мундариҷа",

  // ------------------------------------------------------------------ common
  "common.loading": "Боргирӣ…",
  "common.retry": "Аз нав кӯшиш кунед",
  "common.cancel": "Бекор кардан",
  "common.close": "Пӯшидан",
  "common.confirm": "Тасдиқ",
  "common.save": "Нигоҳ доштани тағйирот",
  "common.back": "Бозгашт",
  "common.optional": "Ихтиёрӣ",
  "common.requestId": "ID-и дархост: {id}",
  "common.showPassword": "Нишон додани парол",
  "common.hidePassword": "Пинҳон кардани парол",
  "common.dismiss": "Пӯшидани огоҳинома",
  "common.notifications": "Огоҳиномаҳо",

  // ------------------------------------------------------------------ language
  "language.label": "Забон",

  // ------------------------------------------------------------------ navigation
  "nav.main": "Менюи асосӣ",
  "nav.overview": "Асосӣ",
  "nav.profile": "Профили корхона",
  "nav.settings": "Танзимот",
  "nav.staff": "Кормандон",
  "nav.businesses": "Корхонаҳои ман",
  "nav.account": "Ҳисоби ман",
  "nav.signOut": "Баромадан",
  "nav.openMenu": "Кушодани меню",
  "nav.closeMenu": "Пӯшидани меню",

  // ------------------------------------------------------------------ pages (titles)
  "page.login.title": "Ворид шудан",
  "page.register.title": "Сохтани ҳисоб",
  "page.setPassword.title": "Гузоштани пароли нав",
  "page.businesses.title": "Корхонаҳои ман",
  "page.createBusiness.title": "Сохтани корхона",
  "page.overview.title": "Асосӣ",
  "page.profile.title": "Профили корхона",
  "page.settings.title": "Танзимоти корхона",
  "page.staff.title": "Кормандон",
  "page.account.title": "Ҳисоби ман",
  "page.placeholder.description": "Ин саҳифа дар {phase} сохта мешавад.",

  // ------------------------------------------------------------------ header
  "greeting.morning": "Субҳ ба хайр, {name}",
  "greeting.afternoon": "Рӯз ба хайр, {name}",
  "greeting.evening": "Шоми хуш, {name}",
  "common.viewAll": "Ҳама",

  // ------------------------------------------------------------------ business overview
  "overview.hero.label": "Корхонаи шумо",
  "overview.hero.noDetails": "Суроға ва маълумоти тамосро дар профили корхона илова кунед.",
  "overview.hero.openProfile": "Кушодани профили корхона",
  "overview.hero.deactivated": "Ин корхона ғайрифаъол аст ва танҳо барои хондан дастрас аст.",
  "overview.document.heading": "Бақайдгирӣ",
  "overview.document.legalName": "Номи ҳуқуқӣ",
  "overview.document.taxId": "РМА",
  "overview.document.registrationNumber": "Рақами бақайдгирӣ",
  "overview.document.country": "Кишвар",
  "overview.document.edit": "Таҳрир",
  "overview.document.view": "Дидан",
  "overview.stat.staff": "Кормандон",
  "overview.stat.staffNote": "{count} фаъол",
  "overview.stat.sellers": "Фурӯшандагони фаъол",
  "overview.stat.sellersDeactivated": "{count} ғайрифаъол",
  "overview.stat.sellersAllActive": "Фурӯшандаи ғайрифаъол нест",
  "overview.stat.role": "Нақши шумо",
  "overview.stat.roleNote": "Дидани маълумоти корхона",
  "overview.stat.status": "Ҳолати корхона",
  "overview.stat.statusNote": "Аз {date}",
  "overview.stat.currency": "Асъори асосӣ",
  "overview.stat.currencyNote": "Аз танзимоти корхона",
  "overview.stat.timezone": "Минтақаи вақт",
  "overview.stat.timezoneNote": "Формати сана {format}",
  "overview.contacts.title": "Тамос",
  "overview.contacts.city": "Шаҳр",
  "overview.contacts.address": "Суроға",
  "overview.contacts.phone": "Телефон",
  "overview.contacts.email": "Почтаи электронӣ",
  "overview.contacts.website": "Сомона",
  "overview.contacts.notSet": "Муқаррар нашудааст",
  "overview.staff.title": "Кормандон",
  "overview.staff.empty": "Ҳоло фурӯшанда нест. Фурӯшандагонро дар саҳифаи «Кормандон» илова кунед.",
  "overview.settings.title": "Танзимот",
  "overview.settings.language": "Забон",
  "overview.settings.dateFormat": "Формати сана",
  "overview.addSeller": "Илова кардани фурӯшанда",

  // ------------------------------------------------------------------ form fields
  "field.fullName": "Ному насаб",
  "field.phone": "Рақами телефон",
  "field.password": "Парол",
  "field.passwordRepeat": "Паролро такрор кунед",
  "field.currentPassword": "Пароли ҷорӣ",
  "field.temporaryPassword": "Пароли муваққатӣ",
  "field.newPassword": "Пароли нав",
  "field.newPasswordRepeat": "Пароли навро такрор кунед",
  "field.email": "Почтаи электронӣ",
  "field.language": "Забон",
  "field.phoneReadOnly": "Рақами телефон барои воридшавии шумост ва тағйир дода намешавад.",

  // ------------------------------------------------------------------ sign in / sign up / set password
  "auth.login.description": "Бо рақами телефон ва пароли худ ворид шавед.",
  "auth.login.submit": "Ворид шудан",
  "auth.login.noAccount": "Дар FINLEDIQ нав ҳастед?",
  "auth.login.createAccount": "Сохтани ҳисоб",
  "auth.login.sellerHint": "Фурӯшандагон: барои аз нав гузоштани парол ба соҳиби корхона муроҷиат кунед.",
  "auth.register.description":
    "Бо рақами телефони худ ҳисоб созед. Пас аз он корхонаи худро илова мекунед.",
  "auth.register.submit": "Сохтани ҳисоб",
  "auth.register.haveAccount": "Аллакай ҳисоб доред?",
  "auth.register.signIn": "Ворид шудан",
  "auth.setPassword.description":
    "Ҳисоби шумо пароли муваққатӣ дорад. Барои идома додан пароли худро интихоб кунед.",
  "auth.setPassword.submit": "Нигоҳ доштани пароли нав",
  "auth.setPassword.saved": "Пароли нави шумо нигоҳ дошта шуд.",

  // ------------------------------------------------------------------ my account
  "account.profile.title": "Профил",
  "account.profile.description": "Ном, почтаи электронӣ ва забони интерфейси шумо.",
  "account.profile.saved": "Профил нигоҳ дошта шуд.",
  "account.password.title": "Иваз кардани парол",
  "account.password.description": "Дар дигар дастгоҳҳое, ки ба ҳисоби шумо ворид шудаанд, сеанс анҷом меёбад.",
  "account.password.submit": "Иваз кардани парол",
  "account.password.saved": "Парол иваз карда шуд. Сеанс дар дигар дастгоҳҳо анҷом ёфт.",

  // ------------------------------------------------------------------ business fields
  "business.field.name": "Номи корхона",
  "business.field.legalName": "Номи ҳуқуқӣ",
  "business.field.registrationNumber": "Рақами бақайдгирӣ",
  "business.field.taxId": "Рақами мушаххаси андозсупоранда (РМА)",
  "business.field.country": "Кишвар",
  "business.field.city": "Шаҳр",
  "business.field.address": "Суроға",
  "business.field.phone": "Телефони корхона",
  "business.field.email": "Почтаи электронии корхона",
  "business.field.website": "Сомона",
  "business.field.logoUrl": "URL-и логотип",
  "business.field.logoUrlHint": "Пайванд ба тасвир (https://…). Боргузории файл дастрас нест.",
  "business.field.currency": "Асъори асосӣ",
  "business.field.timezone": "Минтақаи вақт",
  "business.field.language": "Забони корхона",
  "business.field.dateFormat": "Формати сана",

  // ------------------------------------------------------------------ business list / picker
  "businesses.description": "Корхонаҳое, ки шумо ба онҳо дастрасӣ доред.",
  "businesses.create": "Сохтани корхона",
  "businesses.search": "Ҷустуҷӯ аз рӯи ном",
  "businesses.filter.label": "Ҳолат",
  "businesses.filter.active": "Фаъол",
  "businesses.filter.deactivated": "Ғайрифаъол",
  "businesses.filter.all": "Ҳама",
  "businesses.sort.label": "Тартиб",
  "businesses.sort.newest": "Аввал навтаринҳо",
  "businesses.sort.oldest": "Аввал кӯҳнатаринҳо",
  "businesses.sort.nameAsc": "Ном А–Я",
  "businesses.sort.nameDesc": "Ном Я–А",
  "businesses.sort.updated": "Охирин тағйирёфтаҳо",
  "businesses.sort.updatedOldest": "Кайҳо тағйирнаёфтаҳо",
  "businesses.empty.title": "Ҳоло корхона нест",
  "businesses.empty.description": "Барои оғози кор дар FINLEDIQ корхонаи худро созед.",
  "businesses.noResults.title": "Корхона ёфт нашуд",
  "businesses.noResults.description": "Ҷустуҷӯ ё филтри ҳолатро тағйир диҳед.",
  "businesses.revoked": "Дастрасии шумо ба {names} аз ҷониби соҳиби корхона қатъ карда шуд.",
  "businesses.pagination": "Саҳифаи {page} аз {pages}",
  "businesses.total": "Ҳамагӣ {count}",
  "common.previous": "Қаблӣ",
  "common.next": "Навбатӣ",
  "common.reload": "Навсозӣ",
  "common.edit": "Таҳрир",

  // ------------------------------------------------------------------ create business
  "createBusiness.description": "Танҳо ном ҳатмист. Маълумоти дигарро баъдтар пур карда метавонед.",
  "createBusiness.moreDetails": "Маълумоти иловагӣ",
  "createBusiness.settings": "Танзимоти минтақавӣ",
  "createBusiness.settingsHint": "Инҳоро баъдтар дар танзимоти корхона тағйир дода метавонед.",
  "createBusiness.submit": "Сохтани корхона",
  "createBusiness.done": "Корхона сохта шуд.",

  // ------------------------------------------------------------------ business profile
  "profile.edit": "Таҳрири профил",
  "profile.identity": "Маълумоти асосӣ",
  "profile.contacts": "Тамос",
  "profile.saved": "Профили корхона нигоҳ дошта шуд.",
  "profile.noChanges": "Тағйироте барои нигоҳ доштан нест.",
  "profile.ownerOnly": "Профилро танҳо соҳиби корхона тағйир дода метавонад.",

  // ------------------------------------------------------------------ business settings
  "settings.regional.title": "Танзимоти минтақавӣ",
  "settings.regional.description": "Асъор, минтақаи вақт, забон ва формати санаи ин корхона.",
  "settings.example": "Санаи имрӯза дар ин формат: {date}",
  "settings.saved": "Танзимот нигоҳ дошта шуд.",
  "settings.ownerOnly": "Танзимотро танҳо соҳиби корхона тағйир дода метавонад.",

  // ------------------------------------------------------------------ deactivate / restore
  "business.deactivate.title": "Ғайрифаъол кардани корхона",
  "business.deactivate.description":
    "Корхона танҳо барои хондан дастрас мешавад ва аз рӯйхати фаъоли шумо хориҷ мегардад. Ҳеҷ чиз нест карда намешавад ва шумо онро ҳар вақт барқарор карда метавонед.",
  "business.deactivate.action": "Ғайрифаъол кардани корхона",
  "business.deactivate.confirmTitle": "«{name}»-ро ғайрифаъол кунем?",
  "business.deactivate.confirmLabel": "Барои тасдиқ номи корхонаро ворид кунед",
  "business.deactivate.confirmHint": "Номи корхона: {name}",
  "business.deactivate.done": "Корхона ғайрифаъол карда шуд.",
  "business.restore.title": "Барқарор кардани корхона",
  "business.restore.description": "Корхонаро дубора фаъол кунед, то ки онро тағйир додан мумкин бошад.",
  "business.restore.action": "Барқарор кардан",
  "business.restore.done": "Корхона барқарор карда шуд.",
  "business.deactivated.title": "Ин корхона ғайрифаъол аст",
  "business.deactivated.description":
    "Он танҳо барои хондан дастрас аст. Маълумот нигоҳ дошта мешавад ва соҳиб метавонад онро барқарор кунад.",
  "business.deactivated.since":
    "{date} ғайрифаъол карда шуд. Танҳо барои хондан дастрас аст; соҳиб метавонад онро барқарор кунад.",

  // ------------------------------------------------------------------ staff (owner only)
  "staff.summary": "{total} нафар · {active} фаъол",
  "staff.add": "Илова кардани фурӯшанда",
  "staff.you": "Шумо",
  "staff.col.name": "Ном",
  "staff.col.phone": "Телефон",
  "staff.col.role": "Нақш",
  "staff.col.status": "Ҳолат",
  "staff.col.password": "Парол",
  "staff.col.actions": "Амалҳо",
  "staff.mustChange": "Бояд пароли нав гузорад",
  "staff.passwordSet": "Пароли шахсӣ",
  "staff.action.reset": "Аз нав гузоштани парол",
  "staff.action.resetFor": "Аз нав гузоштани парол барои {name}",
  "staff.action.deactivate": "Ғайрифаъол кардан",
  "staff.action.deactivateFor": "Ғайрифаъол кардани {name}",
  "staff.action.activate": "Фаъол кардан",
  "staff.action.activateFor": "Фаъол кардани {name}",
  "staff.empty.title": "Ҳоло фурӯшанда нест",
  "staff.empty.description":
    "Фурӯшанда илова кунед, то ӯ барои ворид шудан ба ин корхона ҳисоби худро дошта бошад.",
  "staff.generate": "Тавлид кардан",
  "staff.field.language": "Забони фурӯшанда",
  "staff.field.temporaryPassword": "Пароли муваққатӣ",
  "staff.field.temporaryPasswordHint":
    "Паролро ворид кунед ё «Тавлид кардан»-ро пахш кунед. Фурӯшанда ҳангоми воридшавии аввал бояд онро бо пароли худ иваз кунад.",
  "staff.add.title": "Илова кардани фурӯшанда",
  "staff.add.description":
    "Фурӯшанда бо ин рақами телефон ва пароли муваққатӣ ворид мешавад. Рақами телефоне, ки аллакай ҳисоби FINLEDIQ дорад, илова карда намешавад.",
  "staff.add.submit": "Илова кардани фурӯшанда",
  "staff.added": "{name} илова карда шуд.",
  "staff.reveal.title": "Пароли муваққатӣ барои {name}",
  "staff.reveal.onlyNow": "Ин парол танҳо ҳозир нишон дода мешавад",
  "staff.reveal.inPerson":
    "FINLEDIQ нусхаи хондашавандаи паролро нигоҳ намедорад ва онро дубора нишон дода наметавонад. Паролро ба фурӯшанда шахсан супоред.",
  "staff.reveal.copy": "Нусха бардоштан",
  "staff.reveal.copied": "Нусха бардошта шуд",
  "staff.reveal.copyFailed":
    "Нусхабардорӣ дар ин ҷо дастрас нест. Парол интихоб шудааст — онро дастӣ нусха бардоред.",
  "staff.reveal.clipboard": "Агар нусха бардошта бошед, пас аз супоридан буферро тоза кунед.",
  "staff.reveal.done": "Тайёр",
  "staff.reset.title": "Аз нав гузоштани парол барои {name}",
  "staff.reset.description":
    "Сеанси {name} дар ҳамаи дастгоҳҳо анҷом меёбад ва ҳангоми воридшавии навбатӣ бояд пароли нав гузорад.",
  "staff.reset.submit": "Аз нав гузоштани парол",
  "staff.reset.done": "Пароли {name} аз нав гузошта шуд.",
  "staff.reset.otherBusinessesHelp":
    "Ин фурӯшанда дар корхонаи дигар низ кор мекунад. Ӯ метавонад бо пароли ҷории худ ворид шавад ва онро дар «Ҳисоби ман» иваз кунад.",
  "staff.deactivate.title": "{name}-ро ғайрифаъол кунем?",
  "staff.deactivate.description":
    "{name} фавран дастрасиро ба ин корхона аз даст медиҳад ва сеансҳояш дар ҳамаи дастгоҳҳо анҷом меёбанд. Агар {name} дар корхонаи дигар низ кор кунад, сеансҳояш дар он ҷо метавонанд идома ёбанд.",
  "staff.deactivate.confirm": "Ғайрифаъол кардан",
  "staff.deactivate.done": "{name} ғайрифаъол карда шуд.",
  "staff.activate.title": "{name}-ро фаъол кунем?",
  "staff.activate.description": "{name} дубора метавонад ворид шавад ва дар ин корхона кор кунад.",
  "staff.activate.confirm": "Фаъол кардан",
  "staff.activate.done": "{name} дубора метавонад дар ин корхона кор кунад.",

  // ------------------------------------------------------------------ auth layout
  "auth.panel.title": "Ҳисобҳои мағозаи шумо дар як ҷои бехатар",
  "auth.panel.point1": "Бо рақами телефон ва парол ворид шавед",
  "auth.panel.point2": "Корхонаи худро созед ва фурӯшандагонро бо ҳисобҳои шахсиашон илова кунед",
  "auth.panel.point3": "Соҳибон муайян мекунанд, ки кӣ маълумоти корхонаро дида ва тағйир дода метавонад",

  // ------------------------------------------------------------------ roles & statuses
  "role.owner": "Соҳиб",
  "role.seller": "Фурӯшанда",
  "status.active": "Фаъол",
  "status.deactivated": "Ғайрифаъол",

  // ------------------------------------------------------------------ states
  "state.notFound.title": "Саҳифа ёфт нашуд",
  "state.notFound.description": "Ин саҳифа вуҷуд надорад ё шумо ба он дастрасӣ надоред.",
  "state.notFound.action": "Ба саҳифаи аввал",
  "state.businessNotFound.title": "Корхона ёфт нашуд",
  "state.businessNotFound.description": "Он вуҷуд надорад ё шумо дигар ба он дастрасӣ надоред.",
  "state.forbidden.title": "Шумо ба ин саҳифа дастрасӣ надоред",
  "state.forbidden.description": "Агар ба шумо дастрасӣ лозим бошад, ба соҳиби корхона муроҷиат кунед.",
  "state.crash.title": "Хатое рух дод",
  "state.crash.description":
    "Хатои ғайричашмдошт рух дод. Саҳифаро навсозӣ кунед; агар такрор шавад, ба хадамоти дастгирӣ муроҷиат кунед.",
  "state.crash.reload": "Навсозии саҳифа",
  "state.loadFailed.title": "Ин маълумот бор карда нашуд",
  "session.ended": "Сеанси шумо анҷом ёфт. Лутфан, дубора ворид шавед.",

  // ------------------------------------------------------------------ validation
  "validation.required": "Ин майдон ҳатмист.",
  "validation.phone.format": "Рақами телефонро дар формати байналмилалӣ ворид кунед, масалан +992 90 123 45 67.",
  "validation.password.tooShort": "Парол бояд на камтар аз 8 аломат бошад.",
  "validation.password.tooLong": "Парол бояд на зиёда аз 128 аломат бошад.",
  "validation.password.spaces": "Парол набояд бо фосила оғоз ё анҷом ёбад.",
  "validation.password.tooSimple": "Парол хеле содда аст.",
  "validation.password.isPhone": "Парол набояд рақами телефони шумо бошад.",
  "validation.password.sameAsCurrent": "Пароли нав бояд аз пароли ҷорӣ фарқ кунад.",
  "validation.tooLong": "Матн хеле дароз аст.",
  "validation.businessName.length": "Номи корхона бояд аз 2 то 200 аломат бошад.",
  "validation.identifier": "Танҳо ҳарфҳо, рақамҳо, фосила, тире, нуқта ё хатти моил истифода баред.",
  "validation.contactPhone": "Рақами дурусти телефонро ворид кунед, масалан +992 90 123 45 67.",
  "validation.url": "Суроғаи дурусти веб-сайтро ворид кунед, масалан https://example.com.",
  "validation.password.mismatch": "Паролҳо мувофиқат намекунанд.",
  "validation.fullName.length": "Ном бояд аз 2 то 120 аломат бошад.",
  "validation.email.format": "Суроғаи дурусти почтаи электрониро ворид кунед, масалан info@example.com.",
  "validation.email.tooLong": "Суроғаи почтаи электронӣ хеле дароз аст.",
  "validation.password.hint":
    "Аз 8 то 128 аломат истифода баред. Такрори як ё ду аломат, рақами телефон ва фосила дар аввал ё охирро истифода набаред.",

  // ------------------------------------------------------------------ backend error codes
  "errors.VALIDATION_ERROR": "Баъзе маълумот пур нашудааст ё нодуруст аст.",
  "errors.MALFORMED_REQUEST": "Дархостро коркард кардан ғайриимкон аст.",
  "errors.BAD_REQUEST": "Дархостро коркард кардан ғайриимкон аст.",
  "errors.NOT_AUTHENTICATED": "Барои идома додан ворид шавед.",
  "errors.TOKEN_EXPIRED": "Мӯҳлати сеанси шумо гузашт. Лутфан, дубора ворид шавед.",
  "errors.SESSION_ENDED": "Сеанси шумо анҷом ёфт. Лутфан, дубора ворид шавед.",
  "errors.INVALID_REFRESH_TOKEN": "Сеанси шумо анҷом ёфт. Лутфан, дубора ворид шавед.",
  "errors.INVALID_CREDENTIALS": "Рақами телефон ё парол нодуруст аст.",
  "errors.ACCOUNT_TEMPORARILY_LOCKED":
    "Кӯшишҳои ноком барои ворид шудан хеле зиёданд. Пас аз {minutes} дақиқа дубора кӯшиш кунед.",
  "errors.TOO_MANY_REQUESTS": "Кӯшишҳо хеле зиёданд. Лутфан, каме сабр карда, дубора кӯшиш кунед.",
  "errors.PASSWORD_CHANGE_REQUIRED": "Пеш аз идома додан пароли нав гузоред.",
  "errors.PERMISSION_DENIED": "Шумо барои иҷрои ин амал иҷозат надоред.",
  "errors.NOT_FOUND": "Объекти дархостшуда ёфт нашуд.",
  "errors.CONFLICT": "Дархост ба ҳолати ҷории маълумот мувофиқат намекунад.",
  "errors.PHONE_ALREADY_REGISTERED": "Ин рақами телефон аллакай ҳисоби FINLEDIQ дорад.",
  "errors.WEAK_PASSWORD": "Парол ба талабот ҷавобгӯ нест.",
  "errors.INVALID_CURRENT_PASSWORD": "Пароли ҷорӣ нодуруст аст.",
  "errors.DUPLICATE_BUSINESS":
    "Корхона бо ин рақам аллакай дар FINLEDIQ барои ин кишвар ба қайд гирифта шудааст. Агар ин корхонаи шумо бошад, аз соҳиби он дастрасӣ пурсед.",
  "errors.BUSINESS_DEACTIVATED": "Ин корхона ғайрифаъол аст ва тағйир дода намешавад. Аввал онро барқарор кунед.",
  "errors.BUSINESS_ALREADY_DEACTIVATED": "Ин корхона аллакай ғайрифаъол аст.",
  "errors.BUSINESS_NOT_DEACTIVATED": "Ин корхона фаъол аст, бинобар ин чизе барои барқарор кардан нест.",
  "errors.CONFIRMATION_MISMATCH": "Барои ғайрифаъол кардани корхона номи онро айнан ҳамон тавре ки нишон дода шудааст, ворид кунед.",
  "errors.VERSION_CONFLICT": "Ин маълумотро шахси дигар тағйир додааст. Саҳифаро навсозӣ карда, дубора кӯшиш кунед.",
  "errors.OWNER_MEMBER_IMMUTABLE":
    "Дастрасии соҳибро дар ин ҷо тағйир додан мумкин нест. Соҳибон пароли худро дар профили худ иваз мекунанд.",
  "errors.MEMBER_HAS_OTHER_BUSINESSES":
    "Ин шахс дар корхонаи дигар низ кор мекунад, бинобар ин пароли ӯро аз ин ҷо аз нав гузоштан мумкин нест.",
  "errors.INTERNAL_ERROR":
    "Дар тарафи мо хатое рух дод. Лутфан, дубора кӯшиш кунед; агар такрор шавад, бо ID-и дархост ба хадамоти дастгирӣ муроҷиат кунед.",
  "errors.CLIENT_NETWORK_ERROR":
    "Пайвастшавӣ ба сервери FINLEDIQ ғайриимкон аст. Пайвасти интернетро санҷед ва дубора кӯшиш кунед.",
  "errors.CLIENT_TIMEOUT": "Сервер дер ҷавоб дод. Лутфан, дубора кӯшиш кунед.",
  "errors.CLIENT_UNEXPECTED_RESPONSE": "Хатое рух дод. Лутфан, дубора кӯшиш кунед.",
};
