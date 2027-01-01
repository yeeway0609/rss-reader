import type { QueryClient } from '@tanstack/react-query'
import { api, type EntryFull, type EntrySummary } from '@/api'

type EntryState = { read?: boolean; starred?: boolean }
type EntriesData = { pages: EntrySummary[][]; pageParams: unknown[] }

const manuallyUnread = new Set<number>()

const savingUnread: number[] = []

export const isManuallyUnread = (id: number) => manuallyUnread.has(id) || savingUnread.includes(id)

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

const markEntriesStaleKeepingVisibleList = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ['entries'], refetchType: 'none' })

function syncAfterChange(queryClient: QueryClient, ids: number[], state: EntryState) {
  if (state.read === false) ids.forEach((id) => manuallyUnread.add(id))
  if (state.read === true) ids.forEach((id) => manuallyUnread.delete(id))
  patchEntriesCache(queryClient, ids, state)
  markEntriesStaleKeepingVisibleList(queryClient)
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

export function removeFromEntriesCache(queryClient: QueryClient, id: number) {
  queryClient.setQueriesData<EntriesData>(
    { queryKey: ['entries'] },
    (data) => data && {
      ...data,
      pages: data.pages.map((page) => page.map((e) => (e.id === id ? { ...e, removed: true } : e))),
    },
  )
  markEntriesStaleKeepingVisibleList(queryClient)
  queryClient.invalidateQueries({ queryKey: ['feeds'] })
}

export const FEED_DATA_KEYS = [['feeds'], ['entries'], ['entry'], ['data-stats']] as const

export function invalidateFeedData(queryClient: QueryClient) {
  return Promise.all(FEED_DATA_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}
