// 手機版的選單：右鍵選單與「⋯」下拉選單在手機上都改成底部 sheet
// （對應 Folo App 長按出現的原生選單；子選單改成 sheet 內推入下一層，不再側邊展開）
import { useState, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { useOverlayFlag, useOverlayZIndex } from '@/components/ui/modal'
import type { MenuItem } from './index'

type SubItem = Extract<MenuItem, { children: MenuItem[] }>

export function MobileMenuSheet({ open, onOpenChange, items, title }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: MenuItem[]
  title?: string
}) {
  if (!open) return null
  // Portal 裡的事件在 React 樹上仍會冒泡回呼叫端（例如列表列的 onClick），在這裡擋掉
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <div className="contents" onClick={stop} onPointerDown={stop} onContextMenu={stop}>
      <SheetBody onOpenChange={onOpenChange} items={items} title={title} />
    </div>
  )
}

function SheetBody({ onOpenChange, items, title }: {
  onOpenChange: (open: boolean) => void
  items: MenuItem[]
  title?: string
}) {
  const { t } = useTranslation('common')
  useOverlayFlag()
  const zIndex = useOverlayZIndex()
  // 子選單堆疊：點有子項目的列就推入下一層，左上角返回
  const [stack, setStack] = useState<SubItem[]>([])
  const current = stack.at(-1)
  const list = current ? current.children : items

  const run = (fn: () => void) => {
    onOpenChange(false)
    // 等 sheet 關掉、focus 還原後再執行，接著要開確認框或輸入框的項目才不會被搶 focus
    setTimeout(fn)
  }

  return (
    <DialogPrimitive.Root open onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay style={{ zIndex }} className="dialog-overlay fixed inset-0 bg-black/40" />
        <DialogPrimitive.Content
          style={{ zIndex: zIndex + 1 }}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            'sheet-content fixed inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-2xl border-t border-border bg-background shadow-2xl outline-none',
            'pb-[max(0.5rem,env(safe-area-inset-bottom))]',
          )}
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-text-tertiary/40" />
          <div className="flex h-11 shrink-0 items-center gap-1 px-2">
            {current ? (
              <button
                type="button"
                onClick={() => setStack((s) => s.slice(0, -1))}
                aria-label={t('words.back', { defaultValue: '返回' })}
                className="center size-10 rounded-full text-text-secondary active:bg-item-hover"
              >
                <span className="icon-[mingcute--left-line] size-5" />
              </button>
            ) : <span className="w-2" />}
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-semibold text-text-secondary">
              {current?.label ?? title ?? ''}
            </DialogPrimitive.Title>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-2">
            {list.map((item, i) => {
              if (!('label' in item)) return <div key={`sep-${i}`} className="mx-3 my-1 h-px bg-border" />
              if ('children' in item) {
                return (
                  <SheetRow key={item.label} icon={item.icon} label={item.label} onClick={() => setStack((s) => [...s, item])}>
                    <span className="icon-[mingcute--right-line] size-4 shrink-0 text-text-tertiary" />
                  </SheetRow>
                )
              }
              return (
                <SheetRow
                  key={item.label}
                  icon={item.icon}
                  label={item.label}
                  danger={item.danger}
                  disabled={item.disabled}
                  onClick={() => run(item.onClick)}
                >
                  {item.checked && <span className="icon-[mingcute--check-line] size-4 shrink-0 text-accent" />}
                </SheetRow>
              )
            })}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function SheetRow({ icon, label, danger, disabled, onClick, children }: {
  icon?: string | ReactNode
  label: string
  danger?: boolean
  disabled?: boolean
  onClick: () => void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] text-text',
        'active:bg-item-hover disabled:opacity-30',
        danger && 'text-red-500',
      )}
    >
      {icon && (typeof icon === 'string'
        ? <span className={cn(icon, 'size-5 shrink-0')} />
        : <span className="inline-flex size-5 shrink-0 items-center justify-center">{icon}</span>)}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </button>
  )
}
