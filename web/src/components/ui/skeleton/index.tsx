// 照抄 Folo ui/skeleton（bg-fill-tertiary → bg-fill/50，比 fill 淡一階）
import { cn } from '@/lib/cn'

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-fill/50', className)} {...props} />
}
