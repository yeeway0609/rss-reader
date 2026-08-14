// 照抄 Folo ui/skeleton（bg-fill-tertiary → bg-fill）
import { cn } from '../../../lib/cn'

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-fill', className)} {...props} />
}
