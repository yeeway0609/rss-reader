// 手機版閱讀頁的零件（對應 Folo App 的 EntryNavigationHeader / EntryContentHeaderRightActions）。
// 跟桌面 header 差很多（固定按鈕、捲動時收起、沒有自訂工具列與快捷鍵），另外寫；動作定義共用 reader-actions
import { useTranslation } from 'react-i18next'
import { useSettings } from '@/atoms/settings'
import type { EntrySummary } from '@/api'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { useReaderActions, type ReaderControls } from './reader-actions'

/** header 上直接顯示的按鈕（Folo App 右上角是收藏、全文、分享；lite 換成已讀切換、收藏、全文、翻譯），其餘收進 ⋯。
 *  translationOnly（只顯示譯文／雙語對照）只在有譯文時出現，緊接在翻譯鈕右邊 */
const MAIN_ACTIONS = ['markRead', 'star', 'readability', 'translate', 'translationOnly']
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

/* 左下角浮動的上一篇／下一篇按鈕，不隨內文捲動。
 * 文章清單取自鍵盤導航用的 nav.entries（列表在閱讀頁底下仍掛著） */
export function MobileEntryNavigator({ entryId }: { entryId: number }) {
  const { t } = useTranslation()
  const idx = nav.entries.findIndex((e) => e.id === entryId)
  if (idx < 0) return null
  const prev = idx > 0 ? nav.entries[idx - 1] : undefined
  const next = nav.entries[idx + 1]
  if (!prev && !next) return null
  const button = (entry: EntrySummary | undefined, dir: 'prev' | 'next') => (
    <button
      type="button"
      disabled={!entry}
      onClick={() => entry && nav.selectEntry(entry.id)}
      aria-label={t(dir === 'prev' ? 'lite.mobile.prev_entry' : 'lite.mobile.next_entry')}
      className="center size-11 rounded-full text-text-secondary active:bg-item-hover disabled:opacity-30"
    >
      <span className={cn(dir === 'prev' ? 'icon-[mingcute--left-line]' : 'icon-[mingcute--right-line]', 'size-5')} />
    </button>
  )
  return (
    <div className="absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-10 flex rounded-full border border-border bg-background/90 shadow-lg backdrop-blur">
      {button(prev, 'prev')}
      {button(next, 'next')}
    </div>
  )
}
