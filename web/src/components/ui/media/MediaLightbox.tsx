// 媒體燈箱（對應 Folo PreviewMediaContent）：
// 圖片/影片預覽、←/→ 切換、底部縮圖列、Esc 關閉、下載
// 縮放引擎用 react-zoom-pan-pinch（對應 Folo DOMImageViewer 的 TransformWrapper）：
// 鼠標為中心縮放、雙擊定點縮放、邊界回彈。
// 左右切換交給 embla-carousel（同 SwipeMedia）：跟手拖曳、甩動慣性、放開吸附都由它處理，
// 拖曳期間不經過 React render；上下拖曳＝拖曳關閉（motion，距離連動縮放、透明度與背景）。
// 目前第幾張由燈箱自己管，不回報給上層：上層（整個 App 版面、瀑布牆）每換一張就重 render 會讓動畫卡頓
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useEmblaCarousel, { type UseEmblaCarouselType } from 'embla-carousel-react'
import type { MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import type { PanInfo } from 'motion/react'
import { animate, motion, useAnimationControls, useMotionValue, useTransform } from 'motion/react'
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch'
import { CloseIcon, ExternalLinkIcon, LeftIcon, RightArrowIcon } from '@/components/icons'
import { useOverlayZIndex } from '@/components/ui/modal'

export interface LightboxOrigin {
  x: number
  y: number
  width: number
  height: number
}

/** 上下拖曳關閉：拖曳距離換算縮放（1.0→0.7）、透明度（1.0→0.5）。
 *  對應 Folo PreviewMediaContent.tsx:27-39 的 calculateDragTransforms，改成只看垂直距離 */
const DISMISS_DISTANCE = 300
const SPRING_BACK = { type: 'spring', stiffness: 380, damping: 40, mass: 0.9 } as const

export function MediaLightbox({ media, initialIndex, title, entryUrl, origin, onOpenEntry, onClose }: {
  media: MediaItem[]
  initialIndex: number
  title?: string
  entryUrl?: string | null
  /** 點擊來源卡片的位置（FLIP 放大過渡；缺省時退回縮放淡入） */
  origin?: LightboxOrigin | null
  onOpenEntry?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('common')
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialIndex), Math.max(0, media.length - 1)))
  const current = media[index] ?? media[0]
  /* 縮放百分比改讀 react-zoom-pan-pinch 的 scale（onTransform 回報） */
  const [scale, setScale] = useState(1)
  // 疊層管理：燈箱與其他彈窗共存時，後開的在上
  const lightboxZIndex = useOverlayZIndex()
  const zoomPct = Math.round(scale * 100)
  const isZoomed = zoomPct !== 100
  const zoomedRef = useRef(false)
  zoomedRef.current = isZoomed
  /* 拖曳關閉：外層容器由 motion controls 驅動（FLIP 進場後接手） */
  const controls = useAnimationControls()
  const lastDragEndAt = useRef(0)
  const dragAxis = useRef<'x' | 'y' | null>(null)
  const dismissY = useMotionValue(0)
  const dismissProgress = useTransform(dismissY, (v) => Math.min(Math.abs(v) / DISMISS_DISTANCE, 1))
  const dismissScale = useTransform(dismissProgress, (p) => 1 - p * 0.3)
  const dismissOpacity = useTransform(dismissProgress, (p) => 1 - p * 0.5)
  const backdrop = useTransform(dismissProgress, (p) => `rgba(0,0,0,${0.85 - p * 0.55})`)
  /* 拖曳關閉時整個燈箱（含背景、標題列、縮圖列）一起淡出 */
  const rootOpacity = useMotionValue(0)
  useEffect(() => {
    const a = animate(rootOpacity, 1, { duration: 0.15 })
    return () => a.stop()
  }, [rootOpacity])

  /* options 只建一次：embla-react 看到 options 變動會整個 reInit */
  const [emblaOptions] = useState<NonNullable<Parameters<typeof useEmblaCarousel>[0]>>(() => ({
    startIndex: index,
    duration: 24,
    // 縮放中交給 TransformWrapper 平移；在影片上拖曳是要拉進度條，不翻頁
    watchDrag: (_api: UseEmblaCarouselType[1], evt: MouseEvent | TouchEvent) => !zoomedRef.current && !(evt.target instanceof Element && evt.target.closest('video')),
  }))
  const [emblaRef, emblaApi] = useEmblaCarousel(emblaOptions)

  useEffect(() => {
    if (!emblaApi) return
    const onSelect = () => setIndex(emblaApi.selectedScrollSnap())
    emblaApi.on('select', onSelect)
    return () => { emblaApi.off('select', onSelect) }
  }, [emblaApi])

  const goTo = (i: number) => {
    if (i < 0 || i >= media.length) return
    if (emblaApi) emblaApi.scrollTo(i)
    else setIndex(i)
  }

  /* 換張時把離開那張的縮放歸零（不重掛 TransformWrapper，免得切換瞬間重建 DOM 卡一下） */
  const zoomRefs = useRef(new Map<number, ReactZoomPanPinchRef>())
  const prevIndex = useRef(index)
  useEffect(() => {
    if (prevIndex.current === index) return
    zoomRefs.current.get(prevIndex.current)?.resetTransform(0)
    prevIndex.current = index
    setScale(1)
  }, [index])

  /* 看過的（含左右相鄰）就一直掛著：滑回去不用重新載入、解碼 */
  const mounted = useRef(new Set<number>())
  for (let i = index - 1; i <= index + 1; i++) mounted.current.add(i)

  // overlayCount 只在掛載期間 ++ 一次（原本跟著 index 反覆 ++/-- 會讓疊層計數抖動）
  useEffect(() => {
    nav.overlayCount++
    return () => { nav.overlayCount-- }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowLeft') emblaApi?.scrollPrev()
      if (e.key === 'ArrowRight') emblaApi?.scrollNext()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [emblaApi, onClose])

  /* FLIP 進場（保留 lite 的來源放大過渡）：initial 從來源卡片位置起跳，由 controls 放大到定位；
   * 拖曳關閉時也用 controls 把整個內容淡出 */
  useEffect(() => {
    controls.start(
      { x: 0, y: 0, scale: 1, opacity: 1 },
      { type: 'spring', duration: 0.4, bounce: 0.15 },
    )
  }, [controls])

  if (!current) return null

  /* 未縮放時才能拖曳關閉；影片不啟用，免得跟播放控制列搶手勢 */
  const canDismiss = current.type === 'photo' && !isZoomed

  const onDismissEnd = async (_: unknown, info: PanInfo) => {
    lastDragEndAt.current = performance.now()
    if (dragAxis.current !== 'y') return
    /* 閾值照 Folo PreviewMediaContent.tsx:122-123 */
    if (Math.abs(info.offset.y) > 100 || Math.abs(info.velocity.y) > 300) {
      /* 用固定時長的 tween 甩出去，不用彈簧：彈簧要等到「完全靜止」才結束，
       * 尾巴拖了快一秒，那段時間半透明的圖停在畫面上、整個燈箱還擋著，看起來就是卡住 */
      const away = (info.offset.y < 0 ? -1 : 1) * window.innerHeight * 0.6
      const fly = { duration: 0.2, ease: [0.32, 0.72, 0, 1] } as const
      await Promise.all([
        animate(dismissY, away, fly),
        animate(rootOpacity, 0, fly),
      ])
      onClose()
    } else {
      animate(dismissY, 0, SPRING_BACK)
    }
  }

  /* 下載當前媒體（fetch blob；CORS 擋下時退回開新分頁） */
  const onDownload = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const res = await fetch(current.url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = new URL(current.url, location.href).pathname.split('/').pop() || 'media'
      document.body.append(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(objectUrl)
    } catch {
      window.open(current.url, '_blank')
    }
  }

  return (
    <motion.div
      style={{ zIndex: lightboxZIndex, backgroundColor: backdrop, opacity: rootOpacity }}
      className="fixed inset-0 flex flex-col"
      onClick={() => {
        // 拖曳放開瞬間瀏覽器仍會補發 click，避免誤關（對應 Folo 的 lastDragEndAt 檢查）
        if (performance.now() - lastDragEndAt.current < 200) return
        onClose()
      }}
    >
      <div className="box-content flex h-12 shrink-0 items-center justify-between px-4 text-white/80 max-md:pt-(--mobile-top-inset) max-md:px-2">
        <span className="min-w-0 truncate text-sm">{title}</span>
        <div className="flex items-center gap-1">
          {isZoomed && (
            <span className="mr-1 text-xs tabular-nums text-white/50">{zoomPct}%</span>
          )}
          {onOpenEntry && (
            <button
              onClick={(e) => { e.stopPropagation(); onOpenEntry() }}
              className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs hover:bg-white/10"
            >
              {t('lite.ui.view_entry')}
            </button>
          )}
          {entryUrl && (
            <button
              title={t('lite.ui.open_original')}
              onClick={(e) => { e.stopPropagation(); window.open(entryUrl, '_blank') }}
              className="center size-8 rounded-md hover:bg-white/10 max-md:size-10"
            >
              <ExternalLinkIcon className="size-4" />
            </button>
          )}
          <button title={t('words.download')} onClick={onDownload} className="center size-8 rounded-md hover:bg-white/10 max-md:size-10">
            <span className="icon-[mingcute--download-2-line] size-4" />
          </button>
          <button title={t('lite.ui.close_esc')} aria-label={t('words.close')} onClick={onClose} className="center size-8 rounded-md hover:bg-white/10 max-md:size-10">
            <CloseIcon className="size-4" />
          </button>
        </div>
      </div>

      {/* group：左右箭頭 hover 才浮現（對應 Folo 的 group-hover:opacity-100） */}
      <div className="group relative min-h-0 flex-1 overflow-hidden">
        {/* 每層各管一件事：最外層 FLIP 進場、中間層上下拖曳關閉、embla 左右切換、每張裡的 TransformWrapper 縮放 */}
        <motion.div
          className="size-full overflow-hidden"
          initial={origin ? {
            x: origin.x + origin.width / 2 - window.innerWidth / 2,
            y: origin.y + origin.height / 2 - window.innerHeight / 2,
            scale: Math.max(0.1, origin.width / (window.innerWidth * 0.7)),
            opacity: 0.4,
          } : { scale: 0.92, opacity: 0 }}
          animate={controls}
        >
          <motion.div
            className="size-full"
            style={{ y: dismissY, scale: dismissScale, opacity: dismissOpacity, touchAction: 'none' }}
            drag={canDismiss ? 'y' : false}
            dragDirectionLock
            dragMomentum={false}
            dragElastic={0}
            onDirectionLock={(axis) => { dragAxis.current = axis }}
            onDragStart={() => { dragAxis.current = null }}
            onDragEnd={onDismissEnd}
          >
            <div ref={emblaRef} className="size-full overflow-hidden">
              <div className="flex h-full">
                {media.map((m, i) => (
                  <div
                    key={m.url}
                    className="flex h-full min-w-0 shrink-0 grow-0 basis-full items-center justify-center p-4"
                  >
                    {mounted.current.has(i) && (
                      m.type === 'video' ? (
                        i === index ? (
                          <video
                            src={m.url}
                            poster={m.previewImageUrl}
                            controls
                            autoPlay
                            className="max-h-full max-w-full rounded"
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <img src={m.previewImageUrl ?? m.url} alt="" draggable={false} decoding="async" className="max-h-full max-w-full select-none rounded object-contain" />
                        )
                      ) : (
                        /* 對應 Folo DOMImageViewer 的 TransformWrapper 配置 */
                        <TransformWrapper
                          ref={(r) => {
                            if (r) zoomRefs.current.set(i, r)
                            else zoomRefs.current.delete(i)
                          }}
                          initialScale={1}
                          minScale={1}
                          maxScale={4}
                          /* smooth 開啟時實際幅度是 step × |deltaY|，觸控板兩指縮放的 deltaY 很大，
                           * step 0.1 會一下就衝到 maxScale。壓到 0.012（略低於套件預設 0.015）才跟得上手感 */
                          wheel={{ step: 0.012 }}
                          pinch={{ step: 0.5 }}
                          doubleClick={{ step: 2, mode: 'toggle', animationTime: 200, animationType: 'easeInOutCubic' }}
                          limitToBounds
                          centerOnInit
                          centerZoomedOut
                          smooth
                          disabled={i !== index}
                          /* 未縮放時停用平移，讓左右切換／拖曳關閉接手 */
                          panning={{ disabled: !isZoomed }}
                          onTransform={(_, state) => { if (i === index) setScale(state.scale) }}
                        >
                          <TransformComponent
                            wrapperClass="!size-full"
                            contentClass="!size-full flex items-center justify-center"
                          >
                            <img
                              src={m.url}
                              alt=""
                              draggable={false}
                              decoding="async"
                              className={cn(
                                'max-h-full max-w-full select-none rounded object-contain',
                                i === index && isZoomed ? 'cursor-grab' : 'cursor-zoom-in',
                              )}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </TransformComponent>
                        </TransformWrapper>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </motion.div>
        {index > 0 && (
          <NavArrow side="left" label={t('lite.ui.previous')} onClick={(e) => { e.stopPropagation(); goTo(index - 1) }}>
            <LeftIcon className="size-5" />
          </NavArrow>
        )}
        {index < media.length - 1 && (
          <NavArrow side="right" label={t('lite.ui.next')} onClick={(e) => { e.stopPropagation(); goTo(index + 1) }}>
            <RightArrowIcon className="size-5" />
          </NavArrow>
        )}
      </div>

      {/* 底部縮圖列（對應 PreviewMediaContent 的 thumbnail strip） */}
      {media.length > 1 && (
        <div className="box-content flex h-16 shrink-0 items-center justify-center gap-2 overflow-x-auto px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {media.map((m, i) => (
            <button
              key={m.url}
              onClick={(e) => { e.stopPropagation(); goTo(i) }}
              className={cn(
                'relative size-11 shrink-0 overflow-hidden rounded-md transition-[opacity,box-shadow] duration-200',
                i === index ? 'ring-2 ring-accent' : 'opacity-50 hover:opacity-90',
              )}
            >
              <img
                src={m.type === 'video' ? (m.previewImageUrl ?? m.url) : m.url}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
              {m.type === 'video' && (
                <span className="icon-[mingcute--play-fill] absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow" />
              )}
            </button>
          ))}
        </div>
      )}
    </motion.div>
  )
}

/* 左右箭頭：hover 才浮現（對應 Folo GlassButton 的 opacity-0 group-hover:opacity-100） */
function NavArrow({ side, label, onClick, children }: {
  side: 'left' | 'right'
  /** 箭頭只有圖示，螢幕閱讀器靠這個念出用途 */
  label: string
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 center size-10 -translate-y-1/2 rounded-full bg-white/10 text-white',
        'opacity-0 transition-opacity duration-200 hover:bg-white/20 group-hover:opacity-100',
        // 觸控裝置沒有 hover，改用左右滑動換張
        'pointer-coarse:hidden',
        side === 'left' ? 'left-4' : 'right-4',
      )}
    >
      {children}
    </button>
  )
}
