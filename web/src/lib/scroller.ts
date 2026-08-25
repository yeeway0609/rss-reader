// 照抄 Folo packages/internal/utils/src/scroller.ts 的 springScrollTo
// （去掉 springScrollToElement；scroller 必填，不 fallback document）
import type { Transition } from 'motion/react'
import { animateValue } from 'motion/react'

const spring: Transition = {
  type: 'spring',
  stiffness: 1000,
  damping: 250,
}

/** 用 spring 動畫把 scroller 捲到 targetY；使用者滾輪/觸控介入時立即中止 */
export const springScrollTo = (targetY: number, scrollerElement: HTMLElement) => {
  const { scrollTop } = scrollerElement

  let isStop = false
  const stopSpringScrollHandler = () => {
    isStop = true
    animation.stop()
  }

  const el = scrollerElement
  const animation = animateValue({
    keyframes: [scrollTop + 1, targetY],
    autoplay: true,
    ...spring,
    onPlay() {
      el.addEventListener('wheel', stopSpringScrollHandler, { capture: true })
      el.addEventListener('touchmove', stopSpringScrollHandler)
    },
    onUpdate(latest) {
      if (latest <= 0) {
        animation.stop()
        return
      }
      if (isStop) return
      el.scrollTo(0, latest)
    },
  })

  animation.then(() => {
    el.removeEventListener('wheel', stopSpringScrollHandler, { capture: true })
    el.removeEventListener('touchmove', stopSpringScrollHandler)
  })

  return animation
}
