// 照抄 Folo packages/internal/components/src/constants/spring.ts
import type { Transition } from 'motion/react'

const smoothPreset: Transition = { type: 'spring', duration: 0.4, bounce: 0 }
const snappyPreset: Transition = { type: 'spring', duration: 0.4, bounce: 0.15 }
const bouncyPreset: Transition = { type: 'spring', duration: 0.4, bounce: 0.3 }

class SpringStatic {
  presets = { smooth: smoothPreset, snappy: snappyPreset, bouncy: bouncyPreset }

  smooth(duration = 0.4, extraBounce = 0): Transition {
    return { type: 'spring', duration, bounce: extraBounce }
  }
  snappy(duration = 0.4, extraBounce = 0): Transition {
    return { type: 'spring', duration, bounce: 0.15 + extraBounce }
  }
  bouncy(duration = 0.4, extraBounce = 0): Transition {
    return { type: 'spring', duration, bounce: 0.3 + extraBounce }
  }
}

const SpringClass = new SpringStatic()
export { SpringClass as Spring }
