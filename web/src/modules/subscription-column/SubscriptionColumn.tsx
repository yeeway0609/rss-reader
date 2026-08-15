// 對應 Folo modules/subscription-column/*：sidebar 本體
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react'
import clsx from 'clsx'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Feed, type Selection } from '../../api'
import { views, getView, type ViewName } from '../../constants/views'
import { FeedIcon } from '../feed/feed-icon'
import { AddIcon, RefreshIcon, RightIcon, SettingsIcon, StarIcon, WarningIcon } from '../../components/icons'
import { ContextMenu, type MenuItem } from '../../components/ui/context-menu'
import { Tooltip } from '../../components/ui/tooltip'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSettings } from '../../atoms/settings'
import { SettingsModal } from '../settings/SettingsModal'
import { EditFeedModal } from './feed-management'
import { useEntryActions } from '../command/entry-actions'
import { toast } from 'sonner'
import { ScrollArea } from '../../components/ui/scroll-area'
import { Modal } from '../../components/ui/modal'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { confirmDialog } from '../../components/ui/modal/confirm'
import { SortButton } from './SortButton'

/* 照抄 Folo subscription-column/index.tsx 的 SwipeWrapper：
 * 方向感知的視圖橫向滑動切換，Spring.presets.snappy（duration 0.4 / bounce 0.15） */
const springSnappy = { type: 'spring' as const, duration: 0.4, bounce: 0.15 }

