// 照抄 Folo components/ui/media/SwipeMedia.tsx：
// embla-carousel（loop）+ WheelGesturesPlugin 滾輪左右切換
// 差異：proxy 移除（直連原圖）、新增 onMediaLoad 回報首圖比例（供瀑布牆排版）、
// 移除 hover 左右箭頭（觸控板滾輪手勢已能切換，箭頭只是遮住圖）、
// 只掛載目前與左右相鄰的 slide（見下方 SLIDE_WINDOW）
import { useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'
import type { MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { Media } from './Media'

/* 目前 slide 前後各掛載幾張。Folo 全部 5 張一起掛，但它的 <Media> 走 proxy
 * 取 600px 縮圖；lite 沒有 proxy，直連原圖時 5 張全開會把解碼後的點陣圖
 * 乘上卡片數量吃掉記憶體（捲久了新圖就解不出來），所以只掛視窗內的 */
const SLIDE_WINDOW = 1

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
  const slides = uniqMedia.slice(0, 5)

  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true }, [WheelGesturesPlugin()])
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    if (!emblaApi) return
    const report = () => {
      const index = emblaApi.selectedScrollSnap()
      setCurrent(index)
      onSlideChange?.(index)
    }
    emblaApi.on('select', report)
    return () => { emblaApi.off('select', report) }
  }, [emblaApi, onSlideChange])

  /* 拖過一半就一定翻頁。embla 放開時以「最後 170ms 的速度」優先決定方向：
   * 只要放開前手指／觸控板稍微往回帶（約 0.17px/ms 就算），即使已經拖過一半也會彈回原頁。
   * 這裡在 pointerUp 後補判斷：彈回原頁、但實際拖動距離超過半張，就改成往拖的方向翻 */
  useEffect(() => {
    if (!emblaApi) return
    const engine = emblaApi.internalEngine()
    let startIndex = 0
    let startLocation = 0
    const onDown = () => {
      startIndex = emblaApi.selectedScrollSnap()
      startLocation = engine.location.get()
    }
    const onUp = () => {
      if (emblaApi.selectedScrollSnap() !== startIndex) return
      const dragged = engine.location.get() - startLocation
      if (Math.abs(dragged) < emblaApi.rootNode().clientWidth / 2) return
      // 內容往左移（location 變小）＝往下一張
      if (dragged < 0) emblaApi.scrollNext()
      else emblaApi.scrollPrev()
    }
    emblaApi.on('pointerDown', onDown)
    emblaApi.on('pointerUp', onUp)
    return () => {
      emblaApi.off('pointerDown', onDown)
      emblaApi.off('pointerUp', onUp)
    }
  }, [emblaApi])

  /* loop 開著，所以第一張的「前一張」是最後一張：距離要繞環計算 */
  const isNearCurrent = (i: number) => {
    const raw = Math.abs(i - current)
    return Math.min(raw, slides.length - raw) <= SLIDE_WINDOW
  }

  if (!media) return null

  return (
    <div className={cn('relative flex w-full items-center overflow-hidden', className)}>
      {uniqMedia.length ? (
        <div ref={emblaRef} className="size-full touch-pan-y touch-pinch-zoom overflow-hidden">
          <div className="flex size-full">
            {slides.map((med, i) => (
              <div className="mr-2 size-full flex-none" key={med.url}>
                {!isNearCurrent(i) ? (
                  /* 視窗外：留空的 slide 佔位，embla 的分頁數與寬度不變 */
                  <span className="block size-full bg-material-ultra-thick" />
                ) : med.type === 'photo' ? (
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
