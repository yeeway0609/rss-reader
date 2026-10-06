// transitions.dev 的 Number pop-in：數字變動時每一位帶模糊從下方彈入（樣式見 index.css .t-digit-group）
import { useRef } from 'react'
import { cn } from '@/lib/cn'

export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  /* 第一次渲染不播動畫，數字變過一次之後才播；
   * 用 key={value} 讓每次變動重新掛載，CSS animation 就會從頭重播 */
  const initialRef = useRef(value)
  const hasChangedRef = useRef(false)
  if (value !== initialRef.current) hasChangedRef.current = true

  const chars = String(value).split('')
  return (
    <span key={value} className={cn('t-digit-group', hasChangedRef.current && 'is-animating', className)}>
      {chars.map((ch, i) => (
        <span
          key={i}
          className="t-digit"
          data-stagger={i === chars.length - 1 && chars.length > 1 ? 2 : i === chars.length - 2 ? 1 : undefined}
        >
          {ch}
        </span>
      ))}
    </span>
  )
}
