// 對應 Folo ui/modal：Radix Dialog（進出場動畫見 index.css 的 dialog-* keyframes）
import { useEffect, useState, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { CloseIcon } from '@/components/icons'

/** modal 開啟期間掛起全域清單快速鍵（Esc/←→ 等交給 Radix） */
export function useOverlayFlag() {
  useEffect(() => {
    nav.overlayCount++
    return () => { nav.overlayCount-- }
  }, [])
}

/** 對應 Folo modal stack 的疊層管理：依開啟當下的浮層數取 z-index，
 *  後開的彈窗（overlay＋content 整組）永遠墊在先開的之上，
 *  彼此交接或共存時不會出現「舊彈窗被新 overlay 陰影蓋住」 */
export function useOverlayZIndex() {
  const [zIndex] = useState(() => 50 + nav.overlayCount * 2)
  return zIndex
}

export function Modal({ title, onClose, children, wide, clickOutsideToDismiss = true }: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  /** 對應 Folo setClickOutSideToDismiss：表單 dirty 時設 false 防誤關（Esc 仍可關） */
  clickOutsideToDismiss?: boolean
}) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        {/* overlay 照 Folo 加 pointer-events-none：陰影永不攔截點擊
            （Radix modal 模式下 body 已是 pointer-events:none，點外關閉由 DismissableLayer 處理） */}
        <DialogPrimitive.Overlay style={{ zIndex }} className="dialog-overlay pointer-events-none fixed inset-0 bg-black/40" />
        <DialogPrimitive.Content
          style={{ zIndex: zIndex + 1 }}
          onInteractOutside={(e) => { if (!clickOutsideToDismiss) e.preventDefault() }}
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
            'flex max-h-[85vh] w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-lg border border-border bg-background shadow-2xl',
            wide ? 'max-w-2xl' : 'max-w-md',
          )}
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
            <DialogPrimitive.Title className="text-sm font-bold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="flex size-7 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover">
              <CloseIcon className="size-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/* 寬模式閱讀器等自訂尺寸的 Dialog 外殼 */
export function DialogShell({ onClose, children, contentClassName }: {
  onClose: () => void
  children: ReactNode
  contentClassName?: string
}) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay style={{ zIndex }} className="dialog-overlay pointer-events-none fixed inset-0 bg-black/40" />
        <DialogPrimitive.Content
          style={{ zIndex: zIndex + 1 }}
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden outline-none',
            contentClassName,
          )}
        >
          <DialogPrimitive.Title className="sr-only">內容</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