const SwipeWrapper: FC<{ active: ViewName; width: number; children: React.JSX.Element[] }> = memo(
  ({ children, active, width }) => {
    const viewIndex = views.findIndex((v) => v.view === active)
    const orderIndex = viewIndex

    const prevOrderIndexRef = useRef(-1)
    const [isReady, setIsReady] = useState(false)
    const [direction, setDirection] = useState<'left' | 'right'>('right')
    const [currentAnimatedActive, setCurrentAnimatedActive] = useState(viewIndex)

    useLayoutEffect(() => {
      const prevOrderIndex = prevOrderIndexRef.current
      if (prevOrderIndex !== orderIndex) {
        if (prevOrderIndex < orderIndex) setDirection('right')
        else setDirection('left')
      }
      setTimeout(() => {
        setCurrentAnimatedActive(viewIndex)
      }, 0)
      if (prevOrderIndexRef.current !== -1) {
        setIsReady(true)
      }
      prevOrderIndexRef.current = orderIndex
    }, [orderIndex, viewIndex])

    return (
      <AnimatePresence mode="popLayout">
        <motion.div
          className="grow"
          key={currentAnimatedActive}
          initial={isReady ? { x: direction === 'right' ? width : -width } : undefined}
          animate={{ x: 0 }}
          exit={{ x: direction === 'right' ? -width : width }}
          transition={springSnappy}
        >
          {children[currentAnimatedActive]}
        </motion.div>
      </AnimatePresence>
    )
  },
)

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
  const { t } = useTranslation()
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
          toast.success(`已完成更新（${status.done} 個 feed）`)
        }
      }, 2000)
    },
  })

  const unreadByView = useMemo(() => {
    const map = new Map<ViewName, number>()
    for (const f of feeds) map.set(f.group, (map.get(f.group) ?? 0) + f.unread)
    return map
  }, [feeds])

  const feedsOfView = useCallback((view: ViewName) => {
    let list = feeds.filter((f) => f.group === view)
    // Folo useHideAllReadSubscriptions：hideAllReadSubscriptions && unreadOnly
    if (settings.hideAllReadSubscriptions && settings.unreadOnly) list = list.filter((f) => f.unread > 0)
    return list
  }, [feeds, settings.hideAllReadSubscriptions, settings.unreadOnly])

  const { buildMoveToCategorySubmenu } = useEntryActions()

  const which = t('words.browser', { ns: 'common', defaultValue: '瀏覽器' })
  const copyText = (text: string, what: string) => {
    navigator.clipboard.writeText(text)
    toast.success(`${what}已複製到剪貼簿`)
  }

  /* 照 Folo useFeedActions 的 feed 選單順序 */
  const buildFeedMenu = (feed: Feed): MenuItem[] => [
      { label: t('sidebar.feed_actions.mark_all_as_read'), onClick: () => api.markAllRead({ view: feed.group, feedId: feed.id }).then(() => queryClient.invalidateQueries()) },
      { label: t('sidebar.feed_actions.edit_feed'), onClick: () => setEditFeed({ feed, mode: 'rename' }) },
      buildMoveToCategorySubmenu(feed),
      {
        label: t('sidebar.feed_actions.unfollow_feed'),
        danger: true,
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.feed_actions.unfollow_feed'),
            description: `確定要取消跟隨「${feed.title}」？已抓取的文章會一併刪除。`,
            confirmText: t('sidebar.feed_actions.unfollow'),
            danger: true,
          })) {
            api.deleteFeed(feed.id).then(() => {
              queryClient.invalidateQueries()
              toast.success(`已取消跟隨「${feed.title}」`)
            })
          }
        },
      },
      { type: 'separator' },
      { label: t('sidebar.feed_actions.open_feed_in_browser', { which }), onClick: () => window.open(feed.url, '_blank') },
      { label: t('sidebar.feed_actions.open_site_in_browser', { which }), onClick: () => { if (feed.htmlUrl) window.open(feed.htmlUrl, '_blank') } },
      { type: 'separator' },
      { label: t('sidebar.feed_actions.copy_feed_url'), onClick: () => copyText(feed.url, 'feed URL') },
      { label: t('sidebar.feed_actions.copy_feed_id'), onClick: () => copyText(String(feed.id), 'feed ID') },
  ]

  /* 資料夾選單（照 Folo FeedCategory 的 context menu：標已讀/改名/更改視圖/取消分組/全部退訂） */
  const [renameFolder, setRenameFolder] = useState<{ name: string; feeds: Feed[] } | null>(null)

  const buildFolderMenu = (folderName: string, folderFeeds: Feed[]): MenuItem[] => {
    const isAutoGroup = !folderFeeds.some((f) => f.folder === folderName)
    const batch = async (fn: (f: Feed) => Promise<unknown>, done: string) => {
      await Promise.all(folderFeeds.map(fn))
      queryClient.invalidateQueries()
      toast.success(done)
    }
    return [
      {
        label: t('sidebar.feed_actions.mark_all_as_read'),
        onClick: () => api.markAllRead({ view: folderFeeds[0]?.group ?? selection.view, feedIds: folderFeeds.map((f) => f.id) })
          .then(() => queryClient.invalidateQueries()),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.feed_column.context_menu.rename_category', { defaultValue: '重新命名分類' }),
        onClick: () => setRenameFolder({ name: folderName, feeds: folderFeeds }),
      } as MenuItem] : []),
      {
        label: t('sidebar.feed_column.context_menu.change_to_other_view', { defaultValue: '更改視圖' }),
        children: views.map((v) => ({
          label: t(v.i18nKey, { ns: 'common', defaultValue: v.label }),
          onClick: () => batch((f) => api.updateFeed(f.id, { group: v.view }), `已將 ${folderFeeds.length} 個 feed 移到「${t(v.i18nKey, { ns: 'common', defaultValue: v.label })}」`),
        })),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.category_remove_dialog.title'),
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_remove_dialog.title'),
            description: t('sidebar.category_remove_dialog.description'),
            confirmText: t('sidebar.category_remove_dialog.continue'),
            cancelText: t('sidebar.category_remove_dialog.cancel'),
          })) {
            batch((f) => api.updateFeed(f.id, { folder: null }), t('sidebar.category_remove_dialog.success'))
          }
        },
      } as MenuItem] : []),
      { type: 'separator' },
      {
        label: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消跟隨 ${folderFeeds.length} 個來源` }),
        danger: true,
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_unsubscribe_dialog.title', { defaultValue: '取消跟隨分類' }),
            description: t('sidebar.category_unsubscribe_dialog.description', { category: folderName, count: folderFeeds.length, defaultValue: `此操作將取消跟隨「${folderName}」中的 ${folderFeeds.length} 個來源，且無法復原。` }),
            confirmText: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消跟隨 ${folderFeeds.length} 個來源` }),
            cancelText: t('sidebar.category_unsubscribe_dialog.cancel'),
            danger: true,
          })) {
            batch((f) => api.deleteFeed(f.id), `已取消跟隨 ${folderFeeds.length} 個來源`)
          }
        },
      },
    ]
  }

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
          <HeaderIconButton title={t('words.discover', { ns: 'common', defaultValue: '發現' })} onClick={onOpenDiscover}>
            <AddIcon className="size-5" />
          </HeaderIconButton>
          <HeaderIconButton title={t('entry_list_header.refetch')} onClick={() => refreshMutation.mutate()}>
            <RefreshIcon className={clsx('size-[18px]', refreshMutation.isPending && 'animate-spin')} />
          </HeaderIconButton>
          <HeaderIconButton title={t('words.settings', { ns: 'common', defaultValue: '設定' })} onClick={() => setShowSettings(true)}>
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
                title={t(v.i18nKey, { ns: 'common', defaultValue: v.label })}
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
        <div className="text-base font-bold">
          {t(getView(selection.view).i18nKey, { ns: 'common', defaultValue: getView(selection.view).label })}
        </div>
        <div className="ml-2 flex items-center gap-3 text-sm text-text-secondary">
          <SortButton />
          {settings.sidebarShowUnreadCount && (
            <span className="text-xs tabular-nums">{unreadByView.get(selection.view) || ''}</span>
          )}
        </div>
      </div>

      {/* SubscriptionList：每個 view 一個 section，SwipeWrapper 依方向滑動切換（照 Folo index.tsx） */}
      <div className="relative mt-1 flex min-h-0 flex-1 overflow-hidden">
        <SwipeWrapper active={selection.view} width={width}>
          {views.map((v) => (
            <section key={v.view} className="h-full shrink-0" style={{ width }}>
              <ScrollArea className="h-full font-medium" viewportClassName="px-1">
                <StarredItem
                  active={!!selection.starred && selection.view === v.view}
                  onClick={() => onSelect({ view: v.view, starred: true })}
                />
                <SubscriptionList
                  feeds={feedsOfView(v.view)}
                  selection={selection}
                  onSelect={onSelect}
                  buildFeedMenu={buildFeedMenu}
                  buildFolderMenu={buildFolderMenu}
                />
              </ScrollArea>
            </section>
          ))}
        </SwipeWrapper>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {editFeed && <EditFeedModal feed={editFeed.feed} mode={editFeed.mode} feeds={feeds} onClose={() => setEditFeed(null)} />}
      {renameFolder && (
        <RenameFolderModal
          folder={renameFolder}
          onClose={() => setRenameFolder(null)}
        />
      )}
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

