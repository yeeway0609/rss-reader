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
  const [open, setOpen] = useFolderOpen(feeds[0]?.group ?? selection.view, folderName)
  const unread = feeds.reduce((s, f) => s + f.unread, 0)
  const isActive = selection.folder === folderName
  const isRenaming = dnd.renamingFolder === folderName
  const isDropOver = dnd.dropTarget === `folder-${folderName}`
  const containsRenamingFeed = feeds.some((f) => f.id === dnd.renamingFeedId)
  useEffect(() => {
    if (containsRenamingFeed) setOpen(true)
  }, [containsRenamingFeed, setOpen])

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
            feedIds: feeds.some((f) => f.folder === folderName) ? undefined : feeds.map((f) => f.id),
          })
        }}
      >
        <div className="flex w-full min-w-0 items-center" onDoubleClick={() => { if (!isRenaming) setOpen((v) => !v) }}>
          {isRenaming ? (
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
