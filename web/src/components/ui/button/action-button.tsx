// 照 Folo packages/internal/components/src/ui/button/action-button.tsx 精簡版
// 差異：無 hotkey 註冊 / Focusable scope / highlightMotion；tooltip 用 lite 既有 Tooltip 包裝
import * as React from 'react'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/components/ui/tooltip'
import { Kbd } from '@/components/ui/kbd'

export interface ActionButtonProps {
  /** ReactNode 或 iconify class 字串（字串時自動包成 size-4 的 <span>） */
  icon?: React.ReactNode
  /** 支援 async：執行中自動顯示 loading spinner */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<void>
  tooltip?: string
  /** tooltip 內用 Kbd 顯示的快捷鍵 */
  shortcut?: string
  /** 常駐 active 底色（對應 Folo 的 active bg） */
  active?: boolean
  disabled?: boolean
  size?: 'sm' | 'base'
  className?: string
  children?: React.ReactNode
}

// 手機版放大成 40px，手指比較點得到
const sizeStyle = { base: 'size-8 text-xl max-md:size-10', sm: 'size-7 text-lg' } as const

export function ActionButton({
  icon, onClick, tooltip, shortcut, active, disabled, size = 'base', className, children,
}: ActionButtonProps) {
  const [loading, setLoading] = React.useState(false)

  const trigger = (
    <button
      type="button"
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-label={tooltip}
      onClick={onClick
        ? async (e) => {
            if (loading) return
            setLoading(true)
            try { await onClick(e) } finally { setLoading(false) }
          }
        : undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-md text-text-secondary duration-200',
        'hover:bg-item-hover hover:text-text data-[state=open]:bg-item-active',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        active && 'bg-item-active',
        sizeStyle[size],
        className,
      )}
    >
      {loading
        ? <span className="icon-[mingcute--loading-3-line] size-4 animate-spin" />
        : typeof icon === 'string' ? <span className={cn(icon, 'size-4')} /> : icon}
      {children}
    </button>
  )

  if (!tooltip) return trigger
  // lite Tooltip 的 label 型別是 string，但實際直接渲染 {label}，可吃 ReactNode；
  // 照 Folo 在 tooltip 內以 Kbd 顯示快捷鍵，故經 cast 傳入
  const label = shortcut
    ? (
        <span className="flex items-center gap-1">
          {tooltip}
          <Kbd className="ml-1 font-sans" wrapButton={false}>{shortcut}</Kbd>
        </span>
      )
    : tooltip
  return <Tooltip label={label as unknown as string}>{trigger}</Tooltip>
}
