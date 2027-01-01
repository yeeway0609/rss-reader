// 貼文與圖片牆裡的影片：平常只放封面，滑鼠移上去靜音預覽，點了才有聲播放。
// 電腦在原位播放（要全螢幕按控制列的鈕）；iPhone 直接進系統的全螢幕播放器
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { thumbnailImage } from '@/api'
import { cn } from '@/lib/cn'
import { isIPhone, playFullscreen, prepareVideo } from './native-video'

/** iPhone：影片在畫面上停留這麼久才預先載入，快速滑過的不載 */
const PREPARE_DWELL_MS = 300

/** 正在有聲播放的那一部：同時只播一部 */
let active: HTMLVideoElement | null = null
function takeOver(video: HTMLVideoElement) {
  if (active !== video) active?.pause()
  active = video
}

export function InlineVideo({ src, poster, className, onStart, onRatio }: {
  src: string
  poster?: string
  className?: string
  /** 使用者點了播放 */
  onStart?: () => void
  /** 開始播放後回報影片的寬高比（寬 / 高） */
  onRatio?: (ratio: number) => void
}) {
  const { t } = useTranslation('common')
  // <video> 只在預覽或播放時存在：Chrome 全頁約 75 個媒體元素／解碼器上限，
  // 圖片牆的影片卡常駐的話會把解碼器與 GPU 記憶體吃光（整頁黑屏）
  const [mode, setMode] = useState<'idle' | 'preview' | 'playing'>('idle')
  const playing = mode === 'playing'
  const videoRef = useRef<HTMLVideoElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  /** iPhone：點了，還在等系統播放器打開 */
  const [loading, setLoading] = useState(false)

  const fail = () => toast.error(t('lite.ui.media_load_failed'))

  // 預覽時就載好 metadata 的話，開始播放後不會再觸發 loadedmetadata
  const reportRatio = (video: HTMLVideoElement) => {
    if (video.videoWidth && video.videoHeight) onRatio?.(video.videoWidth / video.videoHeight)
  }

  const start = () => {
    if (playing || loading) return
    onStart?.()
    if (isIPhone()) {
      playFullscreen({
        src,
        anchor: rootRef.current!,
        onLoading: setLoading,
        onFail: fail,
        onFallback: () => setMode('playing'),
      })
      return
    }
    // 有聲播放要在點擊事件裡同步呼叫 play()，所以先把 <video> 畫出來
    flushSync(() => setMode('playing'))
    const video = videoRef.current
    if (!video) return
    video.currentTime = 0
    takeOver(video)
    reportRatio(video)
    // 載入失敗由 onError 處理；播放前就被暫停或卸載也會 reject，不算錯誤
    video.play().catch(() => {})
  }

  useEffect(() => {
    const el = rootRef.current
    if (!el || !isIPhone()) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer)
      if (entry.isIntersecting) timer = setTimeout(() => prepareVideo(src), PREPARE_DWELL_MS)
    }, { threshold: 0.5 })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [src])

  // 捲出畫面、輪播滑到別張時暫停。全螢幕與子母畫面時頁面版面會變，不能照位置判斷
  useEffect(() => {
    const video = videoRef.current
    if (!playing || !video) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) return
      if (document.fullscreenElement === video || document.pictureInPictureElement === video) return
      video.pause()
    })
    observer.observe(video)
    return () => observer.disconnect()
  }, [playing])

  return (
    <div
      ref={rootRef}
      data-playing={playing || undefined}
      className={cn('@container relative size-full overflow-hidden bg-black', !playing && 'cursor-pointer', className)}
      onClick={(e) => { e.stopPropagation(); start() }}
      // 觸控點一下也會觸發 enter，只有滑鼠才預覽
      onPointerEnter={(e) => { if (e.pointerType === 'mouse' && mode === 'idle') setMode('preview') }}
      onPointerLeave={() => { if (mode === 'preview') setMode('idle') }}
    >
      {mode === 'idle' ? (
        poster && <img src={thumbnailImage(poster)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <video
          ref={videoRef}
          src={src}
          poster={poster}
          playsInline
          autoPlay
          muted={!playing}
          loop={!playing}
          controls={playing}
          className={cn('size-full', playing ? 'object-contain' : 'object-cover')}
          onPlay={(e) => { if (playing) takeOver(e.currentTarget) }}
          onLoadedMetadata={(e) => { if (playing) reportRatio(e.currentTarget) }}
          onError={() => {
            if (playing) fail()
            setMode('idle')
          }}
        />
      )}
      {/* 卡片太窄時（圖片牆）瀏覽器的控制列會藏起全螢幕鈕，自己補一顆 */}
      {playing && document.fullscreenEnabled && (
        <button
          type="button"
          aria-label={t('lite.ui.fullscreen')}
          title={t('lite.ui.fullscreen')}
          onClick={() => { videoRef.current?.requestFullscreen?.().catch(() => {}) }}
          className="center absolute left-2 top-2 size-7 rounded-md bg-black/50 text-white/90 hover:bg-black/70 @xs:hidden"
        >
          <span className="icon-[mingcute--fullscreen-line] size-4" />
        </button>
      )}
      {mode === 'idle' && (
        <button
          type="button"
          aria-label={t('lite.ui.play_video')}
          className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-3xl text-white/80"
        >
          <span className={loading ? 'icon-[mingcute--loading-3-line] animate-spin' : 'icon-[mingcute--play-fill]'} />
        </button>
      )}
    </div>
  )
}
