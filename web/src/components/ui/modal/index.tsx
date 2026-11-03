// 對應 Folo ui/modal：Radix Dialog（進出場動畫見 index.css 的 dialog-* keyframes）
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { CloseIcon } from '@/components/icons'
import { useTranslation } from 'react-i18next'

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

export function Modal({ title, onClose, children, wide, clickOutsideToDismiss = true, onBeforeClose }: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  /** 對應 Folo setClickOutSideToDismiss：表單 dirty 時設 false 防誤關（Esc 仍可關） */
  clickOutsideToDismiss?: boolean
  /** 對應 Folo setHasUnsavedChanges：點外面 / Esc / X 關閉前先問，回 false 就不關。
   *  只攔使用者的關閉動作，呼叫端自己呼叫 onClose（例如儲存成功）照常直接關 */
  onBeforeClose?: () => boolean | Promise<boolean>
}) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  // 確認框開著時再按 Esc / 點外面不要疊出第二個
  const askingRef = useRef(false)
  const requestClose = async () => {
    if (!onBeforeClose) return onClose()
    if (askingRef.current) return
    askingRef.current = true
    try {
      if (await onBeforeClose()) onClose()
    } finally {
      askingRef.current = false
    }
  }
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) void requestClose() }}>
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
  const { t } = useTranslation('common')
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
          <DialogPrimitive.Title className="sr-only">{t('lite.ui.dialog_content')}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
