// 對應 Folo modules/subscription-column/*：sidebar 本體
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Selecto from 'react-selecto'
import { api, type Feed, type Selection } from '@/api'
import { views, getView, type ViewName } from '@/constants/views'
import { AddIcon, FoloLogo, SettingsIcon } from '@/components/icons'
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
  /** 就地改名中的 feed（狀態放 app-layout，文章欄選單與 E 快捷鍵也會觸發） */
  renamingFeedId: number | null
  onRenamingFeedIdChange: React.Dispatch<React.SetStateAction<number | null>>
  /** 訂閱源還沒抓到第一筆資料 */
  isFeedsLoading: boolean
  /** 訂閱源抓取失敗且手上沒有舊資料：這時列表是「未知」而不是「空的」 */
  feedsLoadError?: FeedsLoadError
}

/* memo：App 每換一次網址（點一篇文章）都會重繪，側欄的 props 都已經穩定，沒變就跳過 */
export const SubscriptionColumn = memo(function SubscriptionColumn({ feeds, selection, onSelect, onOpenDiscover, width, renamingFeedId, onRenamingFeedIdChange, isFeedsLoading, feedsLoadError }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [showSettings, setShowSettings] = useState(false)
  const [showAddReadLater, setShowAddReadLater] = useState(false)
  // 稍後閱讀是內建 feed，固定顯示在文章視圖的收藏下面，不混在訂閱列表裡
  const readLaterFeed = useMemo(() => feeds.find((f) => f.kind === 'read_later'), [feeds])

  const unreadByView = useMemo(() => {
    const map = new Map<ViewName, number>()
    for (const f of feeds) {
      // 時間軸不顯示稍後閱讀時，視圖的未讀數也不算它（它自己那列還是有未讀數）
      if (f.kind === 'read_later' && !settings.readLaterInTimeline) continue
      map.set(f.group, (map.get(f.group) ?? 0) + f.unread)
    }
    return map
  }, [feeds, settings.readLaterInTimeline])

  // 每個視圖的 feed 清單先算好：每次 render 都 filter 出新陣列的話，下游 useGroupedFeeds 的 memo 永遠失效
  const feedsByView = useMemo(() => {
    const hideRead = settings.hideAllReadSubscriptions && settings.unreadOnly
    return Object.fromEntries(views.map((v) => [v.view, feeds.filter((f) => f.group === v.view && f.kind === 'rss'
      // Folo useHideAllReadSubscriptions：hideAllReadSubscriptions && unreadOnly
      // 改名中的 feed 即使已讀完也要留著，否則從文章欄觸發改名會找不到列
      && (!hideRead || f.unread > 0 || f.id === renamingFeedId))])) as Record<ViewName, Feed[]>
  }, [feeds, settings.hideAllReadSubscriptions, settings.unreadOnly, renamingFeedId])
  const feedsOfView = useCallback((view: ViewName) => feedsByView[view], [feedsByView])

  // 資料夾就地改名（資料夾右鍵選單觸發，經 SidebarDndContext 給資料夾列用）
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

  /* 橫向滾輪／觸控板橫掃切換視圖（對應 Folo index.tsx:86-105 的 useWheel + Lethargy 意圖，
   * lite 用自寫的累積閾值＋冷卻時間；只攔截「橫向意圖」的事件，不干擾垂直捲動） */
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
      if (now - lastAt > 300) acc = 0 // 停頓一陣就重新累積，避免慣性殘量誤觸
      lastAt = now
      if (now < cooldownUntil) return
      acc += e.deltaX
      if (Math.abs(acc) < 50) return
      const idx = views.findIndex((v) => v.view === viewRef.current)
      const next = views[Math.max(0, Math.min(views.length - 1, idx + (acc > 0 ? 1 : -1)))]
      acc = 0
      cooldownUntil = now + 600 // 冷卻，防止一次橫掃連跳多個視圖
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
      {/* SubscriptionColumnHeader */}
      <div className="ml-4 mr-3 flex items-center justify-between">
        <div className="relative flex items-center">
          <FoloLogo className="size-5" />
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

      {/* ListHeader */}
      <div className="mx-3 flex items-center justify-between p-1">
        <div className="text-base font-bold">
          {t(getView(selection.view).i18nKey, { ns: 'common', defaultValue: getView(selection.view).label })}
        </div>
        <div className="ml-2 flex items-center gap-3 text-sm text-text-secondary">
          <SortButton />
        </div>
      </div>

      {/* SubscriptionList：每個 view 一個 section，SwipeWrapper 依方向滑動切換（照 Folo index.tsx） */}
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

      {/* 框選多選（對應 Folo SubscriptionList.tsx:151-235 的 Selecto；⌘/Ctrl 加選、Shift 連續選） */}
      <Selecto
        className="!border-accent !bg-accent/10"
        rootContainer={document.body}
        dragContainer="#subscription-list-area"
        selectableTargets={['[data-feed-id]']}
        continueSelect
        hitRate={1}
        dragCondition={(e) => {
          // 沒按修飾鍵時，落在 feed 列上的 mousedown 讓給 HTML5 拖曳與單擊選取；
          // 框選從空白處開始，或按住 ⌘/Ctrl/Shift 點擊列做加選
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
