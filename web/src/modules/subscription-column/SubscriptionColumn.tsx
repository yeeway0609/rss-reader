import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Selecto from 'react-selecto'
import { api, type Feed, type Selection } from '@/api'
import { views, getView, type ViewName } from '@/constants/views'
import { AddIcon, Logo, SettingsIcon } from '@/components/icons'
import { ContextMenu } from '@/components/ui/context-menu'
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import { AddReadLaterModal, SettingsModal } from '@/lib/lazy'
import { ScrollArea } from '@/components/ui/scroll-area'
import { invalidateFeedData } from '@/lib/entry-state'
import { SortButton } from './SortButton'
import { SwipeWrapper } from './SwipeWrapper'
import { SidebarDndContext } from './SidebarDndContext'
import { useSidebarSelection } from './useSidebarSelection'
import { useFeedMenus } from './useFeedMenus'
import { ViewTabs } from './ViewTabs'
import { HeaderIconButton, ReadLaterItem, StarredItem } from './sidebar-items'
import { SubscriptionList, type FeedsLoadError } from './SubscriptionList'

interface Props {
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  onOpenDiscover: () => void
  width: number
  renamingFeedId: number | null
  onRenamingFeedIdChange: React.Dispatch<React.SetStateAction<number | null>>
  isFeedsLoading: boolean
  feedsLoadError?: FeedsLoadError
}

