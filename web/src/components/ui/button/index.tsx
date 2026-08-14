// 對應 Folo ui/button：variants + isLoading + motion tap 縮放
import { motion } from 'motion/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../../lib/cn'

const variants = {
  primary: 'bg-accent text-white hover:opacity-90',
  outline: 'border border-border bg-transparent hover:bg-item-hover',
  ghost: 'bg-transparent text-text-secondary hover:bg-item-hover hover:text-text',
} as const

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  variant?: keyof typeof variants
  isLoading?: boolean
  children: ReactNode
}

export function Button({ variant = 'primary', isLoading, disabled, className, children, onClick, type, title }: Props) {
  return (
    <motion.button
      whileTap={{ scale: 0.95 }}
      type={type ?? 'button'}
      title={title}
      disabled={disabled || isLoading}
      onClick={onClick}
      className={cn(
        'inline-flex select-none items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium',
        'outline-none transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
    >
      {isLoading && <span className="icon-[mingcute--loading-3-line] size-4 animate-spin" />}
      {children}
    </motion.button>
  )
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm',
        'outline-none transition-all duration-200 placeholder:text-text-tertiary',
        'focus:ring-2 focus:ring-material-medium hover:border-fill',
        className,
      )}
    />
  )
}
