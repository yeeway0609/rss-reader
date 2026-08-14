// Folo components/ui/media/VideoPlayer.tsx 的精簡版：
// 只實作 SwipeMedia / Media 用到的 thumbnail/preview 變體（muted、無控制列、hover 播放），
// 保留相同的 VideoPlayerRef 介面（getState().paused + controls.play/pause）
import { useImperativeHandle, useRef, useState, type VideoHTMLAttributes } from 'react'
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
  const [paused, setPaused] = useState(true)

  useImperativeHandle(ref, () => ({
    getElement: () => videoRef.current,
    getState: () => ({ paused }),
    controls: {
      play: () => videoRef.current?.play(),
      pause: () => videoRef.current?.pause(),
    },
  }))

  return (
    <video
      ref={videoRef}
      src={src}
      loop
      playsInline
      preload="metadata"
      onPlay={() => setPaused(false)}
      onPause={() => setPaused(true)}
      className={cn(variant === 'thumbnail' && 'size-full object-cover', className)}
      {...rest}
    />
  )
}
