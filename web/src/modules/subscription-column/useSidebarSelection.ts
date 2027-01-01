import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import type { OnDragStart, OnSelect } from 'react-selecto'
import type { Feed, Selection } from '@/api'
import { getView, type ViewName } from '@/constants/views'
import type { SidebarDndValue } from './SidebarDndContext'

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

  const [selectedFeedIds, setSelectedFeedIds] = useState<number[]>([])
  const [ctxMenuKey, setCtxMenuKey] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const draggingIdsRef = useRef<number[]>([])
  const shiftAnchorRef = useRef<number | null>(null)

  const clearSelection = useCallback(() => {
    setSelectedFeedIds((prev) => (prev.length ? [] : prev))
  }, [])

  const feedsRef = useRef(feeds)
  feedsRef.current = feeds
  useEffect(() => {
    setSelectedFeedIds([])
    setRenamingFolder(null)
    onRenamingFeedIdChange((id) => (feedsRef.current.find((f) => f.id === id)?.group === selection.view ? id : null))
  }, [selection.view, onRenamingFeedIdChange, setRenamingFolder])

  useEffect(() => {
    const ids = new Set(feeds.map((f) => f.id))
    setSelectedFeedIds((prev) => (prev.every((id) => ids.has(id)) ? prev : prev.filter((id) => ids.has(id))))
  }, [feeds])

  useEffect(() => {
    setSelectedFeedIds((prev) =>
      prev.length && !(selection.feedId != null && prev.includes(selection.feedId)) ? [] : prev)
  }, [selection.feedId])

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

  const onSelectoDragStart = (e: Pick<OnDragStart, 'inputEvent'>) => {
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
    if (!ie.shiftKey && added.length === 1) shiftAnchorRef.current = added[0]!

    setSelectedFeedIds((prev) => [...prev.filter((id) => !removed.includes(id)), ...added])
  }

  return { dndValue, dropTarget, setDropTarget, dropToView, onSelectoDragStart, onSelectoSelect }
}
