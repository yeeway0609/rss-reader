import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { CloseIcon } from '@/components/icons'
import { useTranslation } from 'react-i18next'

export function useOverlayFlag() {
  useEffect(() => {
    nav.overlayCount++
    return () => { nav.overlayCount-- }
  }, [])
}

export function useOverlayZIndex() {
  const [zIndex] = useState(() => 50 + nav.overlayCount * 2)
  return zIndex
}

export function Modal({ title, onClose, children, wide, clickOutsideToDismiss = true, onBeforeClose }: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  clickOutsideToDismiss?: boolean
  onBeforeClose?: () => boolean | Promise<boolean>
}) {
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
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
        {/* pointer-events-none：陰影永不攔截點擊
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
