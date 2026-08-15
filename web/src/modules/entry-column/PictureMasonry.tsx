// 對應 Folo Items/picture-masonry.tsx + picture-item.tsx
// 佈局引擎用 Folo 同款 masonic（虛擬化，數千項不掉幀）；捲動容器綁自家的 div
// （Folo 在 packages/internal/components 也是 vendor 了 masonic 來綁自訂 ScrollArea）
// 媒體用 SwipeMedia（embla 滾輪切換、影片 hover 播放）；支援網格模式（pictureViewMasonry off）
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMasonry, usePositioner, useResizeObserver } from 'masonic'
import { useQueryClient } from '@tanstack/react-query'
import { api, type EntrySummary, type MediaItem } from '../../api'
import { cn } from '../../lib/cn'
import { FeedIcon } from '../feed/feed-icon'
import { RelativeTime } from '../../components/ui/datetime'
import { SwipeMedia } from '../../components/ui/media/SwipeMedia'
import { MediaLightbox, type LightboxOrigin } from '../../components/ui/media/MediaLightbox'
import { SadIcon } from '../../components/icons'
import { useSettings } from '../../atoms/settings'
import { TitleMarquee } from '../../components/ui/marquee'
import { ContextMenu } from '../../components/ui/context-menu'
import { useEntryActions } from '../command/entry-actions'
import { EntryHoverActions } from './EntryHoverActions'

/* packages/internal/components/src/ui/masonry/utils.ts 的欄數斷點 */
const breakpoints: [number, number][] = [
  [2048, 9], [1792, 8], [1536, 7], [1280, 6], [1024, 5], [768, 4], [512, 3], [0, 2],
]
const getCurrentColumn = (w: number) => breakpoints.find(([bp]) => w >= bp)?.[1] ?? 2
const GUTTER = 24

interface Props {
  entries: EntrySummary[]
  onOpen: (id: number) => void
  scrollElement?: HTMLDivElement | null
  onScrolledPast?: (ids: number[]) => void
  onRendered?: (ids: number[]) => void
}