/** autoGroup：無資料夾的訂閱源依網域自動聚合（≥2 個同網域才成組），對應 Folo general.autoGroup */
function domainOf(feed: Feed): string | null {
  try {
    const host = new URL(feed.htmlUrl ?? feed.url).host.replace(/^www\./, '')
    const parts = host.split('.')
    return parts.length > 2 ? parts.slice(-2)[0] : parts[0]
  } catch {
    return null
  }
}

function SubscriptionList({ feeds, selection, onSelect, buildFeedMenu, buildFolderMenu }: {
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
  buildFolderMenu: (folderName: string, folderFeeds: Feed[]) => MenuItem[]
}) {
  const { settings } = useSettings()
  const { folders, noFolder } = useMemo(() => {
    const folders = new Map<string, Feed[]>()
    let noFolder: Feed[] = []
    for (const f of feeds) {
      if (f.folder) {
        if (!folders.has(f.folder)) folders.set(f.folder, [])
        folders.get(f.folder)!.push(f)
      } else noFolder.push(f)
    }
    if (settings.autoGroup) {
      const byDomain = new Map<string, Feed[]>()
      for (const f of noFolder) {
        const d = domainOf(f)
        if (d) {
          if (!byDomain.has(d)) byDomain.set(d, [])
          byDomain.get(d)!.push(f)
        }
      }
      for (const [domain, group] of byDomain) {
        if (group.length >= 2 && !folders.has(domain)) {
          folders.set(domain, group)
          noFolder = noFolder.filter((f) => !group.includes(f))
        }
      }
    }
    // 排序（C3）：資料夾與訂閱源按字母或未讀數
    const dir = settings.sidebarSortOrder === 'asc' ? 1 : -1
    const sortFeeds = (list: Feed[]) =>
      [...list].sort((a, b) =>
        settings.sidebarSort === 'unread' ? dir * (a.unread - b.unread) : dir * a.title.localeCompare(b.title))
    const sortedFolders = new Map(
      [...folders.entries()]
        .map(([name, list]) => [name, sortFeeds(list)] as const)
        .sort((a, b) => settings.sidebarSort === 'unread'
          ? dir * (a[1].reduce((s, f) => s + f.unread, 0) - b[1].reduce((s, f) => s + f.unread, 0))
          : dir * a[0].localeCompare(b[0])),
    )
    return { folders: sortedFolders, noFolder: sortFeeds(noFolder) }
  }, [feeds, settings.autoGroup, settings.sidebarSort, settings.sidebarSortOrder])

  if (feeds.length === 0) {
    return <div className="px-2.5 py-8 text-center text-xs text-text-tertiary">這個視圖還沒有訂閱源</div>
  }

  return (
    <>
      <div className="mb-1 mt-1 flex h-6 w-full shrink-0 items-center rounded-md px-2.5 text-xs font-semibold text-text-secondary">
        <FeedsLabel />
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
            buildFolderMenu={buildFolderMenu}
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
function FeedCategory({ folderName, feeds, selection, onSelect, buildFeedMenu, buildFolderMenu }: {
  folderName: string
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
  buildFolderMenu: (folderName: string, folderFeeds: Feed[]) => MenuItem[]
}) {
  const [open, setOpen] = useState(false)
  const unread = feeds.reduce((s, f) => s + f.unread, 0)
  const isActive = selection.folder === folderName

  return (
    <div>
      <ContextMenu items={buildFolderMenu(folderName, feeds)}>
      <div
        data-active={isActive}
        className={clsx('my-px px-2.5', itemStyle)}
        onClick={() => onSelect({
          view: selection.view,
          folder: folderName,
          // autoGroup 的組在 DB 沒有 folder 欄位，帶 feed id 清單查詢
          feedIds: feeds.some((f) => f.folder === folderName) ? undefined : feeds.map((f) => f.id),
        })}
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
      </ContextMenu>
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
          <FeedIcon title={feed.title} siteUrl={feed.htmlUrl ?? feed.url} image={feed.image} size={16} />
          <span className="truncate">{feed.title}</span>
          {feed.lastError && <WarningIcon className="ml-1 size-3.5 shrink-0" />}
        </div>
        <UnreadNumber unread={feed.unread} className="ml-2" />
      </div>
    </ContextMenu>
  )
}

function FeedsLabel() {
  const { t } = useTranslation()
  return <>{t('words.feeds', { ns: 'common' })}</>
}

/* 重新命名分類（批次更新該資料夾所有 feed 的 folder 欄位） */
function RenameFolderModal({ folder, onClose }: {
  folder: { name: string; feeds: Feed[] }
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(folder.name)
  const save = useMutation({
    mutationFn: async () => {
      await Promise.all(folder.feeds.map((f) => api.updateFeed(f.id, { folder: value.trim() })))
    },
    onSuccess: () => {
      queryClient.invalidateQueries()
      toast.success('分類已重新命名')
      onClose()
    },
  })
  return (
    <Modal title="重新命名分類" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (value.trim()) save.mutate() }}>
        <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" isLoading={save.isPending} disabled={!value.trim()} className="w-full">
          儲存
        </Button>
      </form>
    </Modal>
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
