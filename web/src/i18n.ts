// i18n：locale 檔源自 Folo（locales/{app,common,settings,shortcuts}），只留程式有用到的 key；
// 要找 Folo 原本的其他字串，看 git 歷史裡 2026-12 修剪前的版本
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

i18next.use(initReactI18next).init({
  lng: 'zh-TW',
  fallbackLng: 'en',
  defaultNS: 'app',
  ns: ['app', 'common', 'settings', 'shortcuts'],
  resources: {
    'zh-TW': { app: appZh, common: commonZh, settings: settingsZh, shortcuts: shortcutsZh },
    en: { app: appEn, common: commonEn, settings: settingsEn, shortcuts: shortcutsEn },
  },
  interpolation: { escapeValue: false },
})

export default i18next
