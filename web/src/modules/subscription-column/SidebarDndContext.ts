import { createContext } from 'react'

export interface SidebarDndValue {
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
export const SidebarDndContext = createContext<SidebarDndValue>(null!)