export function PictureMasonry({ entries, onOpen, scrollElement, onScrolledPast, onRendered }: Props) {
  const { settings } = useSettings()
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [ratios, setRatios] = useState<Map<string, number>>(new Map())
  const [lightbox, setLightbox] = useState<{ entry: EntrySummary; index: number; origin: LightboxOrigin | null } | null>(null)
  const imageOnly = settings.pictureViewImageOnly
  const masonry = settings.pictureViewMasonry

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const reportRatio = useCallback((url: string, ratio: number) => {
    setRatios((prev) => {
      if (prev.has(url)) return prev // 比例以第一次量到的為準，避免 reflow 抖動
      const next = new Map(prev)
      next.set(url, ratio)
      return next
    })
  }, [])

  const columnCount = settings.pictureViewColumns !== 'auto'
    ? Number(settings.pictureViewColumns)
    : getCurrentColumn(width || window.innerWidth)
  const itemWidth = width ? Math.trunc(width - GUTTER * (columnCount - 1)) / columnCount : 0

  /* 追蹤自家捲動容器的 scrollTop / 高度 / isScrolling，餵給 masonic */
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [isScrolling, setIsScrolling] = useState(false)
  useEffect(() => {
    const el = scrollElement
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const container = containerRef.current
    const offset = container ? container.offsetTop : 0
    const onScroll = () => {
      setScrollTop(el.scrollTop - offset)
      setIsScrolling(true)
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setIsScrolling(false), 150)
    }
    const ro = new ResizeObserver(() => setViewportHeight(el.clientHeight))
    ro.observe(el)
    setViewportHeight(el.clientHeight)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      ro.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [scrollElement])

  /* 渲染即標已讀 / 滾動即標已讀共用的批次器 refs（虛擬化下項目隨捲動掛載/卸載） */
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const onRenderedRef = useRef(onRendered)
  onRenderedRef.current = onRendered
  const onScrolledPastRef = useRef(onScrolledPast)
  onScrolledPastRef.current = onScrolledPast
  const renderedIds = useRef(new Set<number>())

  const intersectionObserver = useMemo(() => {
    const root = scrollElement
    if (!root) return null
    return new IntersectionObserver(
      (obsEntries) => {
        const ids: number[] = []
        for (const oe of obsEntries) {
          if (!oe.isIntersecting && oe.boundingClientRect.bottom < root.getBoundingClientRect().top) {
            const id = Number((oe.target as HTMLElement).dataset.entryId)
            const entry = entriesRef.current.find((e) => e.id === id)
            if (entry && !entry.read) ids.push(id)
          }
        }
        if (ids.length) onScrolledPastRef.current?.(ids)
      },
      { root, threshold: 0 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollElement, viewportHeight > 0])
  useEffect(() => () => intersectionObserver?.disconnect(), [intersectionObserver])

  const itemRefs = useRef(new Map<number, HTMLElement>())
  const registerRef = useCallback((entryId: number) => (el: HTMLElement | null) => {
    if (el) {
      itemRefs.current.set(entryId, el)
      intersectionObserver?.observe(el)
      // 渲染即標已讀：項目實際掛載（虛擬化下＝進入視野附近）才標
      if (onRenderedRef.current && !renderedIds.current.has(entryId)) {
        const entry = entriesRef.current.find((e) => e.id === entryId)
        if (entry && !entry.read) {
          renderedIds.current.add(entryId)
          onRenderedRef.current([entryId])
        }
      }
    } else {
      itemRefs.current.delete(entryId)
    }
  }, [intersectionObserver])

  const openLightbox = useCallback((entry: EntrySummary, index = 0) => {
    const el = itemRefs.current.get(entry.id)
    const rect = el?.getBoundingClientRect()
    setLightbox({
      entry,
      index,
      origin: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    })
    onScrolledPastRef.current?.([entry.id])
  }, [])

  /* masonic：positioner 依寬度/欄數重建，resizeObserver 追蹤項目高度變化（圖片載入撐開） */
  const positioner = usePositioner(
    { width: width || 1, columnWidth: itemWidth || 1, columnGutter: GUTTER, columnCount },
    [entries.length === 0 ? 0 : 1],
  )
  const masonicResizeObserver = useResizeObserver(positioner)

  const renderCard = useCallback(({ data: entry, width: cardWidth }: { index: number; data: EntrySummary; width: number }) => (
    <PictureWaterFallItem
      entry={entry}
      itemWidth={cardWidth}
      masonry
      ratio={ratios.get(entry.media.find((m) => m.type === 'photo')?.url ?? entry.image ?? '')}
      onReportRatio={reportRatio}
      onPreview={(_media, index) => openLightbox(entry, index ?? 0)}
      imageOnly={imageOnly}
      registerRef={registerRef(entry.id)}
    />
  ), [ratios, reportRatio, openLightbox, imageOnly, registerRef])

  const masonryElement = useMasonry<EntrySummary>({
    positioner,
    resizeObserver: masonicResizeObserver,
    items: entries,
    itemKey: (item) => item?.id,
    height: viewportHeight,
    scrollTop: Math.max(0, scrollTop),
    isScrolling,
    overscanBy: 2,
    render: renderCard,
  })

  /* 網格模式（pictureViewMasonry off）：固定方形、無虛擬化 */
  const gridColumns = useMemo(() => {
    if (masonry) return []
    const cols: EntrySummary[][] = Array.from({ length: columnCount }, () => [])
    entries.forEach((e, i) => cols[i % columnCount].push(e))
    return cols
  }, [entries, columnCount, masonry])

  return (
    <div ref={containerRef} className="mx-4 pt-4">
      {width > 0 && masonry && masonryElement}
      {width > 0 && !masonry && (
        <div className="flex items-start" style={{ gap: GUTTER }}>
          {gridColumns.map((col, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col" style={{ gap: GUTTER }}>
              {col.map((entry) => (
                <PictureWaterFallItem
                  key={entry.id}
                  entry={entry}
                  itemWidth={itemWidth}
                  masonry={false}
                  ratio={ratios.get(entry.media.find((m) => m.type === 'photo')?.url ?? entry.image ?? '')}
                  onReportRatio={reportRatio}
                  onPreview={(_media, index) => openLightbox(entry, index ?? 0)}
                  imageOnly={imageOnly}
                  registerRef={registerRef(entry.id)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      {lightbox && (
        <MediaLightbox
          media={lightbox.entry.media.length ? lightbox.entry.media : (lightbox.entry.image ? [{ url: lightbox.entry.image, type: 'photo' }] : [])}
          index={lightbox.index}
          title={lightbox.entry.title}
          entryUrl={lightbox.entry.url}
          origin={lightbox.origin}
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onOpenEntry={() => { setLightbox(null); onOpen(lightbox.entry.id) }}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  )
}

/* 對應 picture-item.tsx 的 PictureWaterFallItem：SwipeMedia + GridItemFooter */
function PictureWaterFallItem({ entry, itemWidth, masonry, ratio, onReportRatio, onPreview, imageOnly, registerRef }: {
  entry: EntrySummary
  itemWidth: number
  masonry: boolean
  ratio: number | undefined
  onReportRatio: (url: string, ratio: number) => void
  onPreview: (media: MediaItem[], index?: number) => void
  imageOnly: boolean
  registerRef: (el: HTMLElement | null) => void
}) {
  const media = entry.media.length ? entry.media : (entry.image ? [{ url: entry.image, type: 'photo' as const }] : [])
  const firstPhoto = media.find((m) => m.type === 'photo')?.url
  const [slide, setSlide] = useState(0)
  const mediaHeight = masonry
    ? (firstPhoto || media.length ? itemWidth / (ratio ?? 1) : undefined)
    : itemWidth // 網格模式固定方形

  /* hover 工具列 / 右鍵選單（對應 Folo EntryItemWrapper 的 ActionBar + context menu） */
  const queryClient = useQueryClient()
  const { buildEntryMenu } = useEntryActions()
  const toggleState = (e: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    api.setState(e.id, state).then(() => queryClient.invalidateQueries())

  return (
    <ContextMenu items={buildEntryMenu(entry)}>
    <div ref={registerRef} data-entry-id={entry.id} className="group group/wrapper relative rounded-md">
      {media.length > 0 ? (
        <div className="relative" style={{ height: mediaHeight }}>
          <SwipeMedia
            media={media}
            className={cn(
              'size-full rounded-md [&_img]:rounded-md',
              'after:pointer-events-none after:absolute after:inset-0 after:z-[1] after:rounded-md after:bg-transparent after:transition-colors after:duration-300 group-hover:after:bg-black/20',
            )}
            imgClassName="object-cover"
            fitContainer
            onPreview={onPreview}
            onMediaLoad={onReportRatio}
            onSlideChange={setSlide}
          />
          {media.length > 1 && (
            // hover 時淡出，避免和工具列重疊
            <div className="absolute right-2 top-2 z-[2] rounded-md bg-black/50 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white duration-200 group-hover/wrapper:opacity-0">
              {slide + 1}/{media.length}
            </div>
          )}
          <EntryHoverActions entry={entry} toggleState={toggleState} moreItems={buildEntryMenu(entry)} />
        </div>
      ) : (
        <div className="center aspect-video flex-col gap-1 rounded-md bg-material-medium text-xs text-text-secondary">
          <SadIcon className="size-6" />
          沒有可顯示的媒體
        </div>
      )}
      {/* GridItemFooter（pictureViewImageOnly 時隱藏） */}
      {!imageOnly && (
        <div className="relative cursor-pointer px-2 text-sm" onClick={() => onPreview(media, 0)}>
          <div className="flex items-center">
            <div className={cn('mr-1 size-1.5 shrink-0 self-center rounded-full bg-accent duration-200', !!entry.read && 'mr-0 w-0')} />
            <div className="relative mb-1 mt-1.5 flex w-full items-center gap-1 truncate font-medium">
              <TitleMarquee className="min-w-0 grow">{entry.title}</TitleMarquee>
            </div>
          </div>
          <div className="flex items-center gap-1 truncate text-[13px]">
            <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} image={entry.feedImage} size={18} noMargin className="flex" />
            <span className="min-w-0 truncate pl-1">{entry.feedTitle}</span>
            <span className="text-zinc-500">·</span>
            <span className="shrink-0 text-zinc-500"><RelativeTime date={entry.publishedAt} /></span>
          </div>
        </div>
      )}
    </div>
    </ContextMenu>
  )
}
