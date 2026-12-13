import { createContext } from 'react'

/* 側欄多選／拖放／右鍵高亮／資料夾與 feed 就地改名的共享狀態
 * （對應 Folo atoms/selected-feed + DraggableItemWrapper + FeedCategory isCategoryEditing 的精簡版） */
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
