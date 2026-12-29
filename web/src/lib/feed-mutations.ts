// 訂閱源設定的寫入：側欄右鍵選單、設定頁的訂閱源表格、拖放共用同一套，行為才一致
import type { QueryClient } from '@tanstack/react-query'
import { api, type Feed } from '@/api'
import { invalidateFeedData } from '@/lib/entry-state'

type FeedPatch = Parameters<typeof api.updateFeed>[1]

/** 對多個訂閱源各送一次寫入，等全部有結果才重抓。部分失敗也一樣重抓，讓畫面反映伺服器的實際狀態；
 *  失敗時 reject 第一個錯誤。不等重抓完成，彈窗和改名框才不會卡著 */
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

/** 每個訂閱源的自動全文／自動翻譯開關：先改快取（開關馬上反應），失敗就改回來 */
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
    // 文章的 auto* 旗標是從 feed 帶出來的，閱讀頁要重抓才會跟著變
    queryClient.invalidateQueries({ queryKey: ['feeds'] })
    queryClient.invalidateQueries({ queryKey: ['entry'] })
  }
}
