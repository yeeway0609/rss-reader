// 設定系統：閱讀行為/外觀存後端 SQLite（跨裝置同一份），主題與欄寬存 localStorage（裝置各自）
import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

export interface Settings {
  // 閱讀行為（對應 Folo general）
  unreadOnly: boolean
  scrollMarkUnread: boolean
  hoverMarkUnread: boolean
  dimRead: boolean
  groupByDate: boolean
  autoExpandLongSocialMedia: boolean
  hideAllReadSubscriptions: boolean
  // 外觀（對應 Folo ui）
  accentColor: string
  customAccentColor: string
  sidebarShowUnreadCount: boolean
  thumbnailRatio: 'square' | 'original'
  pictureViewImageOnly: boolean
  uiTextSize: number
  contentFontSize: number
  contentLineHeight: number
  readerFontFamily: string
  customCSS: string
}

export const defaultSettings: Settings = {
  unreadOnly: false,
  scrollMarkUnread: true,
  hoverMarkUnread: false,
  dimRead: false,
  groupByDate: false,
  autoExpandLongSocialMedia: false,
  hideAllReadSubscriptions: false,
  accentColor: 'orange',
  customAccentColor: '',
  sidebarShowUnreadCount: true,
  thumbnailRatio: 'square',
  pictureViewImageOnly: false,
  uiTextSize: 16,
  contentFontSize: 16,
  contentLineHeight: 1.75,
  readerFontFamily: 'inherit',
  customCSS: '',
}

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

/* ---- Context ---- */
interface SettingsContextValue {
  settings: Settings
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: defaultSettings,
  set: () => {},
})

export const useSettings = () => useContext(SettingsContext)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: () => fetch('/api/settings').then((r) => r.json() as Promise<Partial<Settings>>),
    staleTime: Infinity,
  })

  const settings: Settings = { ...defaultSettings, ...query.data }

  const set = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = { ...defaultSettings, ...(queryClient.getQueryData(['settings']) as Partial<Settings>), [key]: value }
    queryClient.setQueryData(['settings'], next)
    fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    })
  }, [queryClient])

  /* 套用外觀副作用 */
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', resolveAccent(settings))
    document.documentElement.style.fontSize = `${settings.uiTextSize}px`
    let styleEl = document.getElementById('folo-custom-css')
    if (!styleEl) {
      styleEl = document.createElement('style')
      styleEl.id = 'folo-custom-css'
      document.head.append(styleEl)
    }
    styleEl.textContent = settings.customCSS
  }, [settings.accentColor, settings.customAccentColor, settings.uiTextSize, settings.customCSS])

  return <SettingsContext.Provider value={{ settings, set }}>{children}</SettingsContext.Provider>
}
