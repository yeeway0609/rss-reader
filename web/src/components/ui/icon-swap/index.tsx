// transitions.dev 的 Icon swap：兩個圖示疊在同一格，切換時帶模糊與縮放交叉淡入淡出（樣式見 index.css .t-icon-swap）
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function IconSwap({ swapped, from, to, className }: {
  /** false 顯示 from，true 顯示 to */
  swapped: boolean
  from: ReactNode
  to: ReactNode
  className?: string
}) {
  return (
    <span className={cn('t-icon-swap', className)} data-state={swapped ? 'b' : 'a'}>
      <span className="t-icon" data-icon="a" aria-hidden={swapped}>{from}</span>
      <span className="t-icon" data-icon="b" aria-hidden={!swapped}>{to}</span>
    </span>
  )
}
