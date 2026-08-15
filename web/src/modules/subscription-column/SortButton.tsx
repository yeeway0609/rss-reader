// 照抄 Folo subscription-column/subscription-list/SortButton.tsx
// （atoms → settings、i-mgc-* → MingCute 開源版、IconOpacityTransition 以雙層透明度交叉淡變重現）
import * as HoverCard from '@radix-ui/react-hover-card'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOnClickOutside } from 'usehooks-ts'
import { cn } from '../../lib/cn'
import { useSettings } from '../../atoms/settings'

const SORT_LIST = [
  { icon: 'icon-[mingcute--numbers-90-sort-ascending-line]', by: 'unread', order: 'asc' },
  { icon: 'icon-[mingcute--numbers-90-sort-descending-line]', by: 'unread', order: 'desc' },
  { icon: 'icon-[mingcute--az-sort-ascending-letters-line]', by: 'alphabet', order: 'asc' },
  { icon: 'icon-[mingcute--az-sort-descending-letters-line]', by: 'alphabet', order: 'desc' },
] as const

export const SortButton = () => {
  const { settings, set } = useSettings()
  const by = settings.sidebarSort
  const order = settings.sidebarSortOrder
  const { t } = useTranslation()

  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  useOnClickOutside(ref as React.RefObject<HTMLElement>, () => setOpen(false))

  const countIcon = order === 'asc'
    ? 'icon-[mingcute--numbers-90-sort-ascending-line]'
    : 'icon-[mingcute--numbers-90-sort-descending-line]'
  const azIcon = order === 'asc'
    ? 'icon-[mingcute--az-sort-ascending-letters-line]'
    : 'icon-[mingcute--az-sort-descending-letters-line]'

  return (
    <HoverCard.Root open={open} onOpenChange={setOpen}>
      <HoverCard.Trigger
        onClick={() => set('sidebarSort', by === 'unread' ? 'alphabet' : 'unread')}
        className="center relative size-5"
        title={t('sidebar.select_sort_method', { defaultValue: '選擇排序方式' })}
      >
        {/* IconOpacityTransition：兩個圖示交叉淡變 */}
        <span className={cn(azIcon, 'absolute size-4 transition-opacity duration-200', by === 'unread' ? 'opacity-0' : 'opacity-100')} />
        <span className={cn(countIcon, 'absolute size-4 transition-opacity duration-200', by === 'unread' ? 'opacity-100' : 'opacity-0')} />
      </HoverCard.Trigger>

      <HoverCard.Portal>
        <HoverCard.Content ref={ref} className="z-10 -translate-x-4" sideOffset={5} forceMount>
          <AnimatePresence>
            {open && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98, y: 10 }}
                transition={{ type: 'spring', duration: 0.3 }}
                className="menu-surface relative z-10 rounded-md border border-border p-3"
              >
                <HoverCard.Arrow className="-translate-x-4 fill-border" />
                <section className="w-[170px] text-center">
                  <span className="text-[13px]">{t('sidebar.select_sort_method', { defaultValue: '選擇排序方式' })}</span>
                  <div className="mt-4 grid grid-cols-2 grid-rows-2 gap-2">
                    {SORT_LIST.map((item) => {
                      const active = item.by === by && item.order === order
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            set('sidebarSort', item.by)
                            set('sidebarSortOrder', item.order)
                          }}
                          key={`${item.by}-${item.order}`}
                          className={cn(
                            'center flex aspect-square rounded border border-border',
                            'ring-0 ring-accent/20 duration-200',
                            active && 'border-accent bg-accent/5 ring-2',
                          )}
                        >
                          <span className={cn(item.icon, 'size-5')} />
                        </button>
                      )
                    })}
                  </div>
                </section>
              </motion.div>
            )}
          </AnimatePresence>
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  )
}
