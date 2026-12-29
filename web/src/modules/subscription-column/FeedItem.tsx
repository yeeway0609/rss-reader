import { useContext, useEffect, useRef } from 'react'
import clsx from 'clsx'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { type Feed, type Selection } from '@/api'
import { updateFeeds } from '@/lib/feed-mutations'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { WarningIcon } from '@/components/icons'
import { ContextMenu, type MenuItems } from '@/components/ui/context-menu'
import { SidebarDndContext } from './SidebarDndContext'
import { itemStyle } from './styles'
import { InlineRenameForm } from './InlineRenameForm'
import { UnreadNumber } from './sidebar-items'

/* 對應 FeedItem.tsx（右鍵選單走 Radix ContextMenu；可拖曳、可被 Selecto 框選） */
export function FeedItem({ feed, selection, onSelect, menu, indentClass }: {
  feed: Feed
  selection: Selection
  onSelect: (sel: Selection) => void
  menu: MenuItems
  indentClass: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const dnd = useContext(SidebarDndContext)
  const isSelected = dnd.selectedFeedIds.includes(feed.id)
  const isRenaming = dnd.renamingFeedId === feed.id
  const rowRef = useRef<HTMLDivElement>(null)
  // 按 E 改名時這列可能在畫面外，等資料夾展開動畫跑完再捲進可視範圍
  useEffect(() => {
    if (!isRenaming) return
    const timer = setTimeout(() => rowRef.current?.scrollIntoView({ block: 'nearest' }), 300)
    return () => clearTimeout(timer)
  }, [isRenaming])
  return (
    <ContextMenu items={menu}>
      <div
        ref={rowRef}
        data-feed-id={feed.id}
        /* 右鍵選單開啟時保持高亮（照 Folo FeedItem.tsx:229-233 isActive || isContextMenuOpen） */
        data-active={selection.feedId === feed.id || dnd.ctxMenuKey === `feed-${feed.id}`}
        // 改名中關掉拖曳，否則在輸入框內拖選文字會變成拖動整列
        draggable={!isRenaming}
        onDragStart={(e) => dnd.onFeedDragStart(e, feed.id)}
        onDragEnd={dnd.onFeedDragEnd}
        onContextMenu={() => dnd.setCtxMenuKey(`feed-${feed.id}`)}
        title={feed.lastError ? t('lite.sidebar.fetch_failed', { error: feed.lastError }) : feed.title}
        className={clsx(
          itemStyle,
          'justify-between py-0.5',
          indentClass,
          // 多選高亮（對應 Folo DraggableItemWrapper 的 isInMultipleSelection）
          isSelected && 'bg-accent/10',
        )}
        onClick={(e) => {
          if (isRenaming) return
          // ⌘/Ctrl/Shift 點擊交給 Selecto 做多選，不切換路由
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          dnd.clearSelection()
          onSelect({ view: selection.view, feedId: feed.id })
        }}
      >
        {isRenaming ? (
          <div className="flex w-full min-w-0 items-center">
            {/* 改名中：icon 位置換成紅色取消鈕（同資料夾改名） */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={t('lite.sidebar.cancel_rename')}
              onClick={(e) => { e.stopPropagation(); dnd.setRenamingFeedId(null) }}
              className="-ml-0.5 mr-1.5 flex size-5 shrink-0 items-center justify-center rounded-lg hover:bg-item-hover"
            >
              <span className="icon-[mingcute--close-line] text-red-500" />
            </button>
            <InlineRenameForm
              initialValue={feed.title}
              save={(title) => updateFeeds(queryClient, [feed.id], { title })}
              successMessage={t('lite.sidebar.title_updated')}
              onFinished={() => dnd.setRenamingFeedId(null)}
            />
          </div>
        ) : (
          <>
            <div className={clsx('flex min-w-0 items-center', feed.lastError && 'text-red-500')}>
              <FeedIcon title={feed.title} siteUrl={feed.htmlUrl ?? feed.url} image={feed.image} size={16} />
              <span className="truncate">{feed.title}</span>
              {feed.lastError && <WarningIcon className="ml-1 size-3.5 shrink-0" />}
            </div>
            <UnreadNumber unread={feed.unread} className="ml-2" />
          </>
        )}
      </div>
    </ContextMenu>
  )
}
