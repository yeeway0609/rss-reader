// 對應 Folo Items/picture-masonry.tsx + picture-item.tsx（masonic 的簡化重寫）+ 圖片 lightbox
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import type { EntrySummary } from '../../api'
import { FeedIcon } from '../../components/ui/FeedIcon'
import { RelativeTime } from '../../components/ui/RelativeTime'
import {
  CloseIcon, ExternalLinkIcon, LeftIcon, RightArrowIcon, SadIcon,
} from '../../components/icons'
import { nav } from '../../nav'
import { useSettings } from '../../settings'

/* packages/internal/components/src/ui/masonry/utils.ts 的欄數斷點 */
const breakpoints: [number, number][] = [
  [2048, 9], [1792, 8], [1536, 7], [1280, 6], [1024, 5], [768, 4], [512, 3], [0, 2],
]
const getCurrentColumn = (w: number) => breakpoints.find(([bp]) => w >= bp)?.[1] ?? 2
const GUTTER = 24
const FOOTER_HEIGHT = 60

interface Props {
  entries: EntrySummary[]
  onOpen: (id: number) => void
  scrollRef?: React.RefObject<HTMLDivElement | null>
  onScrolledPast?: (ids: number[]) => void
}

export function PictureMasonry({ entries, onOpen, scrollRef, onScrolledPast }: Props) {
  const { settings } = useSettings()
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [ratios, setRatios] = useState<Map<string, number>>(new Map())
  const [lightbox, setLightbox] = useState<{ entry: EntrySummary; index: number } | null>(null)
  const imageOnly = settings.pictureViewImageOnly
  const footerHeight = imageOnly ? 0 : FOOTER_HEIGHT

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

  const columnCount = getCurrentColumn(width || window.innerWidth)
  const itemWidth = width ? Math.trunc(width - GUTTER * (columnCount - 1)) / columnCount : 0

  /* 最短欄優先分配（masonic 的 positioner 行為） */
  const columns = useMemo(() => {
    const cols: EntrySummary[][] = Array.from({ length: columnCount }, () => [])
    const heights = new Array(columnCount).fill(0)
    for (const entry of entries) {
      const img = entry.media.find((m) => m.type === 'photo')?.url ?? entry.image
      const ratio = (img && ratios.get(img)) || 1
      const h = itemWidth / ratio + footerHeight + GUTTER
      const shortest = heights.indexOf(Math.min(...heights))
      cols[shortest].push(entry)
      heights[shortest] += h
    }
    return cols
  }, [entries, columnCount, itemWidth, ratios, footerHeight])

  /* 滾動即標已讀（IntersectionObserver：項目離開視野頂端） */
  const itemRefs = useRef(new Map<number, HTMLElement>())
  useEffect(() => {
    if (!onScrolledPast || !scrollRef?.current) return
    const root = scrollRef.current
    const observer = new IntersectionObserver(
      (obsEntries) => {
        const ids: number[] = []
        for (const oe of obsEntries) {
          if (!oe.isIntersecting && oe.boundingClientRect.bottom < root.getBoundingClientRect().top) {
            const id = Number((oe.target as HTMLElement).dataset.entryId)
            const entry = entries.find((e) => e.id === id)
            if (entry && !entry.read) ids.push(id)
          }
        }
        if (ids.length) onScrolledPast(ids)
      },
      { root, threshold: 0 },
    )
    for (const el of itemRefs.current.values()) observer.observe(el)
    return () => observer.disconnect()
  }, [onScrolledPast, scrollRef, entries, columns])

  const openLightbox = (entry: EntrySummary) => {
    setLightbox({ entry, index: 0 })
    onScrolledPast?.([entry.id])
  }

  return (
    <div ref={containerRef} className="mx-4 pt-4">
      {width > 0 && (
        <div className="flex items-start" style={{ gap: GUTTER }}>
          {columns.map((col, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col" style={{ gap: GUTTER }}>
              {col.map((entry) => (
                <PictureWaterFallItem
                  key={entry.id}
                  entry={entry}
                  itemWidth={itemWidth}
                  ratio={ratios.get(entry.media.find((m) => m.type === 'photo')?.url ?? entry.image ?? '')}
                  onReportRatio={reportRatio}
                  onOpen={() => openLightbox(entry)}
                  imageOnly={imageOnly}
                  registerRef={(el) => {
                    if (el) itemRefs.current.set(entry.id, el)
                    else itemRefs.current.delete(entry.id)
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      {lightbox && (
        <Lightbox
          entry={lightbox.entry}
          index={lightbox.index}
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onOpenEntry={() => { setLightbox(null); onOpen(lightbox.entry.id) }}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  )
}

function PictureWaterFallItem({ entry, itemWidth, ratio, onReportRatio, onOpen, imageOnly, registerRef }: {
  entry: EntrySummary
  itemWidth: number
  ratio: number | undefined
  onReportRatio: (url: string, ratio: number) => void
  onOpen: () => void
  imageOnly: boolean
  registerRef: (el: HTMLElement | null) => void
}) {
  const photo = entry.media.find((m) => m.type === 'photo')?.url ?? entry.image
  const imgHeight = photo ? itemWidth / (ratio ?? 1) : undefined

  return (
    <div ref={registerRef} data-entry-id={entry.id} className="group cursor-pointer rounded-md" onClick={onOpen}>
      {photo ? (
        <div className="relative overflow-hidden">
          <img
            src={photo}
            alt=""
            loading="lazy"
            style={{ height: imgHeight }}
            onLoad={(e) => {
              const img = e.currentTarget
              if (img.naturalWidth && img.naturalHeight) onReportRatio(photo, img.naturalWidth / img.naturalHeight)
            }}
            className="w-full rounded-md object-cover"
          />
          <div className="pointer-events-none absolute inset-0 rounded-md bg-transparent transition-colors duration-300 group-hover:bg-black/20" />
          {entry.media.filter((m) => m.type === 'photo').length > 1 && (
            <div className="absolute right-2 top-2 rounded-md bg-black/50 px-1.5 py-0.5 text-xs font-medium text-white">
              {entry.media.filter((m) => m.type === 'photo').length} 張
            </div>
          )}
        </div>
      ) : (
        <div className="flex aspect-video flex-col items-center justify-center gap-1 rounded-md bg-material-medium text-xs text-text-secondary">
          <SadIcon className="size-6" />
          沒有可顯示的媒體
        </div>
      )}
      {/* GridItemFooter（pictureViewImageOnly 時隱藏） */}
      {!imageOnly && (
        <div className="relative px-2 text-sm">
          <div className="flex items-center">
            <div className={clsx('mr-1 size-1.5 shrink-0 self-center rounded-full bg-accent duration-200', !!entry.read && 'mr-0 w-0')} />
            <div className="relative mb-1 mt-1.5 flex w-full items-center gap-1 truncate font-medium">
              <span className="min-w-0 grow truncate">{entry.title}</span>
            </div>
          </div>
          <div className="flex items-center gap-1 truncate text-[13px]">
            <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={18} noMargin className="flex" />
            <span className="min-w-0 truncate pl-1">{entry.feedTitle}</span>
            <span className="text-zinc-500">·</span>
            <span className="shrink-0 text-zinc-500"><RelativeTime date={entry.publishedAt} /></span>
          </div>
        </div>
      )}
    </div>
  )
}

/* 圖片 lightbox：←/→ 切換多圖、Esc 關閉 */
function Lightbox({ entry, index, onIndexChange, onOpenEntry, onClose }: {
  entry: EntrySummary
  index: number
  onIndexChange: (i: number) => void
  onOpenEntry: () => void
  onClose: () => void
}) {
  const photos = entry.media.filter((m) => m.type === 'photo')
  const current = photos[index] ?? photos[0]

  useEffect(() => {
    nav.overlayOpen = true
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowLeft' && index > 0) onIndexChange(index - 1)
      if (e.key === 'ArrowRight' && index < photos.length - 1) onIndexChange(index + 1)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      nav.overlayOpen = false
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [index, photos.length, onClose, onIndexChange])

  if (!current) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/85" onClick={onClose}>
      <div className="flex h-12 shrink-0 items-center justify-between px-4 text-white/80">
        <span className="min-w-0 truncate text-sm">{entry.title}</span>
        <div className="flex items-center gap-1">
          <button
            title="查看內文"
            onClick={(e) => { e.stopPropagation(); onOpenEntry() }}
            className="rounded-md px-2 py-1 text-xs hover:bg-white/10"
          >
            查看內文
          </button>
          {entry.url && (
            <button
              title="開啟原文"
              onClick={(e) => { e.stopPropagation(); window.open(entry.url!, '_blank') }}
              className="flex size-8 items-center justify-center rounded-md hover:bg-white/10"
            >
              <ExternalLinkIcon className="size-4" />
            </button>
          )}
          <button onClick={onClose} className="flex size-8 items-center justify-center rounded-md hover:bg-white/10">
            <CloseIcon className="size-4" />
          </button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
        <img
          src={current.url}
          alt=""
          className="max-h-full max-w-full rounded object-contain"
          onClick={(e) => e.stopPropagation()}
        />
        {index > 0 && (
          <NavArrow side="left" onClick={(e) => { e.stopPropagation(); onIndexChange(index - 1) }}>
            <LeftIcon className="size-5" />
          </NavArrow>
        )}
        {index < photos.length - 1 && (
          <NavArrow side="right" onClick={(e) => { e.stopPropagation(); onIndexChange(index + 1) }}>
            <RightArrowIcon className="size-5" />
          </NavArrow>
        )}
      </div>
      {photos.length > 1 && (
        <div className="flex h-10 shrink-0 items-center justify-center text-xs text-white/60">
          {index + 1} / {photos.length}
        </div>
      )}
    </div>
  )
}

function NavArrow({ side, onClick, children }: {
  side: 'left' | 'right'
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20',
        side === 'left' ? 'left-4' : 'right-4',
      )}
    >
      {children}
    </button>
  )
}
