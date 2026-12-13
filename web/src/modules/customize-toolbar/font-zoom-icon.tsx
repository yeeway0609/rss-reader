import { cn } from '@/lib/cn'

/* 內文字級縮放 icon（mingcute 沒有 A+/A−，用 font-size icon 疊上 +/− 徽章） */
export function FontZoomIcon({ dir, className }: { dir: 'in' | 'out'; className?: string }) {
  return (
    <span className={cn('relative inline-flex size-4 items-center justify-center', className)}>
      <span className="icon-[mingcute--font-size-line] size-full" />
      <span className="absolute -right-1 -top-1 text-[9px] font-bold leading-none">
        {dir === 'in' ? '+' : '−'}
      </span>
    </span>
  )
}
