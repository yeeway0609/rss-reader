// 對應 Folo templates/list-item-template.tsx：Articles / Audios / Notifications / All 共用
import clsx from 'clsx'
import type { EntrySummary } from '../../../api'
import { FeedIcon } from '../../../components/ui/FeedIcon'
import { RelativeTime } from '../../../components/ui/RelativeTime'
import { StarIcon } from '../../../components/icons'
import { useSettings } from '../../../settings'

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
      className={clsx(
        'group relative flex cursor-pointer py-3.5',
        !isRead &&
          'before:absolute before:-left-3 before:top-5 before:block before:size-2 before:rounded-full before:bg-accent',
      )}
    >
      <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={20} className="mr-2" noMargin={false} />
      <div className={clsx('-mt-0.5 ml-1 min-w-0 flex-1 text-sm leading-tight', !simple && 'line-clamp-3')}>
        <div className={clsx('flex min-w-0 items-center gap-1 text-[10px] font-bold text-text-secondary', dim && 'text-text-tertiary')}>
          <span className="truncate">{entry.feedTitle}</span>
          <span className="shrink-0">·</span>
          <span className="shrink-0"><RelativeTime date={entry.publishedAt} /></span>
        </div>
        <div
          className={clsx(
            'relative my-0.5 break-words font-medium text-text',
            !!entry.starred && 'pr-5',
            dim && 'text-text-secondary',
            'line-clamp-1',
          )}
        >
          {entry.title}
          {!!entry.starred && <StarIcon className="absolute right-0 top-0 size-3.5 text-amber-500" />}
        </div>
        {!simple && (
          <div className={clsx('line-clamp-2 text-[13px] text-text-secondary', dim && 'text-text-tertiary')}>
            {entry.snippet}
          </div>
        )}
      </div>
      {!simple && entry.image && (
        <img
          src={entry.image}
          alt=""
          loading="lazy"
          className={clsx(
            'ml-2 flex w-20 shrink-0 rounded',
            settings.thumbnailRatio === 'square' ? 'size-20 object-cover' : 'h-auto max-h-28 self-start object-contain',
          )}
        />
      )}
    </div>
  )
}
