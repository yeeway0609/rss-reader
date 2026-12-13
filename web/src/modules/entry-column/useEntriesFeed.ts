import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type EntryCursor, type EntrySummary, type Selection } from '@/api'
import { createReadBatcher } from '@/lib/read-batcher'
import { isManuallyUnread, patchEntriesCache, invalidateFeedData } from '@/lib/entry-state'

const PAGE_SIZE = 60

/* 瀏覽器連線狀態。不用 TanStack 的 onlineManager：它開頁時一律當作在線，
 * 離線狀態下開頁、之後恢復連線，它不會發出變化 */
function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/* 文章列表的資料層：無限捲動查詢、恢復連線重抓、新文章輪詢、
 * 全部標為已讀、重新抓取，以及滾動即標已讀的批次送出 */
export function useEntriesFeed({ selection, unreadOnly, oldestFirst }: {
  selection: Selection
  unreadOnly: boolean
  oldestFirst: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  const entriesQueryKey = useMemo(
    () => ['entries', selection, unreadOnly, oldestFirst] as const,
    [selection, unreadOnly, oldestFirst],
  )
  const entriesFetchOpts = useMemo(
    () => ({ unreadOnly, oldestFirst, withContent: selection.view === 'SocialMedia', limit: PAGE_SIZE }),
    [unreadOnly, oldestFirst, selection.view],
  )

  const entriesQuery = useInfiniteQuery({
    queryKey: entriesQueryKey,
    queryFn: ({ pageParam }) => api.entries(selection, entriesFetchOpts, pageParam),
    initialPageParam: undefined as EntryCursor | undefined,
    getNextPageParam: (lastPage): EntryCursor | undefined => {
      if (lastPage.length < PAGE_SIZE) return undefined
      const last = lastPage[lastPage.length - 1]
      return oldestFirst
        ? { after: last.publishedAt, afterId: last.id }
        : { before: last.publishedAt, beforeId: last.id }
    },
    // 照 Folo store/entry/hooks.ts:128-131：列表不自動整份重抓。
    // infinite query 的重抓會把已累積的每一頁都重打一次，捲得越深越貴，
    // 而且整批 entry 物件換新會讓卡片重掛、圖片重載。新文章改由下面只補第一頁
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  /* 上面關掉了 refetchOnReconnect，首次載入失敗後就算恢復連線也不會自己重抓。
   * 只補「完全沒資料」的情況；暫停中（fetchStatus paused）的請求 TanStack 會自己續跑 */
  const isOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine)
  const entriesQueryRef = useRef(entriesQuery)
  entriesQueryRef.current = entriesQuery
  useEffect(() => {
    const onOnline = () => {
      const q = entriesQueryRef.current
      if (q.isError && !q.data) q.refetch()
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  /* 新文章輪詢：只抓第一頁，把「比目前最新一筆更新」的項目補進 page 0 的最前面。
   * Folo 是靠 feedUnreadDirty 判斷該不該重抓整個 query；lite 沒有那套 dirty 追蹤，
   * 改成這個增量版本——成本固定是一次請求，跟已捲多深無關。
   * 只往前補、不改動既有頁面，所以不會和 getNextPageParam 的 cursor 打架產生破洞 */
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      const cached = queryClient.getQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(entriesQueryKey)
      if (oldestFirst) {
        /* 舊到新：新文章排在最尾端。還有下一頁時捲到底自然會抓到；
         * 已經到底（最後一頁不滿）才主動從最後一筆往後補，接在最後一頁後面 */
        const lastPage = cached?.pages.at(-1)
        const tail = lastPage?.at(-1)
        if (!tail || lastPage!.length >= PAGE_SIZE) return
        let fresh: EntrySummary[]
        try {
          fresh = await api.entries(selection, entriesFetchOpts, { after: tail.publishedAt, afterId: tail.id })
        } catch {
          return
        }
        if (!fresh.length) return
        queryClient.setQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
          entriesQueryKey,
          (data) => {
            if (!data) return data
            // 等待回應期間列表可能已經變了（例如捲到底又抓了一頁），尾端不同就放棄這輪
            if (data.pages.at(-1)?.at(-1)?.id !== tail.id) return data
            return { ...data, pages: [...data.pages.slice(0, -1), [...data.pages.at(-1)!, ...fresh]] }
          },
        )
        return
      }
      const head = cached?.pages[0]?.[0]
      if (!head) return
      let firstPage: EntrySummary[]
      try {
        firstPage = await api.entries(selection, entriesFetchOpts)
      } catch {
        return // 網路暫時不通就等下一輪
      }
      // 後端排序是 published_at DESC, id DESC（db.js:159），用同一組鍵判斷「更新」
      const fresh = firstPage.filter((e) =>
        e.publishedAt > head.publishedAt || (e.publishedAt === head.publishedAt && e.id > head.id))
      if (!fresh.length) return
      queryClient.setQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(
        entriesQueryKey,
        (data) => data && { ...data, pages: [[...fresh, ...data.pages[0]], ...data.pages.slice(1)] },
      )
    }, 120_000)
    return () => clearInterval(timer)
  }, [queryClient, entriesQueryKey, entriesFetchOpts, selection, oldestFirst])

  const markAllMutation = useMutation({
    mutationFn: () => api.markAllRead(selection),
    onSuccess: () => invalidateFeedData(queryClient),
  })

  /* 「全部標為已讀」按兩下確認：第一下只把按鈕切成待確認（實心圖示），第二下才 mutate。
   * 滑鼠移開或切換 feed / 篩選就回到未確認，避免之後誤觸一下就執行 */
  const [markAllArmed, setMarkAllArmed] = useState(false)
  const onMarkAllClick = () => {
    if (!markAllArmed) {
      setMarkAllArmed(true)
      return
    }
    setMarkAllArmed(false)
    markAllMutation.mutate()
  }
  const refreshMutation = useMutation({
    mutationFn: api.refresh,
    // 後端背景抓取，輪詢進度，完成後刷新列表（原 sidebar 重新獲取鈕的邏輯搬過來）
    onSuccess: () => new Promise<void>((resolve) => {
      const poll = setInterval(async () => {
        try {
          const status = await api.refreshStatus()
          if (!status.running) {
            clearInterval(poll)
            invalidateFeedData(queryClient)
            toast.success(t('lite.entry.refresh_done', { count: status.done }))
            resolve()
          }
        } catch {
          // 查詢失敗就停止輪詢，避免孤兒 interval 每 2 秒打一次到天荒地老
          clearInterval(poll)
          resolve()
        }
      }, 2000)
    }),
  })

  const entries = useMemo(() => entriesQuery.data?.pages.flat() ?? [], [entriesQuery.data])

  /* 滾動即標已讀：只更新快取內的 read 標記，不觸發列表重排 */
  const readBatcher = useMemo(() => createReadBatcher(api.markReadBatch, () => {
    queryClient.invalidateQueries({ queryKey: ['feeds'] })
  }), [queryClient])

  const markScrolledPast = useCallback((scrolledIds: number[]) => {
    const ids = scrolledIds.filter((id) => !isManuallyUnread(id))
    if (!ids.length) return
    readBatcher.add(ids)
    patchEntriesCache(queryClient, ids, { read: true })
  }, [readBatcher, queryClient])

  return {
    entriesQuery,
    isOnline,
    entries,
    markAllArmed,
    setMarkAllArmed,
    onMarkAllClick,
    refreshMutation,
    markScrolledPast,
  }
}
