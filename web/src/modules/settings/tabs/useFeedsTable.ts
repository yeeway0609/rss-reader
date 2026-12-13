import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, type Feed } from '@/api'
import { views, type ViewName } from '@/constants/views'
import type { MenuItem } from '@/components/ui/context-menu'

export type SortField = 'name' | 'view' | 'unread'
export type SortDirection = 'asc' | 'desc'
type FeedFilter = 'all' | 'rsshub' | 'autoReadability' | 'autoTranslate'

/** RSSHub feed 判斷：後端把 rsshub:// 正規化成 https://rsshub.app/...（對應 Folo 的 url.startsWith("rsshub://")） */
export const isRSSHubFeed = (feed: Feed) => feed.url.startsWith('rsshub://') || feed.url.includes('rsshub.app')

/* 訂閱源一覽的資料、篩選、排序與勾選狀態 */
export function useFeedsTable() {
  const { t } = useTranslation('settings')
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

  return {
    allFeeds,
    filteredFeeds,
    sortedFeeds,
    selectedFeeds,
    setSelectedFeeds,
    sortField,
    sortDirection,
    handleSort,
    filterMenuItems,
    activeFilters,
    isAllSelected,
    toggleAll,
    toggleOne,
  }
}
