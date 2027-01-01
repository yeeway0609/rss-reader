import * as React from 'react'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/components/ui/tooltip'
import { Kbd } from '@/components/ui/kbd'

export interface ActionButtonProps {
  icon?: React.ReactNode
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<void>
  tooltip?: string
  shortcut?: string
  active?: boolean
  disabled?: boolean
  size?: 'sm' | 'base'
  className?: string
  children?: React.ReactNode
}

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
  const label = shortcut
    ? (
        <span className="flex items-center gap-1">
          {tooltip}
          <Kbd className="ml-1 font-sans" wrapButton={false}>{shortcut}</Kbd>
        </span>
      )
    : tooltip
  return <Tooltip label={label}>{trigger}</Tooltip>
}
