// 照抄 Folo modules/customize-toolbar/{modal,dnd,constant}：
// 兩個 DroppableContainer（快速操作 / 更多操作）之間用 dnd-kit 拖拉搬移與排序
import type { DragOverEvent, UniqueIdentifier } from '@dnd-kit/core'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ReactNode } from 'react'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettings, defaultSettings } from '@/atoms/settings'
import { useEntryActions } from '@/modules/command/entry-actions'
import { DialogShell } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { CloseIcon } from '@/components/icons'
import { cn } from '@/lib/cn'

/* 內文字級縮放 icon（mingcute 沒有 A+/A−，用 font-size icon 疊上 +/− 徽章） */
export function FontZoomIcon({ dir, className }: { dir: 'in' | 'out'; className?: string }) {
  return (
    <span className={cn('relative inline-flex size-4 items-center justify-center', className)}>
      <span className="icon-[mingcute--font-size-line] size-full" />
      <span className="absolute -right-1 -top-1 text-[9px] font-bold leading-none">
        {dir === 'in' ? '+' : '−'}
      </span>
    </span>
  )
}

export interface ToolbarItemMeta {
  label: string
  icon: ReactNode
}

/** 工具欄項目的 icon/label（含 readability / translate / translationOnly / zoomIn / zoomOut 這些非 entry-action 的特殊 id） */
export function useToolbarItemMeta() {
  const { t } = useTranslation('settings')
  const { getAction } = useEntryActions()
  return useCallback((id: string): ToolbarItemMeta | null => {
    if (id === 'readability') {
      return { label: t('lite.toolbar.readability'), icon: <span className="icon-[mingcute--document-line] size-4" /> }
    }
    if (id === 'translate') return { label: t('lite.toolbar.translate'), icon: <span className="icon-[mingcute--translate-2-line] size-4" /> }
    if (id === 'translationOnly') return { label: t('lite.translation.translation_only'), icon: <span className="icon-[mingcute--eye-close-line] size-4" /> }
    if (id === 'zoomIn') return { label: t('lite.toolbar.zoom_in'), icon: <FontZoomIcon dir="in" /> }
    if (id === 'zoomOut') return { label: t('lite.toolbar.zoom_out'), icon: <FontZoomIcon dir="out" /> }
    const action = getAction(id)
    if (!action) return null
    return { label: action.label, icon: <span className={cn(action.icon, 'size-4')} /> }
  }, [getAction, t])
}

const SortableItem = ({ id, children }: { id: UniqueIdentifier; children: ReactNode }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    animateLayoutChanges: () => true,
    transition: { duration: 400, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' },
  })

  const style = useMemo(() => ({
    transform: CSS.Transform.toString(transform),
    transition,
    width: '100px',
    height: '80px',
    zIndex: isDragging ? 999 : undefined,
  }), [transform, transition, isDragging])

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(isDragging ? 'cursor-grabbing opacity-90' : 'cursor-grab', 'transition-colors duration-200')}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  )
}

const SortableActionButton = ({ id }: { id: UniqueIdentifier }) => {
  const getMeta = useToolbarItemMeta()
  const meta = getMeta(String(id))
  if (!meta) return null
  return (
    <SortableItem id={id}>
      {/* hover 用比容器底更厚的 material，確保兩層灰能區分（對應 Folo dnd.tsx 的 hover:bg-material-opaque） */}
      <div className="flex h-full flex-col items-center justify-center rounded-lg p-2 hover:bg-material-ultra-thick">
        <div className="flex size-8 items-center justify-center text-xl text-text">{meta.icon}</div>
        <div className="mt-1 line-clamp-2 text-center text-[11px] leading-tight text-text-secondary">{meta.label}</div>
      </div>
    </SortableItem>
  )
}

function DroppableContainer({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id })
  // 容器底改淡（對應 Folo dnd.tsx 的 bg-material-ultra-thin），讓項目 hover 的對比更明顯
  return (
    <div
      ref={setNodeRef}
      className="flex min-h-[120px] w-full flex-wrap items-center justify-center rounded-lg border border-border bg-fill/30 p-2 shadow-sm"
    >
      {children}
    </div>
  )
}

