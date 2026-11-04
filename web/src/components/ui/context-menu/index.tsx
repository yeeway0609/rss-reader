// 對應 Folo ui/context-menu + ui/dropdown-menu（此處合併共用 MenuItem 與樣式）
import type { ReactNode } from 'react'
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { cn } from '@/lib/cn'
import { Kbd } from '@/components/ui/kbd'

export type MenuItem =
  | { type: 'separator' }
  | {
      type?: 'item'
      label: string
      /** 左側 icon：iconify class 字串或自訂節點（Folo dropdown item 樣式） */
      icon?: string | ReactNode
      /** 右側快捷鍵標示（如 "S"、"⇧⌘V"） */
      shortcut?: string
      /** 左側打勾（Folo 分類/列表子選單的選中狀態；對應 Folo context-menu.tsx CheckboxItem） */
      checked?: boolean
      danger?: boolean
      /** 停用（data-[disabled] 樣式：opacity-30 cursor-not-allowed） */
      disabled?: boolean
      onClick: () => void
    }
  | {
      type?: 'sub'
      label: string
      icon?: string | ReactNode
      /** 子選單項目 */
      children: MenuItem[]
    }

/* 照抄 Folo ui/context-menu 的樣式：
 * content 漸層底 + accent 陰影 + 內光暈；item h-[28px]，highlighted 文字轉 accent、
 * 背景混 10% accent（bg-mix-background-accent-9-1 的對應物） */
const menuContentStyle = cn(
  'menu-content menu-surface relative z-[60] min-w-32 overflow-hidden rounded-[6px] p-1 text-[13px] text-text',
  'backdrop-blur-2xl',
  'dark:border dark:border-border/50',
)
const menuItemStyle = (danger?: boolean, checkable?: boolean) => cn(
  'relative flex cursor-default select-none items-center gap-2 rounded-[5px] px-2.5 py-1.5 outline-none',
  'h-[28px]',
  'data-[highlighted]:text-accent data-[highlighted]:bg-[color-mix(in_srgb,var(--c-background)_90%,var(--accent,#ff5c00))]',
  'data-[disabled]:opacity-30 data-[disabled]:cursor-not-allowed',
  // 可勾選項目左側留出打勾位（對應 Folo context-menu.tsx:156 的 px-8）
  checkable && 'pl-8',
  danger && 'text-red-500 data-[highlighted]:text-red-500',
)
const menuSeparatorStyle = 'mx-1 my-1 h-px bg-border'
const MenuInnerGlow = () => (
  <div
    className="pointer-events-none absolute inset-0 rounded-[6px]"
    style={{ background: 'linear-gradient(to bottom right, color-mix(in srgb, var(--accent, #ff5c00) 1%, transparent), transparent, color-mix(in srgb, var(--accent, #ff5c00) 1%, transparent))' }}
  />
)

function MenuItemContent({ item }: { item: Extract<MenuItem, { onClick: () => void }> }) {
  return (
    <>
      {/* 打勾在左側絕對定位（對應 Folo context-menu.tsx:164-168 的 ItemIndicator left-2） */}
      {item.checked && (
        <span className="absolute left-2 flex items-center justify-center">
          <span className="icon-[mingcute--check-line] size-3.5" />
        </span>
      )}
      <MenuIcon icon={item.icon} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {/* 有 icon 時右側補等寬佔位讓文字置中對齊（對應 Folo dropdown-menu.tsx:189 的 Justify Fill） */}
      {item.icon && <span className="size-4 shrink-0" />}
      {item.shortcut && <Kbd wrapButton={false} className="shrink-0">{item.shortcut}</Kbd>}
    </>
  )
}

function MenuIcon({ icon }: { icon?: string | ReactNode }) {
  if (!icon) return null
  return typeof icon === 'string'
    ? <span className={cn(icon, '-ml-0.5 size-4 shrink-0')} />
    : <span className="-ml-0.5 inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>
}

