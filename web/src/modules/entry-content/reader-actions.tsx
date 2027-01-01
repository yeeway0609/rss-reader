import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { EntryFull } from '@/api'
import { useSettings } from '@/atoms/settings'
import { DocumentFillIcon, DocumentIcon, StarIcon } from '@/components/icons'
import { cn } from '@/lib/cn'
import { useEntryActions } from '@/modules/command/entry-actions'
import { FontZoomIcon } from '@/modules/customize-toolbar/font-zoom-icon'

export interface ReaderControls {
  entry: EntryFull | undefined
  onClose: () => void
  readabilityOn: boolean
  toggleReadability: () => void
  translateOn: boolean
  translating: boolean
  toggleTranslate: () => void
  hasTranslation: boolean
  translationOnly: boolean
  toggleTranslationOnly: () => void
}

export interface ReaderAction {
  id: string
  tooltip: string
  label: string
  icon: ReactNode | string
  shortcut?: string
  danger?: boolean
  run: () => void
}

export function useReaderActions(ctl: ReaderControls) {
  const { t } = useTranslation()
  const { settings, set } = useSettings()
  const { getAction } = useEntryActions()
  const { entry } = ctl

  return (id: string): ReaderAction | null => {
    if (!entry) return null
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
        const label = t('entry_content.readability')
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
