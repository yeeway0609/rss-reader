import { useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useTranslation } from 'react-i18next'
import type { Feed } from '@/api'
import { cn } from '@/lib/cn'
import { views } from '@/constants/views'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { WarningIcon } from '@/components/icons'
import { Tooltip } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import { isRSSHubFeed, type SortDirection, type SortField } from './useFeedsTable'

// 名稱欄吃掉剩下的寬度。手機版只留勾選、名稱、未讀三欄，其他欄位（視圖、分類、自動全文／翻譯）掛 max-md:hidden；
// 管理訂閱源以桌面為主，手機上只求看得清楚、不爆版
const GRID_COLS_CLASSNAME = 'grid-cols-[30px_minmax(0,1fr)_90px_72px_50px_80px_80px] max-md:grid-cols-[30px_minmax(0,1fr)_44px]'
const DESKTOP_ONLY = 'max-md:hidden'

/* 右上角的篩選選單與已套用的篩選條件 */
export function FeedsFilterBar({ activeFilters, filterMenuItems }: {
  activeFilters: { key: string; label: string; clear: () => void }[]
  filterMenuItems: MenuItem[]
}) {
  const { t } = useTranslation('settings')
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {/* 已套用的篩選條件，× 個別移除 */}
      {activeFilters.map((chip) => (
        <span key={chip.key} className="flex h-6 items-center gap-1 rounded-full bg-accent/10 pl-2.5 pr-1 text-xs text-accent">
          {chip.label}
          <button
            type="button"
            aria-label={t('lite.feeds.filter.remove')}
            className="center size-4 rounded-full hover:bg-accent/20"
            onClick={chip.clear}
          >
            <span className="icon-[mingcute--close-line] size-3" />
          </button>
        </span>
      ))}
      <DropdownMenu items={filterMenuItems}>
        <button
          type="button"
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-sm shadow-sm transition-colors hover:border-fill hover:shadow',
            activeFilters.length > 0 && 'text-accent',
          )}
        >
          <span className="icon-[mingcute--filter-line] size-4" />
          {t('lite.feeds.filter.button')}
          {activeFilters.length > 0 && <span className="tabular-nums">({activeFilters.length})</span>}
        </button>
      </DropdownMenu>
    </div>
  )
}

/* 表頭：全選與可排序的欄位 */
export function FeedsTableHeader({ isAllSelected, onToggleAll, sortField, sortDirection, onSort }: {
  isAllSelected: boolean
  onToggleAll: (checked: boolean) => void
  sortField: SortField
  sortDirection: SortDirection
  onSort: (field: SortField) => void
}) {
  const { t } = useTranslation('settings')
  return (
    <div
      className={cn(
        '-mx-8 mt-3 grid h-8 items-center gap-3 border-b border-border px-9 text-xs font-medium text-text-secondary max-md:-mx-4 max-md:px-5',
        GRID_COLS_CLASSNAME,
      )}
    >
      <div className="flex items-center justify-center">
        <CheckboxLite checked={isAllSelected} onChange={onToggleAll} />
      </div>
      <HeaderButton field="name" sortField={sortField} sortDirection={sortDirection} onSort={onSort}>{t('feeds.tableHeaders.name')}</HeaderButton>
      <HeaderButton field="view" sortField={sortField} sortDirection={sortDirection} onSort={onSort} className={cn('ml-4', DESKTOP_ONLY)}>{t('feeds.tableHeaders.view')}</HeaderButton>
      <div className={cn('text-left', DESKTOP_ONLY)}>{t('feed_form.category', { ns: 'app' })}</div>
      <HeaderButton field="unread" sortField={sortField} sortDirection={sortDirection} onSort={onSort} className="text-center">{t('words.unread', { ns: 'app' })}</HeaderButton>
      <div className={cn('text-nowrap text-center', DESKTOP_ONLY)}>{t('lite.feeds.column.auto_readability')}</div>
      <div className={cn('text-nowrap text-center', DESKTOP_ONLY)}>{t('lite.feeds.column.auto_translate')}</div>
    </div>
  )
}

