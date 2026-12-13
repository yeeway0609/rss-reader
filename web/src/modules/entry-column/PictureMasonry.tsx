// 對應 Folo Items/picture-masonry.tsx + picture-item.tsx
// 佈局引擎用 Folo 同款 masonic（虛擬化，數千項不掉幀）；捲動容器綁自家的 div
// （Folo 在 packages/internal/components 也是 vendor 了 masonic 來綁自訂 ScrollArea）
// 媒體用 SwipeMedia（embla 滾輪切換、影片 hover 播放）；支援網格模式（pictureViewMasonry off）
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
import { MediaLightbox } from '@/lib/lazy'
import { SadIcon } from '@/components/icons'
import { useSettings } from '@/atoms/settings'
import { TitleMarquee } from '@/components/ui/marquee'
import { ContextMenu } from '@/components/ui/context-menu'
import { useEntryActions } from '@/modules/command/entry-actions'
import { EntryHoverActions } from './EntryHoverActions'
import { scrollElementIntoView } from './scroll-into-view'
import { useMobile } from '@/hooks/useMobile'

/* packages/internal/components/src/ui/masonry/utils.ts 的欄數斷點 */
const breakpoints: [number, number][] = [
  [2048, 9], [1792, 8], [1536, 7], [1280, 6], [1024, 5], [768, 4], [512, 3], [0, 2],
]
const getCurrentColumn = (w: number) => breakpoints.find(([bp]) => w >= bp)?.[1] ?? 2

/** 欄數範圍：列表 toolbar 的放大／縮小鈕用 */
export const PICTURE_COLUMNS_RANGE = { desktop: [2, 8], mobile: [1, 3] } as const
/** 目前實際顯示的欄數。欄數設成「自動」時，toolbar 的放大／縮小鈕從這個數字開始加減 */
export const pictureColumnsNow = { current: 0 }
/* 手機版欄寬只有 ~170px，24px 間距太浪費 */
const DESKTOP_GUTTER = 24
const MOBILE_GUTTER = 8

/* masonic 把 render 當成「元件類型」用（createElement(render, …)）。
 * 若直接傳會隨 ratios／選取狀態改變身分的 useCallback，每次改變 React 都視為換了元件，
 * 整面卡片卸載重掛：輪播被打回第 1 張、拖到一半被中斷。
 * 所以 render 固定用這個元件，實際的渲染函式從 context 拿，改變時只會重新渲染 */
type RenderCardFn = (entry: EntrySummary, width: number) => ReactNode
const RenderCardContext = createContext<RenderCardFn>(() => null)
function MasonryCard({ data, width }: { index: number; data: EntrySummary; width: number }) {
  return useContext(RenderCardContext)(data, width)
}

/* 對應 Folo picture-masonry.tsx 的 FirstScreenReadyCountDown：首屏 150ms 淡入 */
const FIRST_SCREEN_READY_COUNTDOWN = 150

interface Props {
  entries: EntrySummary[]
  onOpen: (id: number) => void
  scrollElement?: HTMLDivElement | null
  /** 目前選取的文章 id：選中卡片加 ring 視覺（對應 Folo picture-item.tsx 的 isActive） */
  selectedEntryId?: number | null
  onScrolledPast?: (ids: number[]) => void
  onRendered?: (ids: number[]) => void
  /* ---- 多選模式（工具列的「選取」鈕開啟）----
   * 只加一顆角落勾選鈕，卡片其餘互動一律不動：照樣捲動、照樣左右滑看下一張、
   * 照樣點開 lightbox。選取不是一個把瀏覽鎖住的模式 */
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

