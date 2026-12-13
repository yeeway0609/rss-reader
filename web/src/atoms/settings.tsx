// 設定系統：閱讀行為/外觀存後端 SQLite（跨裝置同一份），主題、欄寬、字級與「標為已讀」行為存 localStorage（裝置各自）
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/api'
import i18next from '@/i18n'
import type { ViewName } from '@/constants/views'

export interface Settings {
  // 閱讀行為（對應 Folo general）
  unreadOnly: boolean
  /** 列表從舊文章排到新文章（每視圖獨立，列表 header 的排序鈕切換） */
  oldestFirst: Record<ViewName, boolean>
  /** 標為已讀行為：每視圖獨立設定（Folo 是全域的，這是本專案的強化） */
  scrollMarkUnread: Record<ViewName, boolean>
  hoverMarkUnread: Record<ViewName, boolean>
  renderMarkUnread: Record<ViewName, boolean>
  dimRead: boolean
  groupByDate: boolean
  autoExpandLongSocialMedia: boolean
  hideAllReadSubscriptions: boolean
  autoGroup: boolean
  language: 'zh-TW' | 'en'
  // 外觀（對應 Folo ui）
  accentColor: string
  customAccentColor: string
  sidebarShowUnreadCount: boolean
  sidebarSort: 'alphabet' | 'unread'
  thumbnailRatio: 'square' | 'original'
  pictureViewMasonry: boolean
  /** 桌面版圖片視圖欄數（'2'～'8'）；列表 toolbar 的放大／縮小鈕也會改這個 */
  pictureViewColumns: 'auto' | `${number}`
  /** 手機版圖片視圖欄數（1～3），由列表 toolbar 的放大／縮小鈕調整 */
  pictureViewColumnsMobile: number
  pictureViewImageOnly: boolean
  uiTextSize: number
  contentFontSize: number
  /** 社群媒體卡片貼文字級（列表 toolbar 的縮放鈕調整） */
  socialMediaFontSize: number
  contentLineHeight: number
  dateFormat: 'relative' | 'absolute'
  codeHighlightThemeLight: string
  codeHighlightThemeDark: string
  guessCodeLanguage: boolean
  /** 稍後閱讀的文章不是目標語言時自動翻譯（後端在 GET /api/entries/:id 判斷） */
  readLaterAutoTranslate: boolean
  /** 稍後閱讀的文章混在視圖時間軸裡（後端在 GET /api/entries 判斷；關掉後只在稍後閱讀自己的列表看得到） */
  readLaterInTimeline: boolean
  /** 閱讀面板工具欄順序（A1 自訂工具欄；id 見 entry-actions.tsx） */
  toolbarMain: string[]
  toolbarMore: string[]
  /** 物件儲存備份（S3 / R2）。secretAccessKey 不會隨 GET 回傳，只有 hasSecret 表示設過沒 */
  s3: S3Settings
  /** 條目翻譯（OpenAI 相容 API）。apiKey 不會隨 GET 回傳，只有 hasApiKey 表示設過沒 */
  translation: TranslationSettings
}

export type TranslationDisplayMode = 'bilingual' | 'translation-only'

export interface TranslationSettings {
  /** OpenAI 相容 API 的位址，例如 https://api.openai.com/v1/ */
  baseUrl: string
  /** 空字串＝不變更（沿用後端既有的 key）；null＝明確清除 */
  apiKey: string | null
  hasApiKey?: boolean
  model: string
  targetLang: string
  /** 按下翻譯後預設的顯示方式；閱讀面板的 ⋯ 選單可以臨時切換 */
  displayMode: TranslationDisplayMode
}

export const defaultTranslationSettings: TranslationSettings = {
  baseUrl: '',
  apiKey: '',
  model: '',
  targetLang: 'zh-TW',
  displayMode: 'bilingual',
}

export interface S3Settings {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  /** 空字串＝不變更（沿用後端既有的金鑰）；null＝明確清除 */
  secretAccessKey: string | null
  hasSecret?: boolean
}

export const defaultS3Settings: S3Settings = {
  enabled: false,
  endpoint: '',
  region: 'auto',
  bucket: '',
  accessKeyId: '',
  secretAccessKey: '',
}

