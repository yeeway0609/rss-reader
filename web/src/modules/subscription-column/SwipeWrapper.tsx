import { memo, useLayoutEffect, useRef, useState, type FC } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { views, type ViewName } from '@/constants/views'

/* 照抄 Folo subscription-column/index.tsx 的 SwipeWrapper：
 * 方向感知的視圖橫向滑動切換，Spring.presets.snappy（duration 0.4 / bounce 0.15） */
const springSnappy = { type: 'spring' as const, duration: 0.4, bounce: 0.15 }

export const SwipeWrapper: FC<{ active: ViewName; width: number; children: React.JSX.Element[] }> = memo(
  ({ children, active, width }) => {
    const viewIndex = views.findIndex((v) => v.view === active)
    const orderIndex = viewIndex

    const prevOrderIndexRef = useRef(-1)
    const [isReady, setIsReady] = useState(false)
    const [direction, setDirection] = useState<'left' | 'right'>('right')
    const [currentAnimatedActive, setCurrentAnimatedActive] = useState(viewIndex)

    useLayoutEffect(() => {
      const prevOrderIndex = prevOrderIndexRef.current
      if (prevOrderIndex !== orderIndex) {
        if (prevOrderIndex < orderIndex) setDirection('right')
        else setDirection('left')
      }
      const timer = setTimeout(() => {
        setCurrentAnimatedActive(viewIndex)
      }, 0)
      if (prevOrderIndexRef.current !== -1) {
        setIsReady(true)
      }
      prevOrderIndexRef.current = orderIndex
      return () => clearTimeout(timer)
    }, [orderIndex, viewIndex])

    return (
      <AnimatePresence mode="popLayout">
        <motion.div
          className="grow"
          key={currentAnimatedActive}
          initial={isReady ? { x: direction === 'right' ? width : -width } : undefined}
          animate={{ x: 0 }}
          exit={{ x: direction === 'right' ? -width : width }}
          transition={springSnappy}
        >
          {children[currentAnimatedActive]}
        </motion.div>
      </AnimatePresence>
    )
  },
)