function CustomizeToolbarContent() {
  const { t } = useTranslation('settings')
  const { settings, set, setMany } = useSettings()
  const actionOrder = useMemo(
    () => ({ main: settings.toolbarMain, more: settings.toolbarMore }),
    [settings.toolbarMain, settings.toolbarMore],
  )

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleDragOver = useCallback(({ active, over }: DragOverEvent) => {
    if (!over) return
    const activeId = String(active.id)
    const overId = String(over.id)
    const isActiveInMain = actionOrder.main.includes(activeId)
    const isOverInMain = overId === 'container-main' || actionOrder.main.includes(overId)
    const isCrossContainer = isActiveInMain !== isOverInMain

    if (isCrossContainer) {
      // 跨容器搬移：兩個列表一次原子寫入（拆成兩次 set 會產生
      // 「項目兩邊都不在」的中間狀態 PUT，亂序時項目會憑空消失）
      const source = isActiveInMain ? 'main' : 'more'
      const target = isActiveInMain ? 'more' : 'main'
      const sourceKey = source === 'main' ? 'toolbarMain' : 'toolbarMore'
      const targetKey = target === 'main' ? 'toolbarMain' : 'toolbarMore'
      const targetList = actionOrder[target]
      const newIndexOfOver = targetList.indexOf(overId)
      const insertAt = newIndexOfOver === -1 ? targetList.length : newIndexOfOver
      setMany({
        [sourceKey]: actionOrder[source].filter((item) => item !== activeId),
        [targetKey]: [...targetList.slice(0, insertAt), activeId, ...targetList.slice(insertAt)],
      })
      return
    }
    // 同容器內排序
    const list = isActiveInMain ? 'main' : 'more'
    const items = actionOrder[list]
    const oldIndex = items.indexOf(activeId)
    const newIndex = items.indexOf(overId)
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return
    set(list === 'main' ? 'toolbarMain' : 'toolbarMore', arrayMove(items, oldIndex, newIndex))
  }, [actionOrder, set, setMany])

  const resetActionOrder = () => {
    setMany({ toolbarMain: defaultSettings.toolbarMain, toolbarMore: defaultSettings.toolbarMore })
  }

  return (
    <div className="mx-auto w-full max-w-[800px] space-y-4 overflow-hidden">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-text">{t('customizeToolbar.quick_actions.title')}</h2>
        <p className="text-sm text-text-secondary">{t('customizeToolbar.quick_actions.description')}</p>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragOver={handleDragOver}>
        <div className="space-y-4">
          <DroppableContainer id="container-main">
            <SortableContext items={actionOrder.main} strategy={verticalListSortingStrategy}>
              {actionOrder.main.map((id) => <SortableActionButton key={id} id={id} />)}
            </SortableContext>
          </DroppableContainer>

          <div className="mb-4">
            <h2 className="text-base font-semibold text-text">{t('customizeToolbar.more_actions.title')}</h2>
            <p className="text-sm text-text-secondary">{t('customizeToolbar.more_actions.description')}</p>
          </div>

          <DroppableContainer id="container-more">
            <SortableContext items={actionOrder.more} strategy={verticalListSortingStrategy}>
              {actionOrder.more.map((id) => <SortableActionButton key={id} id={id} />)}
            </SortableContext>
          </DroppableContainer>
        </div>
      </DndContext>

      <div className="flex justify-end">
        <Button variant="outline" onClick={resetActionOrder}>
          {t('customizeToolbar.reset_layout')}
        </Button>
      </div>
    </div>
  )
}

export function CustomizeToolbarModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('settings')
  return (
    <DialogShell
      onClose={onClose}
      contentClassName="flex max-h-[85vh] w-[calc(100vw-3rem)] max-w-[700px] flex-col rounded-lg border border-border bg-background shadow-2xl"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <span className="text-sm font-bold">{t('customizeToolbar.title')}</span>
        {/* 右上關閉鈕（樣式照 lite Modal 的 DialogPrimitive.Close） */}
        <button
          type="button"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <CustomizeToolbarContent />
      </div>
    </DialogShell>
  )
}
