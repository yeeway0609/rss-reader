// 媒體燈箱（對應 Folo PreviewMediaContent）：
// 圖片/影片預覽、←/→ 切換、底部縮圖列、Esc 關閉、下載
// 縮放引擎用 react-zoom-pan-pinch（對應 Folo DOMImageViewer 的 TransformWrapper）：
// 鼠標為中心縮放、雙擊定點縮放、邊界回彈；未縮放時可往下拖曳關閉
// （拖曳距離連動 scale/opacity，對應 Folo PreviewMediaContent.tsx:27-49,102-125）
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MediaItem } from '@/api'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import type { PanInfo } from 'motion/react'
import { motion, useAnimationControls } from 'motion/react'
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch'
import { CloseIcon, ExternalLinkIcon, LeftIcon, RightArrowIcon } from '@/components/icons'
import { useOverlayZIndex } from '@/components/ui/modal'

export interface LightboxOrigin {
  x: number
  y: number
  width: number
  height: number
}

/* 對應 Folo PreviewMediaContent.tsx:27-39 的 calculateDragTransforms：
 * 拖曳距離換算縮放（1.0→0.7）與透明度（1.0→0.5） */
const calculateDragTransforms = (x: number, y: number) => {
  const maxDistance = 300
  const dragDistance = Math.hypot(x, y)
  const progress = Math.min(dragDistance / maxDistance, 1)
  return { scale: 1 - progress * 0.3, opacity: 1 - progress * 0.5 }
}

