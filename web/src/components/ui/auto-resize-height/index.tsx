// 照抄 Folo ui/auto-resize-height（m → motion、cn 路徑）
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../../lib/cn'
import { Spring } from '../../../constants/spring'

interface AnimateChangeInHeightProps {
  children: React.ReactNode
  className?: string
  duration?: number
  innerClassName?: string
}

export const AutoResizeHeight: React.FC<AnimateChangeInHeightProps> = ({
  children,
  className,
  duration = 0.2,
  innerClassName,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')

  useEffect(() => {
    if (!containerRef.current) return
    const resizeObserver = new ResizeObserver((entries) => {
      const target = entries[0]!.target as HTMLElement
      const observedHeight = entries[0]!.contentRect.height
      const style = getComputedStyle(target)
      const marginHeight =
        Number.parseFloat(style.marginTop) + Number.parseFloat(style.marginBottom)
      setHeight(observedHeight + marginHeight)
    })
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  return (
    <motion.div
      className={cn('overflow-hidden print:!h-auto print:!overflow-visible', className)}
      initial={false}
      animate={{ height }}
      transition={Spring.smooth(duration)}
    >
      <div className={cn('overflow-hidden print:overflow-visible', innerClassName)} ref={containerRef}>
        {children}
      </div>
    </motion.div>
  )
}
