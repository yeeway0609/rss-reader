import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/api'
import i18next from '@/i18n'

export type TranslationSource = 'content' | 'readability'

export interface TranslationResult {
  skeleton: string
  segments: Record<number, string | null>
  done: boolean
}

const FLUSH_MS = 120

export const translationQueryOptions = (
  queryClient: QueryClient,
  entryId: number,
  source: TranslationSource,
  targetLang: string,
) => {
  const queryKey = ['translation', entryId, source, targetLang] as const
  return {
    queryKey,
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
      if (!result || !Object.values(result.segments).some(Boolean)) throw new Error(error ?? 'empty response')
      if (error) toast.error(i18next.t('lite.reader.translate_failed', { message: error }))
      return { ...result, done: true }
    },
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
  }
}

const INNER_TAGS = new Set(['LI', 'DT', 'DD', 'TD', 'TH', 'SUMMARY'])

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

const applied = new WeakMap<Element, string | null>()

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

export function buildTranslatedHtml(result: TranslationResult): string {
  const doc = new DOMParser().parseFromString(`<body>${result.skeleton}</body>`, 'text/html')
  applyTranslations(doc.body, result.segments)
  return doc.body.innerHTML
}

const translatedEntries = new Set<number>()
const listeners = new Set<() => void>()

export function toggleEntryTranslation(entryId: number) {
  if (translatedEntries.has(entryId)) translatedEntries.delete(entryId)
  else translatedEntries.add(entryId)
  for (const l of listeners) l()
}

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
