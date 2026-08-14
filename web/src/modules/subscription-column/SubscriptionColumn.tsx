// 對應 Folo modules/subscription-column/*：sidebar 本體
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Feed, type Selection } from '../../api'
import { views, getView, type ViewName } from '../../constants/views'
import { FeedIcon } from '../../components/ui/FeedIcon'
import { AddIcon, RefreshIcon, RightIcon, SettingsIcon, StarIcon, WarningIcon } from '../../components/icons'
import { ContextMenu, Tooltip, type MenuItem } from '../../components/ui/primitives'
import { AnimatePresence, motion } from 'motion/react'
import { useSettings } from '../../settings'
import { SettingsModal } from '../settings/SettingsModal'
import { EditFeedModal } from './feed-management'

/* Folo modules/subscription-column/styles.ts 的 feedColumnStyles.item */
const itemStyle = clsx(
  'duration-200 hover:bg-item-hover',
  'flex w-full cursor-pointer items-center rounded-md pr-2.5 text-sm font-medium !leading-loose',
  'data-[active=true]:bg-item-active',
)

interface Props {
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  onOpenDiscover: () => void
  width: number
}

export function SubscriptionColumn({ feeds, selection, onSelect, onOpenDiscover, width }: Props) {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [showSettings, setShowSettings] = useState(false)
  const [editFeed, setEditFeed] = useState<{ feed: Feed; mode: 'rename' | 'move' } | null>(null)

  const refreshMutation = useMutation({
    mutationFn: api.refresh,
    onSuccess: () => {
      const poll = setInterval(async () => {
        const status = await api.refreshStatus()
        if (!status.running) {
          clearInterval(poll)
          queryClient.invalidateQueries()
        }
      }, 2000)
    },
  })

  const unreadByView = useMemo(() => {
    const map = new Map<ViewName, number>()
    for (const f of feeds) map.set(f.group, (map.get(f.group) ?? 0) + f.unread)
    return map
  }, [feeds])

  const activeViewFeeds = useMemo(() => {
    let list = feeds.filter((f) => f.group === selection.view)
    // Folo useHideAllReadSubscriptions：hideAllReadSubscriptions && unreadOnly
    if (settings.hideAllReadSubscriptions && settings.unreadOnly) list = list.filter((f) => f.unread > 0)
    return list
  }, [feeds, selection.view, settings.hideAllReadSubscriptions, settings.unreadOnly])

  const buildFeedMenu = (feed: Feed): MenuItem[] => [
      { label: '標為全部已讀', onClick: () => api.markAllRead({ view: feed.group, feedId: feed.id }).then(() => queryClient.invalidateQueries()) },
      { label: '重新命名', onClick: () => setEditFeed({ feed, mode: 'rename' }) },
      { label: '移動到資料夾…', onClick: () => setEditFeed({ feed, mode: 'move' }) },
      { label: '開啟網站', onClick: () => { if (feed.htmlUrl) window.open(feed.htmlUrl, '_blank') } },
      {
        label: '取消訂閱',
        danger: true,
        onClick: () => {
          if (confirm(`確定要取消訂閱「${feed.title}」？已抓取的文章會一併刪除。`)) {
            api.deleteFeed(feed.id).then(() => queryClient.invalidateQueries())
          }
        },
      },
  ]

  return (
    <aside
      style={{ width }}
      className="relative flex h-full shrink-0 flex-col border-r border-border bg-sidebar pt-2.5"
    >
      {/* SubscriptionColumnHeader */}
      <div className="ml-4 mr-3 flex items-center justify-between">
        <div className="relative flex items-center gap-1 text-lg font-semibold">
          <span className="mr-1 text-xl leading-none">🧡</span>
          <span>Folo <span className="font-normal text-text-secondary">Lite</span></span>
        </div>
        <div className="relative flex items-center gap-1">
          <HeaderIconButton title="發現 / 新增訂閱" onClick={onOpenDiscover}>
            <AddIcon className="size-5" />
          </HeaderIconButton>
          <HeaderIconButton title="重新整理所有訂閱" onClick={() => refreshMutation.mutate()}>
            <RefreshIcon className={clsx('size-[18px]', refreshMutation.isPending && 'animate-spin')} />
          </HeaderIconButton>
          <HeaderIconButton title="設定" onClick={() => setShowSettings(true)}>
            <SettingsIcon className="size-[18px]" />
          </HeaderIconButton>
        </div>
      </div>

      {/* TabsRow：視圖切換器 */}
      <div className="relative mb-2 mt-3">
        <div className="flex h-11 items-center px-1 text-xl text-text-secondary">
          {views.map((v) => {
            const isActive = selection.view === v.view
            const unread = unreadByView.get(v.view) ?? 0
            return (
              <button
                key={v.view}
                aria-pressed={isActive}
                title={v.label}
                onClick={() => onSelect({ view: v.view })}
                className={clsx(
                  'flex h-11 w-8 shrink-0 grow flex-col items-center justify-center gap-1 rounded-md text-[1.375rem]',
                  'hover:bg-item-hover',
                  isActive && v.className,
                )}
              >
                {v.icon}
                {settings.sidebarShowUnreadCount ? (
                  <span className="h-2.5 text-[0.625rem] font-medium leading-none">
                    {unread ? (unread > 99 ? '99+' : unread) : ''}
                  </span>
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

      {/* ListHeader */}
      <div className="mx-3 flex items-center justify-between p-1">
        <div className="text-base font-bold">{getView(selection.view).label}</div>
        <div className="ml-2 flex items-center gap-3 text-sm text-text-secondary">
          {settings.sidebarShowUnreadCount && (
            <span className="text-xs tabular-nums">{unreadByView.get(selection.view) || ''}</span>
          )}
        </div>
      </div>

      {/* SubscriptionList */}
      <div className="relative mt-1 flex-1 overflow-y-auto px-1 font-medium">
        <StarredItem
          active={!!selection.starred}
          onClick={() => onSelect({ view: selection.view, starred: true })}
        />
        <SubscriptionList
          feeds={activeViewFeeds}
          selection={selection}
          onSelect={onSelect}
          buildFeedMenu={buildFeedMenu}
        />
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {editFeed && <EditFeedModal feed={editFeed.feed} mode={editFeed.mode} feeds={feeds} onClose={() => setEditFeed(null)} />}
    </aside>
  )
}

function HeaderIconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip label={title}>
      <button
        onClick={onClick}
        className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover"
      >
        {children}
      </button>
    </Tooltip>
  )
}

function StarredItem({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      data-active={active}
      onClick={onClick}
      className={clsx('mt-1 flex h-8 w-full shrink-0 items-center gap-2 rounded-md px-2.5', itemStyle)}
    >
      <StarIcon className="size-4 -translate-y-px text-amber-500" />
      星標
    </button>
  )
}

function SubscriptionList({ feeds, selection, onSelect, buildFeedMenu }: {
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
}) {
  const { folders, noFolder } = useMemo(() => {
    const folders = new Map<string, Feed[]>()
    const noFolder: Feed[] = []
    for (const f of feeds) {
      if (f.folder) {
        if (!folders.has(f.folder)) folders.set(f.folder, [])
        folders.get(f.folder)!.push(f)
      } else noFolder.push(f)
    }
    return { folders, noFolder }
  }, [feeds])

  if (feeds.length === 0) {
    return <div className="px-2.5 py-8 text-center text-xs text-text-tertiary">這個視圖還沒有訂閱源</div>
  }

  return (
    <>
      <div className="mb-1 mt-1 flex h-6 w-full shrink-0 items-center rounded-md px-2.5 text-xs font-semibold text-text-secondary">
        訂閱源
      </div>
      <div className="space-y-px">
        {[...folders.entries()].map(([folderName, folderFeeds]) => (
          <FeedCategory
            key={folderName}
            folderName={folderName}
            feeds={folderFeeds}
            selection={selection}
            onSelect={onSelect}
            buildFeedMenu={buildFeedMenu}
          />
        ))}
        {noFolder.map((feed) => (
          <FeedItem key={feed.id} feed={feed} selection={selection} onSelect={onSelect}
            menu={buildFeedMenu(feed)} indentClass="pl-2.5" />
        ))}
      </div>
    </>
  )
}

/* 對應 FeedCategory.tsx */
function FeedCategory({ folderName, feeds, selection, onSelect, buildFeedMenu }: {
  folderName: string
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
}) {
  const [open, setOpen] = useState(false)
  const unread = feeds.reduce((s, f) => s + f.unread, 0)
  const isActive = selection.folder === folderName

  return (
    <div>
      <div
        data-active={isActive}
        className={clsx('my-px px-2.5', itemStyle)}
        onClick={() => onSelect({ view: selection.view, folder: folderName })}
      >
        <div className="flex w-full min-w-0 items-center" onDoubleClick={() => setOpen((v) => !v)}>
          <button
            data-type="collapse"
            type="button"
            data-state={open ? 'open' : 'close'}
            tabIndex={-1}
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
            className="flex h-8 items-center"
          >
            <span className="mr-2 flex size-4 items-center justify-center">
              <RightIcon className={clsx('size-4 transition-transform', open && 'rotate-90')} />
            </span>
          </button>
          <span className="grow truncate text-left">{folderName}</span>
          <UnreadNumber unread={unread} className="ml-2" />
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="space-y-px overflow-hidden"
            initial={{ height: 0, opacity: 0.01 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0.01 }}
          >
            {feeds.map((feed) => (
              <FeedItem key={feed.id} feed={feed} selection={selection} onSelect={onSelect}
                menu={buildFeedMenu(feed)} indentClass="pl-6" />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* 對應 FeedItem.tsx（右鍵選單走 Radix ContextMenu） */
function FeedItem({ feed, selection, onSelect, menu, indentClass }: {
  feed: Feed
  selection: Selection
  onSelect: (sel: Selection) => void
  menu: MenuItem[]
  indentClass: string
}) {
  return (
    <ContextMenu items={menu}>
      <div
        data-active={selection.feedId === feed.id}
        title={feed.lastError ? `抓取失敗：${feed.lastError}` : feed.title}
        className={clsx(itemStyle, 'justify-between py-0.5', indentClass)}
        onClick={() => onSelect({ view: selection.view, feedId: feed.id })}
      >
        <div className={clsx('flex min-w-0 items-center', feed.lastError && 'text-red-500')}>
          <FeedIcon title={feed.title} siteUrl={feed.htmlUrl ?? feed.url} size={16} />
          <span className="truncate">{feed.title}</span>
          {feed.lastError && <WarningIcon className="ml-1 size-3.5 shrink-0" />}
        </div>
        <UnreadNumber unread={feed.unread} className="ml-2" />
      </div>
    </ContextMenu>
  )
}

/* 對應 UnreadNumber.tsx：設定關閉數字時顯示小圓點 */
function UnreadNumber({ unread, className }: { unread?: number; className?: string }) {
  const { settings } = useSettings()
  if (!unread) return null
  return (
    <div className={clsx('flex items-center justify-center text-[0.65rem] tabular-nums text-text-tertiary', className)}>
      {settings.sidebarShowUnreadCount ? unread : <span className="size-1 rounded-full bg-current" />}
    </div>
  )
}
