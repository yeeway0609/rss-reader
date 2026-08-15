// Folo components/ui/media/VideoPlayer.tsx 的精簡版：
// 只實作 SwipeMedia / Media 用到的 thumbnail/preview 變體（muted、無控制列、hover 播放），
// 保留相同的 VideoPlayerRef 介面（getState().paused + controls.play/pause）
import { useImperativeHandle, useRef, type VideoHTMLAttributes } from 'react'
import { cn } from '../../../lib/cn'

export type VideoPlayerRef = {
  getElement: () => HTMLVideoElement | null
  getState: () => { paused: boolean }
  controls: {
    play: () => Promise<void> | undefined
    pause: () => void
  }
}

type VideoPlayerProps = {
  src: string
  variant?: 'preview' | 'player' | 'thumbnail'
  ref?: React.Ref<VideoPlayerRef | null>
} & VideoHTMLAttributes<HTMLVideoElement>

export function VideoPlayer({ ref, src, className, variant = 'preview', ...rest }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  // paused 走 ref、handle 依賴 []：handle 每次 render 重建的話，callback ref（父層 setState）
  // 會被反覆以 null/新物件呼叫 → 無限更新迴圈 → React 整棵卸載（畫面全黑）
  const pausedRef = useRef(true)

  useImperativeHandle(ref, () => ({
    getElement: () => videoRef.current,
    getState: () => ({ paused: pausedRef.current }),
    controls: {
      play: () => videoRef.current?.play(),
      pause: () => videoRef.current?.pause(),
    },
  }), [])

  return (
    <video
      ref={videoRef}
      src={src}
      loop
      playsInline
      preload="metadata"
      onPlay={(e) => { pausedRef.current = false; rest.onPlay?.(e) }}
      onPause={(e) => { pausedRef.current = true; rest.onPause?.(e) }}
      className={cn(variant === 'thumbnail' && 'size-full object-cover', className)}
      {...rest}
    />
  )
}
