// 對應 Folo modules/entry-column/EntryItemSkeleton.tsx + Items/*-skeleton：
// 依 view 給不同形狀的載入骨架（Articles 列表形、SocialMedia 貼文形、Pictures 瀑布卡）
import { useMemo } from 'react'
import { cn } from '@/lib/cn'
import { Skeleton } from '@/components/ui/skeleton'
import { readableContentMaxWidth, type ViewName } from '@/constants/views'

/* 對應 Folo Items/article-item.tsx 的 ArticleItemSkeleton */
const ArticleItemSkeleton = (
  <div className={cn('relative h-[120px] rounded-md', readableContentMaxWidth)}>
    <div className="group relative flex py-4">
      <Skeleton className="mr-2 size-5 rounded-sm" />
      <div className="-mt-0.5 flex-1 text-sm leading-tight">
        <div className="flex gap-1">
          <Skeleton className="h-3 w-24" />
          <span className="text-text-tertiary">·</span>
          <Skeleton className="h-3 w-12 shrink-0" />
        </div>
        <div className="relative my-1">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="mt-1 h-3.5 w-3/4" />
        </div>
        <div className="mt-1.5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="mt-1 h-3 w-4/5" />
        </div>
      </div>
      <Skeleton className="ml-2 size-20 overflow-hidden rounded" />
    </div>
  </div>
)

/* 對應 Folo Items/social-media-item.tsx 的 SocialMediaItemSkeleton */
const SocialMediaItemSkeleton = (
  <div className={cn('relative m-auto rounded-md', readableContentMaxWidth)}>
    <div className="group relative flex py-6">
      <Skeleton className="mr-2 size-9 rounded-full" />
      <div className="ml-2 min-w-0 flex-1">
        <div className="-mt-0.5 flex-1 text-sm">
          <div className="flex w-[calc(100%-10rem)] space-x-1">
            <Skeleton className="h-4 w-16" />
            <span className="text-text-tertiary">·</span>
            <Skeleton className="h-4 w-12" />
          </div>
          <div className="relative mt-0.5 text-sm">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="mt-1.5 h-4 w-full" />
            <Skeleton className="mt-1.5 h-4 w-3/4" />
          </div>
        </div>
        <div className="mt-2 flex gap-2 overflow-x-auto">
          <Skeleton className="size-28 overflow-hidden rounded" />
        </div>
      </div>
    </div>
  </div>
)

/* 對應 Folo Items/picture-item-skeleton.tsx：圖卡 + 標題/來源兩行 */
function PictureItemSkeleton({ height }: { height: number }) {
  return (
    <div className="relative mb-6 break-inside-avoid rounded-md">
      <Skeleton className="w-full overflow-hidden rounded-md" style={{ height }} />
      <div className="relative flex-1 px-2 pb-3 pt-1 text-sm">
        <div className="relative mb-1 mt-1.5">
          <Skeleton className="h-4 w-3/4" />
        </div>
        <div className="mt-1 flex items-center gap-1">
          <Skeleton className="mr-0.5 size-4 rounded-full" />
          <Skeleton className="h-3 w-1/2" />
          <span className="text-text-tertiary">·</span>
          <Skeleton className="h-3 w-12" />
        </div>
      </div>
    </div>
  )
}

export function EntryItemSkeleton({ view, count = 10 }: { view: ViewName; count?: number }) {
  /* 瀑布牆的 skeleton 卡用隨機高度，比較像真的圖片牆（掛載時決定一次，不隨重渲染跳動） */
  const pictureHeights = useMemo(
    () => Array.from({ length: count }, () => Math.round(120 + Math.random() * 180)),
    [count],
  )

  if (view === 'Pictures') {
    return (
      <div className="mx-4 columns-2 gap-6 pt-4 @[640px]:columns-3 @[1024px]:columns-4">
        {pictureHeights.map((height, i) => (
          <PictureItemSkeleton key={i} height={height} />
        ))}
      </div>
    )
  }

  const item = view === 'SocialMedia' ? SocialMediaItemSkeleton : ArticleItemSkeleton
  return (
    <div className="flex flex-col">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>{item}</div>
      ))}
    </div>
  )
}
