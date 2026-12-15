// 條目翻譯的共用狀態：查詢 key、串流譯文插進 DOM 的方式，與社群貼文「哪幾則開了翻譯」
import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/api'
import i18next from '@/i18n'

export type TranslationSource = 'content' | 'readability'

/**
 * 翻譯結果：skeleton 是原文 HTML（要翻的段落標了 data-fl-seg="i"），segments 是已經翻好的段落。
 * 譯文邊串流邊進來，畫面靠 applyTranslations 直接插進已顯示的 DOM，不重設整篇 innerHTML
 * （否則圖片、程式碼高亮、TOC 每收到一段就整個重來）
 */
export interface TranslationResult {
  skeleton: string
  /** 第 i 段的譯文（已過濾的 HTML 片段）；null 表示這段最後翻不出來 */
  segments: Record<number, string | null>
  done: boolean
}

/** 串流中多段一起到時，最多每隔這麼久更新一次畫面 */
const FLUSH_MS = 120

/** 譯文後端會存起來（有快取就直接重播）；這裡再放一份在 TanStack Query，同一個分頁裡切回來不用再打 API */
export const translationQueryOptions = (
  queryClient: QueryClient,
  entryId: number,
  source: TranslationSource,
  targetLang: string,
) => {
  const queryKey = ['translation', entryId, source, targetLang] as const
  return {
    queryKey,
    // 故意不接 TanStack 的 signal：切到別篇時讓它在背景翻完、留在快取，回來不用重翻（也不浪費已經送出的額度）
    queryFn: async (): Promise<TranslationResult> => {
      let data: TranslationResult | null = null
      let error: string | null = null
      let timer: ReturnType<typeof setTimeout> | null = null
      const flush = () => {
        timer = null
        if (data) queryClient.setQueryData(queryKey, data)
      }
      try {
        await api.translate(entryId, source, (event) => {
          if (event.type === 'skeleton') {
            data = { skeleton: event.html, segments: {}, done: false }
            flush()
          } else if (event.type === 'seg' && data) {
            data = { ...data, segments: { ...data.segments, [event.i]: event.html } }
            timer ??= setTimeout(flush, FLUSH_MS)
          } else if (event.type === 'error') {
            error = event.message
          }
        })
      } catch (err) {
        error = (err as Error).message
      }
      if (timer) clearTimeout(timer)
      const result = data as TranslationResult | null
      // 一段都沒翻出來就當失敗（呼叫端會關掉翻譯並清掉快取，下次可以重試）
      if (!result || !Object.values(result.segments).some(Boolean)) throw new Error(error ?? 'empty response')
      // 翻到一半失敗（例如撞到每日上限）：已經翻好的留著，只提示錯誤
      if (error) toast.error(i18next.t('lite.reader.translate_failed', { message: error }))
      return { ...result, done: true }
    },
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
  }
}

/* ---- 把譯文插進 DOM（跟後端原本組雙語 HTML 的規則相同） ---- */

/** 這些區塊在後面插一個同名兄弟會破壞結構（多一個項目符號、多一格），譯文改插在元素內部 */
const INNER_TAGS = new Set(['LI', 'DT', 'DD', 'TD', 'TH', 'SUMMARY'])

/** 插入、替換或拿掉（html 為 null）某個段落的譯文 */
function applySegment(block: Element, html: string | null) {
  const doc = block.ownerDocument
  if (INNER_TAGS.has(block.tagName)) {
    block.querySelector(':scope > [data-fl-translation]')?.remove()
    const original = block.querySelector(':scope > span[data-fl-original]')
    if (!html) {
      original?.replaceWith(...Array.from(original.childNodes))
      return
    }
    if (!original) {
      const span = doc.createElement('span')
      span.setAttribute('data-fl-original', '')
      span.append(...Array.from(block.childNodes))
      block.append(span)
    }
    const translation = doc.createElement('div')
    translation.className = 'fl-translation'
    translation.setAttribute('data-fl-translation', '')
    translation.innerHTML = html
    block.append(translation)
  } else {
    const next = block.nextElementSibling
    if (next?.hasAttribute('data-fl-translation')) next.remove()
    if (!html) {
      block.removeAttribute('data-fl-original')
      return
    }
    block.setAttribute('data-fl-original', '')
    const translation = doc.createElement(block.tagName.toLowerCase())
    translation.className = 'fl-translation'
    translation.setAttribute('data-fl-translation', '')
    translation.innerHTML = html
    block.after(translation)
  }
}

/** 每個段落元素目前插著哪一版譯文：同一份 DOM 重複套用時跳過沒變的段落 */
const applied = new WeakMap<Element, string | null>()

/**
 * 把 segments 裡還沒插進 root 的譯文插進去（可重複呼叫）。
 * transform：插入前處理譯文 HTML（例如 autolink）
 */
export function applyTranslations(
  root: ParentNode,
  segments: TranslationResult['segments'],
  transform: (html: string) => string = (html) => html,
) {
  for (const [key, html] of Object.entries(segments)) {
    const block = root.querySelector(`[data-fl-seg="${key}"]`)
    if (!block) continue
    const prev = applied.get(block)
    if (prev === html || (prev === undefined && html == null)) continue
    applySegment(block, html == null ? null : transform(html))
    applied.set(block, html)
  }
}

/** 組成完整的雙語 HTML 字串（社群貼文這類每次都整段重畫的地方用） */
export function buildTranslatedHtml(result: TranslationResult): string {
  const doc = new DOMParser().parseFromString(`<body>${result.skeleton}</body>`, 'text/html')
  applyTranslations(doc.body, result.segments)
  return doc.body.innerHTML
}

/* 社群貼文的翻譯開關：按鈕在 hover 列（EntryHoverActions），譯文畫在貼文裡（SocialMediaItem），
 * 兩邊不是父子元件，用一個小 store 共享。不會自動關掉，滑走再回來還是開著 */
const translatedEntries = new Set<number>()
const listeners = new Set<() => void>()

export function toggleEntryTranslation(entryId: number) {
  if (translatedEntries.has(entryId)) translatedEntries.delete(entryId)
  else translatedEntries.add(entryId)
  for (const l of listeners) l()
}

/** 自動翻譯（feed 開了自動翻譯的貼文捲到畫面中間）只觸發一次：使用者手動關掉或翻譯失敗後不會再被自動打開 */
const autoTranslated = new Set<number>()

export function autoEnableEntryTranslation(entryId: number) {
  if (autoTranslated.has(entryId)) return
  autoTranslated.add(entryId)
  if (!translatedEntries.has(entryId)) toggleEntryTranslation(entryId)
}

export const wasAutoTranslated = (entryId: number) => autoTranslated.has(entryId)

export const isEntryTranslationOn = (entryId: number) => translatedEntries.has(entryId)

let version = 0
listeners.add(() => { version++ })

/** 任一則貼文的翻譯開關變動時重新 render（選單項目的「翻譯／取消翻譯」標籤要跟著變） */
export function useEntryTranslationVersion() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version,
  )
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