  /* 首屏淡入（對應 Folo picture-masonry.tsx:259-268）：掛載 150ms 後才把卡片轉為可見 */
  const [firstScreenReady, setFirstScreenReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setFirstScreenReady(true), FIRST_SCREEN_READY_COUNTDOWN)
    return () => clearTimeout(timer)
  }, [])

  /* containerTop：容器在捲動內容裡的起點，網格模式的列虛擬化要用它當 scrollMargin */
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
      if (prev.has(url)) return prev // 比例以第一次量到的為準，避免 reflow 抖動
      const next = new Map(prev)
      next.set(url, ratio)
      return next
    })
  }, [])

  // 手機預設 2 欄（同 Folo App 的 EntryListContentPicture），欄數另外存，設定頁的欄數只管桌面
  const columnCount = isMobile ? settings.pictureViewColumnsMobile : settings.pictureViewColumns !== 'auto'
    ? Number(settings.pictureViewColumns)
    : getCurrentColumn(width || window.innerWidth)
  pictureColumnsNow.current = columnCount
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
    // 捲動事件一個 frame 可能來好幾次：每個 frame 最多更新一次 scrollTop（每次更新 masonic 都要重排可見卡片）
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollElement, viewportHeight > 0])
  useEffect(() => () => intersectionObserver?.disconnect(), [intersectionObserver])

  const itemRefs = useRef(new Map<number, HTMLElement>())
  /* 每個 entry 的 ref callback 快取起來：每次 render 都給新函式的話，React 會先用 null 再用元素
   * 各呼叫一次，等於每張卡、每個捲動 frame 都對 IntersectionObserver unobserve＋observe 一輪
   * （observe 還會補發一次回呼）。IO 換掉時快取一起重建 */
  // intersectionObserver 不在 factory 裡用到，但快取的 callback 抓的是它，換掉時要整個作廢
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const refCallbacks = useMemo(() => new Map<number, (el: HTMLElement | null) => void>(), [intersectionObserver])
  const registerRef = useCallback((entryId: number) => {
    const cached = refCallbacks.get(entryId)
    if (cached) return cached
    const callback = makeRegisterRef(entryId)
    refCallbacks.set(entryId, callback)
    return callback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refCallbacks])
  const makeRegisterRef = (entryId: number) => (el: HTMLElement | null) => {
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
      // 卸載時解除觀察，否則 IO 會抓著已脫離的節點（記憶體洩漏）
      const prev = itemRefs.current.get(entryId)
      if (prev) intersectionObserver?.unobserve(prev)
      itemRefs.current.delete(entryId)
    }
  }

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

  /* masonic：positioner 依寬度/欄數重建，resizeObserver 追蹤項目高度變化（圖片載入撐開）。
   * 列表「非附加式」變動（切換訂閱源、未讀過濾移除項目）時 positioner 的 index→位置快取會失效，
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
      imageOnly={imageOnly}
      isActive={entry.id === selectedEntryId}
      selectMode={selectMode}
      isSelected={!!selectedIds?.has(entry.id)}
      onToggleSelect={onToggleSelect}
      className={cn(firstScreenReady ? 'opacity-100' : 'opacity-0', 'transition-opacity duration-200')}
      registerRef={registerRef(entry.id)}
    />
  ), [ratios, reportRatio, openLightbox, imageOnly, registerRef, selectedEntryId, firstScreenReady, selectMode, selectedIds, onToggleSelect])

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

  /* 網格模式（pictureViewMasonry off）：固定方形卡片，照 Folo grid.tsx 的 VirtualGrid
   * 做列虛擬化——原本是把整份 entries 一次渲染，無限捲動累積下來幾千個 <img> 全在
   * DOM 裡，會把瀏覽器的圖片記憶體與影片解碼器吃光（後面的圖就再也解不出來）。
   * 差異：Folo 連欄也開 horizontal virtualizer；lite 最多 9 欄且全在視野內，
   * 橫向虛擬化沒有收益，欄位直接用 flex 排 */
  const gridRows = useMemo(() => {
    if (masonry) return []
    const out: EntrySummary[][] = []
    for (let i = 0; i < entries.length; i += columnCount) out.push(entries.slice(i, i + columnCount))
    return out
  }, [masonry, entries, columnCount])

  // 照 Folo grid.tsx:153 的 estimatedRowHeight：方形圖 + footer 58px（imageOnly 時沒 footer）
  const gridRowHeight = (itemWidth || 1) + (imageOnly ? 0 : 58)
  const gridVirtualizer = useVirtualizer({
    count: gridRows.length,
    getScrollElement: () => scrollElement ?? null,
    estimateSize: () => gridRowHeight,
    overscan: 5,
    gap: GUTTER,
    scrollMargin: containerTop,
  })

  /* 鍵盤切換文章時，把選中的卡片帶進視野（見 scroll-into-view.ts）。
   * 瀑布牆／網格都用已掛載的節點量位置：兩種佈局的 overscan 都涵蓋鄰近項目，
   * 而 masonic 的排版位置只對「已排過版」的項目有效，量 DOM 比較可靠 */
  const prevSelectedRef = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    const prev = prevSelectedRef.current
    prevSelectedRef.current = selectedEntryId
    // 首次掛載不捲：那一刻要留給捲動位置記憶還原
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
          media={lightbox.entry.media.length ? lightbox.entry.media : (lightbox.entry.image ? [{ url: lightbox.entry.image, type: 'photo' }] : [])}
          initialIndex={lightbox.index}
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

