// 照抄 Folo components/ui/media/SwipeMedia.tsx：
// embla-carousel（loop）+ WheelGesturesPlugin 滾輪左右切換 + hover 顯示左右箭頭
// 差異：proxy 移除（直連原圖）、新增 onMediaLoad 回報首圖比例（供瀑布牆排版）
import { useCallback, useEffect } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'
import type { MediaItem } from '../../../api'
import { cn } from '../../../lib/cn'
import { Media } from './Media'

const uniqBy = <T,>(arr: T[], key: keyof T): T[] => {
  const seen = new Set()
  return arr.filter((x) => (seen.has(x[key]) ? false : (seen.add(x[key]), true)))
}

export function SwipeMedia({
  media,
  className,
  imgClassName,
  onPreview,
  fitContainer,
  onMediaLoad,
  onSlideChange,
}: {
  media?: MediaItem[] | null
  className?: string
  imgClassName?: string
  onPreview?: (media: MediaItem[], index?: number) => void
  fitContainer?: boolean
  onMediaLoad?: (url: string, ratio: number) => void
  /** 目前輪播到第幾張（滾輪/箭頭切換時回報） */
  onSlideChange?: (index: number) => void
}) {
  const uniqMedia = media ? uniqBy(media, 'url') : []

  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true }, [WheelGesturesPlugin()])

  useEffect(() => {
    if (!emblaApi || !onSlideChange) return
    const report = () => onSlideChange(emblaApi.selectedScrollSnap())
    emblaApi.on('select', report)
    return () => { emblaApi.off('select', report) }
  }, [emblaApi, onSlideChange])

  const scrollPrev = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    emblaApi?.scrollPrev()
  }, [emblaApi])

  const scrollNext = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    emblaApi?.scrollNext()
  }, [emblaApi])

  if (!media) return null

  return (
    <div className={cn('relative flex w-full items-center overflow-hidden', className)}>
      {uniqMedia.length ? (
        <div ref={emblaRef} className="size-full overflow-hidden">
          <div className="flex size-full">
            {uniqMedia.slice(0, 5).map((med, i) => (
              <div className="mr-2 size-full flex-none" key={med.url}>
                {med.type === 'photo' ? (
                  <Media
                    className="size-full rounded-none"
                    mediaContainerClassName={cn('object-cover', imgClassName)}
                    alt="cover"
                    src={med.url}
                    type="photo"
                    loading="lazy"
                    thumbnail
                    onLoad={(e) => {
                      const img = e.currentTarget
                      if (img.naturalWidth && img.naturalHeight) {
                        onMediaLoad?.(med.url, img.naturalWidth / img.naturalHeight)
                      }
                    }}
                    onClick={(e) => {
                      if (onPreview) {
                        e.stopPropagation()
                        onPreview(uniqMedia, i)
                      }
                    }}
                    showFallback
                    fitContent
                    fitContainer={fitContainer}
                  />
                ) : (
                  <Media
                    className="size-full rounded-none"
                    mediaContainerClassName={cn('object-cover', imgClassName)}
                    src={med.url}
                    type="video"
                    previewImageUrl={med.previewImageUrl}
                    thumbnail
                    onClick={(e) => {
                      if (onPreview) {
                        e.stopPropagation()
                        onPreview(uniqMedia, i)
                      }
                    }}
                    showFallback
                    fitContent
                    fitContainer={fitContainer}
                  />
                )}
              </div>
            ))}
          </div>
          {emblaApi?.canScrollPrev() && (
            <button
              type="button"
              className="center absolute left-2 top-1/2 size-8 -translate-y-1/2 invisible rounded-full border border-border bg-material-medium text-white opacity-0 backdrop-blur-xl transition-[opacity,visibility] duration-200 group-hover:visible group-hover:opacity-100"
              onClick={scrollPrev}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <span className="icon-[mingcute--left-line]" />
            </button>
          )}
          {emblaApi?.canScrollNext() && (
            <button
              type="button"
              className="center absolute right-2 top-1/2 size-8 -translate-y-1/2 invisible rounded-full border border-border bg-material-medium text-white opacity-0 backdrop-blur-xl transition-[opacity,visibility] duration-200 group-hover:visible group-hover:opacity-100"
              onClick={scrollNext}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <span className="icon-[mingcute--right-line]" />
            </button>
          )}
        </div>
      ) : (
        <div className="relative flex aspect-video w-full items-center overflow-hidden rounded-t-2xl border-b">
          <div className="flex size-full items-center justify-center p-3 text-center">
            <div className="text-xl font-extrabold text-zinc-600" />
          </div>
        </div>
      )}
    </div>
  )
}
