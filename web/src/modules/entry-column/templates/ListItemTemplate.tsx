// 對應 Folo templates/list-item-template.tsx：Articles / Audios / Notifications / All 共用
import { cn } from '../../../lib/cn'
import type { EntrySummary } from '../../../api'
import { FeedIcon } from '../../feed/feed-icon'
import { RelativeTime } from '../../../components/ui/datetime'
import { Media } from '../../../components/ui/media/Media'
import { StarIcon } from '../../../components/icons'
import { useSettings } from '../../../atoms/settings'

/* Folo 的 lineClamp 邏輯：Safari 無法跨元素 clamp，改為標題/摘要各自裁切；
 * 其他瀏覽器用「標題+摘要合併 clamp 3 行」（長標題可佔兩行、摘要自動縮一行） */
const envIsSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent)

interface Props {
  entry: EntrySummary
  simple?: boolean
}

export function ListItem({ entry, simple }: Props) {
  const { settings } = useSettings()
  const isRead = !!entry.read
  const dim = isRead && settings.dimRead
  return (
    <div
      className={cn(
        'group relative flex cursor-pointer py-3.5',
        !isRead &&
          'before:absolute before:-left-3 before:top-5 before:block before:size-2 before:rounded-full before:bg-accent',
      )}
    >
      <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} image={entry.feedImage} size={24} />
      <div
        className={cn(
          '-mt-0.5 ml-1 min-w-0 flex-1 text-sm leading-tight',
          !envIsSafari && (simple ? 'line-clamp-1' : 'line-clamp-3'),
        )}
      >
        <div className={cn('flex min-w-0 items-center gap-1 text-[10px] font-bold text-text-secondary', dim && 'text-text-tertiary')}>
          <span className="truncate">{entry.feedTitle}</span>
          <span className="shrink-0">·</span>
          <span className="shrink-0"><RelativeTime date={entry.publishedAt} /></span>
        </div>
        <div
          className={cn(
            'relative my-0.5 break-words font-medium text-text',
            !!entry.starred && 'pr-5',
            dim && 'text-text-secondary',
            envIsSafari && 'line-clamp-1',
          )}
        >
          {entry.title}
          {!!entry.starred && <StarIcon className="absolute right-0 top-0 size-3.5 text-amber-500" />}
        </div>
        {!simple && (
          <div className={cn('text-[13px] text-text-secondary', dim && 'text-text-tertiary', envIsSafari && 'line-clamp-2')}>
            {entry.snippet}
          </div>
        )}
      </div>
      {!simple && entry.image && (
        <Media
          thumbnail
          src={entry.image}
          type="photo"
          loading="lazy"
          showFallback
          className={cn(
            'ml-2 flex shrink-0 rounded',
            settings.thumbnailRatio === 'square' ? 'size-20' : 'w-20 self-start',
          )}
          mediaContainerClassName={cn(
            'rounded',
            settings.thumbnailRatio === 'square' ? 'size-full object-cover' : '!h-auto max-h-28 w-full object-contain',
          )}
        />
      )}
    </div>
  )
}
