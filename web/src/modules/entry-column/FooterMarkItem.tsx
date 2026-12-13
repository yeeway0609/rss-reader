import clsx from 'clsx'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { EntrySummary } from '@/api'
import { readableContentMaxWidth } from '@/constants/views'
import { markEntriesRead } from '@/lib/entry-state'

/* 照 Folo components/FooterMarkItem.tsx：列表尾端的「標記以上為已讀」+ 結尾分隔線 */
export function FooterMarkItem({ view, entries }: { view: string; entries: EntrySummary[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // 常駐 footer：是否可按由目前載入的未讀數推導（標完後又載入新未讀可再按）
  const hasUnread = entries.some((e) => !e.read)

  const markAbove = () => {
    markEntriesRead(queryClient, entries.filter((e) => !e.read).map((e) => e.id))
  }

  const whichText = t('words.which.above', { ns: 'common', defaultValue: '以上' })
  const label = !hasUnread
    ? t('mark_all_read_button.done')
    : t('mark_all_read_button.mark_as_read').replace('<which />', whichText)

  const button = (buttonClassName: string, iconClassName: string) => (
    <button
      type="button"
      disabled={!hasUnread}
      className={clsx(
        'flex items-center text-sm text-text-secondary transition-colors duration-200 hover:bg-item-hover hover:text-text disabled:opacity-60',
        buttonClassName,
      )}
      onClick={markAbove}
    >
      <span className={clsx('icon-[mingcute--check-circle-line]', iconClassName)} />
      <span className="duration-200">{label}</span>
    </button>
  )

  if (view === 'SocialMedia') {
    return (
      <div className="relative flex w-full flex-col items-center">
        {button('mx-auto mb-4 w-full justify-center py-4 pl-4 @[700px]:pl-6', 'mr-1 text-lg')}
        <div aria-hidden className="pointer-events-none h-px w-full max-w-full bg-border/70" />
      </div>
    )
  }
  if (view === 'Pictures') {
    return (
      <div className="relative mt-6 flex w-full flex-col">
        {button('w-full justify-center py-4', 'mr-1 text-base')}
        <div aria-hidden className="pointer-events-none h-px w-full bg-border/70" />
      </div>
    )
  }
  return (
    <div className={clsx('relative mx-auto flex w-full flex-col', readableContentMaxWidth)}>
      {button('w-full justify-start py-4 pl-3 pr-4', 'mr-3 w-7 text-base')}
      <div aria-hidden className="pointer-events-none mx-3 h-px bg-border/70" />
    </div>
  )
}
