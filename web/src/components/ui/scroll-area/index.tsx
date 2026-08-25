// 對應 Folo ui/scroll-area/ScrollArea.tsx：Radix ScrollArea，
// w-2.5 捲軌 + p-0.5 內距、thumb rounded-xl、scrollHideDelay=0（停止捲動即淡出）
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
      {/* scrollbar-fade：依 data-[state=visible/hidden] 淡入淡出（對應 Folo 的 animate-in/out fade） */}
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="scrollbar-fade z-[3] flex w-2.5 touch-none select-none flex-row p-0.5"
      >
        <ScrollAreaPrimitive.Thumb
          // 對應 Folo Thumb 的 onClick stopPropagation：避免點捲軸誤觸底下清單項
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'relative w-full flex-1 rounded-xl transition-colors duration-150',
            // 配色 token 化：bg-fill 系，hover/active 逐級加深
            'bg-fill hover:bg-material-medium active:bg-material-ultra-thick',
            // 對應 Folo 的 before: 偽元素：撐出至少 44px 的觸控命中區
            'before:absolute before:left-1/2 before:top-1/2 before:size-full before:min-h-[44px] before:min-w-[44px] before:-translate-x-1/2 before:-translate-y-1/2 before:content-[""]',
          )}
        />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}
