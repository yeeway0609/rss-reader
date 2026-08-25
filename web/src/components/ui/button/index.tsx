// 對應 Folo ui/button：variants + isLoading + motion tap 縮放
import { motion } from 'motion/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

const variants = {
  primary: 'bg-accent text-white hover:contrast-[1.10] hover:shadow-md hover:shadow-accent/20 active:contrast-125 active:shadow-none focus-visible:ring-accent/30',
  outline: 'border border-border bg-transparent hover:bg-item-hover focus-visible:ring-accent/30',
  ghost: 'bg-transparent text-text-secondary hover:bg-item-hover hover:text-text focus-visible:ring-accent/30',
} as const

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  variant?: keyof typeof variants
  isLoading?: boolean
  children: ReactNode
}

export function Button({ variant = 'primary', isLoading, disabled, className, children, type, ...rest }: Props) {
  return (
    <motion.button
      // 照 Folo motionBaseMap.pc：hover 抬升、focus 微放大、tap 縮小
      whileHover={{ translateY: -1 }}
      whileFocus={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      type={type ?? 'button'}
      disabled={disabled || isLoading}
      // 其餘原生屬性（form、aria-*、autoFocus、onMouseDown…）全數透傳
      {...(rest as object)}
      className={cn(
        'inline-flex select-none items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold',
        'outline-none transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        variants[variant],
        className,
      )}
    >
      {isLoading && <span className="icon-[mingcute--loading-3-line] size-4 animate-spin" />}
      {children}
    </motion.button>
  )
}

