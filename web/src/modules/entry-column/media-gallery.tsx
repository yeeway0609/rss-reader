// 對應 Folo Items/media-gallery.tsx：
// 所有媒體同比例 → 用實際 width/height 算尺寸橫排不裁切（單張以容器寬為準、上限視窗高 2/3；
// 兩張各半；三張以上各 1/3）；比例不一致 → grid（2/3/4 張 grid-cols-2、第 3 張 span 2 row、
// ≥5 張 grid-cols-3）。無 9 張上限。
// lite 的 media 資料沒有 width/height 中繼資料：改由 img onLoad 量 naturalWidth/Height 回報，
// 量到前（以及影片，永遠量不到）先走 grid 的 aspect-square fallback。
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type { MediaItem } from '@/api'
import { Media } from '@/components/ui/media/Media'

/** 模組級尺寸快取：虛擬列表回收重掛後不用重量，同 url 立即可用 */
const dimsCache = new Map<string, { width: number; height: number }>()

export function MediaGallery({ media, onPreview }: {
  media: MediaItem[]
  onPreview: (index: number) => void
}) {
  // 外層固定一個容器量寬度（佈局分支切換時 ref 不換節點，ResizeObserver 不失效）
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  /* dims 進快取後 bump 觸發重算佈局 */
  const [, bump] = useState(0)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([e]) => setContainerWidth(e.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  if (media.length === 0) return null

  const reportDims = (url: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget
    if (!dimsCache.has(url) && naturalWidth > 0 && naturalHeight > 0) {
      dimsCache.set(url, { width: naturalWidth, height: naturalHeight })
      bump((n) => n + 1)
    }
  }

  /* 同比例判定（照 Folo isAllMediaSameRatio）：全部都有尺寸且比例一致才算 */
  let sameRatio = true
  let ratio = 0
  for (const m of media) {
    const d = dimsCache.get(m.url)
    if (m.type !== 'photo' || !d) { sameRatio = false; break }
    const r = d.height / d.width
    if (ratio === 0) ratio = r
    else if (Math.abs(ratio - r) > 0.01) { sameRatio = false; break }
  }

  return (
    <div ref={containerRef} className="mt-4">
      <GalleryLayout
        media={media}
        sameRatio={sameRatio}
        containerWidth={containerWidth}
        onPreview={onPreview}
        reportDims={reportDims}
      />
    </div>
  )
}

function GalleryLayout({ media, sameRatio, containerWidth, onPreview, reportDims }: {
  media: MediaItem[]
  sameRatio: boolean
  containerWidth: number
  onPreview: (index: number) => void
  reportDims: (url: string) => (e: React.SyntheticEvent<HTMLImageElement>) => void
}) {
  /* 單張影片：維持 lite 既有的 aspect-video 卡（影片量不到尺寸） */
  if (media.length === 1 && media[0].type === 'video') {
    const m = media[0]
    return (
      <div className="aspect-video w-full max-w-md overflow-hidden rounded" onClick={(e) => e.stopPropagation()}>
        <Media
          src={m.url}
          type="video"
          previewImageUrl={m.previewImageUrl}
          thumbnail
          className="size-full"
          mediaContainerClassName="rounded object-cover"
          onClick={() => onPreview(0)}
        />
      </div>
    )
  }

  /* 同比例（照 Folo 的橫排模式）：依實際 width/height 算尺寸，不裁切 */
  if (sameRatio && containerWidth > 0) {
    return (
      <div className="flex gap-2 overflow-x-auto pb-2">
        {media.map((m, i) => {
          const d = dimsCache.get(m.url)!
          let w: number
          let h: number
          if (media.length === 1) {
            // 單張：以容器寬為準，高度上限視窗高 2/3（超過就反算寬度）
            w = containerWidth
            h = (w * d.height) / d.width
            const maxH = (window.innerHeight * 2) / 3
            if (h > maxH) {
              h = maxH
              w = (h * d.width) / d.height
            }
          } else if (media.length === 2) {
            // 兩張各半（扣 gap 8px）
            w = (containerWidth - 8) / 2
            h = (w * d.height) / d.width
          } else {
            // 三張以上各 1/3
            w = containerWidth / 3
            h = (w * d.height) / d.width
          }
          return (
            <Media
              key={m.url}
              src={m.url}
              type="photo"
              loading="lazy"
              style={{ width: w, height: h }}
              className="shrink-0 cursor-zoom-in rounded"
              mediaContainerClassName="size-full rounded object-cover"
              onLoad={reportDims(m.url)}
              onClick={(e) => { e.stopPropagation(); onPreview(i) }}
            />
          )
        })}
      </div>
    )
  }

  /* 單張圖片、尺寸未知（首次載入中）：自然比例 fallback，onLoad 量到尺寸後切到上面的精算佈局 */
  if (media.length === 1) {
    const m = media[0]
    return (
      <Media
        src={m.url}
        type="photo"
        loading="lazy"
        className="block cursor-zoom-in rounded"
        mediaContainerClassName="h-auto max-h-[66vh] w-auto max-w-full rounded"
        onLoad={reportDims(m.url)}
        onClick={(e) => { e.stopPropagation(); onPreview(0) }}
      />
    )
  }

  /* 比例不一致（或含影片/尺寸未知）：grid 佈局（照 Folo 的 grid 模式） */
  return (
    <div
      className={cn(
        'grid gap-2',
        media.length >= 2 && media.length <= 4 && 'grid-cols-2',
        media.length >= 5 && 'grid-cols-3',
      )}
    >
      {media.map((m, i) => {
        // 三張時第 3 張跨兩列（照 Folo）
        const style = media.length === 3 && i === 2 ? { gridRow: 'span 2' } : undefined
        return (
          <div
            key={m.url}
            style={style}
            className="cursor-zoom-in overflow-hidden rounded"
            onClick={(e) => { e.stopPropagation(); onPreview(i) }}
          >
            {m.type === 'photo' ? (
              <Media
                src={m.url}
                type="photo"
                thumbnail
                loading="lazy"
                showFallback
                className={cn('w-full', style ? 'h-full' : 'aspect-square')}
                mediaContainerClassName="size-full rounded object-cover"
                onLoad={reportDims(m.url)}
              />
            ) : (
              <Media
                src={m.url}
                type="video"
                previewImageUrl={m.previewImageUrl}
                thumbnail
                showFallback
                className={cn('w-full', style ? 'h-full' : 'aspect-square')}
                mediaContainerClassName="size-full rounded object-cover"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
