import type { QueryClient } from '@tanstack/react-query'
import { api, type Feed } from '@/api'
import { invalidateFeedData } from '@/lib/entry-state'

type FeedPatch = Parameters<typeof api.updateFeed>[1]

async function writeFeeds(queryClient: QueryClient, ids: number[], write: (id: number) => Promise<unknown>) {
  const results = await Promise.allSettled(ids.map(write))
  void invalidateFeedData(queryClient)
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (failed) throw failed.reason as Error
}

export const updateFeeds = (queryClient: QueryClient, ids: number[], data: FeedPatch) =>
  writeFeeds(queryClient, ids, (id) => api.updateFeed(id, data))

export const deleteFeeds = (queryClient: QueryClient, ids: number[]) =>
  writeFeeds(queryClient, ids, (id) => api.deleteFeed(id))

export async function addFeed(queryClient: QueryClient, data: Parameters<typeof api.addFeed>[0]) {
  await api.addFeed(data)
  void invalidateFeedData(queryClient)
}

export async function setFeedFlag(queryClient: QueryClient, id: number, key: 'autoReadability' | 'autoTranslate', on: boolean) {
  const patch = (value: boolean) => queryClient.setQueryData<Feed[]>(['feeds'], (old) =>
    old?.map((f) => (f.id === id ? { ...f, [key]: value ? 1 : 0 } : f)))
  patch(on)
  try {
    await api.updateFeed(id, { [key]: on })
  } catch (err) {
    patch(!on)
    throw err
  } finally {
    queryClient.invalidateQueries({ queryKey: ['feeds'] })
    queryClient.invalidateQueries({ queryKey: ['entry'] })
  }
}
