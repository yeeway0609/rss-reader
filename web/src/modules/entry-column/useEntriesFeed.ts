import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api, type EntryCursor, type EntrySummary, type Selection } from '@/api'
import { createReadBatcher } from '@/lib/read-batcher'
import { isManuallyUnread, patchEntriesCache, invalidateFeedData, sendAutoRead } from '@/lib/entry-state'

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
    // infinite query 的重抓會把已累積的每一頁都重打一次，捲得越深越貴
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  /* 暫停中（fetchStatus paused）的請求 TanStack 會自己續跑 */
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

  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      const cached = queryClient.getQueryData<{ pages: EntrySummary[][]; pageParams: unknown[] }>(entriesQueryKey)
      if (oldestFirst) {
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
        return
      }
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
          clearInterval(poll)
          resolve()
        }
      }, 2000)
    }),
  })

  const entries = useMemo(() => entriesQuery.data?.pages.flat().filter((e) => !e.removed) ?? [], [entriesQuery.data])

  const readBatcher = useMemo(() => createReadBatcher(sendAutoRead, () => {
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