const subTriggerContent = (label: string, icon?: string | ReactNode) => (
  <>
    <MenuIcon icon={icon} />
    <span className="min-w-0 flex-1 truncate">{label}</span>
    <span className="icon-[mingcute--right-line] -mr-1 ml-auto size-3.5 shrink-0" />
  </>
)

/* Radix 關閉選單時會把 focus 還原到開啟前的位置；選單項目若已把 focus 移到別處
 * （例如 sidebar 就地改名的輸入框），就不要搶回來，否則輸入框收不到 Enter／Esc */
const keepMovedFocus = (e: Event) => {
  if (document.activeElement && document.activeElement !== document.body) e.preventDefault()
}

function renderContextItems(items: MenuItem[]) {
  return items.map((item, i) => {
    if (!('label' in item)) {
      return <ContextMenuPrimitive.Separator key={`sep-${i}`} className={menuSeparatorStyle} />
    }
    if ('children' in item) {
      return (
        <ContextMenuPrimitive.Sub key={item.label}>
          <ContextMenuPrimitive.SubTrigger className={cn(menuItemStyle(), 'data-[state=open]:text-accent data-[state=open]:bg-[color-mix(in_srgb,var(--c-background)_90%,var(--accent,#ff5c00))]')}>
            {subTriggerContent(item.label, item.icon)}
          </ContextMenuPrimitive.SubTrigger>
          <ContextMenuPrimitive.Portal>
            <ContextMenuPrimitive.SubContent className={cn(menuContentStyle, 'z-[61]')} sideOffset={2}>
              <MenuInnerGlow />
              <div className="relative">{renderContextItems(item.children)}</div>
            </ContextMenuPrimitive.SubContent>
          </ContextMenuPrimitive.Portal>
        </ContextMenuPrimitive.Sub>
      )
    }
    return (
      <ContextMenuPrimitive.Item
        key={item.label}
        onSelect={item.onClick}
        disabled={item.disabled}
        className={menuItemStyle(item.danger, item.checked !== undefined)}
      >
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
        <ContextMenuPrimitive.Content className={menuContentStyle} onCloseAutoFocus={keepMovedFocus}>
          <MenuInnerGlow />
          <div className="relative">{renderContextItems(items)}</div>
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
          <DropdownMenuPrimitive.SubTrigger className={cn(menuItemStyle(), 'data-[state=open]:text-accent data-[state=open]:bg-[color-mix(in_srgb,var(--c-background)_90%,var(--accent,#ff5c00))]')}>
            {subTriggerContent(item.label, item.icon)}
          </DropdownMenuPrimitive.SubTrigger>
          <DropdownMenuPrimitive.Portal>
            <DropdownMenuPrimitive.SubContent className={cn(menuContentStyle, 'z-[61]')} sideOffset={2}>
              <MenuInnerGlow />
              <div className="relative">{renderDropdownItems(item.children)}</div>
            </DropdownMenuPrimitive.SubContent>
          </DropdownMenuPrimitive.Portal>
        </DropdownMenuPrimitive.Sub>
      )
    }
    return (
      <DropdownMenuPrimitive.Item
        key={item.label}
        onSelect={item.onClick}
        disabled={item.disabled}
        className={menuItemStyle(item.danger, item.checked !== undefined)}
      >
        <MenuItemContent item={item} />
      </DropdownMenuPrimitive.Item>
    )
  })
}

/* 「⋯」下拉選單（Radix DropdownMenu，項目樣式同右鍵選單） */
export function DropdownMenu({ items, children, onOpenChange }: {
  items: MenuItem[]
  children: ReactNode
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <DropdownMenuPrimitive.Root onOpenChange={onOpenChange}>
      <DropdownMenuPrimitive.Trigger asChild>{children}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content sideOffset={4} align="end" className={menuContentStyle} onCloseAutoFocus={keepMovedFocus}>
          <MenuInnerGlow />
          <div className="relative">{renderDropdownItems(items)}</div>
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  )
}
