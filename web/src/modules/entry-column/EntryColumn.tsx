// 對應 Folo modules/entry-column/index.tsx + list.tsx + layouts/EntryListHeader.tsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { api, type EntrySummary, type Feed, type Selection } from '../../api'
import { getView, readableContentMaxWidth } from '../../constants/views'
import { nav } from '../../lib/nav'
import { useSettings } from '../../atoms/settings'
import {
  CheckCircleIcon, RefreshIcon, RoundIcon, RoundOutlineIcon, StarIcon, StarOutlineIcon, WorldIcon,
} from '../../components/icons'
import { ContextMenu } from '../../components/ui/context-menu'
import { Tooltip } from '../../components/ui/tooltip'
import { ScrollArea } from '../../components/ui/scroll-area'
import { LoadingCircle } from '../../components/ui/loading'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { useEntryActions } from '../command/entry-actions'
import { ListItem } from './templates/ListItemTemplate'
import { SocialMediaItem } from './items/SocialMediaItem'
import { PictureMasonry } from './PictureMasonry'

const PAGE_SIZE = 60

/* 捲動位置記憶（對應 Folo list.tsx 的 scroll offset LRU 快取） */
const scrollMemory = new Map<string, number>()

/* 滾動即標已讀的批次器（Folo batchMarkRead + READ_MARK_BATCH_WINDOW） */
function createReadBatcher(onFlush: () => void) {
  const queue = new Set<number>()
  const sent = new Set<number>()
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    add(ids: number[]) {
      for (const id of ids) if (!sent.has(id)) { queue.add(id); sent.add(id) }
      if (queue.size && !timer) {
        timer = setTimeout(() => {
          const batch = [...queue]
          queue.clear()
          timer = null
          api.markReadBatch(batch).then(onFlush)
        }, 500)
      }
    },
  }
}

interface Props {
  selection: Selection
  feeds: Feed[]
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
}

