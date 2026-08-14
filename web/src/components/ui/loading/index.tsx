// 照抄 Folo ui/loading 的 LoadingCircle（i-mgc-loading-3-cute-re → MingCute 開源版）
import { cn } from '../../../lib/cn'

const sizeMap = { small: 16, medium: 24, large: 32 } as const

export function LoadingCircle({ size = 'medium', className }: {
  size?: keyof typeof sizeMap
  className?: string
}) {
  return (
    <div className={cn('center', className)} style={{ fontSize: sizeMap[size] }}>
      <span className="icon-[mingcute--loading-3-line] size-[1em] animate-spin" />
    </div>
  )
}
