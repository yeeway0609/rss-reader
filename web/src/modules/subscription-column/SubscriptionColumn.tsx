// 對應 Folo modules/subscription-column/*：sidebar 本體
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react'
import clsx from 'clsx'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Selecto from 'react-selecto'
import { api, type Feed, type Selection } from '@/api'
import { views, getView, type ViewName } from '@/constants/views'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { AddIcon, FoloLogo, RightIcon, SettingsIcon, StarIcon, WarningIcon } from '@/components/icons'
import { ContextMenu, type MenuItem, type MenuItems } from '@/components/ui/context-menu'
import { Tooltip } from '@/components/ui/tooltip'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import { AddReadLaterModal, SettingsModal } from '@/lib/lazy'
import { useEntryActions } from '@/modules/command/entry-actions'
import { toast } from 'sonner'
import { ScrollArea } from '@/components/ui/scroll-area'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { Button } from '@/components/ui/button'
import { LoadingCircle } from '@/components/ui/loading'
import { SortButton } from './SortButton'
import { useFolderOpen } from './folder-open'
import { useGroupedFeeds } from './group-feeds'
import { invalidateFeedData } from '@/lib/entry-state'

/* 照抄 Folo subscription-column/index.tsx 的 SwipeWrapper：
 * 方向感知的視圖橫向滑動切換，Spring.presets.snappy（duration 0.4 / bounce 0.15） */
const springSnappy = { type: 'spring' as const, duration: 0.4, bounce: 0.15 }

const SwipeWrapper: FC<{ active: ViewName; width: number; children: React.JSX.Element[] }> = memo(
  ({ children, active, width }) => {
    const viewIndex = views.findIndex((v) => v.view === active)
    const orderIndex = viewIndex

    const prevOrderIndexRef = useRef(-1)
    const [isReady, setIsReady] = useState(false)
    const [direction, setDirection] = useState<'left' | 'right'>('right')
    const [currentAnimatedActive, setCurrentAnimatedActive] = useState(viewIndex)

    useLayoutEffect(() => {
      const prevOrderIndex = prevOrderIndexRef.current
      if (prevOrderIndex !== orderIndex) {
        if (prevOrderIndex < orderIndex) setDirection('right')
        else setDirection('left')
      }
      const timer = setTimeout(() => {
        setCurrentAnimatedActive(viewIndex)
      }, 0)
      if (prevOrderIndexRef.current !== -1) {
        setIsReady(true)
      }
      prevOrderIndexRef.current = orderIndex
      return () => clearTimeout(timer)
    }, [orderIndex, viewIndex])

    return (
      <AnimatePresence mode="popLayout">
        <motion.div
          className="grow"
          key={currentAnimatedActive}
          initial={isReady ? { x: direction === 'right' ? width : -width } : undefined}
          animate={{ x: 0 }}
          exit={{ x: direction === 'right' ? -width : width }}
          transition={springSnappy}
        >
          {children[currentAnimatedActive]}
        </motion.div>
      </AnimatePresence>
    )
  },
)

/* Folo modules/subscription-column/styles.ts 的 feedColumnStyles.item */
const itemStyle = clsx(
  'duration-200 hover:bg-item-hover',
  'flex w-full cursor-pointer items-center rounded-md pr-2.5 text-sm font-medium !leading-loose',
  'data-[active=true]:bg-item-active',
)

/* 側欄多選／拖放／右鍵高亮／資料夾與 feed 就地改名的共享狀態
 * （對應 Folo atoms/selected-feed + DraggableItemWrapper + FeedCategory isCategoryEditing 的精簡版） */
