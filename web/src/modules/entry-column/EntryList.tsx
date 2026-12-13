import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import i18next from 'i18next'
import { useQueryClient } from '@tanstack/react-query'
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { AnimatePresence } from 'motion/react'
import type { EntrySummary } from '@/api'
import { readableContentMaxWidth } from '@/constants/views'
import { isManuallyUnread, setEntryState } from '@/lib/entry-state'
import { useSettings } from '@/atoms/settings'
import { ContextMenu } from '@/components/ui/context-menu'
import { useMobile } from '@/hooks/useMobile'
import { useEventCallback } from '@/hooks/useEventCallback'
import { useEntryActions } from '@/modules/command/entry-actions'
import { useEntryTranslationVersion } from '@/lib/translation'
import { scrollRangeIntoView } from './scroll-into-view'
import { EntryHoverActions } from './EntryHoverActions'
import { ListItem } from './templates/ListItemTemplate'
import { SocialMediaItem } from './items/SocialMediaItem'

type DisplayRow =
  | { type: 'date'; label: string; key: string }
  | { type: 'entry'; entry: EntrySummary; key: string }

function dateLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(today) - startOfDay(d)) / 86400000)
  if (diffDays === 0) return i18next.t('time.today', { ns: 'common' })
  if (diffDays === 1) return i18next.t('time.yesterday', { ns: 'common' })
  return d.toLocaleDateString(i18next.language, { month: 'long', day: 'numeric' })
}

/* 對應 list.tsx：@tanstack/react-virtual 動態高度虛擬列表 */
export function EntryList({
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
    // 量到的高度要跟著「那一列」而不是索引：預設用索引當 key，列表一變動（新文章進來、移除一列）
    // 同一個 DOM 節點換了索引卻不會重量，就會沿用原本在那個位置的列的高度，有大縮圖的列跟下一列疊在一起
    getItemKey: (i) => rows[i]?.key ?? i,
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

  /* 鍵盤切換文章時，把選中列帶進視野（見 scroll-into-view.ts） */
  const prevSelectedRef = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    const prev = prevSelectedRef.current
    prevSelectedRef.current = selectedEntryId
    // 首次掛載不捲：那一刻要留給捲動位置記憶還原
    if (prev === undefined || prev === selectedEntryId || selectedEntryId == null || !scrollElement) return
    const index = rows.findIndex((r) => r.type === 'entry' && r.entry.id === selectedEntryId)
    const m = index >= 0 ? virtualizer.measurementsCache[index] : undefined
    if (!m) return
    // 日期分組時上緣要多留一個 sticky 日期標題的高度，否則會被壓住
    scrollRangeIntoView(scrollElement, m.start, m.end, groupByDate ? 44 : 8)
  }, [selectedEntryId, rows, virtualizer, scrollElement, groupByDate])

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

  const translatable = view === 'SocialMedia'
  const { settings: { toolbarMain } } = useSettings()
  // 社群貼文的 hover 列不放複製連結（收在 ⋯ 裡）；文章列表照閱讀面板的自訂工具列
  const hoverActionIds = useMemo(
    () => (translatable ? toolbarMain.filter((id) => id !== 'copyLink') : undefined),
    [translatable, toolbarMain],
  )
  // 列是 memo 的：傳進去的 callback 身分要穩定
  const selectEntry = useEventCallback(onSelectEntry)
  const scrolledPast = useEventCallback((ids: number[]) => onScrolledPast?.(ids))

  return (
    <div
      className="relative w-full select-none"
      // 對應 Folo list.tsx:80-84：攔下 ArrowUp/ArrowDown 的原生捲動，方向鍵交給自家 j/k 導航
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') e.preventDefault()
      }}
      style={{ height: virtualizer.getTotalSize() }}
    >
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
              <EntryRow
                entry={row.entry}
                view={view}
                isActive={row.entry.id === selectedEntryId}
                isFirstItem={vi.index === 0}
                onSelect={selectEntry}
                onScrolledPast={onScrolledPast ? scrolledPast : undefined}
                hoverMarkUnread={hoverMarkUnread}
                hoverActionIds={hoverActionIds}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/* 一列文章。hover 狀態放在列自己裡面：原本放在整個列表上，滑鼠移進任何一列
 * 就讓所有可見列（含 SocialMediaItem 的整段內文）一起重繪 */
