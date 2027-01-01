// 有 width/height 時用 AspectRatio 佔位防版面跳動
import { memo, useState, type FC, type ImgHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { thumbnailImage } from '@/api'
import { cn } from '@/lib/cn'

const isImageLoadedSet = new Set<string>()

export type MediaProps = ImgHTMLAttributes<HTMLImageElement> & {
  mediaContainerClassName?: string
  showFallback?: boolean
  thumbnail?: boolean
  inline?: boolean
  fitContent?: boolean
  fitContainer?: boolean
}

const MediaImpl: FC<MediaProps> = ({ className, mediaContainerClassName, thumbnail, ...props }) => {
  const { src: rawSrc, style, showFallback, inline, fitContent, fitContainer, ...rest } = props
  // 縮圖改抓小尺寸版本（目前只有 Twitter）
  const src = thumbnail ? thumbnailImage(rawSrc) : rawSrc

  const [isError, setIsError] = useState(false)
  const [mediaLoadState, setMediaLoadState] = useState<'loading' | 'loaded'>(
    src && isImageLoadedSet.has(src) ? 'loaded' : 'loading',
  )

  if (!src) return null

  // 注意：不能用 useMemo 包（先前版本漏掉 rest 依賴，onClick/onLoad 會抓到過期 closure）
  const image = (
    <img
      {...rest}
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
        isImageLoadedSet.add(src)
        rest.onLoad?.(e)
      }}
    />
  )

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

  const numWidth = Number.parseInt(props.width as string)
  const numHeight = Number.parseInt(props.height as string)

  return (
    <span
      data-state={mediaLoadState}
      className={cn('relative overflow-hidden rounded', inline ? 'inline' : 'block', className)}
      style={style}
    >
      {numWidth > 0 && numHeight > 0 ? (
        <AspectRatio width={numWidth} height={numHeight} fitContent={fitContent} fitContainer={fitContainer}>
          <span
            className={cn(
              'pointer-events-none absolute inset-0 overflow-hidden rounded bg-border transition-opacity duration-200',
              mediaLoadState === 'loaded' && 'opacity-0',
            )}
          />
          <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded">
            {image}
          </span>
        </AspectRatio>
      ) : (
        image
      )}
    </span>
  )
}

export const Media: FC<MediaProps> = memo((props) => <MediaImpl {...props} key={props.src} />)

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

/* fitContent＝可放大到容器寬；
 * 預設＝只縮不放（width 上限 + max-w-full）；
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
