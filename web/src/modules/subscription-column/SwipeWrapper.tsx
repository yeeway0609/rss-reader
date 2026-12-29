import { memo, useLayoutEffect, useRef, useState, type FC } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Spring } from '@/constants/spring'
import { views, type ViewName } from '@/constants/views'

/* 照抄 Folo subscription-column/index.tsx 的 SwipeWrapper */

export const SwipeWrapper: FC<{ active: ViewName; width: number; children: React.JSX.Element[] }> = memo(
  ({ children, active, width }) => {
    const viewIndex = views.findIndex((v) => v.view === active)

    const prevIndexRef = useRef(-1)
    const [isReady, setIsReady] = useState(false)
    const [direction, setDirection] = useState<'left' | 'right'>('right')
    const [currentAnimatedActive, setCurrentAnimatedActive] = useState(viewIndex)

    useLayoutEffect(() => {
      const prevIndex = prevIndexRef.current
      if (prevIndex !== viewIndex) {
        if (prevIndex < viewIndex) setDirection('right')
        else setDirection('left')
      }
      const timer = setTimeout(() => {
        setCurrentAnimatedActive(viewIndex)
      }, 0)
      if (prevIndexRef.current !== -1) {
        setIsReady(true)
      }
      prevIndexRef.current = viewIndex
      return () => clearTimeout(timer)
    }, [viewIndex])

    return (
      <AnimatePresence mode="popLayout">
        <motion.div
          className="grow"
          key={currentAnimatedActive}
          initial={isReady ? { x: direction === 'right' ? width : -width } : undefined}
          animate={{ x: 0 }}
          exit={{ x: direction === 'right' ? -width : width }}
          transition={Spring.presets.snappy}
        >
          {children[currentAnimatedActive]}
        </motion.div>
      </AnimatePresence>
    )
  },
)
