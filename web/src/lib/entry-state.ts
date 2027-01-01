// 文章已讀／收藏狀態變更後的快取同步。
// 「只顯示未讀」時若整份重抓列表，剛標成已讀的項目會當場消失，誤觸也沒機會改回來。
// 所以狀態變更一律就地改快取：已讀項目留在列表上，直到離開這個列表
// （換訂閱源／視圖、手動重新整理、全部標為已讀）才由重抓把它們拿掉
import type { QueryClient } from '@tanstack/react-query'
import { api, type EntryFull, type EntrySummary } from '@/api'

type EntryState = { read?: boolean; starred?: boolean }
type EntriesData = { pages: EntrySummary[][]; pageParams: unknown[] }

/* 使用者這次手動標回未讀的文章：捲動／hover／渲染即標已讀都要跳過，
 * 不然滑鼠還停在那列上，剛還原的狀態馬上又被自動標回已讀 */
const manuallyUnread = new Set<number>()

const savingUnread: number[] = []

export const isManuallyUnread = (id: number) => manuallyUnread.has(id) || savingUnread.includes(id)

/** 只改快取的 read／starred 標記，不觸發列表重排 */
export function patchEntriesCache(queryClient: QueryClient, ids: number[], state: EntryState) {
  const patch: Partial<Pick<EntrySummary, 'read' | 'starred'>> = {}
  if (state.read !== undefined) patch.read = state.read ? 1 : 0
  if (state.starred !== undefined) patch.starred = state.starred ? 1 : 0
  queryClient.setQueriesData<EntriesData>(
    { queryKey: ['entries'] },
    (data) => data && {
      ...data,
      pages: data.pages.map((page) => page.map((e) => (ids.includes(e.id) ? { ...e, ...patch } : e))),
    },
  )
  queryClient.setQueriesData<EntryFull>(
    { queryKey: ['entry'] },
    (data) => (data && ids.includes(data.id) ? { ...data, ...patch } : data),
  )
}

function syncAfterChange(queryClient: QueryClient, ids: number[], state: EntryState) {
  if (state.read === false) ids.forEach((id) => manuallyUnread.add(id))
  if (state.read === true) ids.forEach((id) => manuallyUnread.delete(id))
  patchEntriesCache(queryClient, ids, state)
  // 其他列表（例如收藏視圖）標成過期，下次進去才重抓；目前顯示中的這份不重抓
  queryClient.invalidateQueries({ queryKey: ['entries'], refetchType: 'none' })
  queryClient.invalidateQueries({ queryKey: ['feeds'] })
}

let earlierReadWrites: Promise<unknown> = Promise.resolve()
function afterEarlierReadWrites<T>(write: () => Promise<T>): Promise<T> {
  const result = earlierReadWrites.then(write)
  earlierReadWrites = result.catch(() => {})
  return result
}

function blockAutoReadWhileSaving(id: number, save: () => Promise<void>) {
  savingUnread.push(id)
  return afterEarlierReadWrites(() => save().finally(() => savingUnread.splice(savingUnread.indexOf(id), 1)))
}

export function setEntryState(queryClient: QueryClient, id: number, state: EntryState) {
  const save = () => api.setState(id, state).then(() => syncAfterChange(queryClient, [id], state))
  if (state.read === undefined) return save()
  return state.read ? afterEarlierReadWrites(save) : blockAutoReadWhileSaving(id, save)
}

export const markEntriesRead = (queryClient: QueryClient, ids: number[]) =>
  afterEarlierReadWrites(() => api.markReadBatch(ids).then(() => syncAfterChange(queryClient, ids, { read: true })))

async function markReadExceptManuallyUnread(ids: number[]) {
  const stillWanted = ids.filter((id) => !isManuallyUnread(id))
  if (stillWanted.length) await api.markReadBatch(stillWanted)
}

export const sendAutoRead = (ids: number[]) => afterEarlierReadWrites(() => markReadExceptManuallyUnread(ids))

/** 文章已從伺服器移除：只從目前的列表拿掉這一篇，其他剛讀過的留在原位（理由同檔案開頭）。
 *  做記號而不是真的從分頁裡抽掉：useEntriesFeed 靠「最後一頁滿不滿」判斷還有沒有下一頁 */
export function removeFromEntriesCache(queryClient: QueryClient, id: number) {
  queryClient.setQueriesData<EntriesData>(
    { queryKey: ['entries'] },
    (data) => data && {
      ...data,
      pages: data.pages.map((page) => page.map((e) => (e.id === id ? { ...e, removed: true } : e))),
    },
  )
  queryClient.invalidateQueries({ queryKey: ['entries'], refetchType: 'none' })
  queryClient.invalidateQueries({ queryKey: ['feeds'] })
}

/** 訂閱源、文章這類「伺服器上的資料變了」時要重抓的快取。
 *  不要用不帶 key 的 invalidateQueries()：它會連翻譯、全文、設定、RSSHub 清單也一起白抓一次 */
export const FEED_DATA_KEYS = [['feeds'], ['entries'], ['entry'], ['data-stats']] as const

export function invalidateFeedData(queryClient: QueryClient) {
  return Promise.all(FEED_DATA_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}
