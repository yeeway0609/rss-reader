// 對應 Folo EntryItemWrapper 的浮動 ActionBar：hover 出現的迷你工具列
// （收藏 / 已讀 / 原網站 / ⋯ 更多操作）。列表與圖片瀑布牆共用。
// 外層容器需掛 group/wrapper class 才會觸發顯示。
import { useTranslation } from 'react-i18next'
import type { EntrySummary } from '../../api'
import { RoundIcon, RoundOutlineIcon, StarIcon, StarOutlineIcon, WorldIcon } from '../../components/icons'
import { DropdownMenu, type MenuItem } from '../../components/ui/context-menu'
import { Tooltip } from '../../components/ui/tooltip'
import { cn } from '../../lib/cn'

export function EntryHoverActions({ entry, toggleState, moreItems, isFirstItem, onMenuOpenChange, className }: {
  entry: EntrySummary
  toggleState: (entry: EntrySummary, state: { read?: boolean; starred?: boolean }) => void
  /** ⋯ 更多操作選單（buildEntryMenu 的結果）；未提供則不顯示 ⋯ 鈕 */
  moreItems?: MenuItem[]
  /** 第一列往下收進容器內（Folo 同款），避免被捲動容器上緣裁掉 */
  isFirstItem?: boolean
  /** ⋯ 選單開闔通知：宿主用來在滑鼠離開時保住工具列不被卸載 */
  onMenuOpenChange?: (open: boolean) => void
  className?: string
}) {
  const { t } = useTranslation()
  // 照 Folo EntryItemWrapper 的 ActionBar：本元件由宿主「hover 才掛載」（showAction state），
  // 平時 DOM 裡完全不存在。切勿改回常駐＋CSS 隱藏——幾十個隱形 backdrop-blur 層會把 GPU 撐爆（整頁黑屏）
  return (
    <div
      className={cn(
        'absolute -right-2 top-0 z-[2] -translate-y-1/2 rounded-lg border border-gray-200 bg-white/90 p-1 shadow-sm backdrop-blur-sm dark:border-neutral-900 dark:bg-neutral-900',
        'flex items-center gap-0.5',
        isFirstItem && 'top-4 translate-y-0',
        className,
      )}
      onClick={(e) => { e.stopPropagation(); e.preventDefault() }}
    >
      <MiniAction
        title={entry.starred ? t('entry_actions.unstar', { defaultValue: '取消收藏' }) : t('entry_actions.star')}
        onClick={(e) => { e.stopPropagation(); toggleState(entry, { starred: !entry.starred }) }}
      >
        {entry.starred ? <StarIcon className="size-3.5 text-amber-500" /> : <StarOutlineIcon className="size-3.5" />}
      </MiniAction>
      <MiniAction
        title={t('entry_actions.mark_as_read')}
        onClick={(e) => { e.stopPropagation(); toggleState(entry, { read: !entry.read }) }}
      >
        {entry.read ? <RoundOutlineIcon className="size-3.5" /> : <RoundIcon className="size-3.5" />}
      </MiniAction>
      {entry.url && (
        <MiniAction
          title={t('entry_actions.open_in_browser', { which: t('words.browser', { ns: 'common', defaultValue: '瀏覽器' }) })}
          onClick={(e) => { e.stopPropagation(); window.open(entry.url!, '_blank') }}
        >
          <WorldIcon className="size-3.5" />
        </MiniAction>
      )}
      {moreItems && moreItems.length > 0 && (
        <DropdownMenu items={moreItems} onOpenChange={onMenuOpenChange}>
          <button
            onClick={(e) => e.stopPropagation()}
            title={t('entry_actions.more', { defaultValue: '更多操作' })}
            className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
          >
            <span className="icon-[mingcute--more-1-fill] size-3.5" />
          </button>
        </DropdownMenu>
      )}
    </div>
  )
}

function MiniAction({ title, onClick, children }: {
  title: string
  onClick: (e: React.MouseEvent) => void
  children: React.ReactNode
}) {
  return (
    <Tooltip label={title}>
      <button
        onClick={onClick}
        className="flex size-6 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
      >
        {children}
      </button>
    </Tooltip>
  )
}