export function MediaLightbox({ media, index, title, entryUrl, origin, onIndexChange, onOpenEntry, onClose }: {
  media: MediaItem[]
  index: number
  title?: string
  entryUrl?: string | null
  /** 點擊來源卡片的位置（FLIP 放大過渡；缺省時退回縮放淡入） */
  origin?: LightboxOrigin | null
  onIndexChange: (i: number) => void
  onOpenEntry?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('common')
  const current = media[index] ?? media[0]
  /* 縮放百分比改讀 react-zoom-pan-pinch 的 scale（onTransform 回報） */
  const [scale, setScale] = useState(1)
  // 疊層管理：燈箱與其他彈窗共存時，後開的在上
  const lightboxZIndex = useOverlayZIndex()
  const zoomPct = Math.round(scale * 100)
  const isZoomed = zoomPct !== 100
  /* 拖曳關閉：外層容器由 motion controls 驅動（FLIP 進場後接手） */
  const controls = useAnimationControls()
  const lastDragEndAt = useRef(0)

  /* 切換媒體時重置縮放（TransformWrapper 以 url 為 key 重掛，這裡同步歸零顯示值） */
  useEffect(() => {
    setScale(1)
  }, [index])

  // overlayCount 只在掛載期間 ++ 一次（原本跟著 index 反覆 ++/-- 會讓疊層計數抖動）
  useEffect(() => {
    nav.overlayCount++
    return () => { nav.overlayCount-- }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowLeft' && index > 0) onIndexChange(index - 1)
      if (e.key === 'ArrowRight' && index < media.length - 1) onIndexChange(index + 1)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [index, media.length, onClose, onIndexChange])

  /* FLIP 進場（保留 lite 的來源放大過渡）：initial 從來源卡片位置起跳，
   * 進場後改由 controls 接手（拖曳關閉需要 controls.set 即時改 transform） */
  useEffect(() => {
    controls.start(
      { x: 0, y: 0, scale: 1, opacity: 1 },
      { type: 'spring', duration: 0.4, bounce: 0.15 },
    )
  }, [controls])

  if (!current) return null

  /* 未縮放的圖片才能往下拖曳關閉（縮放中交給 TransformWrapper 平移；影片不啟用） */
  const enableDragClose = current.type === 'photo' && !isZoomed

  const onDrag = (_: unknown, info: PanInfo) => {
    const t = calculateDragTransforms(info.offset.x, info.offset.y)
    controls.set({ scale: t.scale, x: info.offset.x * 0.3, y: info.offset.y * 0.3, opacity: t.opacity })
  }

  const onDragEnd = async (_: unknown, info: PanInfo) => {
    const dragDistance = Math.hypot(info.offset.x, info.offset.y)
    const velocityDistance = Math.hypot(info.velocity.x, info.velocity.y)
    /* 橫向為主的滑動＝切換上一張／下一張（對應 Folo App 燈箱的左右翻頁）。
     * 到了第一張／最後一張就回彈，不要當成關閉 */
    const horizontal = Math.abs(info.offset.x) > Math.abs(info.offset.y)
    if (horizontal && media.length > 1) {
      const swipe = Math.abs(info.offset.x) > 60 || Math.abs(info.velocity.x) > 400
      const dir = info.offset.x < 0 ? 1 : -1
      const target = index + dir
      lastDragEndAt.current = performance.now()
      controls.start({ x: 0, y: 0, scale: 1, opacity: 1 }, { type: 'spring', stiffness: 500, damping: 40 })
      if (swipe && target >= 0 && target < media.length) onIndexChange(target)
      return
    }
    /* 閾值照 Folo PreviewMediaContent.tsx:122-123 */
    const shouldClose =
      info.offset.y > 100 || dragDistance > 150 || info.velocity.y > 300 || velocityDistance > 500
    if (shouldClose) {
      await controls.start(
        { scale: 0.3, x: info.offset.x, y: info.offset.y, opacity: 0 },
        { type: 'spring', stiffness: 400, damping: 40 },
      )
      onClose()
    } else {
      lastDragEndAt.current = performance.now()
      controls.start({ x: 0, y: 0, scale: 1, opacity: 1 }, { type: 'spring', stiffness: 500, damping: 40 })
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
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      style={{ zIndex: lightboxZIndex }}
      className="fixed inset-0 flex flex-col bg-black/85"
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
      <div className="group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        {/* FLIP 進場保留在外層容器；縮放（TransformWrapper）在內層，兩者不互相干擾 */}
        <motion.div
          className="flex size-full items-center justify-center"
          initial={origin ? {
            x: origin.x + origin.width / 2 - window.innerWidth / 2,
            y: origin.y + origin.height / 2 - window.innerHeight / 2,
            scale: Math.max(0.1, origin.width / (window.innerWidth * 0.7)),
            opacity: 0.4,
          } : { scale: 0.92, opacity: 0 }}
          animate={controls}
          drag={enableDragClose}
          dragConstraints={{ top: 0, bottom: 300, left: -200, right: 200 }}
          dragElastic={{ top: 0, bottom: 0.3, left: 0.2, right: 0.2 }}
          onDrag={onDrag}
          onDragEnd={onDragEnd}
          style={{ cursor: enableDragClose ? 'grab' : undefined }}
        >
          {current.type === 'video' ? (
            <video
              key={current.url}
              src={current.url}
              poster={current.previewImageUrl}
              controls
              autoPlay
              className="max-h-full max-w-full rounded"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            /* 對應 Folo DOMImageViewer 的 TransformWrapper 配置 */
            <TransformWrapper
              key={current.url}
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
              /* 未縮放時停用平移，讓外層「往下拖曳關閉」接手 */
              panning={{ disabled: !isZoomed }}
              onTransform={(_, state) => setScale(state.scale)}
            >
              <TransformComponent
                wrapperClass="!size-full"
                contentClass="!size-full flex items-center justify-center"
              >
                <img
                  src={current.url}
                  alt=""
                  draggable={false}
                  className={cn(
                    'max-h-full max-w-full select-none rounded object-contain',
                    isZoomed ? 'cursor-grab' : 'cursor-zoom-in',
                  )}
                  onClick={(e) => e.stopPropagation()}
                />
              </TransformComponent>
            </TransformWrapper>
          )}
        </motion.div>
        {index > 0 && (
          <NavArrow side="left" label={t('lite.ui.previous')} onClick={(e) => { e.stopPropagation(); onIndexChange(index - 1) }}>
            <LeftIcon className="size-5" />
          </NavArrow>
        )}
        {index < media.length - 1 && (
          <NavArrow side="right" label={t('lite.ui.next')} onClick={(e) => { e.stopPropagation(); onIndexChange(index + 1) }}>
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
              onClick={(e) => { e.stopPropagation(); onIndexChange(i) }}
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
