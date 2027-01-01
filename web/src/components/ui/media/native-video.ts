/* iPhone 的系統全螢幕播放器。
 * - 元素掛在 body、不放在貼文裡：手機轉橫時版面會切換、列表會重建，放在裡面影片會跟著中斷。
 * - iOS 的進出場動畫從元素所在的位置放大／縮回，所以播放時要疊在預覽圖上。
 * - 關掉後只暫停、藏起來，不能馬上從 DOM 拿掉：退場動畫還沒跑完就移除，iOS 的全螢幕狀態會卡住，
 *   下一次進不了全螢幕，變成一個蓋在頁面上又關不掉的播放器。
 * - 不能指望 iOS 在播放時自己進全螢幕（加到主畫面的 app 會直接在頁面裡播），一定要呼叫 webkitEnterFullscreen */

interface IPhoneVideo extends HTMLVideoElement {
  webkitDisplayingFullscreen?: boolean
  webkitPresentationMode?: string
  webkitEnterFullscreen?: () => void
  webkitSetPresentationMode?: (mode: string) => void
}

export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent)

/* 先載好開頭資訊（幾十 KB）的影片：要有 metadata 才能進全螢幕，點了才載會等上一陣子。
 * iOS 同時能開的影片有限，只留最近幾支 */
const MAX_PREPARED = 4
const prepared = new Map<string, IPhoneVideo>()

/** 呼叫全螢幕後這麼久還沒進去，就當作進不去 */
const ENTER_TIMEOUT_MS = 1000
/** 比 iOS 的退場動畫長 */
const RELEASE_DELAY_MS = 2000

const hide = (video: HTMLVideoElement) => { video.style.opacity = '0' }

function createVideo(src: string) {
  const video: IPhoneVideo = document.createElement('video')
  video.preload = 'metadata'
  video.src = src
  video.ariaHidden = 'true'
  // 不設 controls：系統播放器自己有控制列
  Object.assign(video.style, {
    position: 'fixed', left: '0', top: '0', width: '1px', height: '1px',
    objectFit: 'cover', pointerEvents: 'none',
  })
  hide(video)
  document.body.append(video)
  return video
}

/** 放掉連線與解碼器，不等瀏覽器回收 */
function release(video: HTMLVideoElement) {
  video.pause()
  hide(video)
  setTimeout(() => {
    video.remove()
    video.removeAttribute('src')
    video.load()
  }, RELEASE_DELAY_MS)
}

/** 目前在播的，不能被擠掉 */
let current: { video: IPhoneVideo; close: () => void } | null = null

export function prepareVideo(src: string): IPhoneVideo {
  let video = prepared.get(src)
  prepared.delete(src)
  // 載入失敗過的重新來，不然點了也播不了
  if (video?.error) {
    release(video)
    video = undefined
  }
  video ??= createVideo(src)
  prepared.set(src, video)
  for (const [key, old] of prepared) {
    if (prepared.size <= MAX_PREPARED) break
    if (old === current?.video) continue
    prepared.delete(key)
    release(old)
  }
  return video
}

/** 要在點擊事件裡同步呼叫，否則 iOS 會擋掉有聲播放 */
export function playFullscreen({ src, anchor, onLoading, onFail, onFallback }: {
  src: string
  /** 預覽圖：動畫從這裡放大 */
  anchor: HTMLElement
  onLoading: (loading: boolean) => void
  onFail: () => void
  /** 進不了全螢幕：改在原位播放 */
  onFallback: () => void
}) {
  current?.close()
  const video = prepareVideo(src)

  const events = new AbortController()
  const on = (type: string, fn: () => void) => video.addEventListener(type, fn, { signal: events.signal })
  let timer: ReturnType<typeof setTimeout> | undefined
  const inPip = () => video.webkitPresentationMode === 'picture-in-picture'
  const isOpen = () => !!video.webkitDisplayingFullscreen || inPip()

  const close = () => {
    if (events.signal.aborted) return
    events.abort()
    clearTimeout(timer)
    video.pause()
    if (inPip()) video.webkitSetPresentationMode?.('inline')
    hide(video)
    onLoading(false)
    current = null
  }
  current = { video, close }

  // 進過一次就不再自動進：離開的瞬間若剛好收到 playing，會又被拉回全螢幕
  let entered = false
  const enter = () => {
    if (entered || isOpen()) return
    // 載入期間可能捲動過
    if (anchor.isConnected) {
      const { left, top, width, height } = anchor.getBoundingClientRect()
      Object.assign(video.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
    }
    video.style.opacity = '1'
    try { video.webkitEnterFullscreen?.() } catch { /* 下面的計時器會處理 */ }
    timer ??= setTimeout(() => {
      if (entered || isOpen()) return
      close()
      onFallback()
    }, ENTER_TIMEOUT_MS)
  }

  let wasPip = false
  on('webkitbeginfullscreen', () => { entered = true; onLoading(false) })
  on('webkitendfullscreen', () => {
    setTimeout(() => {
      // 切到子母畫面也會離開全螢幕，這時要讓它繼續播
      if (inPip()) hide(video)
      else close()
    })
  })
  on('webkitpresentationmodechanged', () => {
    if (wasPip && video.webkitPresentationMode === 'inline') close()
    wasPip = inPip()
  })
  on('playing', enter)
  on('error', () => { close(); onFail() })

  // 上次看到一半或看完的，從頭開始
  if (video.currentTime) video.currentTime = 0
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) enter()
  else {
    onLoading(true)
    on('loadedmetadata', enter)
  }
  video.play().catch(() => {})
}