const EntryRow = memo(function EntryRow({
  entry, view, isActive, isFirstItem, onSelect, onScrolledPast, hoverMarkUnread, hoverActionIds,
}: {
  entry: EntrySummary
  view: string
  isActive: boolean
  isFirstItem: boolean
  onSelect: (id: number) => void
  onScrolledPast?: (ids: number[]) => void
  hoverMarkUnread: boolean
  hoverActionIds: string[] | undefined
}) {
  const queryClient = useQueryClient()
  const toggleState = useCallback((e: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    setEntryState(queryClient, e.id, state), [queryClient])
  const { buildEntryMenu } = useEntryActions()
  // 社群貼文的選單有「翻譯／取消翻譯」，開關變動時要重算標籤
  useEntryTranslationVersion()
  const translatable = view === 'SocialMedia'
  // 手機沒有 hover：不掛 hover 工具列（改長按開選單）、不做滑過標已讀、不做雙擊開原文。
  // iOS 在 mouseover 讓畫面內容變化時會把第一下點擊當成 hover 吃掉，工具列一出現點文章就要點兩次
  const isMobile = useMobile()
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current) }, [])
  // 照 Folo EntryItemWrapper 的 showAction：hover 到哪列才「掛載」那列的工具列
  // （不能常駐渲染再用 CSS 藏：幾十列隱形 backdrop-blur/Radix 元件會拖垮 GPU）
  const [hovered, setHovered] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <ContextMenu items={() => buildEntryMenu(entry, { translatable })}>
      <div
        data-entry-id={entry.id}
        data-active={isActive}
        onClick={() => onSelect(entry.id)}
        // 對應 Folo layouts/EntryItemWrapper.tsx:114-125：雙擊列項直接開原文
        onDoubleClick={(e) => {
          if (isMobile) return
          e.preventDefault()
          e.stopPropagation()
          if (entry.url) window.open(entry.url, '_blank', 'noopener,noreferrer')
        }}
        onMouseEnter={() => {
          if (isMobile) return
          setHovered(true)
          if (!hoverMarkUnread || entry.read || isManuallyUnread(entry.id)) return
          hoverTimer.current = setTimeout(() => {
            if (onScrolledPast) onScrolledPast([entry.id])
            else toggleState(entry, { read: true })
          }, 233)
        }}
        onMouseLeave={(e) => {
          if (hoverTimer.current) clearTimeout(hoverTimer.current)
          const { relatedTarget, currentTarget } = e
          if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
          setHovered(false)
        }}
        className={clsx(
          readableContentMaxWidth, 'pl-4 pr-3',
          view === 'SocialMedia' && '@[700px]:pl-6 @[1024px]:pr-4',
          'group/wrapper relative rounded-md duration-200 hover:bg-item-hover data-[active=true]:bg-item-active',
        )}
      >
        {view === 'SocialMedia'
          ? <SocialMediaItem entry={entry} />
          : <ListItem entry={entry} />}
        {/* hover 動作列（對應 EntryItemWrapper 的浮動工具列，hover 才掛載）；
            AnimatePresence 讓進出有 opacity＋位移動畫 */}
        <AnimatePresence>
          {!isMobile && (hovered || menuOpen) && (
            <EntryHoverActions
              key="hover-actions"
              entry={entry}
              toggleState={toggleState}
              actionIds={hoverActionIds}
              moreItems={buildEntryMenu(entry, { translatable })}
              isFirstItem={isFirstItem}
              onMenuOpenChange={setMenuOpen}
              translatable={translatable}
            />
          )}
        </AnimatePresence>
      </div>
    </ContextMenu>
  )
})
