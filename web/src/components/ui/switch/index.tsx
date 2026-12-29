// 照抄 Folo ui/switch/index.tsx（HeadlessUI + motion，thumb 按壓時加寬）
// 調整：m → motion、cn/Spring 路徑、cursor-switch → cursor-pointer、泛型簡化、只留受控用法
import { Switch as SwitchPrimitive } from '@headlessui/react'
import { motion } from 'motion/react'
import * as React from 'react'
import { useMemo } from 'react'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'

type SwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
  size?: 'sm' | 'md'
  /** id/name/aria-* 等原生屬性透傳（label htmlFor 連動、無障礙標籤，同 Folo） */
  id?: string
  name?: string
  'aria-label'?: string
}

const THUMB_PADDING = 3
const THUMB_SIZE = 18
const SWITCH_WIDTH = 40
const THUMB_PADDING_SM = 2
const THUMB_SIZE_SM = 14
const SWITCH_WIDTH_SM = 32

function Switch({
  checked,
  onChange,
  className,
  size = 'md',
  ...props
}: SwitchProps) {
  const [isTapped, setIsTapped] = React.useState(false)

  const thumbPadding = size === 'sm' ? THUMB_PADDING_SM : THUMB_PADDING
  const thumbSize = size === 'sm' ? THUMB_SIZE_SM : THUMB_SIZE
  const switchWidth = size === 'sm' ? SWITCH_WIDTH_SM : SWITCH_WIDTH

  const currentAnimation = useMemo(() => {
    return !checked
      ? { left: thumbPadding }
      : { left: switchWidth - thumbPadding - thumbSize }
  }, [checked, thumbPadding, thumbSize, switchWidth])

  return (
    <SwitchPrimitive
      data-slot="switch"
      id={props.id}
      name={props.name}
      aria-label={props['aria-label']}
      checked={checked}
      onChange={onChange}
      disabled={props.disabled}
      style={{ width: switchWidth, padding: thumbPadding }}
      className={cn(
        'relative flex shrink-0 cursor-pointer items-center justify-start rounded-full bg-fill transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-border focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[checked]:bg-accent',
        size === 'sm' ? 'h-5' : 'h-6',
        className,
      )}
      as={motion.button}
      whileTap="tap"
      initial={false}
      onTapStart={() => setIsTapped(true)}
      onTapCancel={() => setIsTapped(false)}
      onTap={() => setIsTapped(false)}
    >
      <motion.span
        data-slot="switch-thumb"
        whileTap="tap"
        className="absolute z-[1] rounded-full bg-background shadow-lg ring-0"
        transition={Spring.presets.smooth}
        style={{ width: thumbSize, height: thumbSize }}
        initial={currentAnimation}
        animate={Object.assign(
          isTapped
            ? { width: size === 'sm' ? 17 : 21, transition: Spring.presets.snappy }
            : { width: thumbSize },
          currentAnimation,
        )}
      />
    </SwitchPrimitive>
  )
}

export { Switch, type SwitchProps }
