// 照抄 Folo components/ui/media/Media.tsx，去除單機版用不到的部分：
// img-proxy（無代理直連原圖）、blurhash（feed 資料沒有 hash，占位改 bg-border）、
// popper 預覽（由外層 lightbox 處理）、IndexedDB 尺寸快取（改由 onLoad 回報）
import { memo, useMemo, useState, type FC, type ImgHTMLAttributes, type VideoHTMLAttributes } from 'react'
import { cn } from '../../../lib/cn'
import { VideoPlayer, type VideoPlayerRef } from './VideoPlayer'

type BaseProps = {
  mediaContainerClassName?: string
  showFallback?: boolean
  thumbnail?: boolean
  inline?: boolean
  fitContent?: boolean
  fitContainer?: boolean
  videoClassName?: string
}

const isImageLoadedSet = new Set<string>()

export type MediaProps = BaseProps &
  (
    | (ImgHTMLAttributes<HTMLImageElement> & {
        type: 'photo'
        previewImageUrl?: string
      })
    | (VideoHTMLAttributes<HTMLVideoElement> & {
        type: 'video'
        previewImageUrl?: string
      })
  )

const MediaImpl: FC<MediaProps> = ({ className, mediaContainerClassName, thumbnail, ...props }) => {
  const {
    src, style, type, previewImageUrl, showFallback, inline,
    fitContent, fitContainer, videoClassName, ...rest
  } = props

  const [isError, setIsError] = useState(false)
  const [mediaLoadState, setMediaLoadState] = useState<'loading' | 'loaded'>(
    src && isImageLoadedSet.has(src) ? 'loaded' : 'loading',
  )

  const InnerContent = useMemo(() => {
    switch (type) {
      case 'photo': {
        return (
          <img
            {...(rest as ImgHTMLAttributes<HTMLImageElement>)}
            onError={() => setIsError(true)}
            className={cn(
              'size-full object-contain',
              inline && 'inline size-auto align-sub',
              'duration-200',
              mediaLoadState === 'loaded' ? 'opacity-100' : 'opacity-0',
              '!my-0',
              mediaContainerClassName,
            )}
            src={src}
            onLoad={(e) => {
              setMediaLoadState('loaded')
              if (src) isImageLoadedSet.add(src)
              ;(rest as ImgHTMLAttributes<HTMLImageElement>).onLoad?.(e)
            }}
          />
        )
      }
      case 'video': {
        return (
          <span
            className={cn('center relative size-full cursor-pointer object-cover', mediaContainerClassName)}
            onClick={(rest as VideoHTMLAttributes<HTMLVideoElement>).onClick as React.MouseEventHandler}
          >
            <VideoPreview
              src={src!}
              previewImageUrl={previewImageUrl}
              thumbnail={thumbnail}
              videoClassName={videoClassName}
            />
          </span>
        )
      }
      default: {
        return null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, src, previewImageUrl, thumbnail, videoClassName, inline, mediaLoadState, mediaContainerClassName])

  if (!type || !src) return null

  if (isError) {
    if (showFallback) {
      return <FallbackMedia mediaContainerClassName={mediaContainerClassName} className={className} {...props} />
    }
    return (
      <div className={cn('relative overflow-hidden rounded', className)} style={style}>
        <span className={cn('relative inline-block size-full max-w-full bg-material-ultra-thick', mediaContainerClassName)} />
      </div>
    )
  }

  return (
    <span
      data-state={type !== 'video' ? mediaLoadState : undefined}
      className={cn('relative overflow-hidden rounded', inline ? 'inline' : 'block', className)}
      style={style}
    >
      {InnerContent}
    </span>
  )
}

export const Media: FC<MediaProps> = memo((props) => <MediaImpl {...props} key={props.src} />)

/* 對應 Folo 的 FallbackMedia */
const FallbackMedia: FC<MediaProps> = ({ mediaContainerClassName, className, ...props }) => (
  <div className={className} style={props.style}>
    <div
      className={cn(
        'size-full',
        'center rounded bg-material-ultra-thick',
        'not-prose !flex max-h-full flex-col space-y-1 p-4',
        mediaContainerClassName,
      )}
    >
      <span className="icon-[mingcute--close-line] text-xl text-red-500" />
      <p className="text-xs text-text-secondary">媒體載入失敗</p>
    </div>
  </div>
)

/* 對應 Folo 的 VideoPreview：hover 進入才初始化播放器並自動播放，離開暫停 */
const VideoPreview: FC<{
  src: string
  previewImageUrl?: string
  thumbnail?: boolean
  videoClassName?: string
}> = ({ src, previewImageUrl, thumbnail = false, videoClassName }) => {
  const [isInitVideoPlayer, setIsInitVideoPlayer] = useState(!previewImageUrl)
  const [videoRef, setVideoRef] = useState<VideoPlayerRef | null>(null)
  const [, forceUpdate] = useState(0)
  const isPaused = videoRef ? videoRef.getState().paused : true

  return (
    <div
      className="size-full"
      onMouseEnter={() => {
        videoRef?.controls.play()?.then(() => forceUpdate((n) => n + 1))
      }}
      onMouseLeave={() => {
        videoRef?.controls.pause()
        requestAnimationFrame(() => forceUpdate((n) => n + 1))
      }}
    >
      {!isInitVideoPlayer ? (
        <img
          src={previewImageUrl}
          className={cn('size-full object-cover', videoClassName)}
          onMouseEnter={() => setIsInitVideoPlayer(true)}
        />
      ) : (
        <VideoPlayer
          variant={thumbnail ? 'thumbnail' : 'preview'}
          controls={false}
          src={src}
          poster={previewImageUrl}
          ref={setVideoRef}
          muted
          className={cn('not-prose relative size-full object-cover', videoClassName)}
        />
      )}

      <div
        className={cn(
          'absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-3xl text-white/80 duration-200',
          isPaused ? 'opacity-100' : 'opacity-0',
        )}
      >
        <span className="icon-[mingcute--play-fill]" />
      </div>
    </div>
  )
}
