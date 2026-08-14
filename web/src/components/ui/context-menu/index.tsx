// 對應 Folo ui/context-menu + ui/dropdown-menu（此處合併共用 MenuItem 與樣式）
import type { ReactNode } from 'react'
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { cn } from '../../../lib/cn'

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
  'menu-content z-[60] min-w-44 rounded-lg border border-border bg-background/95 p-1 backdrop-blur-xl',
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

/* 「⋯」下拉選單（Radix DropdownMenu，項目樣式同右鍵選單） */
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