export function EntryColumn({ selection, feeds, selectedEntryId, onSelectEntry }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { settings, set } = useSettings()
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

  const entriesQuery = useInfiniteQuery({
    queryKey: ['entries', selection, unreadOnly],
    queryFn: ({ pageParam }) =>
      api.entries(selection, {
        unreadOnly,
        withContent: selection.view === 'SocialMedia',
        limit: PAGE_SIZE,
      }, pageParam),
    initialPageParam: undefined as { before: number; beforeId: number } | undefined,
    getNextPageParam: (lastPage) => {
      if (lastPage.length < PAGE_SIZE) return undefined
      const last = lastPage[lastPage.length - 1]
      return { before: last.publishedAt, beforeId: last.id }
    },
    refetchInterval: 120_000,
  })

  const markAllMutation = useMutation({
    mutationFn: () => api.markAllRead(selection),
    onSuccess: () => queryClient.invalidateQueries(),
  })
  const refreshMutation = useMutation({
    mutationFn: api.refresh,
    onSuccess: () => setTimeout(() => queryClient.invalidateQueries(), 5000),
  })

  const entries = useMemo(() => entriesQuery.data?.pages.flat() ?? [], [entriesQuery.data])

  /* 鍵盤導航註冊 */
  nav.entries = entries
  useEffect(() => {
    nav.listEl = scrollRef.current
    return () => { nav.listEl = null }
  })

  /* 捲動位置記憶：切換視圖/訂閱源後回來還原位置 */
  const scrollKey = JSON.stringify([selection, unreadOnly])
  useLayoutEffect(() => {
    if (entriesQuery.isLoading) return
    const el = scrollRef.current
    if (el) el.scrollTop = scrollMemory.get(scrollKey) ?? 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  /* 滾動即標已讀：只更新快取內的 read 標記，不觸發列表重排 */
  const readBatcher = useMemo(() => createReadBatcher(() => {
    queryClient.invalidateQueries({ queryKey: ['feeds'] })
  }), [queryClient])

  const markScrolledPast = useCallback((ids: number[]) => {
    if (!ids.length) return
    readBatcher.add(ids)
    queryClient.setQueriesData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
      { queryKey: ['entries'] },
      (data) => data && {
        ...data,
        pages: data.pages.map((page) => page.map((e) => (ids.includes(e.id) ? { ...e, read: 1 as const } : e))),
      },
    )
  }, [readBatcher, queryClient])

  const headerTitle = selection.starred
    ? t('words.starred', { ns: 'common' })
    : selection.feedId
      ? feeds.find((f) => f.id === selection.feedId)?.title ?? ''
      : selection.folder ?? t(view.i18nKey, { ns: 'common', defaultValue: view.label })

  /* 瀑布牆的無限捲動 */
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

  /* 「N 篇新內容」提示（對應 Folo 的 new entries pill）：使用者捲在下方時有新文章抵達 */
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

  return (
    <div className="@container relative flex h-full flex-1 flex-col">
      {/* EntryListHeader */}
      <div className={clsx('flex w-full flex-col border-b border-border pr-2.5 pt-2', 'h-[calc(3.25rem+1px)]',
        selection.view === 'SocialMedia' ? 'px-5' : 'pl-7')}>
        <div className="flex w-full justify-between">
          <div className="flex min-w-0 items-center break-all text-lg font-bold leading-tight">
            <span className="truncate">{headerTitle}</span>
          </div>
          <div className="relative z-[1] flex items-center gap-2 self-baseline text-text-secondary">
            <HeaderButton title={t('entry_list_header.refresh')} onClick={() => refreshMutation.mutate()}>
              <RefreshIcon className={clsx('size-4', refreshMutation.isPending && 'animate-spin')} />
            </HeaderButton>
            <HeaderButton
              title={unreadOnly ? t('entry_list_header.show_all') : t('entry_list_header.show_unread_only')}
              onClick={() => set('unreadOnly', !unreadOnly)}
            >
              {unreadOnly ? <RoundIcon className="size-4" /> : <RoundOutlineIcon className="size-4" />}
            </HeaderButton>
            <HeaderButton title={t('sidebar.feed_actions.mark_all_as_read')} onClick={() => markAllMutation.mutate()}>
              <CheckCircleIcon className="size-4" />
            </HeaderButton>
          </div>
        </div>
      </div>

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
            ↑ {t('entry_list_header.new_entries_available', { defaultValue: `${newCount} 篇新內容` })}
          </motion.button>
        )}
      </AnimatePresence>
      {/* 載入與空狀態不進捲動區，直接在 flex-1 容器置中（空狀態 h-full 在捲動內容裡撐不起來） */}
      {entriesQuery.isLoading ? (
        <div className="center flex-1"><LoadingCircle size="large" className="text-text-tertiary" /></div>
      ) : entries.length === 0 || (unreadOnly && entries.every((e) => e.read)) ? (
        /* 全部已讀（照 Folo list.tsx 的 zero unread 畫面：celebrate icon + entry_list.zero_unread） */
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-text-tertiary">
          {unreadOnly ? (
            <>
              <span className="icon-[mingcute--celebrate-line] -mt-11 text-3xl" />
              <span className="text-base">{t('entry_list.zero_unread')}</span>
            </>
          ) : (
            <>
              <span className="text-4xl">🧡</span>
              <p className="text-sm">這裡還沒有內容</p>
            </>
          )}
        </div>
      ) : (
      <ScrollArea className="flex-1" viewportRef={setScrollRef}>
        <motion.div
          key={scrollKey}
          initial={{ opacity: 0.01 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15 }}
        >
        {view.gridMode ? (
          <>
            <PictureMasonry
              entries={entries}
              onOpen={onSelectEntry}
              scrollElement={scrollEl}
              onScrolledPast={settings.scrollMarkUnread[selection.view] ? markScrolledPast : undefined}
              onRendered={settings.renderMarkUnread[selection.view] ? markScrolledPast : undefined}
            />
            {!entriesQuery.hasNextPage && <FooterMarkItem view={selection.view} entries={entries} />}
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
            {!entriesQuery.hasNextPage && <FooterMarkItem view={selection.view} entries={entries} />}
          </>
        )}
        </motion.div>
      </ScrollArea>
      )}
    </div>
  )
}

