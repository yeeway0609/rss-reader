import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import { cn } from '@/lib/cn'

export function ScrollArea({ className, viewportClassName, viewportRef, onViewportScroll, children }: {
  className?: string
  viewportClassName?: string
  viewportRef?: React.Ref<HTMLDivElement>
  onViewportScroll?: React.UIEventHandler<HTMLDivElement>
  children: React.ReactNode
}) {
  return (
    <ScrollAreaPrimitive.Root type="scroll" scrollHideDelay={0} className={cn('relative overflow-hidden', className)}>
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        onScroll={onViewportScroll}
        className={cn('size-full rounded-[inherit] [&>div]:!block', viewportClassName)}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="scrollbar-fade z-[3] flex w-2.5 touch-none select-none flex-row p-0.5"
      >
        <ScrollAreaPrimitive.Thumb
          // 避免點捲軸誤觸底下清單項
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'relative w-full flex-1 rounded-xl transition-colors duration-150',
            'bg-fill hover:bg-material-medium active:bg-material-ultra-thick',
            // 撐出至少 44px 的觸控命中區
            'before:absolute before:left-1/2 before:top-1/2 before:size-full before:min-h-[44px] before:min-w-[44px] before:-translate-x-1/2 before:-translate-y-1/2 before:content-[""]',
          )}
        />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}
