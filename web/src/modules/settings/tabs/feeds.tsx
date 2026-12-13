// 照抄 Folo modules/settings/tabs/feeds.tsx 的「已訂閱的 Feed」一覽
// （store hooks → /api/feeds；追隨者/更新頻率等雲端分析欄位換成未讀數/資料夾/最後更新）
import { useLayoutEffect, useRef, useState } from 'react'
import { FeedsBatchBar } from './feeds-batch-bar'
import { FeedsFilterBar, FeedsTableBody, FeedsTableHeader } from './feeds-table'
import { useFeedMutations } from './useFeedMutations'
import { useFeedsTable } from './useFeedsTable'

export function SettingFeedsTab() {
  const {
    allFeeds, filteredFeeds, sortedFeeds, selectedFeeds, setSelectedFeeds,
    sortField, sortDirection, handleSort, filterMenuItems, activeFilters,
    isAllSelected, toggleAll, toggleOne,
  } = useFeedsTable()

  // 批次浮條 portal 到設定視窗的 Radix Content
  const sectionRef = useRef<HTMLElement>(null)
  const [dialogEl, setDialogEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setDialogEl(sectionRef.current?.closest('[role="dialog"]') as HTMLElement | null)
  }, [])

  const { moveToView, toggleFlag, batchUnsubscribe } = useFeedMutations(selectedFeeds, setSelectedFeeds)

  return (
    <section ref={sectionRef} className="relative flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-8 max-md:px-4 max-md:pt-3">
        {allFeeds.length > 0 && (
          <FeedsFilterBar activeFilters={activeFilters} filterMenuItems={filterMenuItems} />
        )}
        {filteredFeeds.length > 0 && (
          <FeedsTableHeader
            isAllSelected={isAllSelected}
            onToggleAll={toggleAll}
            sortField={sortField}
            sortDirection={sortDirection}
            onSort={handleSort}
          />
        )}
      </div>

      <FeedsTableBody feeds={sortedFeeds} selectedFeeds={selectedFeeds} onSelect={toggleOne} onToggleFlag={toggleFlag} />

      <FeedsBatchBar
        selectedCount={selectedFeeds.size}
        dialogEl={dialogEl}
        onClear={() => setSelectedFeeds(new Set())}
        onMoveToView={(view) => moveToView.mutate(view)}
        onUnsubscribe={() => batchUnsubscribe.mutate()}
      />
    </section>
  )
}
