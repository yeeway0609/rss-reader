import { useCallback, useContext, useEffect, useRef } from 'react'
import clsx from 'clsx'
import { AnimatePresence, motion } from 'motion/react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { type Feed, type Selection } from '@/api'
import { updateFeeds } from '@/lib/feed-mutations'
import { RightIcon } from '@/components/icons'
import { ContextMenu, type MenuItem } from '@/components/ui/context-menu'
import { useFolderOpen } from './folder-open'
import { SidebarDndContext } from './SidebarDndContext'
import { itemStyle } from './styles'
import { FeedItem } from './FeedItem'
import { InlineRenameForm } from './InlineRenameForm'
import { UnreadNumber } from './sidebar-items'

/* 對應 FeedCategory.tsx */
export function FeedCategory({ folderName, feeds, selection, onSelect, buildFeedMenu, buildFolderMenu }: {
  folderName: string
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
  buildFolderMenu: (folderName: string, folderFeeds: Feed[]) => MenuItem[]
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const dnd = useContext(SidebarDndContext)
  // 切換視圖的動畫期間，離場的列表還掛著、選中的視圖卻已經換了：視圖要看資料夾自己的 feed
  const [open, setOpen] = useFolderOpen(feeds[0]?.group ?? selection.view, folderName)
  const unread = feeds.reduce((s, f) => s + f.unread, 0)
  const isActive = selection.folder === folderName
  const isRenaming = dnd.renamingFolder === folderName
  const isDropOver = dnd.dropTarget === `folder-${folderName}`
  // 資料夾裡的 feed 要改名時自動展開，不然看不到輸入框
  const containsRenamingFeed = feeds.some((f) => f.id === dnd.renamingFeedId)
  useEffect(() => {
    if (containsRenamingFeed) setOpen(true)
  }, [containsRenamingFeed, setOpen])

  /* 從 ⌘K、文章欄或深層連結開到這個資料夾裡的 feed：展開資料夾並把該列捲進可視範圍（對應 Folo 2a20f99e3）。
   * 只在選中的 feed「換了」才做，使用者之後自己收合就不再硬撐開 */
  const itemsRef = useRef<HTMLDivElement>(null)
  const lastFeedIdRef = useRef<number | undefined>(undefined)
  const pendingScrollRef = useRef(false)
  const scrollToSelectedFeed = useCallback(() => {
    if (!pendingScrollRef.current) return
    pendingScrollRef.current = false
    itemsRef.current?.querySelector(`[data-feed-id="${selection.feedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selection.feedId])
  const containsSelectedFeed = feeds.some((f) => f.id === selection.feedId)
  useEffect(() => {
    if (selection.feedId === lastFeedIdRef.current) return
    lastFeedIdRef.current = selection.feedId
    if (!containsSelectedFeed) return
    pendingScrollRef.current = true
    // 已展開就直接捲；收合中的話列還沒掛上，等展開動畫跑完（onAnimationComplete）再捲，高度還在長時位置不準
    if (open) scrollToSelectedFeed()
    else setOpen(true)
  }, [selection.feedId, containsSelectedFeed, open, scrollToSelectedFeed, setOpen])

  return (
    <div>
      <ContextMenu items={() => buildFolderMenu(folderName, feeds)}>
      <div
        data-active={isActive || dnd.ctxMenuKey === `folder-${folderName}`}
        className={clsx(
          'my-px px-2.5',
          itemStyle,
          // 拖放目標高亮（對應 Folo 的 isOver && "border-folo bg-folo/60"；用 ring 避免 1px 位移）
          isDropOver && 'bg-accent/10 ring-1 ring-inset ring-accent',
        )}
        onContextMenu={() => dnd.setCtxMenuKey(`folder-${folderName}`)}
        onDragOver={(e) => {
          if (!dnd.isDraggingFeeds()) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (!isDropOver) dnd.setDropTarget(`folder-${folderName}`)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node) && isDropOver) dnd.setDropTarget(null)
        }}
        onDrop={(e) => {
          e.preventDefault()
          dnd.dropToFolder(folderName)
        }}
        onClick={() => {
          if (isRenaming) return
          onSelect({
            view: selection.view,
            folder: folderName,
            // autoGroup 的組在 DB 沒有 folder 欄位，帶 feed id 清單查詢
            feedIds: feeds.some((f) => f.folder === folderName) ? undefined : feeds.map((f) => f.id),
          })
        }}
      >
        <div className="flex w-full min-w-0 items-center" onDoubleClick={() => { if (!isRenaming) setOpen((v) => !v) }}>
          {isRenaming ? (
            /* 改名中：折疊箭頭位置換成紅色取消鈕（照 Folo FeedCategory.tsx:330-345） */
            <button
              type="button"
              tabIndex={-1}
              aria-label={t('lite.sidebar.cancel_rename')}
              onClick={(e) => { e.stopPropagation(); dnd.setRenamingFolder(null) }}
              className="-ml-1 mr-1 flex size-5 shrink-0 items-center justify-center rounded-lg hover:bg-item-hover"
            >
              <span className="icon-[mingcute--close-line] text-red-500" />
            </button>
          ) : (
            <button
              data-type="collapse"
              type="button"
              data-state={open ? 'open' : 'close'}
              tabIndex={-1}
              // 狀態交給 aria-expanded，名稱固定不跟著切換
              aria-label={t('lite.sidebar.expand_folder')}
              aria-expanded={open}
              onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
              className="flex h-8 items-center"
            >
              <span className="mr-2 flex size-4 items-center justify-center">
                <RightIcon className={clsx('size-4 transition-transform', open && 'rotate-90')} />
              </span>
            </button>
          )}
          {isRenaming ? (
            <InlineRenameForm
              initialValue={folderName}
              save={(name) => updateFeeds(queryClient, feeds.map((f) => f.id), { folder: name })}
              successMessage={t('lite.sidebar.folder_renamed')}
              onFinished={() => dnd.setRenamingFolder(null)}
            />
          ) : (
            <>
              <span className="grow truncate text-left">{folderName}</span>
              <UnreadNumber unread={unread} className="ml-2" />
            </>
          )}
        </div>
      </div>
      </ContextMenu>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            ref={itemsRef}
            className="space-y-px overflow-hidden"
            initial={{ height: 0, opacity: 0.01 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0.01 }}
            onAnimationComplete={scrollToSelectedFeed}
          >
            {feeds.map((feed) => (
              <FeedItem key={feed.id} feed={feed} selection={selection} onSelect={onSelect}
                menu={() => buildFeedMenu(feed)} indentClass="pl-6" />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
