import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import type { Feed, Selection } from '@/api'
import { getView } from '@/constants/views'
import { nav } from '@/lib/nav'
import { useSettings } from '@/atoms/settings'
import { Logo } from '@/components/icons'
import { useMobile } from '@/hooks/useMobile'
import { Tooltip } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { SelectionBar } from './SelectionBar'
import { EntryItemSkeleton } from './EntryItemSkeleton'
import { PictureMasonry } from './PictureMasonry'
import { MobileEntryListHeader, type HeaderAction } from './MobileEntryListHeader'
import { EntryList } from './EntryList'
import { FooterMarkItem } from './FooterMarkItem'
import { useEntriesFeed } from './useEntriesFeed'
import { useEntryHeaderActions } from './useEntryHeaderActions'

const scrollMemory = new Map<string, number>()

interface Props {
  selection: Selection
  feeds: Feed[]
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
  onOpenMenu?: () => void
}

export function EntryColumn({ selection, feeds, selectedEntryId, onSelectEntry, onOpenMenu }: Props) {
  const { t } = useTranslation()
  const isMobile = useMobile()
  const { settings } = useSettings()
  const view = getView(selection.view)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  // 捲動容器改用 state：ScrollArea viewport 的 ref 掛在祖先節點，
  // 子元件（虛擬列表/瀑布牆）的掛載 effect 會比祖先 ref 先跑，
  // 用 callback ref 觸發重渲染才能保證拿得到元素
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const setScrollRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el
    setScrollEl(el)
  }, [])
  const unreadOnly = settings.unreadOnly
  const oldestFirst = settings.oldestFirst[selection.view]

  const {
    entriesQuery, isOnline, entries, markAllArmed, setMarkAllArmed, onMarkAllClick, refreshMutation, markScrolledPast,
  } = useEntriesFeed({ selection, unreadOnly, oldestFirst })

  const revealFromSkeletonRef = useRef(false)
  if (entriesQuery.isLoading) revealFromSkeletonRef.current = true

  nav.entries = entries
  useEffect(() => {
    nav.listEl = scrollRef.current
    return () => { nav.listEl = null }
  })

  const scrollKey = JSON.stringify([selection, unreadOnly, oldestFirst])
  useLayoutEffect(() => {
    if (entriesQuery.isLoading) return
    const el = scrollRef.current
    if (el) el.scrollTop = scrollMemory.get(scrollKey) ?? 0
  }, [scrollKey, entriesQuery.isLoading, scrollEl])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      scrollMemory.set(scrollKey, el.scrollTop)
      if (scrollMemory.size > 50) scrollMemory.delete(scrollMemory.keys().next().value!)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scrollKey, scrollEl])

  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set())
  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])
  const exitSelectMode = useCallback(() => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }, [])
  useEffect(() => { exitSelectMode() }, [scrollKey, exitSelectMode])
  useEffect(() => { setMarkAllArmed(false) }, [scrollKey, setMarkAllArmed])
  useEffect(() => {
    if (!selectMode) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') exitSelectMode() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectMode, exitSelectMode])

  const headerTitle = selection.starred
    ? t('words.starred', { ns: 'common' })
    : selection.feedId
      ? (() => {
          const feed = feeds.find((f) => f.id === selection.feedId)
          return feed?.kind === 'read_later' ? t('lite.read_later.title') : feed?.title ?? ''
        })()
      : selection.folder ?? t(view.i18nKey, { ns: 'common', defaultValue: view.label })

  useEffect(() => {
    if (!view.gridMode) return
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      if (el.scrollTop + el.clientHeight > el.scrollHeight - 800 &&
          entriesQuery.hasNextPage && !entriesQuery.isFetchingNextPage) {
        entriesQuery.fetchNextPage()
      }
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [view.gridMode, entriesQuery, scrollEl])

  const scrollMarkRead = settings.scrollMarkUnread[selection.view]
  const hasNextPage = entriesQuery.hasNextPage
  useEffect(() => {
    if (!scrollMarkRead || hasNextPage) return
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      // 留 2px 容差：縮放比例下 scrollTop 可能是小數，永遠差一點點碰不到底
      if (el.scrollTop + el.clientHeight < el.scrollHeight - 2) return
      markScrolledPast(entries.filter((e) => !e.read).map((e) => e.id))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scrollMarkRead, hasNextPage, entries, markScrolledPast, scrollEl])

  const [newCount, setNewCount] = useState(0)
  const newestIdRef = useRef<number | null>(null)
  useEffect(() => {
    newestIdRef.current = null
    setNewCount(0)
  }, [scrollKey])
  useEffect(() => {
    const first = entries[0]?.id ?? null
    if (newestIdRef.current === null) {
      newestIdRef.current = first
      return
    }
    if (first !== null && first !== newestIdRef.current) {
      const el = scrollRef.current
      if (el && el.scrollTop > 200) {
        const idx = entries.findIndex((e) => e.id === newestIdRef.current)
        setNewCount(idx > 0 ? idx : 0)
      } else {
        newestIdRef.current = first
        setNewCount(0)
      }
    }
  }, [entries, scrollKey])

  const headerActions = useEntryHeaderActions({
    selection,
    selectMode,
    setSelectMode,
    exitSelectMode,
    isRefreshing: refreshMutation.isPending,
    onRefresh: () => refreshMutation.mutate(),
    markAllArmed,
    setMarkAllArmed,
    onMarkAllClick,
  })

  return (
    <div className="@container relative flex h-full flex-1 flex-col">
      {isMobile
        ? <MobileEntryListHeader
            title={selection.feedId != null || selection.folder || selection.starred ? headerTitle : null}
            actions={headerActions}
            onOpenMenu={onOpenMenu}
          />
        : <EntryListHeader title={headerTitle} actions={headerActions} view={selection.view} />}

      <AnimatePresence>
        {newCount > 0 && (
          <motion.button
            initial={{ y: -16, opacity: 0, x: '-50%' }}
            animate={{ y: 0, opacity: 1, x: '-50%' }}
            exit={{ y: -16, opacity: 0, x: '-50%' }}
            transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            onClick={() => {
              scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
              newestIdRef.current = entries[0]?.id ?? null
              setNewCount(0)
            }}
            className="absolute left-1/2 top-16 z-10 rounded-full bg-accent px-3 py-1 text-xs font-medium text-white shadow-lg hover:opacity-90"
          >
            ↑ {t('entry_list_header.new_entries_available', { count: newCount })}
          </motion.button>
        )}
      </AnimatePresence>
      {entriesQuery.isLoading ? (
        <div className="flex-1 overflow-hidden">
          <EntryItemSkeleton view={selection.view} count={10} />
        </div>
      ) : entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-text-tertiary">
          {/* 離線開頁時 TanStack 不知道離線，請求照發、失敗成 error，所以 error 也要看瀏覽器連線狀態 */}
          {entriesQuery.fetchStatus === 'paused' || (entriesQuery.isError && !isOnline) ? (
            <>
              <span className="icon-[mingcute--wifi-off-line] -mt-11 text-3xl" />
              <span className="text-base">{t('entry_list.offline')}</span>
            </>
          ) : entriesQuery.isError ? (
            <>
              <span className="icon-[mingcute--warning-line] -mt-11 text-3xl text-red-500" />
              <span className="text-base">{t('entry_list.load_failed')}</span>
              <span className="text-xs">{entriesQuery.error.message}</span>
              <Button
                variant="outline"
                className="mt-2"
                isLoading={entriesQuery.isFetching}
                onClick={() => entriesQuery.refetch()}
              >
                {t('retry', { ns: 'common' })}
              </Button>
            </>
          ) : unreadOnly ? (
            <>
              <span className="icon-[mingcute--celebrate-line] -mt-11 text-3xl" />
              <span className="text-base">{t('entry_list.zero_unread')}</span>
            </>
          ) : (
            <>
              <Logo className="size-9" />
              <p className="text-sm">{t('lite.entry.empty')}</p>
            </>
          )}
        </div>
      ) : (
      <ScrollArea className="flex-1" viewportRef={setScrollRef}>
        <motion.div
          key={scrollKey}
          {...(revealFromSkeletonRef.current ? {
            // 結束後拿掉 filter，否則 blur(0) 仍會成為 backdrop root，讓列表裡的 backdrop-blur 失效
            initial: { opacity: 0.01, filter: 'blur(2px)' },
            animate: { opacity: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
            transition: { duration: 0.4, ease: 'easeInOut' },
          } : {
            initial: { opacity: 0.01 },
            animate: { opacity: 1 },
            transition: { duration: 0.15 },
          })}
          onAnimationComplete={() => { revealFromSkeletonRef.current = false }}
        >
        {view.gridMode ? (
          <>
            <PictureMasonry
              entries={entries}
              onOpen={onSelectEntry}
              scrollElement={scrollEl}
              selectedEntryId={selectedEntryId}
              onScrolledPast={settings.scrollMarkUnread[selection.view] ? markScrolledPast : undefined}
              onRendered={settings.renderMarkUnread[selection.view] ? markScrolledPast : undefined}
              selectMode={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
            />
            {entriesQuery.isFetchingNextPage && <EntryItemSkeleton view={selection.view} count={4} />}
            {entries.length > 0 && <FooterMarkItem view={selection.view} entries={entries} />}
          </>
        ) : (
          <>
            <EntryList
              entries={entries}
              view={selection.view}
              scrollElement={scrollEl}
              selectedEntryId={selectedEntryId}
              onSelectEntry={onSelectEntry}
              hasNextPage={!!entriesQuery.hasNextPage}
              fetchNextPage={() => entriesQuery.fetchNextPage()}
              isFetchingNextPage={entriesQuery.isFetchingNextPage}
              onScrolledPast={settings.scrollMarkUnread[selection.view] ? markScrolledPast : undefined}
              groupByDate={settings.groupByDate}
              hoverMarkUnread={settings.hoverMarkUnread[selection.view]}
            />
            {entriesQuery.isFetchingNextPage && <EntryItemSkeleton view={selection.view} count={4} />}
            {entries.length > 0 && <FooterMarkItem view={selection.view} entries={entries} />}
          </>
        )}
        </motion.div>
      </ScrollArea>
      )}

      <AnimatePresence>
        {selectMode && (
          <SelectionBar
            key="selection-bar"
            entries={entries}
            selectedIds={selectedIds}
            onSelectAll={() => setSelectedIds(new Set(entries.map((e) => e.id)))}
            onClear={() => setSelectedIds(new Set())}
            onExit={exitSelectMode}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function EntryListHeader({ title, actions, view }: { title: string; actions: HeaderAction[]; view: string }) {
  return (
    <div className={clsx('flex w-full flex-col border-b border-border pr-2.5 pt-2', 'h-[calc(3.25rem+1px)]',
      view === 'SocialMedia' ? 'px-5' : 'pl-7')}>
      <div className="flex w-full justify-between">
        <div className="flex min-w-0 items-center break-all text-lg font-bold leading-tight">
          <span className="truncate">{title}</span>
        </div>
        <div className="relative z-[1] flex items-center gap-2 self-baseline text-text-secondary">
          {actions.map((a) => (
            <Tooltip key={a.key} label={a.title}>
              <button
                aria-label={a.title}
                onClick={a.onClick}
                onMouseLeave={a.onMouseLeave}
                className={clsx(
                  'flex size-8 items-center justify-center rounded-md hover:bg-item-hover hover:text-text',
                  a.active && 'bg-item-hover text-accent hover:text-accent',
                )}
              >
                {a.icon}
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
    </div>
  )
}
