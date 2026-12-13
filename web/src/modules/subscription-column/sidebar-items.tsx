import type { ReactNode } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { StarIcon } from '@/components/icons'
import { Tooltip } from '@/components/ui/tooltip'
import { useSettings } from '@/atoms/settings'
import { itemStyle } from './styles'

export function HeaderIconButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip label={title}>
      <button
        type="button"
        // 只有圖示，tooltip 的文字報讀器讀不到，名稱得另外掛上
        aria-label={title}
        onClick={onClick}
        className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover"
      >
        {children}
      </button>
    </Tooltip>
  )
}

export function StarredItem({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      data-active={active}
      onClick={onClick}
      className={clsx('mt-1 flex h-8 w-full shrink-0 items-center gap-2 rounded-md px-2.5', itemStyle)}
    >
      <StarIcon className="size-4 -translate-y-px text-amber-500" />
      {t('words.starred', { ns: 'common' })}
    </button>
  )
}

export function ReadLaterItem({ unread, active, onClick, onAdd }: { unread: number; active: boolean; onClick: () => void; onAdd: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      role="button"
      tabIndex={0}
      data-active={active}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter') onClick() }}
      className={clsx('group flex h-8 w-full shrink-0 items-center justify-between gap-2 rounded-md px-2.5', itemStyle)}
    >
      <span className="flex items-center gap-2">
        <span className="icon-[mingcute--bookmark-line] size-4 text-accent" />
        {t('lite.read_later.title')}
      </span>
      <span className="flex items-center">
        <Tooltip label={t('lite.read_later.add')}>
          <button
            type="button"
            aria-label={t('lite.read_later.add')}
            onClick={(e) => { e.stopPropagation(); onAdd() }}
            className="hidden size-5 items-center justify-center rounded text-text-secondary hover:bg-item-hover group-hover:flex"
          >
            <span className="icon-[mingcute--add-line] size-3.5" />
          </button>
        </Tooltip>
        <UnreadNumber unread={unread} className="ml-2 group-hover:hidden" />
      </span>
    </div>
  )
}

/* 對應 UnreadNumber.tsx：設定關閉數字時顯示小圓點 */
export function UnreadNumber({ unread, className }: { unread?: number; className?: string }) {
  const { settings } = useSettings()
  if (!unread) return null
  return (
    <div className={clsx('flex items-center justify-center text-[0.65rem] tabular-nums text-text-tertiary', className)}>
      {settings.sidebarShowUnreadCount ? unread : <span className="size-1 rounded-full bg-current" />}
    </div>
  )
}
