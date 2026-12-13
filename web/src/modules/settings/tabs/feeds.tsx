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
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { confirmDialog } from '@/components/ui/modal/confirm'
import { WarningIcon } from '@/components/icons'
import { Tooltip } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import { invalidateFeedData } from '@/lib/entry-state'

type SortField = 'name' | 'view' | 'unread'
type SortDirection = 'asc' | 'desc'
type FeedFilter = 'all' | 'rsshub' | 'autoReadability' | 'autoTranslate'

// 名稱欄吃掉剩下的寬度。手機版只留勾選、名稱、未讀三欄，其他欄位（視圖、分類、自動全文／翻譯）掛 max-md:hidden；
// 管理訂閱源以桌面為主，手機上只求看得清楚、不爆版
const GRID_COLS_CLASSNAME = 'grid-cols-[30px_minmax(0,1fr)_90px_72px_50px_80px_80px] max-md:grid-cols-[30px_minmax(0,1fr)_44px]'
const DESKTOP_ONLY = 'max-md:hidden'

/** RSSHub feed 判斷：後端把 rsshub:// 正規化成 https://rsshub.app/...（對應 Folo 的 url.startsWith("rsshub://")） */
const isRSSHubFeed = (feed: Feed) => feed.url.startsWith('rsshub://') || feed.url.includes('rsshub.app')

