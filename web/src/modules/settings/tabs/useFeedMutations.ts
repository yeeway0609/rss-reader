import type { Dispatch, SetStateAction } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { api } from '@/api'
import type { ViewName } from '@/constants/views'
import { invalidateFeedData } from '@/lib/entry-state'
import { setFeedFlag, updateFeeds } from '@/lib/feed-mutations'

/* 訂閱源一覽的批次移動、批次退訂與自動全文／翻譯開關 */
export function useFeedMutations(selectedFeeds: Set<number>, setSelectedFeeds: Dispatch<SetStateAction<Set<number>>>) {
  const { t } = useTranslation('settings')
  const queryClient = useQueryClient()

  const moveToView = useMutation({
    mutationFn: (view: ViewName) => updateFeeds(queryClient, [...selectedFeeds], { group: view }),
    onSuccess: () => {
      toast.success(t('lite.feeds.moved', { count: selectedFeeds.size }))
      setSelectedFeeds(new Set())
    },
    onError: (err) => toast.error(t('lite.feeds.move_failed', { message: err.message })),
  })

  const toggleFlag = (id: number, key: 'autoReadability' | 'autoTranslate', on: boolean) =>
    setFeedFlag(queryClient, id, key, on)
      .catch((err: Error) => toast.error(t('lite.feeds.update_failed', { message: err.message })))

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

  return { moveToView, toggleFlag, batchUnsubscribe }
}
