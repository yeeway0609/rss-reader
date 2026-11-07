// 手機版閱讀頁的零件（對應 Folo App 的 EntryNavigationHeader / EntryContentHeaderRightActions）。
// 跟桌面 header 差很多（固定按鈕、捲動時收起、沒有自訂工具列與快捷鍵），另外寫；動作定義共用 reader-actions
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import type { EntrySummary } from '@/api'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { useReaderActions, type ReaderControls } from './reader-actions'

/** header 上直接顯示的按鈕（Folo App 右上角是收藏、全文、分享；lite 換成已讀切換、收藏、全文、翻譯），其餘收進 ⋯ */
const MAIN_ACTIONS = ['markRead', 'star', 'readability', 'translate']
/** markRead 已經是已讀／未讀切換鈕，markUnread 不用再出現在 ⋯ 裡 */
const HIDDEN_ACTIONS = ['markUnread']

/* 浮在內文上方的 header，往下捲時收起（hidden）；高度含瀏海的 safe area */
export function MobileEntryHeader({ controls, hidden }: { controls: ReaderControls; hidden: boolean }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const resolve = useReaderActions(controls)
  const { entry, onClose } = controls

  // ⋯ 選單：桌面自訂工具列裡排的其他動作全部收進來（手機不提供自訂，也不顯示快捷鍵）
  const moreItems: MenuItem[] = [...new Set([...settings.toolbarMain, ...settings.toolbarMore])]
    .filter((id) => !MAIN_ACTIONS.includes(id) && !HIDDEN_ACTIONS.includes(id))
    .map(resolve)
    .filter((a) => !!a)
    .map((a) => ({ label: a.label, icon: a.icon, danger: a.danger, onClick: a.run }))

  return (
    <nav
      className={cn(
        'absolute inset-x-0 top-0 z-10 box-content flex h-[3.25rem] items-center gap-1 bg-background px-1 pt-(--mobile-top-inset)',
        'transition-transform duration-200',
        hidden && '-translate-y-full',
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('words.back', { ns: 'common' })}
        className="center size-10 shrink-0 rounded-full text-text-secondary active:bg-item-hover"
      >
        <span className="icon-[mingcute--left-line] size-6" />
      </button>
      <span className="min-w-0 flex-1 truncate text-sm text-text-secondary">{entry?.feedTitle}</span>
      {entry && <div className="flex shrink-0 items-center text-text-secondary">
        {MAIN_ACTIONS.map((id) => {
          const a = resolve(id)
          if (!a) return null
          return (
            <button
              key={id}
              type="button"
              aria-label={a.tooltip}
              onClick={a.run}
              className="center size-10 rounded-md text-xl active:bg-item-hover"
            >
              {typeof a.icon === 'string' ? <span className={cn(a.icon, 'size-4')} /> : a.icon}
            </button>
          )
        })}
        {moreItems.length > 0 && (
          <DropdownMenu items={moreItems}>
            <button
              type="button"
              aria-label={t('customizeToolbar.more_actions.title', { ns: 'settings', defaultValue: '更多操作' })}
              className="center size-10 rounded-md active:bg-item-hover"
            >
              <span className="icon-[mingcute--more-1-line] size-4" />
            </button>
          </DropdownMenu>
        )}
      </div>}
    </nav>
  )
}

/* 文章最底部的上一篇／下一篇，讀完順手點下一篇。
 * 文章清單取自鍵盤導航用的 nav.entries（列表在閱讀頁底下仍掛著） */
export function MobileEntryNavigator({ entryId }: { entryId: number }) {
  const { t } = useTranslation()
  const idx = nav.entries.findIndex((e) => e.id === entryId)
  if (idx < 0) return null
  const prev = idx > 0 ? nav.entries[idx - 1] : undefined
  const next = nav.entries[idx + 1]
  if (!prev && !next) return null
  const card = (entry: EntrySummary | undefined, dir: 'prev' | 'next') => (
    <button
      type="button"
      disabled={!entry}
      onClick={() => entry && nav.selectEntry(entry.id)}
      className={cn(
        'flex min-w-0 flex-1 flex-col gap-1 rounded-xl border border-border px-3 py-2.5 active:bg-item-hover disabled:opacity-40',
        dir === 'next' ? 'items-end text-right' : 'items-start text-left',
      )}
    >
      <span className="flex items-center gap-0.5 text-xs text-text-tertiary">
        {dir === 'prev' && <span className="icon-[mingcute--left-line] size-3.5" />}
        {t(dir === 'prev' ? 'lite.mobile.prev_entry' : 'lite.mobile.next_entry')}
        {dir === 'next' && <span className="icon-[mingcute--right-line] size-3.5" />}
      </span>
      <span className="line-clamp-2 w-full text-sm font-medium text-text">{entry?.title ?? '—'}</span>
    </button>
  )
  return (
    <div className="mb-[calc(2rem+env(safe-area-inset-bottom))] flex gap-3 border-t border-border pt-6">
      {card(prev, 'prev')}
      {card(next, 'next')}
    </div>
  )
}