/* 照 Folo components/FooterMarkItem.tsx：列表尾端的「標記以上為已讀」+ 結尾分隔線 */
function FooterMarkItem({ view, entries }: { view: string; entries: EntrySummary[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<'initial' | 'done'>('initial')

  const markAbove = () => {
    const ids = entries.filter((e) => !e.read).map((e) => e.id)
    api.markReadBatch(ids).then(() => {
      setStatus('done')
      queryClient.invalidateQueries()
    })
  }

  const whichText = t('words.which.above', { ns: 'common', defaultValue: '以上' })
  const label = status === 'done'
    ? t('mark_all_read_button.done')
    : t('mark_all_read_button.mark_as_read').replace('<which />', whichText)

  const button = (buttonClassName: string, iconClassName: string) => (
    <button
      type="button"
      disabled={status === 'done'}
      className={clsx(
        'flex items-center text-sm text-text-secondary transition-colors duration-200 hover:bg-item-hover hover:text-text disabled:opacity-60',
        buttonClassName,
      )}
      onClick={markAbove}
    >
      <span className={clsx('icon-[mingcute--check-circle-line]', iconClassName)} />
      <span className="duration-200">{label}</span>
    </button>
  )

  if (view === 'SocialMedia') {
    return (
      <div className="relative flex w-full flex-col items-center">
        {button('mx-auto mb-4 w-full justify-center py-4 pl-4 @[700px]:pl-6', 'mr-1 text-lg')}
        <div aria-hidden className="pointer-events-none h-px w-full max-w-full bg-border/70" />
      </div>
    )
  }
  if (view === 'Pictures') {
    return (
      <div className="relative mt-6 flex w-full flex-col">
        {button('w-full justify-center py-4', 'mr-1 text-base')}
        <div aria-hidden className="pointer-events-none h-px w-full bg-border/70" />
      </div>
    )
  }
  return (
    <div className={clsx('relative mx-auto flex w-full flex-col', readableContentMaxWidth)}>
      {button('w-full justify-start py-4 pl-3 pr-4', 'mr-3 w-7 text-base')}
      <div aria-hidden className="pointer-events-none mx-3 h-px bg-border/70" />
    </div>
  )
}

function HeaderButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip label={title}>
      <button
        onClick={onClick}
        className="flex size-8 items-center justify-center rounded-md hover:bg-item-hover hover:text-text"
      >
        {children}
      </button>
    </Tooltip>
  )
}

type DisplayRow =
  | { type: 'date'; label: string; key: string }
  | { type: 'entry'; entry: EntrySummary; key: string }

function dateLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(today) - startOfDay(d)) / 86400000)
  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'
  return d.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric' })
}

