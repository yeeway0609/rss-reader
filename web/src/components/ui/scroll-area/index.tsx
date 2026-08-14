// 對應 Folo ui/scroll-area：Radix ScrollArea，細捲軸（w-[5px]）
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import { cn } from '../../../lib/cn'

export function ScrollArea({ className, viewportClassName, viewportRef, onViewportScroll, children }: {
  className?: string
  viewportClassName?: string
  viewportRef?: React.Ref<HTMLDivElement>
  onViewportScroll?: React.UIEventHandler<HTMLDivElement>
  children: React.ReactNode
}) {
  return (
    <ScrollAreaPrimitive.Root type="scroll" className={cn('relative overflow-hidden', className)}>
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        onScroll={onViewportScroll}
        className={cn('size-full rounded-[inherit] [&>div]:!block', viewportClassName)}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="z-[3] flex w-[5px] touch-none select-none p-0"
      >
        <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-gray-500/40 hover:bg-gray-500/60" />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}
