// 閱讀頁工具列的動作定義：桌面 header（entry-header.tsx）與手機 header（mobile-reader.tsx）共用，
// 兩邊只差在哪些放成按鈕、哪些收進 ⋯，以及怎麼排版
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { EntryFull } from '@/api'
import { useSettings } from '@/atoms/settings'
import { DocumentFillIcon, DocumentIcon, StarIcon } from '@/components/icons'
import { cn } from '@/lib/cn'
import { useEntryActions } from '@/modules/command/entry-actions'
import { FontZoomIcon } from '@/modules/customize-toolbar/modal'

export interface ReaderControls {
  /** 還在載入時是 undefined：header 只顯示關閉鈕 */
  entry: EntryFull | undefined
  onClose: () => void
  readabilityOn: boolean
  toggleReadability: () => void
  translateOn: boolean
  translating: boolean
  toggleTranslate: () => void
  /** 翻好之後才有東西可以切換「只看譯文」 */
  hasTranslation: boolean
  translationOnly: boolean
  toggleTranslationOnly: () => void
}

export interface ReaderAction {
  id: string
  /** 按鈕的 tooltip */
  tooltip: string
  /** 選單項目的文字（多數跟 tooltip 一樣） */
  label: string
  icon: ReactNode | string
  shortcut?: string
  danger?: boolean
  run: () => void
}

/** 回傳查詢函式：給工具列 id，拿到這篇文章目前可用的動作（不適用就是 null） */
export function useReaderActions(ctl: ReaderControls) {
  const { t } = useTranslation()
  const { settings, set } = useSettings()
  const { getAction } = useEntryActions()
  const { entry } = ctl

  return (id: string): ReaderAction | null => {
    if (!entry) return null
    // readability / translate / translationOnly / zoomIn / zoomOut 是閱讀頁的特殊動作，不在 entry-actions registry
    switch (id) {
      case 'zoomIn':
      case 'zoomOut': {
        const delta = id === 'zoomIn' ? 2 : -2
        return {
          id,
          tooltip: t(id === 'zoomIn' ? 'lite.reader.zoom_in_size' : 'lite.reader.zoom_out_size', { size: settings.contentFontSize }),
          label: id === 'zoomIn' ? t('lite.reader.zoom_in') : t('lite.reader.zoom_out'),
          icon: <FontZoomIcon dir={id === 'zoomIn' ? 'in' : 'out'} />,
          run: () => set('contentFontSize', Math.min(24, Math.max(12, settings.contentFontSize + delta))),
        }
      }
      case 'readability': {
        const label = t('entry_content.readability', { defaultValue: '全文模式' })
        return {
          id,
          tooltip: label,
          label,
          icon: ctl.readabilityOn ? <DocumentFillIcon className="size-4 text-accent" /> : <DocumentIcon className="size-4" />,
          run: ctl.toggleReadability,
        }
      }
      case 'translate': {
        const label = ctl.translateOn ? t('lite.reader.translate_off') : t('lite.reader.translate')
        return {
          id,
          tooltip: label,
          label,
          icon: ctl.translating
            ? <span className="icon-[mingcute--loading-3-line] size-4 animate-spin" />
            : <span className={cn('size-4', ctl.translateOn ? 'icon-[mingcute--translate-2-fill] text-accent' : 'icon-[mingcute--translate-2-line]')} />,
          run: ctl.toggleTranslate,
        }
      }
      case 'translationOnly': {
        if (!ctl.hasTranslation) return null
        const label = ctl.translationOnly ? t('lite.reader.show_bilingual') : t('lite.reader.translation_only')
        return {
          id,
          tooltip: label,
          label,
          icon: <span className={cn('size-4', ctl.translationOnly ? 'icon-[mingcute--eye-2-line] text-accent' : 'icon-[mingcute--eye-close-line]')} />,
          run: ctl.toggleTranslationOnly,
        }
      }
    }
    const action = getAction(id)
    if (!action || (action.available && !action.available(entry))) return null
    return {
      id,
      tooltip: action.label,
      label: action.label,
      icon: id === 'star' && entry.starred
        ? <StarIcon className="size-4 text-orange-500" />
        : (action.getIcon?.(entry) ?? action.icon),
      shortcut: action.shortcut,
      danger: action.danger,
      run: () => {
        action.run(entry)
        if (id === 'markUnread') ctl.onClose()
      },
    }
  }
}