/* 對應 picture-item.tsx 的 PictureWaterFallItem：SwipeMedia + GridItemFooter */
/* memo：masonic 每次捲動都會重新 render 可見的格子，props 沒變的卡片就跳過 */
const PictureWaterFallItem = memo(function PictureWaterFallItem({ entry, itemWidth, masonry, ratio, onReportRatio, onOpenLightbox, imageOnly, isActive, selectMode, isSelected, onToggleSelect, className, registerRef }: {
  entry: EntrySummary
  itemWidth: number
  masonry: boolean
  ratio: number | undefined
  onReportRatio: (url: string, ratio: number) => void
  onOpenLightbox: (entry: EntrySummary, index: number) => void
  imageOnly: boolean
  /** 目前選取（對應 Folo picture-item.tsx:73,111-113 的 isActive 視覺） */
  isActive?: boolean
  /** 多選模式：角落常駐勾選鈕 */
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
  const mediaLink = getMediaPermalink(entry.url, media[slide], slide)
  const mediaHeight = masonry
    ? (firstPhoto || media.length ? itemWidth / (ratio ?? 1) : undefined)
    : itemWidth // 網格模式固定方形

  /* hover 工具列 / 右鍵選單（照 Folo EntryItemWrapper：showAction state，
   * hover 才掛載 ActionBar——平時 DOM 完全沒有工具列，不是渲染後用 CSS 藏起來） */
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
        // 選取中的卡片加 ring（對應 Folo picture-item.tsx 的 isActive 視覺精神）；
        // 多選勾起來的卡片共用同一套視覺
        (isActive || isSelected) && 'ring-2 ring-accent ring-offset-2 ring-offset-background',
        className,
      )}
      onMouseEnter={() => { if (!isMobile) setShowAction(true) }}
      onMouseLeave={(e) => {
        // 滑進工具列（是自己的子節點）不算離開（Folo 同款 relatedTarget 判斷）
        const { relatedTarget, currentTarget } = e
        if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return
        setShowAction(false)
      }}
    >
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
            // 一律放左下角：右上角是 hover 工具列（EntryHoverActions），左上角是選取模式的勾選鈕，
            // 位置固定，進出選取模式時不會跳來跳去。
            // 單張媒體不顯示單張連結鈕：那時單張連結跟貼文連結沒有差別
            <div className="absolute bottom-2 left-2 z-[2] flex items-center gap-1">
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
})

/* 單張媒體的永久連結：目前只有 X 的貼文網址有這種格式（<status>/photo/N、<status>/video/N，
 * N 從 1 起算、照貼文內的媒體順序）。其他來源回 null，不顯示按鈕 */
function getMediaPermalink(entryUrl: string | null | undefined, media: MediaItem | undefined, index: number) {
  if (!entryUrl || !media) return null
  const status = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+\/status\/\d+)/.exec(entryUrl)
  if (!status) return null
  return `https://x.com/${status[1]}/${media.type}/${index + 1}`
}

/* 張數標示旁的複製連結鈕：複製「目前這一張」的連結（右鍵選單的複製連結是整篇貼文） */
function CopyMediaLinkButton({ url }: { url: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      title={t('lite.entry.copy_media_link')}
      aria-label={t('lite.entry.copy_media_link')}
      onClick={(e) => {
        // 同勾選鈕：不讓事件冒到卡片開 lightbox，也不讓 embla 當成拖曳起手式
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

/* 卡片左上角的勾選鈕。刻意只佔角落一小塊：底下的 SwipeMedia 要能繼續左右滑，
 * 所以不能把整張卡片變成一個大的「點擊即選取」熱區 */
function SelectCheckbox({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={(e) => {
        // 不讓事件冒到卡片（會開 lightbox），也不讓 embla 當成拖曳起手式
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
