// 對應 Folo components/ui/auto-completion/AutoCompletion.tsx：
// headlessui Combobox 的輸入框＋下拉建議（immediate：聚焦即展開），可自由輸入也可選建議
import { Fragment, useMemo } from 'react'
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Input } from '@/components/ui/input'

export type Suggestion = {
  name: string
  value: string
}

export function Autocomplete({
  suggestions,
  value,
  onChange,
  onSuggestionSelected,
  maxHeight = 240,
  id,
  placeholder,
}: {
  suggestions: Suggestion[]
  value: string
  onChange: (value: string) => void
  onSuggestionSelected: (suggestion: Suggestion | null) => void
  maxHeight?: number
  id?: string
  placeholder?: string
}) {
  // Folo 用 Fuse 模糊搜尋；lite 的資料夾數量少，用 includes 過濾即可
  const filtered = useMemo(() => {
    const trimmed = value.trim().toLowerCase()
    if (!trimmed) return suggestions
    return suggestions.filter(
      (s) => s.name.toLowerCase().includes(trimmed) || s.value.toLowerCase().includes(trimmed),
    )
  }, [suggestions, value])

  const selected = suggestions.find((s) => s.value === value) ?? null

  return (
    <Combobox
      as="div"
      immediate
      value={selected}
      onChange={(suggestion: Suggestion | null) => {
        if (suggestion) onSuggestionSelected(suggestion)
      }}
    >
      {({ open }) => (
        <Fragment>
          <ComboboxInput
            as={Input}
            id={id}
            autoComplete="off"
            placeholder={placeholder}
            displayValue={() => value}
            value={value}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          />
          <AnimatePresence>
            {open && filtered.length > 0 && (
              <ComboboxOptions
                portal
                static
                as={motion.div}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                anchor="bottom start"
                onWheel={(e) => e.stopPropagation()}
                className={cn(
                  'menu-surface pointer-events-auto z-[101] mt-1 overflow-auto rounded-[6px] border border-border p-1',
                  'w-[var(--input-width)] text-sm text-text backdrop-blur-xl empty:invisible',
                )}
                style={{ maxHeight }}
              >
                {filtered.map((suggestion) => (
                  <ComboboxOption
                    key={suggestion.value}
                    value={suggestion}
                    className={cn(
                      'relative flex h-[28px] cursor-pointer select-none items-center rounded-[5px] px-2.5 py-1.5 outline-none',
                      'data-[focus]:bg-[color-mix(in_srgb,var(--c-background)_90%,var(--accent))]',
                    )}
                  >
                    {suggestion.name}
                  </ComboboxOption>
                ))}
              </ComboboxOptions>
            )}
          </AnimatePresence>
        </Fragment>
      )}
    </Combobox>
  )
}
