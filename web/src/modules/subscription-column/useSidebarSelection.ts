import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import type { OnDragStart, OnSelect } from 'react-selecto'
import type { Feed, Selection } from '@/api'
import { getView, type ViewName } from '@/constants/views'
import type { SidebarDndValue } from './SidebarDndContext'

/* 側欄多選（Selecto 框選、⌘/Ctrl 加選、Shift 連續選）、拖放搬移與右鍵高亮的狀態 */
export function useSidebarSelection({
  feeds, selection, moveFeedsBatch, renamingFolder, setRenamingFolder, renamingFeedId, onRenamingFeedIdChange,
}: {
  feeds: Feed[]
  selection: Selection
  moveFeedsBatch: (ids: number[], data: { folder?: string | null; group?: ViewName }, done: string) => Promise<void>
  renamingFolder: string | null
  setRenamingFolder: (name: string | null) => void
  renamingFeedId: number | null
  onRenamingFeedIdChange: Dispatch<SetStateAction<number | null>>
}) {
  const { t } = useTranslation()

  /* ── 多選＋拖放狀態（對應 Folo SubscriptionList.tsx:151-235 的 Selecto 用法） ── */
  const [selectedFeedIds, setSelectedFeedIds] = useState<number[]>([])
  const [ctxMenuKey, setCtxMenuKey] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const draggingIdsRef = useRef<number[]>([])
  const shiftAnchorRef = useRef<number | null>(null)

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
  }, [selection.view, onRenamingFeedIdChange, setRenamingFolder])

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
  }), [selectedFeedIds, clearSelection, ctxMenuKey, dropTarget, onFeedDragStart, onFeedDragEnd, dropToFolder, renamingFolder, setRenamingFolder, renamingFeedId, onRenamingFeedIdChange])

  /* Selecto 框選的事件處理（對應 Folo SubscriptionList.tsx:151-235） */
  const onSelectoDragStart = (e: Pick<OnDragStart, 'inputEvent'>) => {
    // 點空白處（無修飾鍵）清除多選
    const ie = e.inputEvent as MouseEvent
    if (!(ie.metaKey || ie.ctrlKey || ie.shiftKey)) setSelectedFeedIds([])
  }
  const onSelectoSelect = (e: Pick<OnSelect, 'inputEvent' | 'added' | 'removed'>) => {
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
  }

  return { dndValue, dropTarget, setDropTarget, dropToView, onSelectoDragStart, onSelectoSelect }
}
