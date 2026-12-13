import { useTranslation } from 'react-i18next'
import type { Feed, Selection } from '@/api'
import type { MenuItem } from '@/components/ui/context-menu'
import { WarningIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { LoadingCircle } from '@/components/ui/loading'
import { useGroupedFeeds } from './group-feeds'
import { FeedCategory } from './FeedCategory'
import { FeedItem } from './FeedItem'

export interface FeedsLoadError {
  isRetrying: boolean
  onRetry: () => void
}

export function SubscriptionList({ feeds, selection, onSelect, buildFeedMenu, buildFolderMenu, isFeedsLoading, feedsLoadError }: {
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
  buildFolderMenu: (folderName: string, folderFeeds: Feed[]) => MenuItem[]
  isFeedsLoading: boolean
  feedsLoadError?: FeedsLoadError
}) {
  const { t } = useTranslation()
  const { folders, noFolder } = useGroupedFeeds(feeds)

  if (feeds.length === 0) {
    // 載入中或抓取失敗時還不知道有沒有訂閱源，不能顯示空狀態（對應 Folo d56fd521f）
    if (isFeedsLoading) return <LoadingCircle size="small" className="py-8 text-text-tertiary" />
    if (feedsLoadError) return <SubscriptionLoadError {...feedsLoadError} />
    return <div className="px-2.5 py-8 text-center text-xs text-text-tertiary">{t('lite.sidebar.feed_list_empty')}</div>
  }

  return (
    <>
      <div className="mt-1 space-y-px">
        {[...folders.entries()].map(([folderName, folderFeeds]) => (
          <FeedCategory
            key={folderName}
            folderName={folderName}
            feeds={folderFeeds}
            selection={selection}
            onSelect={onSelect}
            buildFeedMenu={buildFeedMenu}
            buildFolderMenu={buildFolderMenu}
          />
        ))}
        {noFolder.map((feed) => (
          <FeedItem key={feed.id} feed={feed} selection={selection} onSelect={onSelect}
            menu={() => buildFeedMenu(feed)} indentClass="pl-2.5" />
        ))}
      </div>
    </>
  )
}

/* 對應 Folo EmptyFeedList.tsx 的 SubscriptionLoadError */
function SubscriptionLoadError({ isRetrying, onRetry }: FeedsLoadError) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="mt-12 flex flex-col items-center gap-3 px-2.5 text-text-secondary">
      <WarningIcon className="size-7 text-red-500" />
      <span className="text-balance text-center text-sm">{t('sidebar.load_failed')}</span>
      <Button variant="outline" isLoading={isRetrying} onClick={onRetry}>
        {t('retry', { ns: 'common' })}
      </Button>
    </div>
  )
}
