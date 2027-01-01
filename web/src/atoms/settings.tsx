import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/api'
import i18next from '@/i18n'
import type { ViewName } from '@/constants/views'

export interface Settings {
  unreadOnly: boolean
  oldestFirst: Record<ViewName, boolean>
  scrollMarkUnread: Record<ViewName, boolean>
  hoverMarkUnread: Record<ViewName, boolean>
  renderMarkUnread: Record<ViewName, boolean>
  dimRead: boolean
  groupByDate: boolean
  autoExpandLongSocialMedia: boolean
  hideAllReadSubscriptions: boolean
  autoGroup: boolean
  language: 'zh-TW' | 'en'
  accentColor: string
  customAccentColor: string
  sidebarShowUnreadCount: boolean
  sidebarSort: 'alphabet' | 'unread'
  thumbnailRatio: 'square' | 'original'
  pictureViewMasonry: boolean
  pictureViewColumns: 'auto' | `${number}`
  pictureViewColumnsMobile: number
  pictureViewImageOnly: boolean
  uiTextSize: number
  contentFontSize: number
  socialMediaFontSize: number
  contentLineHeight: number
  dateFormat: 'relative' | 'absolute'
  codeHighlightThemeLight: string
  codeHighlightThemeDark: string
  guessCodeLanguage: boolean
  readLaterInTimeline: boolean
  toolbarMain: string[]
  toolbarMore: string[]
  s3: S3Settings
  translation: TranslationSettings
}

export type TranslationDisplayMode = 'bilingual' | 'translation-only'

export interface TranslationSettings {
  baseUrl: string
  apiKey: string | null
  hasApiKey?: boolean
  model: string
  targetLang: string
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
  readLaterInTimeline: true,
  toolbarMain: ['zoomOut', 'zoomIn', 'readability', 'translate', 'translationOnly', 'star', 'markUnread', 'openInNewTab'],
  toolbarMore: ['markAboveAsRead', 'markBelowAsRead', 'imageGallery', 'copyLink'],
  translation: defaultTranslationSettings,
}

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

export type ColorMode = 'light' | 'dark' | 'system'
const THEME_KEY = 'rss-reader:color-mode'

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

const DEVICE_KEYS = [
  'scrollMarkUnread', 'hoverMarkUnread', 'renderMarkUnread',
  'uiTextSize', 'contentFontSize', 'socialMediaFontSize',
] as const
type DeviceKey = (typeof DEVICE_KEYS)[number]
type DeviceSettings = Partial<Pick<Settings, DeviceKey>>
const DEVICE_SETTINGS_KEY = 'rss-reader:device-settings'
const isDeviceKey = (key: string): key is DeviceKey => (DEVICE_KEYS as readonly string[]).includes(key)

function loadDeviceSettings(): DeviceSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function resolveSettings(serverData: Partial<Settings> | undefined, deviceSettings: DeviceSettings): Settings {
  const raw = { ...defaultSettings, ...serverData, ...deviceSettings }
  return {
    ...raw,
    s3: { ...defaultS3Settings, ...raw.s3 },
    translation: { ...defaultTranslationSettings, ...raw.translation },
  }
}

interface SettingsContextValue {
  settings: Settings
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

  const settings = useMemo(() => resolveSettings(query.data, deviceSettings), [query.data, deviceSettings])

  const setMany = useCallback((partial: Partial<Settings>) => {
    const devicePart: DeviceSettings = {}
    const serverPart: Partial<Settings> = {}
    for (const [key, value] of Object.entries(partial)) {
      if (isDeviceKey(key)) Object.assign(devicePart, { [key]: value })
      else Object.assign(serverPart, { [key]: value })
    }
    if (Object.keys(devicePart).length) {
      setDeviceSettings((prev) => {
        const nextDevice = { ...prev, ...devicePart }
        try { localStorage.setItem(DEVICE_SETTINGS_KEY, JSON.stringify(nextDevice)) } catch {}
        return nextDevice
      })
    }
    if (!Object.keys(serverPart).length) return Promise.resolve(true)
    const snapshot = { ...defaultSettings, ...(queryClient.getQueryData(['settings']) as Partial<Settings>), ...serverPart }
    queryClient.setQueryData(['settings'], snapshot)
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

  const accent = resolveAccent(settings)
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
    document.documentElement.style.fontSize = `${settings.uiTextSize}px`
  }, [accent, settings.uiTextSize])

  useEffect(() => {
    if (i18next.language !== settings.language) i18next.changeLanguage(settings.language)
  }, [settings.language])

  const value = useMemo(() => ({ settings, set, setMany }), [settings, set, setMany])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
