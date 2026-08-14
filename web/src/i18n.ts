// i18n：直接使用 Folo 的 locale 檔（locales/{app,common,settings,shortcuts,errors}）
// 套件同款：i18next + react-i18next。預設正體中文，缺字回退英文。
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

import appEn from './locales/app/en.json'
import appZh from './locales/app/zh-TW.json'
import commonEn from './locales/common/en.json'
import commonZh from './locales/common/zh-TW.json'
import settingsEn from './locales/settings/en.json'
import settingsZh from './locales/settings/zh-TW.json'
import shortcutsEn from './locales/shortcuts/en.json'
import shortcutsZh from './locales/shortcuts/zh-TW.json'
import errorsEn from './locales/errors/en.json'
import errorsZh from './locales/errors/zh-TW.json'

i18next.use(initReactI18next).init({
  lng: 'zh-TW',
  fallbackLng: 'en',
  defaultNS: 'app',
  ns: ['app', 'common', 'settings', 'shortcuts', 'errors'],
  resources: {
    'zh-TW': { app: appZh, common: commonZh, settings: settingsZh, shortcuts: shortcutsZh, errors: errorsZh },
    en: { app: appEn, common: commonEn, settings: settingsEn, shortcuts: shortcutsEn, errors: errorsEn },
  },
  interpolation: { escapeValue: false },
})

export default i18next
