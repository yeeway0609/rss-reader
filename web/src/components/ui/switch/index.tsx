// 對應 Folo ui/switch：HeadlessUI Switch + motion thumb
// 寬 40 / 高 24 / thumb 18 / 內距 3，bg-fill → checked 時 bg-accent
import { Switch as SwitchPrimitive } from '@headlessui/react'
import { motion } from 'motion/react'
import { cn } from '../../../lib/cn'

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
