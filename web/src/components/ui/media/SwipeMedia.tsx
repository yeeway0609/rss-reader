import { memo, startTransition, useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'
import type { MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { InlineVideo, isInsidePlayingVideo } from './InlineVideo'
import { Media } from './Media'
import { clampToOneStep } from './swipe-step'

/* 圖很大，全部一起掛會把解碼後的點陣圖乘上卡片數量吃掉記憶體（捲久了新圖就解不出來），
 * 所以平常只掛視窗內的。 */
const SLIDE_WINDOW = 1
const SLIDE_WINDOW_ACTIVE = 2

const RELEASE_DECAY_EVENTS = 3
const RELEASE_DECAY_MIN = 0.6
const RELEASE_IDLE_MS = 60

const WHEEL_GESTURE_MS = 200

const EMBLA_OPTIONS: NonNullable<Parameters<typeof useEmblaCarousel>[0]> = {
  loop: true,
  skipSnaps: true,
  watchDrag: (_api, evt) => !isInsidePlayingVideo(evt.target),
}

const uniqBy = <T,>(arr: T[], key: keyof T): T[] => {
  const seen = new Set()
  return arr.filter((x) => (seen.has(x[key]) ? false : (seen.add(x[key]), true)))
}

export const SwipeMedia = memo(function SwipeMedia({
  media,
  className,
  imgClassName,
  onPreview,
  fitContainer,
  onMediaLoad,
  onSlideChange,
  onVideoStart,
}: {
  media?: MediaItem[] | null
  className?: string
  imgClassName?: string
  onPreview?: (media: MediaItem[], index?: number) => void
  fitContainer?: boolean
  onMediaLoad?: (url: string, ratio: number) => void
  onSlideChange?: (index: number) => void
  onVideoStart?: () => void
}) {
  const uniqMedia = media ? uniqBy(media, 'url') : []
  const slides = uniqMedia

  /* plugin 帶有自己的監聽狀態，每個輪播要各自一份，而且只建一次 */
  const [plugins] = useState(() => [WheelGesturesPlugin()])
  const [emblaRef, emblaApi] = useEmblaCarousel(EMBLA_OPTIONS, plugins)
  const [current, setCurrent] = useState(0)
  const [active, setActive] = useState(false)
  const [inView, setInView] = useState<number[]>([])

  useEffect(() => {
    if (!emblaApi) return
    /* select 在放開手指、吸附動畫剛開始時觸發。embla 用 rAF 在主執行緒推 transform，
     * 這時同步 render 整張卡片會直接吃掉動畫的幀（錄影裡換張中途掉 2～3 幀就是這個）。 */
    const onSelect = () => {
      const index = emblaApi.selectedScrollSnap()
      startTransition(() => {
        setCurrent(index)
        onSlideChange?.(index)
      })
    }
    const onDown = () => setActive(true)
    const onSettle = () => startTransition(() => {
      setActive(false)
      setInView([])
    })
    const onInView = () => {
      const visible = emblaApi.slidesInView()
      startTransition(() => setInView(visible))
    }
    emblaApi.on('select', onSelect)
    emblaApi.on('pointerDown', onDown)
    emblaApi.on('settle', onSettle)
    emblaApi.on('slidesInView', onInView)
    return () => {
      emblaApi.off('select', onSelect)
      emblaApi.off('pointerDown', onDown)
      emblaApi.off('settle', onSettle)
      emblaApi.off('slidesInView', onInView)
    }
  }, [emblaApi, onSlideChange])

  /* pointerUp 後修正 embla 的翻頁決定：
   * 1. 觸控板一次最多翻一張。skipSnaps 讓甩動可跳多張，觸控螢幕好用，但觸控板慣性很長，
   *    輕輕一滑就跳過頭。
   * 2. 拖過一半就一定翻頁。embla 放開時以「最後 170ms 的速度」優先決定方向：
   *    只要放開前手指／觸控板稍微往回帶（約 0.17px/ms 就算），即使已經拖過一半也會彈回原頁。 */
  useEffect(() => {
    if (!emblaApi) return
    const engine = emblaApi.internalEngine()
    const root = emblaApi.rootNode()
    let startIndex = 0
    let startLocation = 0
    /* 看「放手前不久有沒有滾輪事件」，不用旗標：放手後的慣性 wheel 會延續一陣子，
     * 旗標會殘留到下一次手指拖動 */
    let lastWheelAt = -Infinity
    const onDown = () => {
      startIndex = emblaApi.selectedScrollSnap()
      startLocation = engine.location.get()
    }
    const onWheel = () => { lastWheelAt = performance.now() }
    const onUp = () => {
      const wheel = performance.now() - lastWheelAt < WHEEL_GESTURE_MS
      const dragged = engine.location.get() - startLocation
      if (wheel && dragged !== 0) {
        const target = clampToOneStep(startIndex, emblaApi.selectedScrollSnap(), emblaApi.scrollSnapList().length, dragged < 0)
        if (target !== null) {
          emblaApi.scrollTo(target)
          return
        }
      }
      if (emblaApi.selectedScrollSnap() !== startIndex) return
      if (Math.abs(dragged) < emblaApi.rootNode().clientWidth / 2) return
      if (dragged < 0) emblaApi.scrollNext()
      else emblaApi.scrollPrev()
    }
    emblaApi.on('pointerDown', onDown)
    emblaApi.on('pointerUp', onUp)
    root.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      emblaApi.off('pointerDown', onDown)
      emblaApi.off('pointerUp', onUp)
      root.removeEventListener('wheel', onWheel)
    }
  }, [emblaApi])

  /* WheelGesturesPlugin（底層 wheel-gestures）要湊滿約 10 個慣性
   * 滾輪事件、5 組減速比例都落在 0.6～0.96 才認定「手指放開」並送 mouseup；
   * 手指停住沒慣性時，也至少要等 100ms 沒有事件。這段時間卡片停在原地，看起來就是卡住。
   * 這些常數套件沒開放設定，所以自己監聽 wheel，比它早一步判定放手，直接送 mouseup 讓 embla 吸附：
   * - 連續 RELEASE_DECAY_EVENTS 次 delta 穩定遞減（慣性的指數衰減；手指拖動的 delta 會忽大忽小）
   * - 或 RELEASE_IDLE_MS 內沒有新的滾輪事件（手指停住）
   * embla 放開時的甩動速度只看最後幾次 mousemove，mouseup 的座標不影響；
   * 之後 plugin 自己送的 mousemove / mouseup 會被 embla 忽略（放開時已移除監聽） */
  useEffect(() => {
    if (!emblaApi) return
    const root = emblaApi.rootNode()
    const container = emblaApi.containerNode()
    let dragging = false
    let lastAbs = 0
    let decayStreak = 0
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    const release = () => {
      clearTimeout(idleTimer)
      if (!dragging) return
      dragging = false
      container.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }))
    }
    const onDown = () => { dragging = true; lastAbs = 0; decayStreak = 0 }
    const onUp = () => { dragging = false; clearTimeout(idleTimer) }
    const onWheel = (e: WheelEvent) => {
      if (!dragging) return
      const abs = Math.max(Math.abs(e.deltaX), Math.abs(e.deltaY))
      const ratio = lastAbs ? abs / lastAbs : 1
      decayStreak = abs > 0 && ratio >= RELEASE_DECAY_MIN && ratio < 1 ? decayStreak + 1 : 0
      lastAbs = abs
      clearTimeout(idleTimer)
      if (decayStreak >= RELEASE_DECAY_EVENTS) {
        queueMicrotask(release)
        return
      }
      idleTimer = setTimeout(release, RELEASE_IDLE_MS)
    }
    emblaApi.on('pointerDown', onDown)
    emblaApi.on('pointerUp', onUp)
    root.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      clearTimeout(idleTimer)
      emblaApi.off('pointerDown', onDown)
      emblaApi.off('pointerUp', onUp)
      root.removeEventListener('wheel', onWheel)
    }
  }, [emblaApi])

  const isNearCurrent = (i: number) => {
    const raw = Math.abs(i - current)
    return Math.min(raw, slides.length - raw) <= (active ? SLIDE_WINDOW_ACTIVE : SLIDE_WINDOW)
      || inView.includes(i)
  }

  if (!media) return null

  return (
    <div className={cn('relative flex w-full items-center overflow-hidden', className)}>
      {uniqMedia.length ? (
        <div ref={slides.length > 1 ? emblaRef : undefined} className="size-full touch-pan-y touch-pinch-zoom overflow-hidden">
          <div className="flex size-full">
            {slides.map((med, i) => (
              <div className="mr-2 size-full flex-none" key={med.url}>
                {!isNearCurrent(i) ? (
                  <span className="block size-full bg-material-ultra-thick" />
                ) : med.type === 'photo' ? (
                  <Media
                    className="size-full rounded-none"
                    mediaContainerClassName={cn('object-cover', imgClassName)}
                    alt="cover"
                    src={med.url}
                    loading="lazy"
                    decoding="async"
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
                  <InlineVideo src={med.url} poster={med.previewImageUrl} onStart={onVideoStart} />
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
})