/* 對應 list.tsx：@tanstack/react-virtual 動態高度虛擬列表 */
function EntryList({
  entries, view, scrollElement, selectedEntryId, onSelectEntry,
  hasNextPage, fetchNextPage, isFetchingNextPage, onScrolledPast, groupByDate, hoverMarkUnread,
}: {
  entries: EntrySummary[]
  view: string
  scrollElement: HTMLDivElement | null
  selectedEntryId: number | null
  onSelectEntry: (id: number) => void
  hasNextPage: boolean
  fetchNextPage: () => void
  isFetchingNextPage: boolean
  onScrolledPast?: (ids: number[]) => void
  groupByDate: boolean
  hoverMarkUnread: boolean
}) {
  const queryClient = useQueryClient()

  const rows = useMemo<DisplayRow[]>(() => {
    if (!groupByDate) return entries.map((e) => ({ type: 'entry', entry: e, key: `e-${e.id}` }))
    const out: DisplayRow[] = []
    let lastLabel = ''
    for (const e of entries) {
      const label = dateLabel(e.publishedAt)
      if (label !== lastLabel) {
        out.push({ type: 'date', label, key: `d-${label}` })
        lastLabel = label
      }
      out.push({ type: 'entry', entry: e, key: `e-${e.id}` })
    }
    return out
  }, [entries, groupByDate])

  /* sticky 日期標題（對應 Folo list.tsx 的 rangeExtractor 技巧） */
  const stickyIndexes = useMemo(
    () => rows.map((r, i) => (r.type === 'date' ? i : -1)).filter((i) => i >= 0),
    [rows],
  )
  const activeStickyIndexRef = useRef(-1)

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: (i) => (rows[i]?.type === 'date' ? 36 : 112),
    overscan: 5,
    gap: view === 'SocialMedia' ? 10 : 0,
    rangeExtractor: useCallback((range: Range) => {
      activeStickyIndexRef.current =
        [...stickyIndexes].reverse().find((i) => range.startIndex >= i) ?? -1
      const next = new Set([
        ...(activeStickyIndexRef.current >= 0 ? [activeStickyIndexRef.current] : []),
        ...defaultRangeExtractor(range),
      ])
      return [...next].sort((a, b) => a - b)
    }, [stickyIndexes]),
  })

  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    const last = virtualItems[virtualItems.length - 1]
    if (last && last.index >= rows.length - 5 && hasNextPage && !isFetchingNextPage) fetchNextPage()
  }, [virtualItems, rows.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  /* 滾動即標已讀：捲出視野頂端的未讀項目 */
  useEffect(() => {
    if (!onScrolledPast) return
    const el = scrollElement
    if (!el) return
    const onScroll = () => {
      const ids: number[] = []
      for (const vi of virtualizer.getVirtualItems()) {
        const row = rows[vi.index]
        if (row?.type === 'entry' && !row.entry.read && vi.end < el.scrollTop) ids.push(row.entry.id)
      }
      onScrolledPast(ids)
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [onScrolledPast, rows, virtualizer, scrollElement])

  const toggleState = (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    api.setState(entry.id, state).then(() => queryClient.invalidateQueries())

  const { buildEntryMenu } = useEntryActions()
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  return (
    <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
      {virtualItems.map((vi) => {
        const row = rows[vi.index]
        if (!row) return null
        const isActiveSticky = row.type === 'date' && vi.index === activeStickyIndexRef.current
        return (
          <div
            key={row.key}
            data-index={vi.index}
            ref={virtualizer.measureElement}
            className={clsx(isActiveSticky ? 'sticky z-[2]' : 'absolute', 'left-0 top-0 w-full')}
            style={isActiveSticky ? undefined : { transform: `translateY(${vi.start}px)` }}
          >
            {row.type === 'date' ? (
              <div className={clsx(readableContentMaxWidth, 'bg-background pl-4 pr-3')}>
                <div className="flex h-9 items-end pb-1 text-xs font-semibold text-text-secondary">{row.label}</div>
              </div>
            ) : (
              <ContextMenu items={buildEntryMenu(row.entry)}>
              <div
                data-active={row.entry.id === selectedEntryId}
                onClick={() => onSelectEntry(row.entry.id)}
                onMouseEnter={() => {
                  if (!hoverMarkUnread || row.entry.read) return
                  hoverTimer.current = setTimeout(() => {
                    if (onScrolledPast) onScrolledPast([row.entry.id])
                    else toggleState(row.entry, { read: true })
                  }, 233)
                }}
                onMouseLeave={() => { if (hoverTimer.current) clearTimeout(hoverTimer.current) }}
                className={clsx(
                  readableContentMaxWidth, 'pl-4 pr-3',
                  view === 'SocialMedia' && '@[700px]:pl-6 @[1024px]:pr-4',
                  'group/wrapper relative rounded-md duration-200 hover:bg-item-hover data-[active=true]:bg-item-active',
                )}
              >
                {view === 'SocialMedia'
                  ? <SocialMediaItem entry={row.entry} />
                  : <ListItem entry={row.entry} />}
                {/* hover 動作列（對應 EntryItemWrapper 的浮動工具列） */}
                <EntryHoverActions entry={row.entry} toggleState={toggleState} />
              </div>
              </ContextMenu>
            )}
          </div>
        )
      })}
    </div>
  )
}

/* hover 動作列（文案用 Folo entry_actions.*） */
function EntryHoverActions({ entry, toggleState }: {
  entry: EntrySummary
  toggleState: (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="pointer-events-none absolute right-2 top-2 z-[2] flex translate-y-1 items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 opacity-0 shadow-sm transition-all duration-200 group-hover/wrapper:pointer-events-auto group-hover/wrapper:translate-y-0 group-hover/wrapper:opacity-100">
      <MiniAction
        title={entry.starred ? t('entry_actions.unstar', { defaultValue: '取消收藏' }) : t('entry_actions.star')}
        onClick={(e) => { e.stopPropagation(); toggleState(entry, { starred: !entry.starred }) }}
      >
        {entry.starred ? <StarIcon className="size-3.5 text-amber-500" /> : <StarOutlineIcon className="size-3.5" />}
      </MiniAction>
      <MiniAction
        title={t('entry_actions.mark_as_read')}
        onClick={(e) => { e.stopPropagation(); toggleState(entry, { read: !entry.read }) }}
      >
        {entry.read ? <RoundOutlineIcon className="size-3.5" /> : <RoundIcon className="size-3.5" />}
      </MiniAction>
      {entry.url && (
        <MiniAction
          title={t('entry_actions.open_in_browser', { which: t('words.browser', { ns: 'common', defaultValue: '瀏覽器' }) })}
          onClick={(e) => { e.stopPropagation(); window.open(entry.url!, '_blank') }}
        >
          <WorldIcon className="size-3.5" />
        </MiniAction>
      )}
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
