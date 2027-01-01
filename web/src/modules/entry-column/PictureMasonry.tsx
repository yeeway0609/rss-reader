import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence } from 'motion/react'
import { useMasonry, usePositioner, useResizeObserver } from 'masonic'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import type { EntrySummary, MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { setEntryState } from '@/lib/entry-state'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import { SwipeMedia } from '@/components/ui/media/SwipeMedia'
import type { LightboxOrigin } from '@/components/ui/media/MediaLightbox'
import { photosForLightbox } from '@/components/ui/media/lightbox-photos'
import { MediaLightbox } from '@/lib/lazy'
import { SadIcon } from '@/components/icons'
import { useSettings } from '@/atoms/settings'
import { TitleMarquee } from '@/components/ui/marquee'
import { ContextMenu } from '@/components/ui/context-menu'
import { useEntryActions } from '@/modules/command/entry-actions'
import { EntryHoverActions } from './EntryHoverActions'
import { scrollElementIntoView } from './scroll-into-view'
import { useMobile } from '@/hooks/useMobile'

const breakpoints: [number, number][] = [
  [2048, 9], [1792, 8], [1536, 7], [1280, 6], [1024, 5], [768, 4], [512, 3], [0, 2],
]
const getCurrentColumn = (w: number) => breakpoints.find(([bp]) => w >= bp)?.[1] ?? 2

export const PICTURE_COLUMNS_RANGE = { desktop: [2, 8], mobile: [1, 3] } as const
export const pictureColumnsNow = { current: 0 }
const DESKTOP_GUTTER = 24
const MOBILE_GUTTER = 8
const CARD_FOOTER_HEIGHT = 58

/* masonic 把 render 當成「元件類型」用（createElement(render, …)）。
 * 若直接傳會隨 ratios／選取狀態改變身分的 useCallback，每次改變 React 都視為換了元件，
 * 整面卡片卸載重掛：輪播被打回第 1 張、拖到一半被中斷。
 * 所以 render 固定用這個元件，實際的渲染函式從 context 拿，改變時只會重新渲染 */
type RenderCardFn = (entry: EntrySummary, width: number) => ReactNode
const RenderCardContext = createContext<RenderCardFn>(() => null)
function MasonryCard({ data, width }: { index: number; data: EntrySummary; width: number }) {
  return useContext(RenderCardContext)(data, width)
}

const FIRST_SCREEN_READY_COUNTDOWN = 150

interface Props {
  entries: EntrySummary[]
  onOpen: (id: number) => void
  scrollElement?: HTMLDivElement | null
  selectedEntryId?: number | null
  onScrolledPast?: (ids: number[]) => void
  onRendered?: (ids: number[]) => void
  selectMode?: boolean
  selectedIds?: Set<number>
  onToggleSelect?: (id: number) => void
}

export function PictureMasonry({ entries, onOpen, scrollElement, selectedEntryId, onScrolledPast, onRendered, selectMode = false, selectedIds, onToggleSelect }: Props) {
  const { settings } = useSettings()
  const isMobile = useMobile()
  const GUTTER = isMobile ? MOBILE_GUTTER : DESKTOP_GUTTER
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [ratios, setRatios] = useState<Map<string, number>>(new Map())
  const [lightbox, setLightbox] = useState<{ entry: EntrySummary; index: number; origin: LightboxOrigin | null } | null>(null)
  const imageOnly = settings.pictureViewImageOnly
  const masonry = settings.pictureViewMasonry

  const [firstScreenReady, setFirstScreenReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setFirstScreenReady(true), FIRST_SCREEN_READY_COUNTDOWN)
    return () => clearTimeout(timer)
  }, [])

  const [containerTop, setContainerTop] = useState(0)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([e]) => {
      setWidth(e.contentRect.width)
      setContainerTop(el.offsetTop)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const reportRatio = useCallback((url: string, ratio: number) => {
    setRatios((prev) => {
      if (prev.has(url)) return prev
      const next = new Map(prev)
      next.set(url, ratio)
      return next
    })
  }, [])

  const columnCount = isMobile ? settings.pictureViewColumnsMobile : settings.pictureViewColumns !== 'auto'
    ? Number(settings.pictureViewColumns)
    : getCurrentColumn(width || window.innerWidth)
  pictureColumnsNow.current = columnCount
  const itemWidth = width ? Math.trunc(width - GUTTER * (columnCount - 1)) / columnCount : 0

  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [isScrolling, setIsScrolling] = useState(false)
  useEffect(() => {
    const el = scrollElement
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const container = containerRef.current
    const offset = container ? container.offsetTop : 0
    let frame = 0
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          setScrollTop(el.scrollTop - offset)
        })
      }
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
      cancelAnimationFrame(frame)
    }
  }, [scrollElement])

  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const onRenderedRef = useRef(onRendered)
  onRenderedRef.current = onRendered
  const onScrolledPastRef = useRef(onScrolledPast)
  onScrolledPastRef.current = onScrolledPast
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen
  const onVideoStart = useCallback((id: number) => onScrolledPastRef.current?.([id]), [])
  const renderedIds = useRef(new Set<number>())

  const hasViewport = viewportHeight > 0
  const intersectionObserver = useMemo(() => {
    const root = scrollElement
    if (!root || !hasViewport) return null
    return new IntersectionObserver(
      (obsEntries) => {
        const ids: number[] = []
        for (const oe of obsEntries) {
          // isConnected：masonic 虛擬化卸載節點時 IO 會補發一次 rect 全 0 的事件，
          // 沒這個判斷會把「只是被回收」的項目誤標已讀
          if (!oe.target.isConnected) continue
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
  }, [scrollElement, hasViewport])
  useEffect(() => () => intersectionObserver?.disconnect(), [intersectionObserver])

  const itemRefs = useRef(new Map<number, HTMLElement>())
  /* 每次 render 都給新函式的話，React 會先用 null 再用元素
   * 各呼叫一次，等於每張卡、每個捲動 frame 都對 IntersectionObserver unobserve＋observe 一輪
   * （observe 還會補發一次回呼） */
  const registerRef = useMemo(() => {
    const register = (entryId: number, el: HTMLElement | null) => {
      if (el) {
        itemRefs.current.set(entryId, el)
        intersectionObserver?.observe(el)
        if (onRenderedRef.current && !renderedIds.current.has(entryId)) {
          const entry = entriesRef.current.find((e) => e.id === entryId)
          if (entry && !entry.read) {
            renderedIds.current.add(entryId)
            onRenderedRef.current([entryId])
          }
        }
      } else {
        const prev = itemRefs.current.get(entryId)
        if (prev) intersectionObserver?.unobserve(prev)
        itemRefs.current.delete(entryId)
      }
    }
    const callbacks = new Map<number, (el: HTMLElement | null) => void>()
    return (entryId: number) => {
      let callback = callbacks.get(entryId)
      if (!callback) {
        callback = (el) => register(entryId, el)
        callbacks.set(entryId, callback)
      }
      return callback
    }
  }, [intersectionObserver])

  const openLightbox = useCallback((entry: EntrySummary, index = 0) => {
    if (entry.media.length && !entry.media.some((m) => m.type === 'photo')) {
      onOpenRef.current(entry.id)
      return
    }
    const el = itemRefs.current.get(entry.id)
    const rect = el?.getBoundingClientRect()
    setLightbox({
      entry,
      index,
      origin: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    })
    onScrolledPastRef.current?.([entry.id])
  }, [])

  /* 列表「非附加式」變動（切換訂閱源、未讀過濾移除項目）時 positioner 的 index→位置快取會失效，
   * 用 resetKey 強制重建；單純往後加頁（無限捲動）不重建 */
  const prevIdsRef = useRef<number[]>([])
  const resetKeyRef = useRef(0)
  const ids = entries.map((e) => e.id)
  const isAppendOnly = prevIdsRef.current.length <= ids.length &&
    prevIdsRef.current.every((id, i) => ids[i] === id)
  if (!isAppendOnly) resetKeyRef.current++
  prevIdsRef.current = ids
  const positioner = usePositioner(
    { width: width || 1, columnWidth: itemWidth || 1, columnGutter: GUTTER, columnCount },
    [resetKeyRef.current],
  )
  const masonicResizeObserver = useResizeObserver(positioner)

  const renderCard = useCallback<RenderCardFn>((entry, cardWidth) => (
    <PictureWaterFallItem
      entry={entry}
      itemWidth={cardWidth}
      masonry
      ratio={ratios.get(entry.media.find((m) => m.type === 'photo')?.url ?? entry.image ?? '')}
      onReportRatio={reportRatio}
      onOpenLightbox={openLightbox}
      onVideoStart={onVideoStart}
      imageOnly={imageOnly}
      isActive={entry.id === selectedEntryId}
      selectMode={selectMode}
      isSelected={!!selectedIds?.has(entry.id)}
      onToggleSelect={onToggleSelect}
      className={cn(firstScreenReady ? 'opacity-100' : 'opacity-0', 'transition-opacity duration-200')}
      registerRef={registerRef(entry.id)}
    />
  ), [ratios, reportRatio, openLightbox, onVideoStart, imageOnly, registerRef, selectedEntryId, firstScreenReady, selectMode, selectedIds, onToggleSelect])

  const masonryElement = useMasonry<EntrySummary>({
    positioner,
    resizeObserver: masonicResizeObserver,
    items: entries,
    itemKey: (item) => item?.id,
    height: viewportHeight,
    scrollTop: Math.max(0, scrollTop),
    isScrolling,
    overscanBy: 2,
    render: MasonryCard,
  })

  const gridRows = useMemo(() => {
    if (masonry) return []
    const out: EntrySummary[][] = []
    for (let i = 0; i < entries.length; i += columnCount) out.push(entries.slice(i, i + columnCount))
    return out
  }, [masonry, entries, columnCount])

  const gridRowHeight = (itemWidth || 1) + (imageOnly ? 0 : CARD_FOOTER_HEIGHT)
  const gridVirtualizer = useVirtualizer({
    count: gridRows.length,
    getScrollElement: () => scrollElement ?? null,
    estimateSize: () => gridRowHeight,
    overscan: 5,
    gap: GUTTER,
    scrollMargin: containerTop,
  })

  /* masonic 的排版位置只對「已排過版」的項目有效，量 DOM 比較可靠 */
  const prevSelectedRef = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    const prev = prevSelectedRef.current
    prevSelectedRef.current = selectedEntryId
    if (prev === undefined || prev === selectedEntryId || selectedEntryId == null || !scrollElement) return
    const el = itemRefs.current.get(selectedEntryId)
    if (el) scrollElementIntoView(scrollElement, el, GUTTER / 2)
  }, [selectedEntryId, scrollElement, GUTTER])

  return (
    <div ref={containerRef} className="mx-4 select-none pt-4">
      {width > 0 && masonry && (
        <RenderCardContext.Provider value={renderCard}>{masonryElement}</RenderCardContext.Provider>
      )}
      {width > 0 && !masonry && (
        <div className="relative w-full" style={{ height: gridVirtualizer.getTotalSize() }}>
          {gridVirtualizer.getVirtualItems().map((vi) => (
            <div
              key={vi.key}
              className="absolute left-0 top-0 flex w-full items-start"
              style={{
                gap: GUTTER,
                transform: `translateY(${vi.start - gridVirtualizer.options.scrollMargin}px)`,
              }}
            >
              {gridRows[vi.index]?.map((entry) => (
                <div key={entry.id} className="min-w-0 shrink-0" style={{ width: itemWidth }}>
                <PictureWaterFallItem
                  entry={entry}
                  itemWidth={itemWidth}
                  masonry={false}
                  ratio={ratios.get(entry.media.find((m) => m.type === 'photo')?.url ?? entry.image ?? '')}
                  onReportRatio={reportRatio}
                  onOpenLightbox={openLightbox}
                  onVideoStart={onVideoStart}
                  imageOnly={imageOnly}
                  isActive={entry.id === selectedEntryId}
                  selectMode={selectMode}
                  isSelected={!!selectedIds?.has(entry.id)}
                  onToggleSelect={onToggleSelect}
                  className={cn(firstScreenReady ? 'opacity-100' : 'opacity-0', 'transition-opacity duration-200')}
                  registerRef={registerRef(entry.id)}
                />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {lightbox && (
        <MediaLightbox
          {...(lightbox.entry.media.length
            ? photosForLightbox(lightbox.entry.media, lightbox.index)
            : { media: lightbox.entry.image ? [{ url: lightbox.entry.image, type: 'photo' }] : [], initialIndex: 0 })}
          title={lightbox.entry.title}
          entryUrl={lightbox.entry.url}
          origin={lightbox.origin}
          onOpenEntry={() => { setLightbox(null); onOpen(lightbox.entry.id) }}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  )
}

const PictureWaterFallItem = memo(function PictureWaterFallItem({ entry, itemWidth, masonry, ratio, onReportRatio, onOpenLightbox, onVideoStart, imageOnly, isActive, selectMode, isSelected, onToggleSelect, className, registerRef }: {
  entry: EntrySummary
  itemWidth: number
  masonry: boolean
  ratio: number | undefined
  onReportRatio: (url: string, ratio: number) => void
  onOpenLightbox: (entry: EntrySummary, index: number) => void
  onVideoStart: (id: number) => void
  imageOnly: boolean
  isActive?: boolean
  selectMode?: boolean
  isSelected?: boolean
  onToggleSelect?: (id: number) => void
  className?: string
  registerRef: (el: HTMLElement | null) => void
}) {
  const media = entry.media.length ? entry.media : (entry.image ? [{ url: entry.image, type: 'photo' as const }] : [])
  const firstPhoto = media.find((m) => m.type === 'photo')?.url
  const [slide, setSlide] = useState(0)
  const onPreview = useCallback((_media: MediaItem[], index?: number) => onOpenLightbox(entry, index ?? 0), [onOpenLightbox, entry])
  const startVideo = useCallback(() => onVideoStart(entry.id), [onVideoStart, entry.id])
  const mediaLink = getMediaPermalink(entry.url, media[slide], slide)
  const mediaHeight = masonry
    ? (firstPhoto || media.length ? itemWidth / (ratio ?? 1) : undefined)
    : itemWidth

  const queryClient = useQueryClient()
  const { buildEntryMenu } = useEntryActions()
  const toggleState = (e: EntrySummary, state: { read?: boolean; starred?: boolean }) =>
    setEntryState(queryClient, e.id, state)
  const [showAction, setShowAction] = useState(false)
  const { t } = useTranslation()
  const isMobile = useMobile()

  return (
    <ContextMenu items={() => buildEntryMenu(entry, { mediaCard: true })}>
    <div
      ref={registerRef}
      data-entry-id={entry.id}
      className={cn(
        'group group/wrapper relative select-none rounded-md',
        (isActive || isSelected) && 'ring-2 ring-accent ring-offset-2 ring-offset-background',
        className,
      )}
      onMouseEnter={() => { if (!isMobile) setShowAction(true) }}
      onMouseLeave={(e) => {
        const { relatedTarget, currentTarget } = e
        if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
        setShowAction(false)
      }}
    >
      {media.length > 0 ? (
        <div className="group/media relative" style={{ height: mediaHeight }}>
          <SwipeMedia
            media={media}
            className={cn(
              'size-full rounded-md [&_img]:rounded-md',
              'after:pointer-events-none after:absolute after:inset-0 after:z-[1] after:rounded-md after:bg-transparent after:transition-colors after:duration-300 group-hover:after:bg-black/20 has-data-playing:after:hidden',
            )}
            imgClassName="object-cover"
            fitContainer
            onPreview={onPreview}
            onMediaLoad={onReportRatio}
            onSlideChange={setSlide}
            onVideoStart={startVideo}
          />
          {media.length > 1 && (
            <div className="absolute bottom-2 left-2 z-[2] flex items-center gap-1 group-has-data-playing/media:hidden">
              <div className="rounded-md bg-black/50 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">
                {slide + 1}/{media.length}
              </div>
              {mediaLink && <CopyMediaLinkButton url={mediaLink} />}
            </div>
          )}
          {selectMode && (
            <SelectCheckbox
              checked={!!isSelected}
              onToggle={() => onToggleSelect?.(entry.id)}
            />
          )}
          <AnimatePresence>
            {showAction && (
              <EntryHoverActions
                key="hover-actions"
                entry={entry}
                toggleState={toggleState}
                actionIds={['copyLink', 'markRead', 'star', 'openInNewTab']}
              />
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="center aspect-video flex-col gap-1 rounded-md bg-material-medium text-xs text-text-secondary">
          <SadIcon className="size-6" />
          {t('lite.entry.no_media')}
        </div>
      )}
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
})

/* 單張媒體的永久連結：目前只有 X 的貼文網址有這種格式（<status>/photo/N、<status>/video/N，
 * N 從 1 起算、照貼文內的媒體順序） */
function getMediaPermalink(entryUrl: string | null | undefined, media: MediaItem | undefined, index: number) {
  if (!entryUrl || !media) return null
  const status = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+\/status\/\d+)/.exec(entryUrl)
  if (!status) return null
  return `https://x.com/${status[1]}/${media.type}/${index + 1}`
}

function CopyMediaLinkButton({ url }: { url: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      title={t('lite.entry.copy_media_link')}
      aria-label={t('lite.entry.copy_media_link')}
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        navigator.clipboard.writeText(url)
        toast.success(t('lite.entry.media_link_copied'))
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="flex size-5 items-center justify-center rounded-md bg-black/50 text-white transition-colors hover:bg-black/70"
    >
      <span className="icon-[mingcute--link-line] size-3.5" />
    </button>
  )
}

function SelectCheckbox({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        onToggle()
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        'absolute left-2 top-2 z-[3] flex size-6 items-center justify-center rounded-full border-2 transition-colors',
        checked
          ? 'border-accent bg-accent text-white'
          : 'border-white/90 bg-black/30 text-transparent hover:bg-black/50',
      )}
    >
      <span className="icon-[mingcute--check-line] size-3.5" />
    </button>
  )
}
