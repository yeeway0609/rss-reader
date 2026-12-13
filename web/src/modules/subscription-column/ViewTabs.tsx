import type { Dispatch, SetStateAction } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import type { Selection } from '@/api'
import { views, type ViewName } from '@/constants/views'
import { useSettings } from '@/atoms/settings'

/* TabsRow：視圖切換器（也是拖放目標：把 feed 拖到 tab 上＝改視圖） */
export function ViewTabs({ activeView, unreadByView, onSelect, dropTarget, setDropTarget, isDraggingFeeds, dropToView }: {
  activeView: ViewName
  unreadByView: Map<ViewName, number>
  onSelect: (sel: Selection) => void
  dropTarget: string | null
  setDropTarget: Dispatch<SetStateAction<string | null>>
  isDraggingFeeds: () => boolean
  dropToView: (view: ViewName) => void
}) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  return (
    <div className="relative mb-2 mt-3">
      <div className="flex h-11 items-center px-1 text-xl text-text-secondary">
        {views.map((v) => {
          const isActive = activeView === v.view
          const unread = unreadByView.get(v.view) ?? 0
          const isDropOver = dropTarget === `tab-${v.view}`
          const label = t(v.i18nKey, { ns: 'common', defaultValue: v.label })
          return (
            <button
              key={v.view}
              type="button"
              aria-pressed={isActive}
              // 按鈕內的文字只有未讀數，不掛 aria-label 報讀器會把它唸成「3」
              aria-label={label}
              title={label}
              onClick={() => onSelect({ view: v.view })}
              onDragOver={(e) => {
                if (!isDraggingFeeds()) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (dropTarget !== `tab-${v.view}`) setDropTarget(`tab-${v.view}`)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDropTarget((prev) => (prev === `tab-${v.view}` ? null : prev))
                }
              }}
              onDrop={(e) => {
                e.preventDefault()
                dropToView(v.view)
              }}
              className={clsx(
                'flex h-11 w-8 shrink-0 grow flex-col items-center justify-center gap-1 rounded-md text-[1.375rem]',
                'hover:bg-item-hover',
                isActive && v.className,
                isDropOver && 'bg-accent/10 text-accent ring-1 ring-inset ring-accent',
              )}
            >
              {v.icon}
              {settings.sidebarShowUnreadCount ? (
                <span className="h-2.5 text-[0.625rem] font-medium leading-none">{unread}</span>
              ) : (
                <span
                  className={clsx(
                    'size-1 rounded-full bg-current',
                    unread ? (isActive ? 'opacity-100' : 'opacity-60') : 'opacity-0',
                  )}
                />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