export const defaultSettings: Settings = {
  s3: defaultS3Settings,
  unreadOnly: false,
  oldestFirst: { Articles: false, SocialMedia: false, Pictures: false },
  scrollMarkUnread: { Articles: true, SocialMedia: true, Pictures: true },
  hoverMarkUnread: { Articles: false, SocialMedia: false, Pictures: false },
  renderMarkUnread: { Articles: false, SocialMedia: false, Pictures: false },
  dimRead: false,
  groupByDate: false,
  autoExpandLongSocialMedia: false,
  hideAllReadSubscriptions: false,
  autoGroup: true,
  language: 'zh-TW',
  accentColor: 'orange',
  customAccentColor: '',
  sidebarShowUnreadCount: true,
  sidebarSort: 'alphabet',
  thumbnailRatio: 'square',
  pictureViewMasonry: true,
  pictureViewColumns: 'auto',
  pictureViewColumnsMobile: 2,
  pictureViewImageOnly: false,
  uiTextSize: 16,
  contentFontSize: 16,
  socialMediaFontSize: 14,
  contentLineHeight: 1.75,
  dateFormat: 'relative',
  codeHighlightThemeLight: 'github-light',
  codeHighlightThemeDark: 'github-dark',
  guessCodeLanguage: true,
  readLaterAutoTranslate: true,
  readLaterInTimeline: true,
  toolbarMain: ['zoomOut', 'zoomIn', 'readability', 'translate', 'translationOnly', 'star', 'markUnread', 'openInNewTab'],
  toolbarMore: ['markAboveAsRead', 'markBelowAsRead', 'imageGallery', 'copyLink'],
  translation: defaultTranslationSettings,
}

/** 已從文章選單拿掉的動作（feed 操作改只在 sidebar），舊的工具欄設定可能還存著這些 id */
const REMOVED_TOOLBAR_ACTIONS = new Set(['copyTitle', 'copyEntryId', 'editFeed', 'moveToCategory', 'unfollow'])
/** 改名併入其他動作的舊 id：openInBrowser 在 web 上跟 openInNewTab 行為相同 */
const RENAMED_TOOLBAR_ACTIONS: Record<string, string> = { openInBrowser: 'openInNewTab' }

/* Folo constants.ts 的 accent 色票 */
export const accentColors: Record<string, string> = {
  orange: '#FF5C00',
  blue: '#3b82f6',
  green: '#22c55e',
  purple: '#a855f7',
  pink: '#ec4899',
  red: '#ef4444',
  yellow: '#eab308',
  gray: '#71717a',
}

export function resolveAccent(s: Settings): string {
  if (s.accentColor === 'custom' && /^#[0-9a-fA-F]{6}$/.test(s.customAccentColor)) return s.customAccentColor
  return accentColors[s.accentColor] ?? accentColors.orange
}

/* ---- 主題（localStorage，裝置各自） ---- */
export type ColorMode = 'light' | 'dark' | 'system'
const THEME_KEY = 'folo-lite:color-mode'

export const getColorMode = (): ColorMode =>
  (localStorage.getItem(THEME_KEY) as ColorMode) || 'system'

export function applyColorMode(mode: ColorMode) {
  localStorage.setItem(THEME_KEY, mode)
  const dark = mode === 'dark' ||
    (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function initTheme() {
  applyColorMode(getColorMode())
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getColorMode() === 'system') applyColorMode('system')
  })
}

/* ---- 裝置各自的設定（localStorage） ----
 * 「標為已讀」行為與字級手機和電腦的習慣不一樣（例如電腦會滑過即標已讀、手機沒有滑鼠；
 * 螢幕大小與觀看距離不同，適合的字級也不同），所以不跟著後端同步。
 * 這台裝置還沒設定過的 key 沿用後端那份，升級後行為不會突然改變 */
const DEVICE_KEYS = [
  'scrollMarkUnread', 'hoverMarkUnread', 'renderMarkUnread',
  'uiTextSize', 'contentFontSize', 'socialMediaFontSize',
] as const
type DeviceKey = (typeof DEVICE_KEYS)[number]
type DeviceSettings = Partial<Pick<Settings, DeviceKey>>
const DEVICE_SETTINGS_KEY = 'folo-lite:device-settings'
const isDeviceKey = (key: string): key is DeviceKey => (DEVICE_KEYS as readonly string[]).includes(key)