interface SidebarDndValue {
  selectedFeedIds: number[]
  clearSelection: () => void
  ctxMenuKey: string | null
  setCtxMenuKey: (key: string | null) => void
  dropTarget: string | null
  setDropTarget: (target: string | null) => void
  isDraggingFeeds: () => boolean
  onFeedDragStart: (e: React.DragEvent, feedId: number) => void
  onFeedDragEnd: () => void
  dropToFolder: (folderName: string) => void
  renamingFolder: string | null
  setRenamingFolder: (name: string | null) => void
  renamingFeedId: number | null
  setRenamingFeedId: (id: number | null) => void
}
const SidebarDndContext = createContext<SidebarDndValue>(null!)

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

interface FeedsLoadError {
  isRetrying: boolean
  onRetry: () => void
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

  const { buildMoveToCategorySubmenu } = useEntryActions()

  const copyText = (text: string, what: string) => {
    navigator.clipboard.writeText(text)
    toast.success(t('entry_actions.copied_notify', { which: what }))
  }

  /* ── 多選＋拖放狀態（對應 Folo SubscriptionList.tsx:151-235 的 Selecto 用法） ── */
  const [selectedFeedIds, setSelectedFeedIds] = useState<number[]>([])
  const [ctxMenuKey, setCtxMenuKey] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null)
  const draggingIdsRef = useRef<number[]>([])
  const shiftAnchorRef = useRef<number | null>(null)
  const listAreaRef = useRef<HTMLDivElement>(null)

  const clearSelection = useCallback(() => {
    setSelectedFeedIds((prev) => (prev.length ? [] : prev))
  }, [])

  /* 切換視圖時清掉多選（對應 Folo setActive 內的 resetSelectedFeedIds） */
  const feedsRef = useRef(feeds)
  feedsRef.current = feeds
  useEffect(() => {
    setSelectedFeedIds([])
    setRenamingFolder(null)
    // 文章欄觸發改名時會先切到該 feed 的視圖，這種情況要保留改名狀態
    onRenamingFeedIdChange((id) => (feedsRef.current.find((f) => f.id === id)?.group === selection.view ? id : null))
  }, [selection.view, onRenamingFeedIdChange])

  /* 取消跟隨／刪除後把已不存在的 id 剔掉，否則之後拖放批次更新會打到不存在的 feed 而失敗 */
  useEffect(() => {
    const ids = new Set(feeds.map((f) => f.id))
    setSelectedFeedIds((prev) => (prev.every((id) => ids.has(id)) ? prev : prev.filter((id) => ids.has(id))))
  }, [feeds])

  /* 從 ⌘K、文章欄或鍵盤開了多選以外的 feed，多選就不再適用，留著會讓舊的列一直高亮
   * （對應 Folo 2c4b1cdb4；點列本身已會 clearSelection） */
  useEffect(() => {
    setSelectedFeedIds((prev) =>
      prev.length && !(selection.feedId != null && prev.includes(selection.feedId)) ? [] : prev)
  }, [selection.feedId])

  /* 右鍵選單開啟時保持該列高亮（對應 Folo FeedItem.tsx:229-233 的 isContextMenuOpen）：
   * lite 的 ContextMenu 封裝沒暴露 onOpenChange，改用列上的 contextmenu 事件記錄最近被右鍵的列，
   * 任何 pointerdown 或 Escape（Radix 關閉選單的時機）就清除，效果等價 */
  useEffect(() => {
    if (!ctxMenuKey) return
    const clear = () => setCtxMenuKey(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clear()
    }
    document.addEventListener('pointerdown', clear)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', clear)
      document.removeEventListener('keydown', onKey)
    }
  }, [ctxMenuKey])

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

  /* 批次搬移（拖放共用）：逐一呼叫既有的 updateFeed，完成後 invalidate＋toast */
  const moveFeedsBatch = useCallback(async (ids: number[], data: { folder?: string | null; group?: ViewName }, done: string) => {
    try {
      await Promise.all(ids.map((id) => api.updateFeed(id, data)))
      toast.success(done)
    } catch (err) {
      toast.error(t('lite.sidebar.batch_partial_failed', { error: String((err as Error).message ?? err) }))
    } finally {
      invalidateFeedData(queryClient) // 部分成功也要刷新，讓 UI 反映實際狀態
    }
  }, [queryClient, t])

  /* HTML5 拖曳：拖的是已多選的 feed 就整批帶走，否則只拖單顆 */
  const onFeedDragStart = useCallback((e: React.DragEvent, feedId: number) => {
    const ids = selectedFeedIds.includes(feedId) ? selectedFeedIds : [feedId]
    draggingIdsRef.current = ids
    e.dataTransfer.setData('text/plain', ids.join(','))
    e.dataTransfer.effectAllowed = 'move'
  }, [selectedFeedIds])

  const onFeedDragEnd = useCallback(() => {
    draggingIdsRef.current = []
    setDropTarget(null)
  }, [])

  const dropToFolder = useCallback((folderName: string) => {
    const ids = draggingIdsRef.current
    draggingIdsRef.current = []
    setDropTarget(null)
    if (!ids.length) return
    moveFeedsBatch(ids, { folder: folderName }, t('lite.sidebar.moved_into_folder', { count: ids.length, folder: folderName }))
    setSelectedFeedIds([])
  }, [moveFeedsBatch, t])

  const dropToView = useCallback((view: ViewName) => {
    const ids = draggingIdsRef.current
    draggingIdsRef.current = []
    setDropTarget(null)
    if (!ids.length) return
    const label = t(getView(view).i18nKey, { ns: 'common', defaultValue: getView(view).label })
    moveFeedsBatch(ids, { group: view }, t('lite.sidebar.moved_to_view', { count: ids.length, view: label }))
    setSelectedFeedIds([])
  }, [moveFeedsBatch, t])

  const dndValue = useMemo<SidebarDndValue>(() => ({
    selectedFeedIds,
    clearSelection,
    ctxMenuKey,
    setCtxMenuKey,
    dropTarget,
    setDropTarget,
    isDraggingFeeds: () => draggingIdsRef.current.length > 0,
    onFeedDragStart,
    onFeedDragEnd,
    dropToFolder,
    renamingFolder,
    setRenamingFolder,
    renamingFeedId,
    setRenamingFeedId: onRenamingFeedIdChange,
  }), [selectedFeedIds, clearSelection, ctxMenuKey, dropTarget, onFeedDragStart, onFeedDragEnd, dropToFolder, renamingFolder, renamingFeedId, onRenamingFeedIdChange])

  /* 照 Folo useFeedActions 的 feed 選單（選項/順序/樣式一致；列表功能為雲端限定故略過）：
   * 全部標記為已讀 ／ --- ／ 重新命名 (E)、取消跟隨 (⌘⌫) ／ --- ／ 移動到資料夾 ▸ ／ --- ／
   * 在新分頁開啟 Feed、在新分頁開啟網站、複製 Feed ID (⌘⇧C) */
  const buildFeedMenu = (feed: Feed): MenuItem[] => {
    const whichTab = t('words.newTab', { ns: 'common' })
    return [
      { label: t('sidebar.feed_actions.mark_all_as_read'), icon: 'icon-[mingcute--check-circle-line]', onClick: () => api.markAllRead({ view: feed.group, feedId: feed.id }).then(() => invalidateFeedData(queryClient)) },
      { type: 'separator' },
      // lite 的 feed 只能改標題，「編輯」改成「重新命名」並比照資料夾就地編輯
      { label: t('sidebar.feed_actions.rename'), icon: 'icon-[mingcute--edit-line]', shortcut: 'E', onClick: () => onRenamingFeedIdChange(feed.id) },
      {
        label: t('sidebar.feed_actions.unfollow'),
        icon: 'icon-[mingcute--delete-2-line]',
        shortcut: '⌘⌫',
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.feed_actions.unfollow_feed'),
            description: t('lite.sidebar.unfollow_confirm', { title: feed.title }),
            confirmText: t('sidebar.feed_actions.unfollow'),
            danger: true,
          })) {
            api.deleteFeed(feed.id).then(() => {
              invalidateFeedData(queryClient)
              toast.success(t('lite.sidebar.unfollowed', { title: feed.title }))
            })
          }
        },
      },
      { type: 'separator' },
      buildMoveToCategorySubmenu(feed),
      {
        label: feed.autoReadability ? t('lite.sidebar.auto_readability_off') : t('lite.sidebar.auto_readability_on'),
        icon: feed.autoReadability ? 'icon-[mingcute--document-fill]' : 'icon-[mingcute--document-line]',
        onClick: () => {
          const next = !feed.autoReadability
          api.updateFeed(feed.id, { autoReadability: next })
            .then(() => {
              toast.success(t(next ? 'lite.sidebar.auto_readability_enabled' : 'lite.sidebar.auto_readability_disabled', { title: feed.title }))
              queryClient.invalidateQueries({ queryKey: ['feeds'] })
              queryClient.invalidateQueries({ queryKey: ['entry'] })
            })
            .catch((err: Error) => toast.error(t('lite.sidebar.update_failed', { error: err.message })))
        },
      },
      {
        label: feed.autoTranslate ? t('lite.sidebar.auto_translate_off') : t('lite.sidebar.auto_translate_on'),
        icon: feed.autoTranslate ? 'icon-[mingcute--translate-2-fill]' : 'icon-[mingcute--translate-2-line]',
        onClick: () => {
          const next = !feed.autoTranslate
          api.updateFeed(feed.id, { autoTranslate: next })
            .then(() => {
              toast.success(t(next ? 'lite.sidebar.auto_translate_enabled' : 'lite.sidebar.auto_translate_disabled', { title: feed.title }))
              queryClient.invalidateQueries({ queryKey: ['feeds'] })
              queryClient.invalidateQueries({ queryKey: ['entry'] })
            })
            .catch((err: Error) => toast.error(t('lite.sidebar.update_failed', { error: err.message })))
        },
      },
      { type: 'separator' },
      { label: t('sidebar.feed_actions.open_feed_in_browser', { which: whichTab }), icon: 'icon-[mingcute--rss-line]', onClick: () => window.open(feed.url, '_blank') },
      { label: t('sidebar.feed_actions.open_site_in_browser', { which: whichTab }), icon: 'icon-[mingcute--external-link-line]', onClick: () => { if (feed.htmlUrl) window.open(feed.htmlUrl, '_blank') } },
      { label: t('sidebar.feed_actions.copy_feed_id'), icon: 'icon-[mingcute--copy-line]', shortcut: '⌘⇧C', onClick: () => copyText(String(feed.id), 'Feed ID') },
    ]
  }

  /* 資料夾選單（照 Folo FeedCategory 的 context menu：標已讀/改名/更改視圖/取消分組/全部退訂） */
  const buildFolderMenu = (folderName: string, folderFeeds: Feed[]): MenuItem[] => {
    const isAutoGroup = !folderFeeds.some((f) => f.folder === folderName)
    const batch = async (fn: (f: Feed) => Promise<unknown>, done: string) => {
      try {
        await Promise.all(folderFeeds.map(fn))
        toast.success(done)
      } catch (err) {
        toast.error(t('lite.sidebar.batch_partial_failed', { error: String((err as Error).message ?? err) }))
      } finally {
        invalidateFeedData(queryClient) // 部分成功也要刷新，讓 UI 反映實際狀態
      }
    }
    return [
      {
        label: t('sidebar.feed_actions.mark_all_as_read'),
        icon: 'icon-[mingcute--check-circle-line]',
        onClick: () => api.markAllRead({ view: folderFeeds[0]?.group ?? selection.view, feedIds: folderFeeds.map((f) => f.id) })
          .then(() => invalidateFeedData(queryClient)),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.feed_column.context_menu.rename_category', { defaultValue: '重新命名資料夾' }),
        icon: 'icon-[mingcute--edit-line]',
        // 就地編輯（照 Folo FeedCategory.tsx 的 setIsCategoryEditing），不再開 modal
        onClick: () => setRenamingFolder(folderName),
      } as MenuItem] : []),
      {
        label: t('sidebar.feed_column.context_menu.change_to_other_view', { defaultValue: '更改視圖' }),
        icon: 'icon-[mingcute--switch-line]',
        children: views.map((v) => ({
          label: t(v.i18nKey, { ns: 'common', defaultValue: v.label }),
          icon: v.icon,
          onClick: () => batch((f) => api.updateFeed(f.id, { group: v.view }), t('lite.sidebar.moved_to_view', { count: folderFeeds.length, view: t(v.i18nKey, { ns: 'common', defaultValue: v.label }) })),
        })),
      },
      ...(!isAutoGroup ? [{
        label: t('sidebar.category_remove_dialog.title'),
        icon: 'icon-[mingcute--folder-minus-line]',
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_remove_dialog.title'),
            description: t('sidebar.category_remove_dialog.description'),
            confirmText: t('sidebar.category_remove_dialog.continue'),
            cancelText: t('sidebar.category_remove_dialog.cancel'),
          })) {
            batch((f) => api.updateFeed(f.id, { folder: null }), t('sidebar.category_remove_dialog.success'))
          }
        },
      } as MenuItem] : []),
      { type: 'separator' },
      {
        label: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消訂閱 ${folderFeeds.length} 個 Feed` }),
        icon: 'icon-[mingcute--delete-2-line]',
        danger: true,
        onClick: async () => {
          if (await confirmDialog({
            title: t('sidebar.category_unsubscribe_dialog.title', { defaultValue: '取消訂閱資料夾' }),
            description: t('sidebar.category_unsubscribe_dialog.description', { category: folderName, count: folderFeeds.length, defaultValue: `此操作將取消訂閱「${folderName}」中的 ${folderFeeds.length} 個 Feed，且無法復原。` }),
            confirmText: t('sidebar.category_unsubscribe_dialog.confirm', { count: folderFeeds.length, defaultValue: `取消訂閱 ${folderFeeds.length} 個 Feed` }),
            cancelText: t('sidebar.category_unsubscribe_dialog.cancel'),
            danger: true,
          })) {
            batch((f) => api.deleteFeed(f.id), t('lite.sidebar.unfollowed_count', { count: folderFeeds.length }))
          }
        },
      },
    ]
  }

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

      {/* TabsRow：視圖切換器（也是拖放目標：把 feed 拖到 tab 上＝改視圖） */}
      <div className="relative mb-2 mt-3">
        <div className="flex h-11 items-center px-1 text-xl text-text-secondary">
          {views.map((v) => {
            const isActive = selection.view === v.view
            const unread = unreadByView.get(v.view) ?? 0
            const isDropOver = dropTarget === `tab-${v.view}`
            const label = t(v.i18nKey, { ns: 'common', defaultValue: v.label })
            return (
              <button
                key={v.view}
                type="button"
                aria-pressed={isActive}
                // 按鈕內的文字只有未讀數，不掛 aria-label 報讀器會把它唸成「3」
                aria-label={label}
                title={label}
                onClick={() => onSelect({ view: v.view })}
                onDragOver={(e) => {
                  if (!draggingIdsRef.current.length) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dropTarget !== `tab-${v.view}`) setDropTarget(`tab-${v.view}`)
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropTarget((prev) => (prev === `tab-${v.view}` ? null : prev))
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  dropToView(v.view)
                }}
                className={clsx(
                  'flex h-11 w-8 shrink-0 grow flex-col items-center justify-center gap-1 rounded-md text-[1.375rem]',
                  'hover:bg-item-hover',
                  isActive && v.className,
                  isDropOver && 'bg-accent/10 text-accent ring-1 ring-inset ring-accent',
                )}
              >
                {v.icon}
                {settings.sidebarShowUnreadCount ? (
                  <span className="h-2.5 text-[0.625rem] font-medium leading-none">{unread}</span>
                ) : (
                  <span
                    className={clsx(
                      'size-1 rounded-full bg-current',
                      unread ? (isActive ? 'opacity-100' : 'opacity-60') : 'opacity-0',
                    )}
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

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
        onDragStart={(e) => {
          // 點空白處（無修飾鍵）清除多選
          const ie = e.inputEvent as MouseEvent
          if (!(ie.metaKey || ie.ctrlKey || ie.shiftKey)) setSelectedFeedIds([])
        }}
        onSelect={(e) => {
          const ie = e.inputEvent as MouseEvent
          const changed = [...e.added, ...e.removed]
            .map((el) => Number((el as HTMLElement).dataset.feedId))
            .filter((id) => !Number.isNaN(id))
          const added = changed.filter((id) => !selectedFeedIds.includes(id))
          const removed = changed.filter((id) => selectedFeedIds.includes(id))

          // Shift 連續選：以最後一次 ⌘/Ctrl 點擊的列為錨點，取 DOM 順序中間的全部列
          if (ie.shiftKey) {
            const current = added[0] ?? removed[0]
            const anchor = shiftAnchorRef.current ?? selectedFeedIds[0]
            if (current != null && anchor != null) {
              const allVisible = [...document.querySelectorAll('[data-feed-id]')]
                .map((el) => Number((el as HTMLElement).dataset.feedId))
              const i1 = allVisible.indexOf(anchor)
              const i2 = allVisible.indexOf(current)
              if (i1 !== -1 && i2 !== -1) {
                const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1]
                const between = allVisible.slice(lo, hi + 1)
                setSelectedFeedIds((prev) => [...new Set([...prev, ...between])])
                return
              }
            }
          }
          // ⌘/Ctrl 點擊更新 Shift 錨點（照 Folo setCurrentStartFeedId）
          if (!ie.shiftKey && added.length === 1) shiftAnchorRef.current = added[0]!

          setSelectedFeedIds((prev) => [...prev.filter((id) => !removed.includes(id)), ...added])
        }}
      />

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showAddReadLater && <AddReadLaterModal onClose={() => setShowAddReadLater(false)} />}
    </aside>
    </SidebarDndContext.Provider>
  )
})

function HeaderIconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip label={title}>
      <button
        type="button"
        // 只有圖示，tooltip 的文字報讀器讀不到，名稱得另外掛上
        aria-label={title}
        onClick={onClick}
        className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover"
      >
        {children}
      </button>
    </Tooltip>
  )
}

function StarredItem({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      data-active={active}
      onClick={onClick}
      className={clsx('mt-1 flex h-8 w-full shrink-0 items-center gap-2 rounded-md px-2.5', itemStyle)}
    >
      <StarIcon className="size-4 -translate-y-px text-amber-500" />
      {t('words.starred', { ns: 'common' })}
    </button>
  )
}

function ReadLaterItem({ unread, active, onClick, onAdd }: { unread: number; active: boolean; onClick: () => void; onAdd: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      role="button"
      tabIndex={0}
      data-active={active}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter') onClick() }}
      className={clsx('group flex h-8 w-full shrink-0 items-center justify-between gap-2 rounded-md px-2.5', itemStyle)}
    >
      <span className="flex items-center gap-2">
        <span className="icon-[mingcute--bookmark-line] size-4 text-accent" />
        {t('lite.read_later.title')}
      </span>
      <span className="flex items-center">
        <Tooltip label={t('lite.read_later.add')}>
          <button
            type="button"
            aria-label={t('lite.read_later.add')}
            onClick={(e) => { e.stopPropagation(); onAdd() }}
            className="hidden size-5 items-center justify-center rounded text-text-secondary hover:bg-item-hover group-hover:flex"
          >
            <span className="icon-[mingcute--add-line] size-3.5" />
          </button>
        </Tooltip>
        <UnreadNumber unread={unread} className="ml-2 group-hover:hidden" />
      </span>
    </div>
  )
}

function SubscriptionList({ feeds, selection, onSelect, buildFeedMenu, buildFolderMenu, isFeedsLoading, feedsLoadError }: {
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

/* 對應 FeedCategory.tsx */
function FeedCategory({ folderName, feeds, selection, onSelect, buildFeedMenu, buildFolderMenu }: {
  folderName: string
  feeds: Feed[]
  selection: Selection
  onSelect: (sel: Selection) => void
  buildFeedMenu: (feed: Feed) => MenuItem[]
  buildFolderMenu: (folderName: string, folderFeeds: Feed[]) => MenuItem[]
}) {
  const { t } = useTranslation()
  const dnd = useContext(SidebarDndContext)
  // 側欄每個視圖的列表同時掛著，視圖要看資料夾自己的 feed，不能用目前選中的視圖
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
              save={(name) => Promise.all(feeds.map((f) => api.updateFeed(f.id, { folder: name })))}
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

/* 資料夾／feed 列內就地改名（對應 Folo FeedCategory.tsx 的 RenameCategoryForm）：
 * 掛上後自動 focus 並全選、Enter 送出、Esc 取消；空白或未變更直接結束 */
function InlineRenameForm({ initialValue, save: saveFn, successMessage, onFinished }: {
  initialValue: string
  save: (name: string) => Promise<unknown>
  successMessage: string
  onFinished: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef<HTMLInputElement>(null)
  // 不用 autoFocus：從右鍵選單觸發時，Radix 選單關閉的那次 commit 裡 focus trap 還在，
  // 會把 focus 拉回選單；延到下一個 tick（trap 已解除）再 focus
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => clearTimeout(timer)
  }, [])
  const save = useMutation({
    mutationFn: saveFn,
    onSuccess: () => {
      invalidateFeedData(queryClient)
      toast.success(successMessage)
      onFinished()
    },
    onError: (err) => toast.error(t('lite.sidebar.save_failed', { error: err.message })),
  })
  return (
    <form
      className="flex w-full min-w-0 grow items-center"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault()
        const name = value.trim()
        if (!name || name === initialValue) {
          onFinished()
          return
        }
        save.mutate(name)
      }}
    >
      <input
        ref={inputRef}
        value={value}
        disabled={save.isPending}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onFinished()
          }
        }}
        className="w-full min-w-0 grow bg-transparent outline-none"
      />
    </form>
  )
}

/* 對應 FeedItem.tsx（右鍵選單走 Radix ContextMenu；可拖曳、可被 Selecto 框選） */
function FeedItem({ feed, selection, onSelect, menu, indentClass }: {
  feed: Feed
  selection: Selection
  onSelect: (sel: Selection) => void
  menu: MenuItems
  indentClass: string
}) {
  const { t } = useTranslation()
  const dnd = useContext(SidebarDndContext)
  const isSelected = dnd.selectedFeedIds.includes(feed.id)
  const isRenaming = dnd.renamingFeedId === feed.id
  const rowRef = useRef<HTMLDivElement>(null)
  // 從文章欄觸發時這列可能在畫面外，等資料夾展開動畫跑完再捲進可視範圍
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
              save={(title) => api.updateFeed(feed.id, { title })}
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

/* 對應 UnreadNumber.tsx：設定關閉數字時顯示小圓點 */
function UnreadNumber({ unread, className }: { unread?: number; className?: string }) {
  const { settings } = useSettings()
  if (!unread) return null
  return (
    <div className={clsx('flex items-center justify-center text-[0.65rem] tabular-nums text-text-tertiary', className)}>
      {settings.sidebarShowUnreadCount ? unread : <span className="size-1 rounded-full bg-current" />}
    </div>
  )
}
