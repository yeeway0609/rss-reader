// 條目翻譯的共用狀態：查詢 key 與社群貼文「哪幾則開了翻譯」
import { useSyncExternalStore } from 'react'
import { api } from '@/api'

export type TranslationSource = 'content' | 'readability'

/** 翻譯結果只放 TanStack Query 快取，不存 DB；重新整理頁面就會清掉 */
export const translationQueryOptions = (entryId: number, source: TranslationSource, targetLang: string) => ({
  queryKey: ['translation', entryId, source, targetLang],
  queryFn: () => api.translate(entryId, source),
  staleTime: Infinity,
  gcTime: 30 * 60 * 1000,
  retry: false,
})

/* 社群貼文的翻譯開關：按鈕在 hover 列（EntryHoverActions），譯文畫在貼文裡（SocialMediaItem），
 * 兩邊不是父子元件，用一個小 store 共享。不會自動關掉，滑走再回來還是開著 */
const translatedEntries = new Set<number>()
const listeners = new Set<() => void>()

export function toggleEntryTranslation(entryId: number) {
  if (translatedEntries.has(entryId)) translatedEntries.delete(entryId)
  else translatedEntries.add(entryId)
  for (const l of listeners) l()
}

export function useEntryTranslationOn(entryId: number) {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => translatedEntries.has(entryId),
  )
}