export function SettingFeedsTab() {
  const { t } = useTranslation('settings')
  const queryClient = useQueryClient()
  const feedsQuery = useQuery({ queryKey: ['feeds'], queryFn: api.feeds })
  // 稍後閱讀是內建的，不是訂閱，不列在這裡管理
  const allFeeds = useMemo(() => (feedsQuery.data ?? []).filter((f) => f.kind === 'rss'), [feedsQuery.data])

  const [selectedFeeds, setSelectedFeeds] = useState<Set<number>>(() => new Set())
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [filter, setFilter] = useState<FeedFilter>('all')
  // 視圖／分類篩選，跟上面的類型篩選是 AND。分類值加 f: 前綴，避免跟 all / none 撞名
  const [viewFilter, setViewFilter] = useState<ViewName | 'all'>('all')
  const [folderFilter, setFolderFilter] = useState<string>('all')

  const rsshubFeedsCount = useMemo(
    () => allFeeds.filter((f) => isRSSHubFeed(f)).length,
    [allFeeds],
  )

  const autoReadabilityCount = useMemo(
    () => allFeeds.filter((f) => f.autoReadability).length,
    [allFeeds],
  )

  const autoTranslateCount = useMemo(
    () => allFeeds.filter((f) => f.autoTranslate).length,
    [allFeeds],
  )

  const folderNames = useMemo(
    () => [...new Set(allFeeds.map((f) => f.folder).filter((x): x is string => !!x))]
      .sort((a, b) => a.localeCompare(b)),
    [allFeeds],
  )
  // 分類被改名或清空後，選著的值可能已經不存在，退回全部
  useEffect(() => {
    if (folderFilter.startsWith('f:') && !folderNames.includes(folderFilter.slice(2))) setFolderFilter('all')
  }, [folderNames, folderFilter])

  // 三種篩選收在同一個「篩選」選單裡，各自一個子選單，目前選的打勾
  const viewLabel = (v: (typeof views)[number]) => t(v.i18nKey, { ns: 'common', defaultValue: v.label })
  const typeOptions: { value: Exclude<FeedFilter, 'all'>; label: string; count: number }[] = [
    { value: 'rsshub', label: 'RSSHub', count: rsshubFeedsCount },
    { value: 'autoReadability', label: t('lite.feeds.column.auto_readability'), count: autoReadabilityCount },
    { value: 'autoTranslate', label: t('lite.feeds.column.auto_translate'), count: autoTranslateCount },
  ]
  const filterMenuItems: MenuItem[] = [
    {
      label: t('feeds.tableHeaders.view'),
      icon: 'icon-[mingcute--layout-grid-line]',
      children: [
        { label: t('lite.feeds.filter.all_views'), checked: viewFilter === 'all', onClick: () => setViewFilter('all') },
        { type: 'separator' },
        ...views.map((v): MenuItem => ({
          label: `${viewLabel(v)} (${allFeeds.filter((f) => f.group === v.view).length})`,
          checked: viewFilter === v.view,
          onClick: () => setViewFilter(v.view),
        })),
      ],
    },
    {
      label: t('feed_form.category', { ns: 'app' }),
      icon: 'icon-[mingcute--folder-line]',
      children: [
        { label: t('lite.feeds.filter.all_folders'), checked: folderFilter === 'all', onClick: () => setFolderFilter('all') },
        { type: 'separator' },
        { label: t('lite.feeds.filter.no_folder', { count: allFeeds.filter((f) => !f.folder).length }), checked: folderFilter === 'none', onClick: () => setFolderFilter('none') },
        ...folderNames.map((name): MenuItem => ({
          label: `${name} (${allFeeds.filter((f) => f.folder === name).length})`,
          checked: folderFilter === `f:${name}`,
          onClick: () => setFolderFilter(`f:${name}`),
        })),
      ],
    },
    {
      label: t('lite.feeds.filter.type'),
      icon: 'icon-[mingcute--tag-line]',
      children: [
        { label: t('feeds.filter.all', { count: allFeeds.length }), checked: filter === 'all', onClick: () => setFilter('all') },
        { type: 'separator' },
        ...typeOptions.map((o): MenuItem => ({
          label: `${o.label} (${o.count})`,
          checked: filter === o.value,
          onClick: () => setFilter(o.value),
        })),
      ],
    },
  ]
  const activeFilters: { key: string; label: string; clear: () => void }[] = []
  if (viewFilter !== 'all') {
    const v = views.find((x) => x.view === viewFilter)
    activeFilters.push({ key: 'view', label: v ? viewLabel(v) : viewFilter, clear: () => setViewFilter('all') })
  }
  if (folderFilter !== 'all') {
    activeFilters.push({
      key: 'folder',
      label: folderFilter === 'none' ? t('lite.feeds.filter.no_folder_short') : folderFilter.slice(2),
      clear: () => setFolderFilter('all'),
    })
  }
  if (filter !== 'all') {
    activeFilters.push({ key: 'type', label: typeOptions.find((o) => o.value === filter)!.label, clear: () => setFilter('all') })
  }
  if (activeFilters.length > 0) {
    filterMenuItems.push({ type: 'separator' }, {
      label: t('lite.feeds.filter.clear'),
      icon: 'icon-[mingcute--close-circle-line]',
      onClick: () => { setViewFilter('all'); setFolderFilter('all'); setFilter('all') },
    })
  }

  const filteredFeeds = useMemo(() => allFeeds.filter((f) => {
    if (filter === 'rsshub' && !isRSSHubFeed(f)) return false
    if (filter === 'autoReadability' && !f.autoReadability) return false
    if (filter === 'autoTranslate' && !f.autoTranslate) return false
    if (viewFilter !== 'all' && f.group !== viewFilter) return false
    if (folderFilter === 'none' && f.folder) return false
    if (folderFilter.startsWith('f:') && f.folder !== folderFilter.slice(2)) return false
    return true
  }), [allFeeds, filter, viewFilter, folderFilter])

  // 切換過濾器時清空勾選：否則帶著「隱藏中的勾選」按批次退訂會刪到看不見的 feed
  useEffect(() => setSelectedFeeds(new Set()), [filter, viewFilter, folderFilter])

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
        default:
          return dir * a.title.localeCompare(b.title)
      }
    })
  }, [filteredFeeds, sortField, sortDirection])

  // 批次浮條 portal 到設定視窗的 Radix Content
  const sectionRef = useRef<HTMLElement>(null)
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const [dialogEl, setDialogEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setDialogEl(sectionRef.current?.closest('[role="dialog"]') as HTMLElement | null)
  }, [])

  const handleSort = useCallback((field: SortField) => {
    setSortField((prev) => {
      if (prev === field) {
        setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
        return prev
      }
      // 未讀數、最後更新第一次點就由多到少、由新到舊
      setSortDirection(field === 'unread' ? 'desc' : 'asc')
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
      toast.success(t('lite.feeds.moved', { count: selectedFeeds.size }))
      setSelectedFeeds(new Set())
      void view
    },
    onError: (err) => toast.error(t('lite.feeds.move_failed', { message: err.message })),
    onSettled: () => invalidateFeedData(queryClient), // 部分成功也要刷新
  })

  const toggleAutoReadability = useMutation({
    mutationFn: ({ id, on }: { id: number; on: boolean }) => api.updateFeed(id, { autoReadability: on }),
    onMutate: ({ id, on }) => {
      queryClient.setQueryData<Feed[]>(['feeds'], (old) =>
        old?.map((f) => (f.id === id ? { ...f, autoReadability: on ? 1 : 0 } : f)))
    },
    onError: (err) => toast.error(t('lite.feeds.update_failed', { message: err.message })),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['feeds'] })
      queryClient.invalidateQueries({ queryKey: ['entry'] })
    },
  })

  const toggleAutoTranslate = useMutation({
    mutationFn: ({ id, on }: { id: number; on: boolean }) => api.updateFeed(id, { autoTranslate: on }),
    onMutate: ({ id, on }) => {
      queryClient.setQueryData<Feed[]>(['feeds'], (old) =>
        old?.map((f) => (f.id === id ? { ...f, autoTranslate: on ? 1 : 0 } : f)))
    },
    onError: (err) => toast.error(t('lite.feeds.update_failed', { message: err.message })),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['feeds'] })
      queryClient.invalidateQueries({ queryKey: ['entry'] })
    },
  })

  const batchUnsubscribe = useMutation({
    mutationFn: async () => {
      await Promise.all([...selectedFeeds].map((id) => api.deleteFeed(id)))
    },
    onSuccess: () => {
      toast.success(t('lite.feeds.unsubscribed', { count: selectedFeeds.size }))
      setSelectedFeeds(new Set())
    },
    onError: (err) => toast.error(t('lite.feeds.unsubscribe_failed', { message: err.message })),
    onSettled: () => invalidateFeedData(queryClient),
  })

  return (
    <section ref={sectionRef} className="relative flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-8 max-md:px-4 max-md:pt-3">
        {allFeeds.length > 0 && (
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
        )}
        {filteredFeeds.length > 0 && (
          <div
            className={cn(
              '-mx-8 mt-3 grid h-8 items-center gap-3 border-b border-border px-9 text-xs font-medium text-text-secondary max-md:-mx-4 max-md:px-5',
              GRID_COLS_CLASSNAME,
            )}
          >
            <div className="flex items-center justify-center">
              <CheckboxLite checked={isAllSelected} onChange={toggleAll} />
            </div>
            <HeaderButton field="name" sortField={sortField} sortDirection={sortDirection} onSort={handleSort}>{t('feeds.tableHeaders.name')}</HeaderButton>
            <HeaderButton field="view" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} className={cn('ml-4', DESKTOP_ONLY)}>{t('feeds.tableHeaders.view')}</HeaderButton>
            <div className={cn('text-left', DESKTOP_ONLY)}>{t('feed_form.category', { ns: 'app' })}</div>
            <HeaderButton field="unread" sortField={sortField} sortDirection={sortDirection} onSort={handleSort} className="text-center">{t('words.unread', { ns: 'app' })}</HeaderButton>
            <div className={cn('text-nowrap text-center', DESKTOP_ONLY)}>{t('lite.feeds.column.auto_readability')}</div>
            <div className={cn('text-nowrap text-center', DESKTOP_ONLY)}>{t('lite.feeds.column.auto_translate')}</div>
          </div>
        )}
      </div>

      <ScrollArea className="min-h-0 flex-1" viewportClassName="px-8 pb-8 max-md:px-4" viewportRef={setScrollEl}>
      {filteredFeeds.length > 0 && (
        <div className="mt-0.5">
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
                    onToggleAutoReadability={(id, on) => toggleAutoReadability.mutate({ id, on })}
                    onToggleAutoTranslate={(id, on) => toggleAutoTranslate.mutate({ id, on })}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
      </ScrollArea>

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
              // 手機版要浮在底部 tab bar 上面
              !dialogEl && 'max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]',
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
                        description: t('lite.feeds.unsubscribe_confirm', { count: selectedFeeds.size }),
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
