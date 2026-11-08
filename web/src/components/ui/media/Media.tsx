// 照抄 Folo components/ui/media/Media.tsx，去除單機版用不到的部分：
// img-proxy（無代理直連原圖）、blurhash（feed 資料沒有 hash，占位改 bg-border）、
// popper 預覽（由外層 lightbox 處理）、IndexedDB 尺寸快取（改由 onLoad 回報）
// 有 width/height 時用 AspectRatio 佔位防版面跳動（對應 Folo Media.tsx:394-421）
import { memo, useState, type FC, type ImgHTMLAttributes, type VideoHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { thumbnailImage } from '@/api'
import { cn } from '@/lib/cn'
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
    src: rawSrc, style, type, previewImageUrl: rawPreviewImageUrl, showFallback, inline,
    fitContent, fitContainer, videoClassName, ...rest
  } = props
  // 縮圖改抓小尺寸版本（目前只有 Twitter）；影片本身不換
  const src = thumbnail && type === 'photo' ? thumbnailImage(rawSrc) : rawSrc
  const previewImageUrl = thumbnail ? thumbnailImage(rawPreviewImageUrl) : rawPreviewImageUrl

  const [isError, setIsError] = useState(false)
  const [mediaLoadState, setMediaLoadState] = useState<'loading' | 'loaded'>(
    src && isImageLoadedSet.has(src) ? 'loaded' : 'loading',
  )

  // 注意：不能用 useMemo 包（先前版本漏掉 rest 依賴，onClick/onLoad 會抓到過期 closure）
  const InnerContent = (() => {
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
  })()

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

  const numWidth = Number.parseInt((props as { width?: number | string }).width as string)
  const numHeight = Number.parseInt((props as { height?: number | string }).height as string)

  return (
    <span
      data-state={type !== 'video' ? mediaLoadState : undefined}
      className={cn('relative overflow-hidden rounded', inline ? 'inline' : 'block', className)}
      style={style}
    >
      {numWidth > 0 && numHeight > 0 ? (
        <AspectRatio width={numWidth} height={numHeight} fitContent={fitContent} fitContainer={fitContainer}>
          {/* 佔位底（Folo 用 blurhash；lite 的 feed 沒有 hash，改純色 bg-border，載入後淡出） */}
          <span
            className={cn(
              'pointer-events-none absolute inset-0 overflow-hidden rounded bg-border transition-opacity duration-200',
              mediaLoadState === 'loaded' && 'opacity-0',
            )}
          />
          <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded">
            {InnerContent}
          </span>
        </AspectRatio>
      ) : (
        InnerContent
      )}
    </span>
  )
}

export const Media: FC<MediaProps> = memo((props) => <MediaImpl {...props} key={props.src} />)

/* 對應 Folo 的 FallbackMedia */
const FallbackMedia: FC<MediaProps> = ({ mediaContainerClassName, className, ...props }) => {
  const { t } = useTranslation('common')
  return (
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
      <p className="text-xs text-text-secondary">{t('lite.ui.media_load_failed')}</p>
      {/* 對應 Folo FallbackMedia 的 original media url 連結 */}
      {props.src && (
        <a
          href={props.src}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="center gap-0.5 text-xs text-text-secondary underline underline-offset-2 hover:text-accent"
        >
          {t('lite.ui.open_original_media')}
          <span className="icon-[mingcute--external-link-line] size-3 shrink-0" />
        </a>
      )}
    </div>
  </div>
  )
}

/* 對應 Folo Media.tsx:453-498 的 AspectRatio：以 scaleFactor 邏輯決定內容寬度。
 * 差異：Folo 用 JS 量測 containerWidth 算 scaleFactor，lite 改用等價的 CSS——
 * fitContent＝可放大到容器寬（scaleFactor = containerWidth / width）；
 * 預設＝只縮不放（scaleFactor = min(1, containerWidth / width)，即 width 上限 + max-w-full）；
 * fitContainer＝直接撐滿容器。高度以 CSS aspect-ratio 隨寬度推算，載入前就佔好版面 */
const AspectRatio: FC<{
  width: number
  height: number
  fitContent?: boolean
  fitContainer?: boolean
  children: React.ReactNode
}> = ({ width, height, fitContent, fitContainer, children }) => (
  <span
    className="relative block max-w-full"
    style={
      fitContainer
        ? { width: '100%', height: '100%' }
        : {
            width: fitContent ? '100%' : `${width}px`,
            aspectRatio: `${width} / ${height}`,
          }
    }
  >
    {children}
  </span>
)

/* 對應 Folo 的 VideoPreview：hover 進入才初始化播放器並自動播放，離開暫停 */
const VideoPreview: FC<{
  src: string
  previewImageUrl?: string
  thumbnail?: boolean
  videoClassName?: string
}> = ({ src, previewImageUrl, thumbnail = false, videoClassName }) => {
  // <video> 只在 hover 期間存在（進入掛載、離開卸載）。
  // 不能像舊版「沒 poster 就一掛載建立、hover 過就永久保留」：Chrome 全頁約 75 個
  // 媒體元素/解碼器上限，圖片牆的影片卡會把解碼器與 GPU 記憶體吃光（整頁黑屏）
  const [isInitVideoPlayer, setIsInitVideoPlayer] = useState(false)
  const [videoRef, setVideoRef] = useState<VideoPlayerRef | null>(null)
  const [, forceUpdate] = useState(0)
  const isPaused = videoRef ? videoRef.getState().paused : true

  return (
    <div
      className="size-full"
      onMouseEnter={() => setIsInitVideoPlayer(true)}
      onMouseLeave={() => {
        videoRef?.controls.pause()
        setIsInitVideoPlayer(false)
        setVideoRef(null)
        requestAnimationFrame(() => forceUpdate((n) => n + 1))
      }}
    >
      {!isInitVideoPlayer ? (
        previewImageUrl ? (
          <img src={previewImageUrl} className={cn('size-full object-cover', videoClassName)} />
        ) : (
          <span className={cn('block size-full bg-black/80', videoClassName)} />
        )
      ) : (
        <VideoPlayer
          variant={thumbnail ? 'thumbnail' : 'preview'}
          controls={false}
          src={src}
          poster={previewImageUrl}
          ref={setVideoRef}
          muted
          autoPlay
          onPlay={() => forceUpdate((n) => n + 1)}
          onPause={() => forceUpdate((n) => n + 1)}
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
