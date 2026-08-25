// 對應 Folo ui/tooltip：accent 光暈樣式 + 箭頭 + 內光暈層（tooltip-surface 見 index.css）
import type { ReactNode } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={200} skipDelayDuration={1000}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={4}
            className="tooltip-surface relative z-[101] max-w-[75ch] select-text rounded-lg px-2 py-1 text-sm text-text backdrop-blur-2xl"
          >
            {/* 內光暈層與箭頭照 Folo tooltipStyles */}
            <div className="tooltip-glow pointer-events-none absolute inset-0 rounded-lg" />
            <TooltipPrimitive.Arrow className="tooltip-arrow z-50 [clip-path:inset(0_-10px_-10px_-10px)]" />
            <span className="relative">{label}</span>
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}
