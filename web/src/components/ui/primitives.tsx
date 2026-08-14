// UI primitives：照 Folo packages/internal/components 的實作與樣式，
// 底層用同款套件：Radix（dialog/select/context-menu/tooltip）+ HeadlessUI（switch）+ motion
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import * as SelectPrimitive from '@radix-ui/react-select'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { Switch as SwitchPrimitive } from '@headlessui/react'
import { motion } from 'motion/react'
import { cn } from '../../lib/cn'
import { CheckIcon, CloseIcon } from '../icons'

/* ---- Modal（Radix Dialog，對應 Folo 的 modal 樣式） ---- */
export function Modal({ title, onClose, children, wide }: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2',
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
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 overflow-hidden outline-none',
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

/* ---- 設定列 ---- */
export function SettingRow({ label, description, children }: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {description && <div className="mt-0.5 text-xs text-text-tertiary">{description}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="mb-1 mt-4 text-xs font-semibold text-text-secondary first:mt-0">{children}</div>
}

/* ---- Switch ----
 * 照 Folo ui/switch：HeadlessUI Switch + motion thumb，
 * 寬 40 / 高 24 / thumb 18 / 內距 3，bg-fill → checked 時 bg-accent
 */
const SWITCH_WIDTH = 40
const THUMB_SIZE = 18
const THUMB_PADDING = 3

export function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <SwitchPrimitive
      checked={checked}
      onChange={onChange}
      style={{ width: SWITCH_WIDTH, padding: THUMB_PADDING }}
      className={cn(
        'relative flex h-6 shrink-0 cursor-pointer items-center justify-start rounded-full transition-colors duration-200',
        'bg-fill data-[checked]:bg-accent',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-border focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
      )}
    >
      <motion.span
        initial={false}
        animate={{ left: checked ? SWITCH_WIDTH - THUMB_PADDING - THUMB_SIZE : THUMB_PADDING }}
        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
        style={{ width: THUMB_SIZE, height: THUMB_SIZE }}
        className="absolute rounded-full bg-white shadow-sm"
      />
    </SwitchPrimitive>
  )
}

/* ---- Select（Radix，照 Folo ui/select 的樣式） ---- */
export function Select<T extends string>({ value, options, onChange }: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onChange}>
      <SelectPrimitive.Trigger
        className={cn(
          'group flex min-w-32 items-center justify-between whitespace-nowrap rounded-lg bg-transparent',
          'outline-none transition-all duration-200 focus-within:ring-2 focus-within:ring-material-medium',
          'border border-border hover:border-fill',
          'h-8 px-3 text-sm',
          'shadow-sm hover:shadow',
          '[&>span]:line-clamp-1',
        )}
      >
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon asChild>
          <span className="icon-[mingcute--down-line] -mr-1 ml-2 size-4 shrink-0 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className={cn(
            'z-[70] max-h-96 min-w-32 overflow-hidden rounded-md border border-border bg-background/95 p-1 text-text backdrop-blur-xl',
            'shadow-[0px_0px_1px_rgba(0,0,0,0.4),0px_0px_1.5px_rgba(0,0,0,0.3),0px_7px_22px_rgba(0,0,0,0.25)]',
          )}
        >
          <SelectPrimitive.Viewport className="w-full min-w-[var(--radix-select-trigger-width)]">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className={cn(
                  'relative flex h-7 w-full cursor-pointer select-none items-center rounded-[5px] px-2.5 py-1 pr-8 text-sm outline-none',
                  'data-[highlighted]:bg-accent/90 data-[highlighted]:text-white',
                )}
              >
                <span className="absolute right-2 flex size-3.5 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <CheckIcon className="size-3" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}

/* ---- Tooltip（Radix，照 Folo ui/tooltip 的 accent 光暈樣式） ---- */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={300}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={6}
            className="tooltip-surface z-[101] max-w-[75ch] select-text rounded-lg px-2 py-1 text-sm text-text"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

/* ---- 選單（Radix ContextMenu / DropdownMenu 共用項目定義） ---- */
export type MenuItem =
  | { type: 'separator' }
  | {
      type?: 'item'
      label: string
      /** 右側快捷鍵標示（如 "S"、"⇧⌘V"） */
      shortcut?: string
      danger?: boolean
      onClick: () => void
    }
  | {
      type?: 'sub'
      label: string
      /** 子選單項目 */
      children: MenuItem[]
    }

