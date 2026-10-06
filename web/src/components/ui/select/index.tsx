// 對應 Folo ui/select：Radix Select（chevron 旋轉、勾選指示、blur 背景）
import * as SelectPrimitive from '@radix-ui/react-select'
import { cn } from '@/lib/cn'
import { CheckIcon } from '@/components/icons'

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
          'outline-none transition-[border-color,box-shadow] duration-200 focus-within:ring-2 focus-within:ring-material-medium',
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
            'menu-content z-[70] max-h-96 min-w-32 overflow-hidden rounded-md border border-border bg-background/95 p-1 text-text backdrop-blur-xl',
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
                  // 淡色高亮照 Folo 的 selection-hover（與 context-menu 同款 color-mix）
                  'data-[highlighted]:bg-[color-mix(in_srgb,var(--c-background)_90%,var(--accent))]',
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
