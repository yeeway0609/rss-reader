// 對應 Folo ui/context-menu + ui/dropdown-menu（此處合併共用 MenuItem 與樣式）
import { useRef, useState, type ReactNode } from 'react'
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { cn } from '@/lib/cn'
import { Kbd } from '@/components/ui/kbd'
import { useMobile } from '@/hooks/useMobile'
import { MobileMenuSheet } from './MobileMenuSheet'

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

/** 選單項目可以直接給陣列，或給函式在打開時才建：列表每一列都掛一個右鍵選單，
 *  平常就把全部選單建好（還要掃一遍所有 feed 組「移動到資料夾」子選單）很浪費 */
export type MenuItems = MenuItem[] | (() => MenuItem[])
const resolveItems = (items: MenuItems) => (typeof items === 'function' ? items() : items)

/* 只在選單打開（Content 掛載）時才 render，函式形式的 items 這時才會被呼叫 */
function ContextItems({ items }: { items: MenuItems }) {
  return <div className="relative">{renderContextItems(resolveItems(items))}</div>
}

export function ContextMenu({ items, children }: { items: MenuItems; children: ReactNode }) {
  const isMobile = useMobile()
  if (isMobile) return <LongPressMenu items={items}>{children}</LongPressMenu>
  return (
    <ContextMenuPrimitive.Root>
      <ContextMenuPrimitive.Trigger asChild>{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content className={menuContentStyle} onCloseAutoFocus={keepMovedFocus}>
          <MenuInnerGlow />
          <ContextItems items={items} />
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
  const isMobile = useMobile()
  const [sheetOpen, setSheetOpen] = useState(false)
  if (isMobile) {
    const setOpen = (open: boolean) => {
      setSheetOpen(open)
      onOpenChange?.(open)
    }
    return (
      <>
        {/* display: contents 不影響版面，只借它接住觸發鈕冒泡上來的點擊 */}
        <div className="contents" onClick={(e) => { e.stopPropagation(); setOpen(true) }}>{children}</div>
        <MobileMenuSheet open={sheetOpen} onOpenChange={setOpen} items={items} />
      </>
    )
  }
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

/* 手機版右鍵選單：長按 500ms 打開底部 sheet。
 * iOS Safari 長按不會發 contextmenu，只能自己計時；Android Chrome 會發，兩邊誰先到都算。
 * 長按觸發後，手指放開補發的 click 要吃掉，不然會順便打開文章 */
const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 10

function LongPressMenu({ items, children }: { items: MenuItems; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  // 長按觸發時才建選單；關閉動畫期間沿用同一份，sheet 不會先變空
  const [resolved, setResolved] = useState<MenuItem[]>([])
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const firedRef = useRef(false)

  const cancel = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    startRef.current = null
  }
  const fire = () => {
    cancel()
    firedRef.current = true
    navigator.vibrate?.(10)
    setResolved(resolveItems(items))
    setOpen(true)
  }

  return (
    <>
      <div
        className="contents"
        // 長按圖片／連結時不要跳出 iOS 的預覽與「拷貝」選單（屬性會繼承給子元素）
        style={{ WebkitTouchCallout: 'none' } as React.CSSProperties}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return
          firedRef.current = false
          startRef.current = { x: e.clientX, y: e.clientY }
          if (timerRef.current) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(fire, LONG_PRESS_MS)
        }}
        onPointerMove={(e) => {
          const start = startRef.current
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE) cancel()
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!firedRef.current) fire()
        }}
        onClickCapture={(e) => {
          if (!firedRef.current) return
          firedRef.current = false
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        {children}
      </div>
      <MobileMenuSheet open={open} onOpenChange={setOpen} items={resolved} />
    </>
  )
}