const menuContentStyle = cn(
  'z-[60] min-w-44 rounded-lg border border-border bg-background/95 p-1 backdrop-blur-xl',
  'shadow-[0px_0px_1px_rgba(0,0,0,0.4),0px_0px_1.5px_rgba(0,0,0,0.3),0px_7px_22px_rgba(0,0,0,0.25)]',
)
const menuItemStyle = (danger?: boolean) => cn(
  'flex cursor-pointer items-center gap-6 rounded-md px-2.5 py-1.5 text-sm outline-none',
  'data-[highlighted]:bg-accent/90 data-[highlighted]:text-white data-[highlighted]:[&_kbd]:text-white/70',
  danger && 'text-red-500',
)
const menuSeparatorStyle = 'mx-1 my-1 h-px bg-border'

function MenuItemContent({ item }: { item: Extract<MenuItem, { onClick: () => void }> }) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.shortcut && <kbd className="shrink-0 font-sans text-xs text-text-tertiary">{item.shortcut}</kbd>}
    </>
  )
}

const subTriggerContent = (label: string) => (
  <>
    <span className="min-w-0 flex-1 truncate">{label}</span>
    <span className="icon-[mingcute--right-line] size-3.5 shrink-0 text-text-tertiary" />
  </>
)

function renderContextItems(items: MenuItem[]) {
  return items.map((item, i) => {
    if (!('label' in item)) {
      return <ContextMenuPrimitive.Separator key={`sep-${i}`} className={menuSeparatorStyle} />
    }
    if ('children' in item) {
      return (
        <ContextMenuPrimitive.Sub key={item.label}>
          <ContextMenuPrimitive.SubTrigger className={menuItemStyle()}>
            {subTriggerContent(item.label)}
          </ContextMenuPrimitive.SubTrigger>
          <ContextMenuPrimitive.Portal>
            <ContextMenuPrimitive.SubContent className={menuContentStyle} sideOffset={2}>
              {renderContextItems(item.children)}
            </ContextMenuPrimitive.SubContent>
          </ContextMenuPrimitive.Portal>
        </ContextMenuPrimitive.Sub>
      )
    }
    return (
      <ContextMenuPrimitive.Item key={item.label} onSelect={item.onClick} className={menuItemStyle(item.danger)}>
        <MenuItemContent item={item} />
      </ContextMenuPrimitive.Item>
    )
  })
}

export function ContextMenu({ items, children }: { items: MenuItem[]; children: ReactNode }) {
  return (
    <ContextMenuPrimitive.Root>
      <ContextMenuPrimitive.Trigger asChild>{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content className={menuContentStyle}>
          {renderContextItems(items)}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  )
}

function renderDropdownItems(items: MenuItem[]) {
  return items.map((item, i) => {
    if (!('label' in item)) {
      return <DropdownMenuPrimitive.Separator key={`sep-${i}`} className={menuSeparatorStyle} />
    }
    if ('children' in item) {
      return (
        <DropdownMenuPrimitive.Sub key={item.label}>
          <DropdownMenuPrimitive.SubTrigger className={menuItemStyle()}>
            {subTriggerContent(item.label)}
          </DropdownMenuPrimitive.SubTrigger>
          <DropdownMenuPrimitive.Portal>
            <DropdownMenuPrimitive.SubContent className={menuContentStyle} sideOffset={2}>
              {renderDropdownItems(item.children)}
            </DropdownMenuPrimitive.SubContent>
          </DropdownMenuPrimitive.Portal>
        </DropdownMenuPrimitive.Sub>
      )
    }
    return (
      <DropdownMenuPrimitive.Item key={item.label} onSelect={item.onClick} className={menuItemStyle(item.danger)}>
        <MenuItemContent item={item} />
      </DropdownMenuPrimitive.Item>
    )
  })
}

/* ---- 「⋯」下拉選單（Radix DropdownMenu，項目樣式同右鍵選單） ---- */
export function DropdownMenu({ items, children }: { items: MenuItem[]; children: ReactNode }) {
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild>{children}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content sideOffset={4} align="end" className={menuContentStyle}>
          {renderDropdownItems(items)}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  )
}
