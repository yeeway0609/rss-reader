import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type { MediaItem } from '@/api'
import { InlineVideo } from '@/components/ui/media/InlineVideo'
import { Media } from '@/components/ui/media/Media'

const dimsCache = new Map<string, { width: number; height: number }>()

export function MediaGallery({ media, onPreview }: {
  media: MediaItem[]
  onPreview: (index: number) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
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
  if (media.length === 1 && media[0].type === 'video') return <SingleVideo media={media[0]} />

  if (sameRatio && containerWidth > 0) {
    return (
      <div className="flex gap-2 overflow-x-auto pb-2">
        {media.map((m, i) => {
          const d = dimsCache.get(m.url)!
          let w: number
          let h: number
          if (media.length === 1) {
            w = containerWidth
            h = (w * d.height) / d.width
            const maxH = (window.innerHeight * 2) / 3
            if (h > maxH) {
              h = maxH
              w = (h * d.width) / d.height
            }
          } else if (media.length === 2) {
            w = (containerWidth - 8) / 2
            h = (w * d.height) / d.width
          } else {
            w = containerWidth / 3
            h = (w * d.height) / d.width
          }
          return (
            <Media
              key={m.url}
              src={m.url}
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

  if (media.length === 1) {
    const m = media[0]
    return (
      <Media
        src={m.url}
        loading="lazy"
        className="block cursor-zoom-in rounded"
        mediaContainerClassName="h-auto max-h-[66vh] w-auto max-w-full rounded"
        onLoad={reportDims(m.url)}
        onClick={(e) => { e.stopPropagation(); onPreview(0) }}
      />
    )
  }

  return (
    <div
      className={cn(
        'grid gap-2',
        media.length >= 2 && media.length <= 4 && 'grid-cols-2',
        media.length >= 5 && 'grid-cols-3',
      )}
    >
      {media.map((m, i) => {
        const style = media.length === 3 && i === 2 ? { gridRow: 'span 2' } : undefined
        return (
          <div
            key={m.url}
            style={style}
            className={cn('overflow-hidden rounded', m.type === 'photo' && 'cursor-zoom-in')}
            onClick={(e) => { e.stopPropagation(); onPreview(i) }}
          >
            {m.type === 'photo' ? (
              <Media
                src={m.url}
                thumbnail
                loading="lazy"
                showFallback
                className={cn('w-full', style ? 'h-full' : 'aspect-square')}
                mediaContainerClassName="size-full rounded object-cover"
                onLoad={reportDims(m.url)}
              />
            ) : (
              <InlineVideo
                src={m.url}
                poster={m.previewImageUrl}
                className={cn('rounded', style ? 'h-full' : 'aspect-square')}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

const DEFAULT_VIDEO_RATIO = 16 / 9

function SingleVideo({ media }: { media: MediaItem }) {
  const [ratio, setRatio] = useState(DEFAULT_VIDEO_RATIO)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ratio !== DEFAULT_VIDEO_RATIO) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [ratio])
  return (
    <div
      ref={ref}
      className="overflow-hidden rounded"
      style={{ aspectRatio: ratio, width: `min(100%, 28rem, ${(ratio * 200) / 3}vh)` }}
    >
      <InlineVideo src={media.url} poster={media.previewImageUrl} onRatio={setRatio} />
    </div>
  )
}
