import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function IconSwap({ swapped, from, to, className }: {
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
