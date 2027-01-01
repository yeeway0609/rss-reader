/* iPhone 的 <video> 沒有 playsinline 時，一播放就進系統的全螢幕播放器。
 * 元素掛在 body、不放在貼文裡：手機轉橫時版面會切換、列表會重建，放在裡面影片會跟著中斷 */

interface IPhoneVideo extends HTMLVideoElement {
  webkitDisplayingFullscreen?: boolean
  webkitPresentationMode?: string
  webkitEnterFullscreen?: () => void
}

export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent)

let current: HTMLVideoElement | null = null

/** 要在點擊事件裡同步呼叫，否則 iOS 會擋掉有聲播放 */
export function playFullscreen(src: string, onFail: () => void) {
  current?.remove()
  const video: IPhoneVideo = document.createElement('video')
  current = video
  const close = () => {
    video.pause()
    video.remove()
    if (current === video) current = null
  }
  video.src = src
  video.controls = true
  video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none'
  // 切到子母畫面也會離開全螢幕，這時要讓它繼續播
  video.addEventListener('webkitendfullscreen', () => {
    setTimeout(() => { if (video.webkitPresentationMode !== 'picture-in-picture') close() })
  })
  video.addEventListener('webkitpresentationmodechanged', () => {
    if (video.webkitPresentationMode === 'inline') close()
  })
  // 保險：沒有自動進全螢幕的話會變成只有聲音、沒有畫面
  video.addEventListener('playing', () => {
    if (!video.webkitDisplayingFullscreen && video.webkitPresentationMode !== 'picture-in-picture') video.webkitEnterFullscreen?.()
  })
  video.addEventListener('error', () => { close(); onFail() })
  document.body.append(video)
  video.play().catch(() => {})
}
