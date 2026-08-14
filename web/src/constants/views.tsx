// 對應 Folo packages/internal/constants/src/tabs.tsx 的視圖定義（僅保留三種）
import type { ReactNode } from 'react'
import { PaperIcon, PicIcon, ThoughtIcon } from '../components/icons'

export type ViewName = 'Articles' | 'SocialMedia' | 'Pictures'

export interface ViewDef {
  view: ViewName
  label: string
  /** Folo common ns 的 feed_view_type.* key */
  i18nKey: string
  icon: ReactNode
  /** 啟用時的文字顏色（Folo tabs.tsx 的 className） */
  className: string
  activeColor: string
  gridMode?: boolean
  wideMode?: boolean
}

export const views: ViewDef[] = [
  { view: 'Articles', label: '文章', i18nKey: 'feed_view_type.articles', icon: <PaperIcon />, className: 'text-lime-600 dark:text-lime-500', activeColor: '#FF5C00' },
  { view: 'SocialMedia', label: '社群媒體', i18nKey: 'feed_view_type.social_media', icon: <ThoughtIcon />, className: 'text-sky-600 dark:text-sky-500', activeColor: '#0ea5e9', wideMode: true },
  { view: 'Pictures', label: '圖片', i18nKey: 'feed_view_type.pictures', icon: <PicIcon />, className: 'text-green-600 dark:text-green-500', activeColor: '#22c55e', gridMode: true, wideMode: true },
]

export const getView = (view: ViewName): ViewDef => views.find((v) => v.view === view) ?? views[0]

/* Folo readableContentMaxWidth（constants/ui.ts） */
export const readableContentMaxWidth = 'max-w-[clamp(45ch,60vw,65ch)] mx-auto px-3'
