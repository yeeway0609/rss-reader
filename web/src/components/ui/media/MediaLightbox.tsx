// 媒體燈箱（對應 Folo PreviewMediaContent 的精簡版）：
// 圖片/影片預覽、←/→ 切換、底部縮圖列、滾輪縮放、拖曳平移、雙擊切換縮放、Esc 關閉
import { useEffect, useRef, useState } from 'react'
import type { MediaItem } from '../../../api'
import { cn } from '../../../lib/cn'
import { nav } from '../../../lib/nav'
import { motion } from 'motion/react'
import { CloseIcon, ExternalLinkIcon, LeftIcon, RightArrowIcon } from '../../icons'

export interface LightboxOrigin {
  x: number
  y: number
  width: number
  height: number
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
  const current = media[index] ?? media[0]
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const dragState = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null)

  /* 切換媒體時重置縮放 */
  useEffect(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [index])

  useEffect(() => {
    nav.overlayOpen = true
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowLeft' && index > 0) onIndexChange(index - 1)
      if (e.key === 'ArrowRight' && index < media.length - 1) onIndexChange(index + 1)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      nav.overlayOpen = false
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [index, media.length, onClose, onIndexChange])

  if (!current) return null

  const onWheel = (e: React.WheelEvent) => {
    if (current.type !== 'photo') return
    e.stopPropagation()
    const next = Math.min(4, Math.max(1, scale - e.deltaY * 0.01))
    setScale(next)
    if (next === 1) setOffset({ x: 0, y: 0 })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (scale === 1 || current.type !== 'photo') return
    e.preventDefault()
    dragState.current = { startX: e.clientX, startY: e.clientY, baseX: offset.x, baseY: offset.y }
    const onMove = (ev: PointerEvent) => {
      const d = dragState.current
      if (!d) return
      setOffset({ x: d.baseX + ev.clientX - d.startX, y: d.baseY + ev.clientY - d.startY })
    }
    const onUp = () => {
      dragState.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-50 flex flex-col bg-black/85"
      onClick={onClose}
    >
      <div className="flex h-12 shrink-0 items-center justify-between px-4 text-white/80">
        <span className="min-w-0 truncate text-sm">{title}</span>
        <div className="flex items-center gap-1">
          {scale !== 1 && (
            <span className="mr-1 text-xs tabular-nums text-white/50">{Math.round(scale * 100)}%</span>
          )}
          {onOpenEntry && (
            <button
              onClick={(e) => { e.stopPropagation(); onOpenEntry() }}
              className="rounded-md px-2 py-1 text-xs hover:bg-white/10"
            >
              查看內文
            </button>
          )}
          {entryUrl && (
            <button
              title="開啟原文"
              onClick={(e) => { e.stopPropagation(); window.open(entryUrl, '_blank') }}
              className="center size-8 rounded-md hover:bg-white/10"
            >
              <ExternalLinkIcon className="size-4" />
            </button>
          )}
          <button onClick={onClose} className="center size-8 rounded-md hover:bg-white/10">
            <CloseIcon className="size-4" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4" onWheel={onWheel}>
        <motion.div
          className="flex max-h-full max-w-full items-center justify-center"
          initial={origin ? {
            x: origin.x + origin.width / 2 - window.innerWidth / 2,
            y: origin.y + origin.height / 2 - window.innerHeight / 2,
            scale: Math.max(0.1, origin.width / (window.innerWidth * 0.7)),
            opacity: 0.4,
          } : { scale: 0.92, opacity: 0 }}
          animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
          transition={{ type: 'spring', duration: 0.4, bounce: 0.15 }}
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
          <img
            key={current.url}
            src={current.url}
            alt=""
            draggable={false}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              cursor: scale > 1 ? 'grab' : 'zoom-in',
              transition: dragState.current ? 'none' : 'transform 150ms ease',
            }}
            className="max-h-full max-w-full select-none rounded object-contain"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation()
              setScale((s) => (s === 1 ? 2 : 1))
              setOffset({ x: 0, y: 0 })
            }}
            onPointerDown={onPointerDown}
          />
        )}
        </motion.div>
        {index > 0 && (
          <NavArrow side="left" onClick={(e) => { e.stopPropagation(); onIndexChange(index - 1) }}>
            <LeftIcon className="size-5" />
          </NavArrow>
        )}
        {index < media.length - 1 && (
          <NavArrow side="right" onClick={(e) => { e.stopPropagation(); onIndexChange(index + 1) }}>
            <RightArrowIcon className="size-5" />
          </NavArrow>
        )}
      </div>

      {/* 底部縮圖列（對應 PreviewMediaContent 的 thumbnail strip） */}
      {media.length > 1 && (
        <div className="flex h-16 shrink-0 items-center justify-center gap-2 overflow-x-auto px-4 pb-2">
          {media.map((m, i) => (
            <button
              key={m.url}
              onClick={(e) => { e.stopPropagation(); onIndexChange(i) }}
              className={cn(
                'relative size-11 shrink-0 overflow-hidden rounded-md transition-all duration-200',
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

function NavArrow({ side, onClick, children }: {
  side: 'left' | 'right'
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'absolute top-1/2 center size-10 -translate-y-1/2 rounded-full bg-white/10 text-white hover:bg-white/20',
        side === 'left' ? 'left-4' : 'right-4',
      )}
    >
      {children}
    </button>
  )
}