export const SubscriptionColumn = memo(function SubscriptionColumn({ feeds, selection, onSelect, onOpenDiscover, width, renamingFeedId, onRenamingFeedIdChange, isFeedsLoading, feedsLoadError }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [showSettings, setShowSettings] = useState(false)
  const [showAddReadLater, setShowAddReadLater] = useState(false)
  const readLaterFeed = useMemo(() => feeds.find((f) => f.kind === 'read_later'), [feeds])

  const unreadByView = useMemo(() => {
    const map = new Map<ViewName, number>()
    for (const f of feeds) {
      if (f.kind === 'read_later' && !settings.readLaterInTimeline) continue
      map.set(f.group, (map.get(f.group) ?? 0) + f.unread)
    }
    return map
  }, [feeds, settings.readLaterInTimeline])

  const feedsByView = useMemo(() => {
    const hideRead = settings.hideAllReadSubscriptions && settings.unreadOnly
    return Object.fromEntries(views.map((v) => [v.view, feeds.filter((f) => f.group === v.view && f.kind === 'rss'
      && (!hideRead || f.unread > 0 || f.id === renamingFeedId))])) as Record<ViewName, Feed[]>
  }, [feeds, settings.hideAllReadSubscriptions, settings.unreadOnly, renamingFeedId])
  const feedsOfView = useCallback((view: ViewName) => feedsByView[view], [feedsByView])

  const [renamingFolder, setRenamingFolder] = useState<string | null>(null)
  const { moveFeedsBatch, buildFeedMenu, buildFolderMenu } = useFeedMenus({
    selectionView: selection.view,
    onRenamingFeedIdChange,
    setRenamingFolder,
  })

  const listAreaRef = useRef<HTMLDivElement>(null)
  const { dndValue, dropTarget, setDropTarget, dropToView, onSelectoDragStart, onSelectoSelect } = useSidebarSelection({
    feeds,
    selection,
    moveFeedsBatch,
    renamingFolder,
    setRenamingFolder,
    renamingFeedId,
    onRenamingFeedIdChange,
  })

  const viewRef = useRef(selection.view)
  viewRef.current = selection.view
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  useEffect(() => {
    const el = listAreaRef.current
    if (!el) return
    let acc = 0
    let lastAt = 0
    let cooldownUntil = 0
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      // 側欄沒有橫向捲動，攔下避免觸發瀏覽器的上一頁／下一頁手勢
      e.preventDefault()
      const now = Date.now()
      if (now - lastAt > 300) acc = 0
      lastAt = now
      if (now < cooldownUntil) return
      acc += e.deltaX
      if (Math.abs(acc) < 50) return
      const idx = views.findIndex((v) => v.view === viewRef.current)
      const next = views[Math.max(0, Math.min(views.length - 1, idx + (acc > 0 ? 1 : -1)))]
      acc = 0
      cooldownUntil = now + 600
      if (next && next.view !== viewRef.current) onSelectRef.current({ view: next.view })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <SidebarDndContext.Provider value={dndValue}>
    <aside
      style={{ width }}
      className="relative flex h-full shrink-0 flex-col border-r border-border bg-sidebar pt-2.5"
    >
      <div className="ml-4 mr-3 flex items-center justify-between">
        <div className="relative flex items-center">
          <Logo className="size-5" />
        </div>
        <div className="relative flex items-center gap-1">
          <HeaderIconButton title={t('words.discover', { ns: 'common' })} onClick={onOpenDiscover}>
            <AddIcon className="size-5" />
          </HeaderIconButton>
          <HeaderIconButton title={t('words.settings', { ns: 'common' })} onClick={() => setShowSettings(true)}>
            <SettingsIcon className="size-[18px]" />
          </HeaderIconButton>
        </div>
      </div>

      <ViewTabs
        activeView={selection.view}
        unreadByView={unreadByView}
        onSelect={onSelect}
        dropTarget={dropTarget}
        setDropTarget={setDropTarget}
        isDraggingFeeds={dndValue.isDraggingFeeds}
        dropToView={dropToView}
      />

      <div className="mx-3 flex items-center justify-between p-1">
        <div className="text-base font-bold">
          {t(getView(selection.view).i18nKey, { ns: 'common', defaultValue: getView(selection.view).label })}
        </div>
        <div className="ml-2 flex items-center gap-3 text-sm text-text-secondary">
          <SortButton />
        </div>
      </div>

      <div ref={listAreaRef} id="subscription-list-area" className="relative mt-1 flex min-h-0 flex-1 overflow-hidden">
        <SwipeWrapper active={selection.view} width={width}>
          {views.map((v) => (
            <section key={v.view} className="h-full shrink-0" style={{ width }}>
              <ScrollArea className="h-full font-medium" viewportClassName="px-1">
                <StarredItem
                  active={!!selection.starred && selection.view === v.view}
                  onClick={() => onSelect({ view: v.view, starred: true })}
                />
                {readLaterFeed && readLaterFeed.group === v.view && (
                  <ContextMenu items={[
                    { label: t('lite.read_later.add_short'), icon: 'icon-[mingcute--add-line]', onClick: () => setShowAddReadLater(true) },
                    { type: 'separator' },
                    {
                      label: t('sidebar.feed_actions.mark_all_as_read'),
                      icon: 'icon-[mingcute--check-circle-line]',
                      onClick: () => api.markAllRead({ view: readLaterFeed.group, feedId: readLaterFeed.id }).then(() => invalidateFeedData(queryClient)),
                    },
                  ]}>
                    <div>
                      <ReadLaterItem
                        unread={readLaterFeed.unread}
                        active={selection.feedId === readLaterFeed.id}
                        onClick={() => onSelect({ view: v.view, feedId: readLaterFeed.id })}
                        onAdd={() => setShowAddReadLater(true)}
                      />
                    </div>
                  </ContextMenu>
                )}
                <SubscriptionList
                  feeds={feedsOfView(v.view)}
                  selection={selection}
                  onSelect={onSelect}
                  buildFeedMenu={buildFeedMenu}
                  buildFolderMenu={buildFolderMenu}
                  isFeedsLoading={isFeedsLoading}
                  feedsLoadError={feedsLoadError}
                />
              </ScrollArea>
            </section>
          ))}
        </SwipeWrapper>
      </div>

      <Selecto
        className="!border-accent !bg-accent/10"
        rootContainer={document.body}
        dragContainer="#subscription-list-area"
        selectableTargets={['[data-feed-id]']}
        continueSelect
        hitRate={1}
        dragCondition={(e) => {
          const ie = e.inputEvent as MouseEvent
          const target = ie.target as HTMLElement
          if (target.closest?.('[data-feed-id]') && !(ie.metaKey || ie.ctrlKey || ie.shiftKey)) return false
          return true
        }}
        onDragStart={onSelectoDragStart}
        onSelect={onSelectoSelect}
      />

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showAddReadLater && <AddReadLaterModal onClose={() => setShowAddReadLater(false)} />}
    </aside>
    </SidebarDndContext.Provider>
  )
})
