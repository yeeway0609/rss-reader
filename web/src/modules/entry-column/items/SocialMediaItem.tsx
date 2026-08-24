// 對應 Folo Items/social-media-item.tsx + media-gallery.tsx
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../../lib/cn'
import type { EntrySummary, MediaItem } from '../../../api'
import { FeedIcon } from '../../feed/feed-icon'
import { RelativeTime } from '../../../components/ui/datetime'
import { Media } from '../../../components/ui/media/Media'
import { ArrowDownIcon, StarIcon } from '../../../components/icons'
import { useSettings } from '../../../atoms/settings'
import { AutoResizeHeight } from '../../../components/ui/auto-resize-height'
import { EntryActionsContext } from '../../command/entry-actions'
import { autolink } from '../../../lib/autolink'

const COLLAPSED_HEIGHT = 300

/** 從 feed 網站連結推出社群平台與 handle（x.com/<handle>、threads.com/@<handle>） */
interface SocialMeta {
  platform: 'x' | 'threads'
  handle: string
  profileUrl: string
  avatarUrl: string
}
function getSocialMeta(entry: EntrySummary): SocialMeta | null {
  const source = entry.feedHtmlUrl ?? ''
  const x = /(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)/.exec(source)
  if (x) {
    return {
      platform: 'x',
      handle: x[1],
      profileUrl: `https://x.com/${x[1]}`,
      avatarUrl: `https://unavatar.io/twitter/${x[1]}?fallback=false`,
    }
  }
  // Threads 帳號名與 Instagram 相同，頭貼走 unavatar 的 instagram 來源
  const threads = /threads\.(?:net|com)\/@([A-Za-z0-9_.]+)/.exec(source)
  if (threads) {
    return {
      platform: 'threads',
      handle: threads[1],
      profileUrl: `https://www.threads.com/@${threads[1]}`,
      avatarUrl: '', // IG 擋 unavatar；Threads 頭貼由 feed 頻道圖（feedImage）提供
    }
  }
  return null
}

export function SocialMediaItem({ entry }: { entry: EntrySummary }) {
  const { settings } = useSettings()
  const { openGallery } = useContext(EntryActionsContext)
  const isRead = !!entry.read
  const social = getSocialMeta(entry)
  // 列表內容不含圖片（noMedia）：圖片交給 MediaGallery
  const textContent = useMemo(
    () => autolink((entry.content ?? entry.snippet ?? '')
      .replace(/<img[^>]*>/gi, '')
      .replace(/<video[\s\S]*?<\/video>/gi, '')),
    [entry.content, entry.snippet],
  )

  return (
    <div
      className={cn(
        'group relative flex py-4',
        !isRead &&
          'before:absolute before:-left-3 before:top-8 before:block before:size-2 before:rounded-full before:bg-accent',
      )}
    >
      <SocialAvatar entry={entry} social={social} />
      <div className="ml-2 min-w-0 flex-1">
        <div className="-mt-0.5 flex-1 text-sm">
          <div className="flex select-none flex-wrap items-center space-x-1 leading-6">
            <span className="inline-flex min-w-0 items-center gap-1 text-base font-semibold">
              {entry.author || entry.feedTitle}
              {social?.platform === 'x' && <span className="icon-[mingcute--twitter-fill] size-3 text-[#4A99E9]" />}
              {social?.platform === 'threads' && <span className="icon-[mingcute--threads-fill] size-3" />}
            </span>
            {social && (
              <a
                href={social.profileUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-zinc-500 hover:underline"
              >
                @{social.handle}
              </a>
            )}
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-500"><RelativeTime date={entry.publishedAt} /></span>
          </div>
          <div
            className={cn('relative mt-1 text-base', !!entry.starred && 'pr-5', isRead && settings.dimRead && 'opacity-60')}
            // 內文連結（含自動轉出的網址）點下去只開連結，不要順便展開這篇
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) e.stopPropagation()
            }}
          >
            {settings.autoExpandLongSocialMedia ? (
              <div
                className="prose prose-sm prose-zinc select-text align-middle leading-relaxed dark:prose-invert prose-a:text-accent prose-blockquote:mt-0"
                style={{ fontSize: settings.socialMediaFontSize }}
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
        <MediaGallery
          media={entry.media}
          onPreview={(index) => openGallery(entry, index)}
        />
      </div>
    </div>
  )
}

/* 社群作者頭像：feed 頻道圖（Threads 的用戶頭貼）→ unavatar（X）→ feed favicon */
function SocialAvatar({ entry, social }: { entry: EntrySummary; social: SocialMeta | null }) {
  const [failed, setFailed] = useState(false)
  const src = entry.feedImage ?? (social?.avatarUrl || null)
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="mr-2 mt-1 size-8 shrink-0 select-none rounded-full object-cover"
      />
    )
  }
  return <FeedIcon title={entry.author ?? entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={32} className="mt-1" />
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
    <AutoResizeHeight className="relative">
      <div
        ref={ref}
        className={cn('relative', !showMore && 'max-h-[300px] overflow-hidden', !showMore && isOverflow && 'mask-b')}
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
    </AutoResizeHeight>
  )
}

/* 對應 media-gallery.tsx：
 * 多張媒體用「橫向長條可捲動」佈局（2 張對半、3 張以上各佔 1/3，同 Folo 同比例模式）；
 * 單張圖自然比例；影片走 Media（hover 播放） */
function MediaGallery({ media, onPreview }: {
  media: MediaItem[]
  onPreview: (index: number) => void
}) {
  if (media.length === 0) return null

  if (media.length === 1) {
    const m = media[0]
    return (
      <div className="mt-4">
        {m.type === 'photo' ? (
          <img
            src={m.url}
            alt=""
            loading="lazy"
            className="max-h-[50vh] w-auto max-w-full cursor-zoom-in rounded"
            onClick={(e) => { e.stopPropagation(); onPreview(0) }}
          />
        ) : (
          <div className="aspect-video w-full max-w-md overflow-hidden rounded" onClick={(e) => e.stopPropagation()}>
            <Media
              src={m.url}
              type="video"
              previewImageUrl={m.previewImageUrl}
              thumbnail
              className="size-full"
              mediaContainerClassName="rounded object-cover"
              onClick={() => onPreview(0)}
            />
          </div>
        )}
      </div>
    )
  }

  const itemWidth = media.length === 2 ? 'w-[calc((100%-0.5rem)/2)]' : 'w-[calc((100%-1rem)/3)]'
  return (
    <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
      {media.slice(0, 9).map((m, i) => (
        <div
          key={m.url}
          className={cn('aspect-square shrink-0 cursor-zoom-in overflow-hidden rounded', itemWidth)}
          onClick={(e) => { e.stopPropagation(); onPreview(i) }}
        >
          {m.type === 'photo' ? (
            <Media
              src={m.url}
              type="photo"
              thumbnail
              loading="lazy"
              showFallback
              className="size-full"
              mediaContainerClassName="size-full rounded object-cover"
            />
          ) : (
            <Media
              src={m.url}
              type="video"
              previewImageUrl={m.previewImageUrl}
              thumbnail
              showFallback
              className="size-full"
              mediaContainerClassName="size-full rounded object-cover"
            />
          )}
        </div>
      ))}
    </div>
  )
}
