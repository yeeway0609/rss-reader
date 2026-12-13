// 照抄 Folo components/ui/media/SwipeMedia.tsx：
// embla-carousel（loop）+ WheelGesturesPlugin 滾輪左右切換
// 差異：proxy 移除（直連原圖）、新增 onMediaLoad 回報首圖比例（供瀑布牆排版）、
// 移除 hover 左右箭頭（觸控板滾輪手勢已能切換，箭頭只是遮住圖）、
// 只掛載目前與左右相鄰的 slide（見下方 SLIDE_WINDOW）、不限 5 張（Folo 只放前 5 張，
// 但計數顯示的是總張數，第 6 張以後滑不到）、skipSnaps 讓用力甩可以一次跳多張
import { memo, startTransition, useEffect, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'
import type { MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { Media } from './Media'
import { clampToOneStep } from './swipe-step'

/* 目前 slide 前後各掛載幾張。Folo 全部 5 張一起掛，但它的 <Media> 走 proxy
 * 取 600px 縮圖；lite 沒有 proxy，直連原圖時全開會把解碼後的點陣圖
 * 乘上卡片數量吃掉記憶體（捲久了新圖就解不出來），所以平常只掛視窗內的。
 * 手勢一開始就先放寬到 ±2，換張那一刻才不會有新圖在動畫中途掛上、解碼 */
const SLIDE_WINDOW = 1
const SLIDE_WINDOW_ACTIVE = 2

/* 觸控板放手判定（見下方 useEffect）：連續幾次穩定遞減就算放手、遞減比例下限、多久沒事件就算放手 */
const RELEASE_DECAY_EVENTS = 3
const RELEASE_DECAY_MIN = 0.6
const RELEASE_IDLE_MS = 60

/* 放手前這段時間內有滾輪事件，就把這次手勢當成觸控板（一次只翻一張） */
const WHEEL_GESTURE_MS = 200

/* options 抽出來：embla-react 每次 render 會比對 options，物件固定就不用每次深比對 */
const EMBLA_OPTIONS = { loop: true, skipSnaps: true } as const

const uniqBy = <T,>(arr: T[], key: keyof T): T[] => {
  const seen = new Set()
  return arr.filter((x) => (seen.has(x[key]) ? false : (seen.add(x[key]), true)))
}

/* memo：上層卡片（PictureWaterFallItem）每換一張就為了更新計數 re-render，
 * props 都沒變時不必連整個輪播一起重跑 */
export const SwipeMedia = memo(function SwipeMedia({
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
  const slides = uniqMedia

  /* plugin 帶有自己的監聽狀態，每個輪播要各自一份，而且只建一次 */
  const [plugins] = useState(() => [WheelGesturesPlugin()])
  const [emblaRef, emblaApi] = useEmblaCarousel(EMBLA_OPTIONS, plugins)
  const [current, setCurrent] = useState(0)
  /* 手勢進行中（pointerDown → settle）：掛載範圍放寬 */
  const [active, setActive] = useState(false)
  /* 用力甩跳多張時，經過的 slide 可能在 ±2 之外：畫面上看得到的也要掛 */
  const [inView, setInView] = useState<number[]>([])

  useEffect(() => {
    if (!emblaApi) return
    /* select 在放開手指、吸附動畫剛開始時觸發。embla 用 rAF 在主執行緒推 transform，
     * 這時同步 render 整張卡片會直接吃掉動畫的幀（錄影裡換張中途掉 2～3 幀就是這個）。
     * 改成 transition：React 會切成小塊、讓出主執行緒給動畫 */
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
   *    輕輕一滑就跳過頭。拖動期間有滾輪事件就算觸控板手勢，跳超過一張時改成只翻一張。
   * 2. 拖過一半就一定翻頁。embla 放開時以「最後 170ms 的速度」優先決定方向：
   *    只要放開前手指／觸控板稍微往回帶（約 0.17px/ms 就算），即使已經拖過一半也會彈回原頁。
   *    這裡補判斷：彈回原頁、但實際拖動距離超過半張，就改成往拖的方向翻 */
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
        // 內容往左移（location 變小）＝往下一張
        const target = clampToOneStep(startIndex, emblaApi.selectedScrollSnap(), emblaApi.scrollSnapList().length, dragged < 0)
        if (target !== null) {
          emblaApi.scrollTo(target)
          return
        }
      }
      if (emblaApi.selectedScrollSnap() !== startIndex) return
      if (Math.abs(dragged) < emblaApi.rootNode().clientWidth / 2) return
      // 內容往左移（location 變小）＝往下一張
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

  /* 觸控板放手後更快吸附。WheelGesturesPlugin（底層 wheel-gestures）要湊滿約 10 個慣性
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
        /* 等 plugin 把這次 delta 轉成 mousemove 送進 embla 之後再放，速度才算得到這一格 */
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

  /* loop 開著，所以第一張的「前一張」是最後一張：距離要繞環計算 */
  const isNearCurrent = (i: number) => {
    const raw = Math.abs(i - current)
    return Math.min(raw, slides.length - raw) <= (active ? SLIDE_WINDOW_ACTIVE : SLIDE_WINDOW)
      || inView.includes(i)
  }

  if (!media) return null

  return (
    <div className={cn('relative flex w-full items-center overflow-hidden', className)}>
      {uniqMedia.length ? (
        /* 只有一張就不掛 embla：沒有拖動、滾輪也不會左右晃（emblaApi 不會建立，上面的 effect 都跳過） */
        <div ref={slides.length > 1 ? emblaRef : undefined} className="size-full touch-pan-y touch-pinch-zoom overflow-hidden">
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
                    /* 大圖解碼不擋住這一幀的繪製（embla 的 transform 動畫才不會因此停頓） */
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
})
