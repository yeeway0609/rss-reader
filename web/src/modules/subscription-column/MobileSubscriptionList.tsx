import { useMemo } from 'react'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { Feed, Selection } from '@/api'
import { getView, type ViewName } from '@/constants/views'
import { useSettings } from '@/atoms/settings'
import { RightIcon, StarIcon, WarningIcon } from '@/components/icons'
import { LoadingCircle } from '@/components/ui/loading'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { useFolderOpen } from './folder-open'
import { useGroupedFeeds } from './group-feeds'

const rowStyle = 'flex min-h-11 w-full items-center gap-2 px-4 text-left text-[15px] active:bg-item-hover data-[active=true]:bg-item-active'

export function MobileSubscriptionList({ feeds, view, selection, isLoading, onSelect }: {
  feeds: Feed[]
  view: ViewName
  selection: Selection
  isLoading: boolean
  onSelect: (sel: Selection) => void
}) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const viewFeeds = useMemo(() => {
    let list = feeds.filter((f) => f.group === view && f.kind === 'rss')
    if (settings.hideAllReadSubscriptions && settings.unreadOnly) list = list.filter((f) => f.unread > 0)
    return list
  }, [feeds, view, settings.hideAllReadSubscriptions, settings.unreadOnly])
  const { folders, noFolder } = useGroupedFeeds(viewFeeds)
  const readLaterFeed = feeds.find((f) => f.kind === 'read_later' && f.group === view)
  const viewDef = getView(view)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1.5 px-4 text-[13px] font-bold text-text-secondary">
        <span className={clsx('flex text-base', viewDef.className)}>{viewDef.icon}</span>
        {t(viewDef.i18nKey, { ns: 'common', defaultValue: viewDef.label })}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
        <button
          type="button"
          data-active={!!selection.starred && selection.view === view}
          onClick={() => onSelect({ view, starred: true })}
          className={rowStyle}
        >
          <StarIcon className="size-4 shrink-0 text-amber-500" />
          <span className="font-medium">{t('words.starred', { ns: 'common' })}</span>
        </button>
        {readLaterFeed && (
          <button
            type="button"
            data-active={selection.feedId === readLaterFeed.id}
            onClick={() => onSelect({ view, feedId: readLaterFeed.id })}
            className={rowStyle}
          >
            <span className="icon-[mingcute--bookmark-line] size-4 shrink-0 text-accent" />
            <span className="flex-1 font-medium">{t('lite.read_later.title')}</span>
            <Unread count={readLaterFeed.unread} />
          </button>
        )}
        {viewFeeds.length === 0 ? (
          isLoading
            ? <LoadingCircle size="small" className="py-8 text-text-tertiary" />
            : <div className="px-4 py-8 text-center text-xs text-text-tertiary">{t('lite.sidebar.feed_list_empty')}</div>
        ) : (
          <>
            {[...folders.entries()].map(([name, list]) => (
              <Folder key={name} name={name} feeds={list} view={view} selection={selection} onSelect={onSelect} />
            ))}
            {noFolder.map((feed) => (
              <FeedRow key={feed.id} feed={feed} active={selection.feedId === feed.id} onClick={() => onSelect({ view, feedId: feed.id })} />
            ))}
          </>
        )}
      </div>
    </div>
  )
}

function Folder({ name, feeds, view, selection, onSelect }: {
  name: string
  feeds: Feed[]
  view: ViewName
  selection: Selection
  onSelect: (sel: Selection) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useFolderOpen(view, name)
  const unread = feeds.reduce((s, f) => s + f.unread, 0)
  return (
    <div>
      <div data-active={selection.folder === name} className={clsx(rowStyle, '!gap-0 !pl-0')}>
        <button
          type="button"
          aria-label={t('lite.sidebar.expand_folder')}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="center h-11 w-10 shrink-0"
        >
          <RightIcon className={clsx('size-4 text-text-secondary transition-transform', open && 'rotate-90')} />
        </button>
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 items-center font-medium"
          onClick={() => onSelect({
            view,
            folder: name,
            feedIds: feeds.some((f) => f.folder === name) ? undefined : feeds.map((f) => f.id),
          })}
        >
          <span className="min-w-0 flex-1 truncate text-left">{name}</span>
          <Unread count={unread} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0.01 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0.01 }}
          >
            {feeds.map((feed) => (
              <FeedRow key={feed.id} feed={feed} indent active={selection.feedId === feed.id} onClick={() => onSelect({ view, feedId: feed.id })} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function FeedRow({ feed, active, indent, onClick }: { feed: Feed; active: boolean; indent?: boolean; onClick: () => void }) {
  return (
    <button type="button" data-active={active} onClick={onClick} className={clsx(rowStyle, indent && '!pl-10')}>
      <span className={clsx('flex min-w-0 flex-1 items-center', feed.lastError && 'text-red-500')}>
        <FeedIcon title={feed.title} siteUrl={feed.htmlUrl ?? feed.url} image={feed.image} size={16} />
        <span className="truncate">{feed.title}</span>
        {feed.lastError && <WarningIcon className="ml-1 size-3.5 shrink-0" />}
      </span>
      <Unread count={feed.unread} />
    </button>
  )
}

function Unread({ count }: { count: number }) {
  const { settings } = useSettings()
  if (!count) return null
  return (
    <span className="ml-2 shrink-0 text-xs tabular-nums text-text-tertiary">
      {settings.sidebarShowUnreadCount ? count : <span className="block size-1.5 rounded-full bg-current" />}
    </span>
  )
}
