import type { ReactNode } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export interface HeaderAction {
  key: string
  title: string
  icon: ReactNode
  onClick: () => void
  onMouseLeave?: () => void
  active?: boolean
}

export function MobileEntryListHeader({ title, actions, onOpenMenu }: {
  title: string | null
  actions: HeaderAction[]
  onOpenMenu?: () => void
}) {
  const { t } = useTranslation()
  const actionsSafeFromMistaps = actions.filter((a) => a.key !== 'markAll')
  return (
    <div className="flex h-[calc(3.25rem+1px)] w-full shrink-0 items-center gap-1 border-b border-border px-1.5">
      {onOpenMenu && (
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t('lite.sidebar.open_menu')}
          className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
        >
          <span className="icon-[mingcute--menu-line] size-6" />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate text-lg font-bold leading-tight">{title}</span>
      <div className="flex shrink-0 items-center text-text-secondary">
        {actionsSafeFromMistaps.map((a) => (
          <button
            key={a.key}
            type="button"
            aria-label={a.title}
            onClick={a.onClick}
            className={clsx(
              'center size-9 rounded-md active:bg-item-hover',
              a.active && 'bg-item-hover text-accent',
            )}
          >
            {a.icon}
          </button>
        ))}
      </div>
    </div>
  )
}
