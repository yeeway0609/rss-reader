// 訂閱源設定的寫入：側欄右鍵選單、設定頁的訂閱源表格、拖放共用同一套，行為才一致
import type { QueryClient } from '@tanstack/react-query'
import { api, type Feed } from '@/api'
import { invalidateFeedData } from '@/lib/entry-state'

type FeedPatch = Parameters<typeof api.updateFeed>[1]

/** 一次改多個訂閱源。部分失敗也一樣重抓，讓畫面反映伺服器的實際狀態；失敗時 reject 第一個錯誤 */
export async function updateFeeds(queryClient: QueryClient, ids: number[], data: FeedPatch) {
  try {
    const results = await Promise.allSettled(ids.map((id) => api.updateFeed(id, data)))
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (failed) throw failed.reason as Error
  } finally {
    await invalidateFeedData(queryClient)
  }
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