/* 訂閱源清單（虛擬化） */
export function FeedsTableBody({ feeds, selectedFeeds, onSelect, onToggleFlag }: {
  feeds: Feed[]
  selectedFeeds: Set<number>
  onSelect: (id: number, checked: boolean) => void
  onToggleFlag: (id: number, key: 'autoReadability' | 'autoTranslate', on: boolean) => void
}) {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)

  // 清單虛擬化（照 Folo feeds.tsx 的 useVirtualizer：estimateSize 38、overscan 5）
  const rowVirtualizer = useVirtualizer({
    count: feeds.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 38,
    overscan: 5,
  })

  return (
    <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8 max-md:px-4" viewportRef={setScrollEl}>
      {feeds.length > 0 && (
        <div className="mt-0.5">
          {/* Feed List（虛擬化，照 Folo feeds.tsx 的絕對定位 + translateY 版型） */}
          <div className="relative w-full" style={{ height: `${rowVirtualizer.getTotalSize()}px` }}>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const feed = feeds[virtualRow.index]
              if (!feed) return null
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <FeedRow
                    feed={feed}
                    selected={selectedFeeds.has(feed.id)}
                    onSelect={onSelect}
                    onToggleAutoReadability={(id, on) => onToggleFlag(id, 'autoReadability', on)}
                    onToggleAutoTranslate={(id, on) => onToggleFlag(id, 'autoTranslate', on)}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </ScrollArea>
  )
}

/* 放在元件外：定義在 render 裡的話每次重繪都是新的元件型別，按鈕會整個重掛 */
function HeaderButton({ field, sortField, sortDirection, onSort, className, children }: {
  field: SortField
  sortField: SortField
  sortDirection: SortDirection
  onSort: (field: SortField) => void
  className?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={cn('text-left transition-colors hover:text-text', className)}
      onClick={() => onSort(field)}
    >
      {children}
      {sortField === field && <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>}
    </button>
  )
}

function FeedRow({ feed, selected, onSelect, onToggleAutoReadability, onToggleAutoTranslate }: {
  feed: Feed
  selected: boolean
  onSelect: (id: number, checked: boolean) => void
  onToggleAutoReadability: (id: number, on: boolean) => void
  onToggleAutoTranslate: (id: number, on: boolean) => void
}) {
  const { t } = useTranslation()
  const viewDef = views.find((v) => v.view === feed.group)
  return (
    // 整列可點選切換勾選（照 Folo FeedListItem 的 role="button" onClick）
    <div
      role="button"
      tabIndex={-1}
      onClick={() => onSelect(feed.id, !selected)}
      className={cn(
        'grid h-9 items-center gap-3 rounded-md px-1 text-sm transition-colors hover:bg-item-hover',
        GRID_COLS_CLASSNAME,
        selected && 'bg-item-active',
      )}
    >
      {/* checkbox 自己會切換，stopPropagation 避免跟列點擊互相抵銷 */}
      <div className="flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
        <CheckboxLite checked={selected} onChange={(v) => onSelect(feed.id, v)} />
      </div>
      <div className="flex min-w-0 items-center">
        <FeedIcon title={feed.title} siteUrl={feed.htmlUrl ?? feed.url} image={feed.image} size={16} />
        {/* 錯誤 feed 整行標題轉紅並以 tooltip 顯示錯誤訊息（照 Folo FeedListItem 的 errorAt 分支） */}
        {feed.lastError ? (
          <Tooltip label={feed.lastError}>
            <span className="truncate text-red-500">{feed.title}</span>
          </Tooltip>
        ) : (
          <span className="truncate">{feed.title}</span>
        )}
        {feed.lastError && (
          <Tooltip label={feed.lastError}>
            <span><WarningIcon className="ml-1 size-3.5 shrink-0 text-red-500" /></span>
          </Tooltip>
        )}
        {/* RSSHub 橘色小徽章（照 Folo 的 isRSSHub badge） */}
        {isRSSHubFeed(feed) && (
          <span className="ml-1.5 shrink-0 rounded bg-orange-500/10 px-1.5 text-xs font-medium text-orange-500">
            RSSHub
          </span>
        )}
      </div>
      <div className={cn('ml-4 truncate text-text-secondary', DESKTOP_ONLY)}>
        {viewDef ? t(viewDef.i18nKey, { ns: 'common', defaultValue: viewDef.label }) : feed.group}
      </div>
      <div className={cn('truncate text-text-secondary', DESKTOP_ONLY)}>{feed.folder ?? '-'}</div>
      <div className="text-center tabular-nums text-text-secondary">{feed.unread || '-'}</div>
      <div className={cn('flex items-center justify-center', DESKTOP_ONLY)} onClick={(e) => e.stopPropagation()}>
        <CheckboxLite checked={!!feed.autoReadability} onChange={(v) => onToggleAutoReadability(feed.id, v)} />
      </div>
      <div className={cn('flex items-center justify-center', DESKTOP_ONLY)} onClick={(e) => e.stopPropagation()}>
        <CheckboxLite checked={!!feed.autoTranslate} onChange={(v) => onToggleAutoTranslate(feed.id, v)} />
      </div>
    </div>
  )
}

/* 輕量 checkbox（Folo 用 Radix Checkbox + SVG 描邊動畫；此為簡化版） */
function CheckboxLite({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'center size-4 rounded border transition-colors duration-150',
        checked ? 'border-accent bg-accent text-white' : 'border-border bg-fill/50 hover:border-accent/50',
      )}
    >
      {checked && <span className="icon-[mingcute--check-line] size-3" />}
    </button>
  )
}