function loadDeviceSettings(): DeviceSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/* ---- Context ---- */
/** 後端設定＋裝置設定 → 完整設定：補預設值、舊格式遷移 */
export function resolveSettings(serverData: Partial<Settings> | undefined, deviceSettings: DeviceSettings): Settings {
  /* 舊版布林值 → per-view 物件的遷移 */
  const normalizePerView = (
    v: boolean | Partial<Record<ViewName, boolean>> | undefined,
    fallback: Record<ViewName, boolean>,
  ): Record<ViewName, boolean> => {
    if (typeof v === 'boolean') return { Articles: v, SocialMedia: v, Pictures: v }
    if (v && typeof v === 'object') return { ...fallback, ...v }
    return fallback
  }
  const raw = { ...defaultSettings, ...serverData, ...deviceSettings }
  // 既有工具欄設定補上新動作（放大/縮小字體）
  // 已移除的動作要從既有工具欄設定濾掉、改名的換成新 id，不然自訂工具欄會留下空格。
  // 兩個舊 id 併成同一個時只留第一次出現的位置（main 優先），免得 sortable 出現重複 id
  const seen = new Set<string>()
  const migrateToolbar = (ids: string[] | undefined) => (ids ?? [])
    .map((id) => RENAMED_TOOLBAR_ACTIONS[id] ?? id)
    .filter((id) => {
      if (REMOVED_TOOLBAR_ACTIONS.has(id) || seen.has(id)) return false
      seen.add(id)
      return true
    })
  const toolbarMain = migrateToolbar(raw.toolbarMain)
  const toolbarMore = migrateToolbar(raw.toolbarMore)
  if (!toolbarMain.includes('zoomIn') && !toolbarMore.includes('zoomIn')) {
    toolbarMain.unshift('zoomOut', 'zoomIn')
  }
  // 翻譯按鈕補在全文模式後面，「只顯示譯文」補在翻譯按鈕右邊（沒翻譯時不會顯示）
  if (!toolbarMain.includes('translate') && !toolbarMore.includes('translate')) {
    const at = toolbarMain.indexOf('readability')
    toolbarMain.splice(at === -1 ? toolbarMain.length : at + 1, 0, 'translate')
  }
  if (!toolbarMain.includes('translationOnly') && !toolbarMore.includes('translationOnly')) {
    const list = toolbarMore.includes('translate') ? toolbarMore : toolbarMain
    list.splice(list.indexOf('translate') + 1, 0, 'translationOnly')
  }
  const settings: Settings = {
    ...raw,
    // 後端回的 s3 缺欄位（舊設定、或 secret 被遮蔽）時補回預設值，避免 undefined 灌進 input
    s3: { ...defaultS3Settings, ...raw.s3 },
    translation: { ...defaultTranslationSettings, ...raw.translation },
    toolbarMain,
    toolbarMore,
    oldestFirst: normalizePerView(raw.oldestFirst, defaultSettings.oldestFirst),
    scrollMarkUnread: normalizePerView(raw.scrollMarkUnread as never, defaultSettings.scrollMarkUnread),
    hoverMarkUnread: normalizePerView(raw.hoverMarkUnread as never, defaultSettings.hoverMarkUnread),
    renderMarkUnread: normalizePerView(raw.renderMarkUnread as never, defaultSettings.renderMarkUnread),
  }
  return settings
}

interface SettingsContextValue {
  settings: Settings
  /** 回傳是否已存到後端（只寫 localStorage 的裝置設定一律 true）。失敗會自己跳提示，不會 reject */
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<boolean>
  setMany: (partial: Partial<Settings>) => Promise<boolean>
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: defaultSettings,
  set: () => Promise.resolve(true),
  setMany: () => Promise.resolve(true),
})

export const useSettings = () => useContext(SettingsContext)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [deviceSettings, setDeviceSettings] = useState(loadDeviceSettings)
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve())
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.settings() as Promise<Partial<Settings>>,
    staleTime: Infinity,
  })

  // 每次 render 都重算會讓 settings 永遠是新物件，所有 useSettings() 的元件跟著重繪
  const settings = useMemo(() => resolveSettings(query.data, deviceSettings), [query.data, deviceSettings])

  /* 一次寫入多個 key（單次 PUT）：需要原子更新兩個欄位時用（如自訂工具欄跨容器拖拉），
   * 避免兩次 set() 產生「項目兩邊都不在」的中間狀態 PUT 亂序覆蓋 */
  const setMany = useCallback((partial: Partial<Settings>) => {
    // 裝置各自的 key 只寫 localStorage，其餘才送後端
    const devicePart: DeviceSettings = {}
    const serverPart: Partial<Settings> = {}
    for (const [key, value] of Object.entries(partial)) {
      if (isDeviceKey(key)) Object.assign(devicePart, { [key]: value })
      else Object.assign(serverPart, { [key]: value })
    }
    if (Object.keys(devicePart).length) {
      setDeviceSettings((prev) => {
        const nextDevice = { ...prev, ...devicePart }
        try { localStorage.setItem(DEVICE_SETTINGS_KEY, JSON.stringify(nextDevice)) } catch { /* 無痕模式等存不了就只留在記憶體 */ }
        return nextDevice
      })
    }
    if (!Object.keys(serverPart).length) return Promise.resolve(true)
    const snapshot = { ...defaultSettings, ...(queryClient.getQueryData(['settings']) as Partial<Settings>), ...serverPart }
    queryClient.setQueryData(['settings'], snapshot)
    // 每次 PUT 都是整份設定：排隊依序送，避免後送的舊快照比先送的新快照晚到、把它蓋掉
    const saved = saveChainRef.current.then(() => api.saveSettings(snapshot)).then(
      () => true,
      (err: Error) => {
        toast.error(i18next.t('lite.settings.save_failed', { message: err.message }))
        return false
      },
    )
    saveChainRef.current = saved
    return saved
  }, [queryClient])

  const set = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    return setMany({ [key]: value })
  }, [setMany])

  /* 套用外觀副作用 */
  const accent = resolveAccent(settings)
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
    document.documentElement.style.fontSize = `${settings.uiTextSize}px`
  }, [accent, settings.uiTextSize])

  /* 介面語言 */
  useEffect(() => {
    if (i18next.language !== settings.language) i18next.changeLanguage(settings.language)
  }, [settings.language])

  const value = useMemo(() => ({ settings, set, setMany }), [settings, set, setMany])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
