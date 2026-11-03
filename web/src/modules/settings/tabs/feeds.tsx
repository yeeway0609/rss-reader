// 照抄 Folo modules/settings/tabs/feeds.tsx 的「已訂閱的 Feed」一覽
// （store hooks → /api/feeds；追隨者/更新頻率等雲端分析欄位換成未讀數/資料夾/最後更新）
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { api, type Feed } from '@/api'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { views, type ViewName } from '@/constants/views'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import { Select } from '@/components/ui/select'
import { DropdownMenu } from '@/components/ui/context-menu'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { WarningIcon } from '@/components/icons'
import { Tooltip } from '@/components/ui/tooltip'

type SortField = 'name' | 'view' | 'unread' | 'date'
type SortDirection = 'asc' | 'desc'
type FeedFilter = 'all' | 'rsshub'

const GRID_COLS_CLASSNAME = 'grid-cols-[30px_auto_90px_110px_50px_90px]'

/** RSSHub feed 判斷：後端把 rsshub:// 正規化成 https://rsshub.app/...（對應 Folo 的 url.startsWith("rsshub://")） */
const isRSSHubFeed = (feed: Feed) => feed.url.startsWith('rsshub://') || feed.url.includes('rsshub.app')

export function SettingFeedsTab() {
  const { t } = useTranslation('settings')
  const queryClient = useQueryClient()
  const feedsQuery = useQuery({ queryKey: ['feeds'], queryFn: api.feeds })
  const allFeeds = useMemo(() => feedsQuery.data ?? [], [feedsQuery.data])

  const [selectedFeeds, setSelectedFeeds] = useState<Set<number>>(() => new Set())
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [filter, setFilter] = useState<FeedFilter>('all')

  const rsshubFeedsCount = useMemo(
    () => allFeeds.filter((f) => isRSSHubFeed(f)).length,
    [allFeeds],
  )

  const filteredFeeds = useMemo(() => {
    if (filter === 'all') return allFeeds
    return allFeeds.filter((f) => isRSSHubFeed(f))
  }, [allFeeds, filter])

  // 切換過濾器時清空勾選：否則帶著「隱藏中的勾選」按批次退訂會刪到看不見的 feed
  useEffect(() => setSelectedFeeds(new Set()), [filter])

  const sortedFeeds = useMemo(() => {
    const dir = sortDirection === 'asc' ? 1 : -1
    return [...filteredFeeds].sort((a, b) => {
      switch (sortField) {
        case 'view': {
          const order = (f: Feed) => views.findIndex((v) => v.view === f.group)
          return dir * (order(a) - order(b))
        }
        case 'unread':
          return dir * (a.unread - b.unread)
        case 'date':
          return dir * ((a.lastFetchedAt ?? 0) - (b.lastFetchedAt ?? 0))
        default:
          return dir * a.title.localeCompare(b.title)
      }
    })
  }, [filteredFeeds, sortField, sortDirection])

  // 找出設定視窗的捲動容器（虛擬化用）與 Radix Content（批次浮條 portal 用）
  // — 只能改本檔，故從自身 DOM 往上找，避免動 SettingsModal / ScrollArea
  const sectionRef = useRef<HTMLElement>(null)
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null)
  const [dialogEl, setDialogEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = sectionRef.current
    if (!el) return
    setScrollEl(el.closest('[data-radix-scroll-area-viewport]') as HTMLElement | null)
    setDialogEl(el.closest('[role="dialog"]') as HTMLElement | null)
  }, [])

  const handleSort = useCallback((field: SortField) => {
    setSortField((prev) => {
      if (prev === field) {
        setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
        return prev
      }
      setSortDirection('asc')
      return field
    })
  }, [])

  // 清單虛擬化（照 Folo feeds.tsx 的 useVirtualizer：estimateSize 38、overscan 5）
  const rowVirtualizer = useVirtualizer({
    count: sortedFeeds.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => 38,
    overscan: 5,
  })

  const isAllSelected = filteredFeeds.length > 0 && selectedFeeds.size === filteredFeeds.length
  const toggleAll = (checked: boolean) =>
    setSelectedFeeds(checked ? new Set(filteredFeeds.map((f) => f.id)) : new Set())
  const toggleOne = (id: number, checked: boolean) =>
    setSelectedFeeds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })

  const moveToView = useMutation({
    mutationFn: async (view: ViewName) => {
      await Promise.all([...selectedFeeds].map((id) => api.updateFeed(id, { group: view })))
    },
    onSuccess: (_d, view) => {
      toast.success(`已移動 ${selectedFeeds.size} 個 Feed`)
      setSelectedFeeds(new Set())
      void view
    },
    onError: (err) => toast.error(`移動失敗：${err.message}`),
    onSettled: () => queryClient.invalidateQueries(), // 部分成功也要刷新
  })

  const batchUnsubscribe = useMutation({
    mutationFn: async () => {
      await Promise.all([...selectedFeeds].map((id) => api.deleteFeed(id)))
    },
    onSuccess: () => {
      toast.success(`已取消訂閱 ${selectedFeeds.size} 個 Feed`)
      setSelectedFeeds(new Set())
    },
    onError: (err) => toast.error(`取消訂閱失敗：${err.message}`),
    onSettled: () => queryClient.invalidateQueries(),
  })

  const HeaderButton = ({ field, className, children }: {
    field: SortField
    className?: string
    children: React.ReactNode
  }) => (
    <button
      type="button"
      className={cn('text-left transition-colors hover:text-text', className)}
      onClick={() => handleSort(field)}
    >
      {children}
      {sortField === field && <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>}
    </button>
  )

  return (
    <section ref={sectionRef} className="relative mt-4 pb-8">
      <div className="mb-2 flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">{t('feeds.subscription')}</h2>
        {allFeeds.length > 0 && (
          <Select
            value={filter}
            options={[
              { value: 'all', label: t('feeds.filter.all', { count: allFeeds.length }) },
              { value: 'rsshub', label: t('feeds.filter.rsshub', { count: rsshubFeedsCount }) },
            ]}
            onChange={(v) => setFilter(v as FeedFilter)}
          />
        )}
      </div>

      {filteredFeeds.length > 0 && (
        <div className="mt-6 space-y-0.5">
          {/* Header - Sticky */}
          <div
            className={cn(
              // 不透明底色，左右用負 margin 蓋滿捲動區的 px-8 內距：半透明或留縫的話，捲動時會從表頭透出底下的列
              'sticky top-0 z-20 -mx-8 grid h-7 gap-3 border-b border-border bg-background px-9 pb-1.5 text-xs font-medium text-text-secondary',
              GRID_COLS_CLASSNAME,
            )}
          >
            <div className="flex items-center justify-center">
              <CheckboxLite checked={isAllSelected} onChange={toggleAll} />
            </div>
            <HeaderButton field="name">{t('feeds.tableHeaders.name')}</HeaderButton>
            <HeaderButton field="view" className="ml-4">{t('feeds.tableHeaders.view')}</HeaderButton>
            <div className="text-left">資料夾</div>
            <HeaderButton field="unread" className="text-center">未讀</HeaderButton>
            <HeaderButton field="date" className="text-nowrap text-center">最後更新</HeaderButton>
          </div>

          {/* Feed List（虛擬化，照 Folo feeds.tsx 的絕對定位 + translateY 版型） */}
          <div className="relative w-full" style={{ height: `${rowVirtualizer.getTotalSize()}px` }}>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const feed = sortedFeeds[virtualRow.index]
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
                    onSelect={toggleOne}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 底部批次操作列（照 Folo 的 accent 玻璃浮條，absolute inset-x-0 bottom-3）：
          portal 到設定視窗的 Radix Content，固定貼在視窗可視範圍底部而不隨內容捲動；
          拿不到容器時退回 fixed 置中 */}
      {(() => {
        const batchBar = (
      <AnimatePresence>
        {selectedFeeds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={Spring.presets.smooth}
            className={cn(
              'z-10 flex justify-center px-3',
              dialogEl ? 'absolute inset-x-0 bottom-3' : 'fixed inset-x-0 bottom-6',
            )}
          >
            <div
              className="relative overflow-hidden rounded-2xl border backdrop-blur-2xl"
              style={{
                backgroundImage:
                  'linear-gradient(to bottom right, color-mix(in srgb, var(--c-background) 98%, transparent), color-mix(in srgb, var(--c-background) 95%, transparent))',
                borderColor: 'color-mix(in srgb, var(--accent, #ff5c00) 20%, transparent)',
                boxShadow:
                  '0 8px 32px color-mix(in srgb, var(--accent, #ff5c00) 8%, transparent), 0 4px 16px color-mix(in srgb, var(--accent, #ff5c00) 6%, transparent), 0 2px 8px rgba(0,0,0,0.1)',
              }}
            >
              <div
                className="absolute inset-0 rounded-2xl"
                style={{
                  background:
                    'linear-gradient(to bottom right, color-mix(in srgb, var(--accent, #ff5c00) 5%, transparent), transparent, color-mix(in srgb, var(--accent, #ff5c00) 5%, transparent))',
                }}
              />
              <div className="relative flex items-center justify-between gap-4 px-5 py-3">
                <span className="text-sm text-text-secondary">
                  {t('feeds.tableSelected.item', { count: selectedFeeds.size })}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    className="text-xs text-accent transition-colors hover:text-accent/80"
                    type="button"
                    onClick={() => setSelectedFeeds(new Set())}
                  >
                    {t('feeds.tableSelected.clear')}
                  </button>
                  <div
                    className="h-4 w-px"
                    style={{ background: 'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--accent, #ff5c00) 20%, transparent), transparent)' }}
                  />
                  {/* 移動到視圖：選單帶視圖 icon，點下先二次確認（照 Folo ViewSelector 的 ask） */}
                  <DropdownMenu
                    items={views.map((v) => {
                      const viewLabel = t(v.i18nKey, { ns: 'common', defaultValue: v.label })
                      return {
                        label: viewLabel,
                        icon: v.icon,
                        onClick: async () => {
                          if (await confirmDialog({
                            title: t('feeds.tableSelected.moveToView.confirmTitle', { defaultValue: '移動到視圖' }),
                            description: t('feeds.tableSelected.moveToView.confirm', {
                              view: viewLabel,
                              defaultValue: `確定要將選取的 ${selectedFeeds.size} 個 Feed 移動到「${viewLabel}」視圖嗎？`,
                            }),
                          })) moveToView.mutate(v.view)
                        },
                      }
                    })}
                  >
                    <button className="text-xs text-accent transition-colors hover:text-accent/80" type="button">
                      {t('feeds.tableSelected.moveToView.action')}
                    </button>
                  </DropdownMenu>
                  <button
                    className="text-xs text-red-500 transition-colors hover:text-red-500/80"
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog({
                        title: t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' }),
                        description: `此操作將取消訂閱選取的 ${selectedFeeds.size} 個 Feed，且無法復原。`,
                        confirmText: t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' }),
                        danger: true,
                      })) batchUnsubscribe.mutate()
                    }}
                  >
                    {t('feeds.tableSelected.unsubscribe', { defaultValue: '取消訂閱' })}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
        )
        return dialogEl ? createPortal(batchBar, dialogEl) : batchBar
      })()}
    </section>
  )
}

function FeedRow({ feed, selected, onSelect }: {
  feed: Feed
  selected: boolean
  onSelect: (id: number, checked: boolean) => void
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
      <div className="ml-4 truncate text-text-secondary">
        {viewDef ? t(viewDef.i18nKey, { ns: 'common', defaultValue: viewDef.label }) : feed.group}
      </div>
      <div className="truncate text-text-secondary">{feed.folder ?? '—'}</div>
      <div className="text-center tabular-nums text-text-secondary">{feed.unread || '—'}</div>
      <div className="text-center text-xs text-text-tertiary">
        {feed.lastFetchedAt ? <RelativeTime date={feed.lastFetchedAt} /> : '—'}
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
