import { useTranslation } from 'react-i18next'
import { motion } from 'motion/react'
import type { EntrySummary } from '@/api'
import { ExternalLinkIcon, RoundIcon, RoundOutlineIcon, StarIcon, StarOutlineIcon } from '@/components/icons'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { Tooltip } from '@/components/ui/tooltip'
import { IconSwap } from '@/components/ui/icon-swap'
import { cn } from '@/lib/cn'
import { useSettings } from '@/atoms/settings'
import { useEntryActions } from '@/modules/command/entry-actions'
import { toggleEntryTranslation, useEntryTranslationOn } from '@/lib/translation'

export function EntryHoverActions({ entry, toggleState, actionIds, moreItems, isFirstItem, onMenuOpenChange, translatable, className }: {
  entry: EntrySummary
  toggleState: (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) => void
  actionIds?: string[]
  moreItems?: MenuItem[]
  isFirstItem?: boolean
  onMenuOpenChange?: (open: boolean) => void
  translatable?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const translationOn = useEntryTranslationOn(entry.id)
  const { settings } = useSettings()
  const { getAction } = useEntryActions()

  const rendered = new Set<string>()
  const buttons = (actionIds ?? settings.toolbarMain).map((id) => {
    switch (id) {
      case 'star': {
        if (rendered.has('star')) return null
        rendered.add('star')
        return (
          <MiniAction
            key={id}
            title={entry.starred ? t('entry_actions.unstar', { defaultValue: '取消收藏' }) : t('entry_actions.star')}
            onClick={(e) => { e.stopPropagation(); toggleState(entry, { starred: !entry.starred }) }}
          >
            <IconSwap
              swapped={!!entry.starred}
              from={<StarOutlineIcon className="size-3.5" />}
              to={<StarIcon className="size-3.5 text-amber-500" />}
            />
          </MiniAction>
        )
      }
      case 'markRead':
      case 'markUnread': {
        if (rendered.has('read')) return null
        rendered.add('read')
        return (
          <MiniAction
            key={id}
            title={t('entry_actions.mark_as_read')}
            onClick={(e) => { e.stopPropagation(); toggleState(entry, { read: !entry.read }) }}
          >
            <IconSwap
              swapped={!!entry.read}
              from={<RoundIcon className="size-3.5" />}
              to={<RoundOutlineIcon className="size-3.5" />}
            />
          </MiniAction>
        )
      }
      case 'openInNewTab': {
        if (!entry.url || rendered.has('open')) return null
        rendered.add('open')
        return (
          <MiniAction
            key={id}
            title={t('entry_actions.open_in_new_tab')}
            onClick={(e) => { e.stopPropagation(); window.open(entry.url!, '_blank') }}
          >
            <ExternalLinkIcon className="size-3.5" />
          </MiniAction>
        )
      }
      case 'translate': {
        if (!translatable) return null
        return (
          <MiniAction
            key={id}
            title={translationOn ? t('lite.reader.translate_off') : t('lite.reader.translate')}
            onClick={(e) => { e.stopPropagation(); toggleEntryTranslation(entry.id) }}
          >
            <span className={cn('size-3.5', translationOn ? 'icon-[mingcute--translate-2-fill] text-accent' : 'icon-[mingcute--translate-2-line]')} />
          </MiniAction>
        )
      }
      default: {
        const action = getAction(id)
        if (!action || (action.available && !action.available(entry))) return null
        if (rendered.has(action.id)) return null
        rendered.add(action.id)
        return (
          <MiniAction
            key={id}
            title={action.label}
            onClick={(e) => { e.stopPropagation(); action.run(entry) }}
          >
            <span className={cn(action.icon, 'size-3.5')} />
          </MiniAction>
        )
      }
    }
  }).filter(Boolean)

  // 切勿改回常駐＋CSS 隱藏——幾十個隱形 backdrop-blur 層會把 GPU 撐爆（整頁黑屏）
  return (
    <div
      className={cn(
        'absolute right-2 top-0 z-[2] -translate-y-1/2',
        isFirstItem && 'translate-y-0',
        className,
      )}
      onClick={(e) => { e.stopPropagation(); e.preventDefault() }}
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className={cn(
          'rounded-lg border border-gray-200 bg-white/90 p-1 shadow-sm backdrop-blur-sm dark:border-neutral-900 dark:bg-neutral-900',
          'flex items-center gap-0.5',
        )}
      >
        {buttons}
        {moreItems && moreItems.length > 0 && (
          <DropdownMenu items={moreItems} onOpenChange={onMenuOpenChange}>
            <button
              onClick={(e) => e.stopPropagation()}
              title={t('entry_actions.more')}
              className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
            >
              <span className="icon-[mingcute--more-1-fill] size-3.5" />
            </button>
          </DropdownMenu>
        )}
      </motion.div>
    </div>
  )
}

function MiniAction({ title, onClick, children }: {
  title: string
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <Tooltip label={title}>
      <button
        onClick={onClick}
        className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
      >
        {children}
      </button>
    </Tooltip>
  )
}
