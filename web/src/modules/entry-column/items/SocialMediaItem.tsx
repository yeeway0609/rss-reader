// 對應 Folo Items/social-media-item.tsx + media-gallery.tsx
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import type { EntrySummary, MediaItem } from '../../../api'
import { FeedIcon } from '../../../components/ui/FeedIcon'
import { RelativeTime } from '../../../components/ui/RelativeTime'
import { ArrowDownIcon, StarIcon } from '../../../components/icons'
import { useSettings } from '../../../settings'

const COLLAPSED_HEIGHT = 300

export function SocialMediaItem({ entry }: { entry: EntrySummary }) {
  const { settings } = useSettings()
  const isRead = !!entry.read
  // 列表內容不含圖片（noMedia）：圖片交給 MediaGallery
  const textContent = (entry.content ?? entry.snippet ?? '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<video[\s\S]*?<\/video>/gi, '')

  return (
    <div
      className={clsx(
        'group relative flex py-4',
        !isRead &&
          'before:absolute before:-left-3 before:top-8 before:block before:size-2 before:rounded-full before:bg-accent',
      )}
    >
      <FeedIcon title={entry.author ?? entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={32} className="mt-1" />
      <div className="ml-2 min-w-0 flex-1">
        <div className="-mt-0.5 flex-1 text-sm">
          <div className="flex select-none flex-wrap items-center space-x-1 leading-6">
            <span className="inline-flex min-w-0 items-center gap-1 text-base font-semibold">
              {entry.author || entry.feedTitle}
            </span>
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-500"><RelativeTime date={entry.publishedAt} /></span>
          </div>
          <div className={clsx('relative mt-1 text-base', !!entry.starred && 'pr-5', isRead && settings.dimRead && 'opacity-60')}>
            {settings.autoExpandLongSocialMedia ? (
              <div
                className="prose prose-sm prose-zinc select-text align-middle leading-relaxed dark:prose-invert prose-a:text-accent prose-blockquote:mt-0"
                dangerouslySetInnerHTML={{ __html: textContent }}
              />
            ) : (
              <CollapsedContent>
                <div
                  className="prose prose-sm prose-zinc select-text align-middle leading-relaxed dark:prose-invert prose-a:text-accent prose-blockquote:mt-0"
                  dangerouslySetInnerHTML={{ __html: textContent }}
                />
              </CollapsedContent>
            )}
            {!!entry.starred && <StarIcon className="absolute right-0 top-0 size-3.5 text-amber-500" />}
          </div>
        </div>
        <MediaGallery media={entry.media.filter((m) => m.type === 'photo')} />
      </div>
    </div>
  )
}

/* 對應 CollapsedSocialMediaItem：超過 300px 摺疊 + 底部漸淡 + 展開更多 */
function CollapsedContent({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [isOverflow, setIsOverflow] = useState(false)
  const [showMore, setShowMore] = useState(false)

  useEffect(() => {
    if (ref.current) setIsOverflow(ref.current.scrollHeight > COLLAPSED_HEIGHT)
  }, [children])

  return (
    <div className="relative">
      <div
        ref={ref}
        className={clsx('relative', !showMore && 'max-h-[300px] overflow-hidden', !showMore && isOverflow && 'mask-b')}
      >
        {children}
      </div>
      {isOverflow && !showMore && (
        <div className="absolute inset-x-0 -bottom-2 flex select-none justify-center py-2 duration-200">
          <button
            className="flex items-center justify-center text-xs text-text-secondary duration-200 hover:text-text"
            onClick={(e) => { e.stopPropagation(); setShowMore(true) }}
          >
            <ArrowDownIcon className="size-3.5" />
            <span className="ml-2">顯示更多</span>
          </button>
        </div>
      )}
    </div>
  )
}

/* 對應 media-gallery.tsx 的混合比例 grid 模式 */
function MediaGallery({ media }: { media: MediaItem[] }) {
  if (media.length === 0) return null
  if (media.length === 1) {
    return (
      <div className="mt-4">
        <img
          src={media[0].url}
          alt=""
          loading="lazy"
          className="max-h-[50vh] w-auto max-w-full cursor-zoom-in rounded"
          onClick={(e) => { e.stopPropagation(); window.open(media[0].url, '_blank') }}
        />
      </div>
    )
  }
  return (
    <div className="mt-4">
      <div
        className={clsx(
          'grid gap-2',
          media.length === 2 && 'grid-cols-2',
          media.length === 3 && 'grid-cols-2',
          media.length === 4 && 'grid-cols-2',
          media.length >= 5 && 'grid-cols-3',
        )}
      >
        {media.slice(0, 9).map((m, i) => (
          <img
            key={m.url}
            src={m.url}
            alt=""
            loading="lazy"
            style={media.length === 3 && i === 2 ? { gridRow: 'span 2', height: '100%' } : undefined}
            className="aspect-square w-full cursor-zoom-in rounded object-cover"
            onClick={(e) => { e.stopPropagation(); window.open(m.url, '_blank') }}
          />
        ))}
      </div>
    </div>
  )
}
