// 對應 Folo modules/entry-column/index.tsx + list.tsx + layouts/EntryListHeader.tsx
import { useCallback, useEffect, useMemo, useRef } from 'react'
import clsx from 'clsx'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { api, type EntrySummary, type Feed, type Selection } from '../../api'
import { getView, readableContentMaxWidth } from '../../constants/views'
import { nav } from '../../nav'
import { useSettings } from '../../settings'
import {
  CheckCircleIcon, RefreshIcon, RoundIcon, RoundOutlineIcon, StarIcon, StarOutlineIcon, WorldIcon,
} from '../../components/icons'
import { Tooltip } from '../../components/ui/primitives'
import { ListItem } from './templates/ListItemTemplate'
import { SocialMediaItem } from './items/SocialMediaItem'
import { PictureMasonry } from './PictureMasonry'

const PAGE_SIZE = 60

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
  const queryClient = useQueryClient()
  const { settings, set } = useSettings()
  const view = getView(selection.view)
  const scrollRef = useRef<HTMLDivElement>(null)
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
    ? '星標'
    : selection.feedId
      ? feeds.find((f) => f.id === selection.feedId)?.title ?? '訂閱'
      : selection.folder ?? view.label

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
  }, [view.gridMode, entriesQuery])

  return (
    <div className="relative flex h-full flex-1 flex-col">
      {/* EntryListHeader */}
      <div className={clsx('flex w-full flex-col border-b border-border pr-2.5 pt-2', 'h-[calc(3.25rem+1px)]',
        selection.view === 'SocialMedia' ? 'px-5' : 'pl-7')}>
        <div className="flex w-full justify-between">
          <div className="flex min-w-0 items-center break-all text-lg font-bold leading-tight">
            <span className="truncate">{headerTitle}</span>
          </div>
          <div className="relative z-[1] flex items-center gap-2 self-baseline text-text-secondary">
            <HeaderButton title="重新整理" onClick={() => refreshMutation.mutate()}>
              <RefreshIcon className={clsx('size-4', refreshMutation.isPending && 'animate-spin')} />
            </HeaderButton>
            <HeaderButton title={unreadOnly ? '顯示全部' : '只看未讀 (u)'} onClick={() => set('unreadOnly', !unreadOnly)}>
              {unreadOnly ? <RoundIcon className="size-4" /> : <RoundOutlineIcon className="size-4" />}
            </HeaderButton>
            <HeaderButton title="全部標為已讀" onClick={() => markAllMutation.mutate()}>
              <CheckCircleIcon className="size-4" />
            </HeaderButton>
          </div>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {entriesQuery.isLoading ? (
          <p className="p-6 text-sm text-text-tertiary">載入中…</p>
        ) : entries.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-text-tertiary">
            <span className="text-4xl">🧡</span>
            <p className="text-sm">{unreadOnly ? '沒有未讀項目' : '這裡還沒有內容'}</p>
          </div>
        ) : view.gridMode ? (
          <PictureMasonry
            entries={entries}
            onOpen={onSelectEntry}
            scrollRef={scrollRef}
            onScrolledPast={settings.scrollMarkUnread ? markScrolledPast : undefined}
          />
        ) : (
          <EntryList
            entries={entries}
            view={selection.view}
            scrollRef={scrollRef}
            selectedEntryId={selectedEntryId}
            onSelectEntry={onSelectEntry}
            hasNextPage={!!entriesQuery.hasNextPage}
            fetchNextPage={() => entriesQuery.fetchNextPage()}
            isFetchingNextPage={entriesQuery.isFetchingNextPage}
            onScrolledPast={settings.scrollMarkUnread ? markScrolledPast : undefined}
            groupByDate={settings.groupByDate}
            hoverMarkUnread={settings.hoverMarkUnread}
          />
        )}
      </div>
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
  entries, view, scrollRef, selectedEntryId, onSelectEntry,
  hasNextPage, fetchNextPage, isFetchingNextPage, onScrolledPast, groupByDate, hoverMarkUnread,
}: {
  entries: EntrySummary[]
  view: string
  scrollRef: React.RefObject<HTMLDivElement | null>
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

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.type === 'date' ? 36 : 112),
    overscan: 5,
    gap: view === 'SocialMedia' ? 10 : 0,
  })

  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    const last = virtualItems[virtualItems.length - 1]
    if (last && last.index >= rows.length - 5 && hasNextPage && !isFetchingNextPage) fetchNextPage()
  }, [virtualItems, rows.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  /* 滾動即標已讀：捲出視野頂端的未讀項目 */
  useEffect(() => {
    if (!onScrolledPast) return
    const el = scrollRef.current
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
  }, [onScrolledPast, rows, virtualizer, scrollRef])

  const toggleState = (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    api.setState(entry.id, state).then(() => queryClient.invalidateQueries())

  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  return (
    <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
      {virtualItems.map((vi) => {
        const row = rows[vi.index]
        if (!row) return null
        return (
          <div
            key={row.key}
            data-index={vi.index}
            ref={virtualizer.measureElement}
            className="absolute left-0 top-0 w-full"
            style={{ transform: `translateY(${vi.start}px)` }}
          >
            {row.type === 'date' ? (
              <div className={clsx(readableContentMaxWidth, 'pl-4 pr-3')}>
                <div className="flex h-9 items-end pb-1 text-xs font-semibold text-text-secondary">{row.label}</div>
              </div>
            ) : (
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
                  'group/wrapper relative rounded-md duration-200 hover:bg-item-hover data-[active=true]:bg-item-active',
                )}
              >
                {view === 'SocialMedia'
                  ? <SocialMediaItem entry={row.entry} />
                  : <ListItem entry={row.entry} />}
                {/* hover 動作列（對應 EntryItemWrapper 的浮動工具列） */}
                <div className="absolute right-2 top-2 z-[2] hidden items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 shadow-sm group-hover/wrapper:flex">
                  <MiniAction
                    title={row.entry.starred ? '取消星標 (s)' : '星標 (s)'}
                    onClick={(e) => { e.stopPropagation(); toggleState(row.entry, { starred: !row.entry.starred }) }}
                  >
                    {row.entry.starred ? <StarIcon className="size-3.5 text-amber-500" /> : <StarOutlineIcon className="size-3.5" />}
                  </MiniAction>
                  <MiniAction
                    title={row.entry.read ? '標為未讀 (m)' : '標為已讀 (m)'}
                    onClick={(e) => { e.stopPropagation(); toggleState(row.entry, { read: !row.entry.read }) }}
                  >
                    {row.entry.read ? <RoundOutlineIcon className="size-3.5" /> : <RoundIcon className="size-3.5" />}
                  </MiniAction>
                  {row.entry.url && (
                    <MiniAction title="開啟原文 (v)" onClick={(e) => { e.stopPropagation(); window.open(row.entry.url!, '_blank') }}>
                      <WorldIcon className="size-3.5" />
                    </MiniAction>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}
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
