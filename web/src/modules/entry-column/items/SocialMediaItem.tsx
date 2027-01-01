import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { useEventCallback } from '@/hooks/useEventCallback'
import { api, type EntrySummary } from '@/api'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import { ArrowDownIcon, StarIcon } from '@/components/icons'
import { useSettings } from '@/atoms/settings'
import { AutoResizeHeight } from '@/components/ui/auto-resize-height'
import { EntryActionsContext } from '@/modules/command/entry-actions'
import { autolink } from '@/lib/autolink'
import { MediaGallery } from '@/modules/entry-column/media-gallery'
import {
  autoEnableEntryTranslation, buildTranslatedHtml, toggleEntryTranslation, translationQueryOptions, useEntryTranslationOn, wasAutoTranslated,
} from '@/lib/translation'

const COLLAPSED_HEIGHT = 300

interface SocialMeta {
  platform: 'x' | 'threads'
  handle: string
  profileUrl: string
  avatarUrl: string
}
const X_RESERVED_PATHS = new Set([
  'explore', 'hashtag', 'home', 'i', 'intent', 'messages', 'notifications', 'search', 'settings', 'share',
])

function parseXHandle(source: string): string | null {
  let url: URL
  try { url = new URL(source) } catch { return null }
  if (!/(?:^|\.)(?:x|twitter)\.com$/i.test(url.hostname)) return null
  const handle = url.pathname.split('/').find(Boolean)
  if (!handle || X_RESERVED_PATHS.has(handle.toLowerCase()) || !/^\w{1,15}$/.test(handle)) return null
  return handle
}

function getSocialMeta(entry: EntrySummary): SocialMeta | null {
  const source = entry.feedHtmlUrl ?? ''
  const handle = parseXHandle(source)
  if (handle) {
    return {
      platform: 'x',
      handle,
      profileUrl: `https://x.com/${handle}`,
      avatarUrl: `https://unavatar.io/twitter/${handle}?fallback=false`,
    }
  }
  const threads = /threads\.(?:net|com)\/@([A-Za-z0-9_.]+)/.exec(source)
  if (threads) {
    return {
      platform: 'threads',
      handle: threads[1],
      profileUrl: `https://www.threads.com/@${threads[1]}`,
      avatarUrl: '', // IG 擋 unavatar；Threads 頭貼由 feed 頻道圖（feedImage）提供
    }
  }
  return null
}

const AUTO_TRANSLATE_DWELL_MS = 600
const READING_BAND = [0.4, 0.6] as const

function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

function isInReadingPosition(el: HTMLElement, scroller: HTMLElement | null) {
  const r = el.getBoundingClientRect()
  const area = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight, height: window.innerHeight }
  const bandTop = area.top + area.height * READING_BAND[0]
  const bandBottom = area.top + area.height * READING_BAND[1]
  if (r.bottom > bandTop && r.top < bandBottom) return true
  const scrollTop = scroller ? scroller.scrollTop : window.scrollY
  const atTop = scrollTop <= 1
  const atBottom = scroller
    ? scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
    : scrollTop + window.innerHeight >= document.documentElement.scrollHeight - 1
  if (atTop && r.top >= area.top && r.bottom <= bandTop) return true
  if (atBottom && r.bottom <= area.bottom && r.top >= bandBottom) return true
  return false
}

export function SocialMediaItem({ entry }: { entry: EntrySummary }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const { openGallery } = useContext(EntryActionsContext)
  const isRead = !!entry.read
  const social = getSocialMeta(entry)
  const translateOn = useEntryTranslationOn(entry.id)
  const queryClient = useQueryClient()
  const translationOptions = translationQueryOptions(queryClient, entry.id, 'content', settings.translation.targetLang)
  const translationQuery = useQuery({ ...translationOptions, enabled: translateOn })
  const feedAutoTranslate = useQuery({
    queryKey: ['feeds'],
    queryFn: api.feeds,
    select: (feeds) => !!feeds.find((f) => f.id === entry.feedId)?.autoTranslate,
  }).data ?? false
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || !feedAutoTranslate || translateOn || wasAutoTranslated(entry.id)) return
    const scroller = scrollParentOf(el)
    const target: HTMLElement | Window = scroller ?? window
    let timer: ReturnType<typeof setTimeout> | undefined
    let inPosition = false
    let frame = 0
    const check = () => {
      frame = 0
      const next = isInReadingPosition(el, scroller)
      if (next === inPosition) return
      inPosition = next
      clearTimeout(timer)
      if (next) timer = setTimeout(() => autoEnableEntryTranslation(entry.id), AUTO_TRANSLATE_DWELL_MS)
    }
    const schedule = () => { frame ||= requestAnimationFrame(check) }
    schedule()
    target.addEventListener('scroll', schedule, { passive: true })
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    if (scroller) ro.observe(scroller)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      target.removeEventListener('scroll', schedule)
      ro.disconnect()
    }
  }, [feedAutoTranslate, translateOn, entry.id])
  const onTranslateError = useEventCallback((err: Error) => {
    toast.error(t('lite.reader.translate_failed', { message: err.message }))
    toggleEntryTranslation(entry.id)
    queryClient.removeQueries({ queryKey: translationOptions.queryKey, exact: true })
  })
  useEffect(() => {
    if (translateOn && translationQuery.error) onTranslateError(translationQuery.error)
  }, [translateOn, translationQuery.error, onTranslateError])
  const translation = translateOn ? translationQuery.data : undefined
  const translatedContent = useMemo(() => (translation ? buildTranslatedHtml(translation) : undefined), [translation])
  const translationClass = translatedContent
    && (settings.translation.displayMode === 'translation-only' ? 'fl-translation-only' : 'fl-bilingual')
  const textContent = useMemo(
    () => autolink((translatedContent ?? entry.content ?? entry.snippet ?? '')
      .replace(/<img[^>]*>/gi, '')
      .replace(/<video[\s\S]*?<\/video>/gi, '')),
    [translatedContent, entry.content, entry.snippet],
  )

  return (
    <div
      ref={rootRef}
      className={cn(
        'group relative flex py-4',
        !isRead &&
          'before:absolute before:-left-3 before:top-8 before:block before:size-2 before:rounded-full before:bg-accent',
      )}
    >
      <SocialAvatar entry={entry} social={social} />
      <div className="ml-2 min-w-0 flex-1">
        <div className="-mt-0.5 flex-1 text-sm">
          <div className="flex select-none flex-wrap items-center space-x-1 leading-6">
            <span className="inline-flex min-w-0 items-center gap-1 text-base font-semibold">
              {entry.author || entry.feedTitle}
              {social?.platform === 'x' && <span className="icon-[mingcute--twitter-fill] size-3 text-[#4A99E9]" />}
              {social?.platform === 'threads' && <span className="icon-[mingcute--threads-fill] size-3" />}
            </span>
            {social && (
              <a
                href={social.profileUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-zinc-500 hover:underline"
              >
                @{social.handle}
              </a>
            )}
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-500"><RelativeTime date={entry.publishedAt} /></span>
          </div>
          <div
            className={cn('relative mt-1 text-base', !!entry.starred && 'pr-5', isRead && settings.dimRead && 'opacity-60')}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) e.stopPropagation()
            }}
          >
            {settings.autoExpandLongSocialMedia ? (
              <div
                className={cn('prose prose-sm prose-zinc select-text align-middle leading-relaxed dark:prose-invert prose-a:text-accent prose-blockquote:mt-0 prose-p:my-[0.6em]', translationClass)}
                style={{ fontSize: settings.socialMediaFontSize }}
                dangerouslySetInnerHTML={{ __html: textContent }}
              />
            ) : (
              <CollapsedContent entryId={entry.id}>
                <div
                  className={cn('prose prose-sm prose-zinc select-text align-middle leading-relaxed dark:prose-invert prose-a:text-accent prose-blockquote:mt-0 prose-p:my-[0.6em]', translationClass)}
                  style={{ fontSize: settings.socialMediaFontSize }}
                  dangerouslySetInnerHTML={{ __html: textContent }}
                />
              </CollapsedContent>
            )}
            {translateOn && translationQuery.isFetching && (
              <div className="mt-1 flex items-center gap-1 text-xs text-text-secondary">
                <span className="icon-[mingcute--loading-3-line] size-3.5 animate-spin" />
                {t('lite.entry.translating')}
              </div>
            )}
            {!!entry.starred && <StarIcon className="absolute right-0 top-0 size-3.5 text-amber-500" />}
          </div>
        </div>
        <MediaGallery
          media={entry.media}
          onPreview={(index) => openGallery(entry, index)}
        />
      </div>
    </div>
  )
}

function SocialAvatar({ entry, social }: { entry: EntrySummary; social: SocialMeta | null }) {
  const [failed, setFailed] = useState(false)
  const src = entry.feedImage ?? (social?.avatarUrl || null)
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="mr-2 mt-1 size-8 shrink-0 select-none rounded-full object-cover"
      />
    )
  }
  return <FeedIcon title={entry.author ?? entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={32} className="mt-1" />
}

class SimpleLRU<K, V> {
  private map = new Map<K, V>()
  constructor(private capacity: number) {}
  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined
    const value = this.map.get(key)!
    this.map.delete(key)
    this.map.set(key, value)
    return value
  }
  set(key: K, value: V) {
    if (this.map.has(key)) this.map.delete(key)
    else if (this.map.size >= this.capacity) this.map.delete(this.map.keys().next().value!)
    this.map.set(key, value)
  }
}
const collapsedItemCache = new SimpleLRU<number, boolean>(100)

function CollapsedContent({ entryId, children }: { entryId: number; children: React.ReactNode }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [isOverflow, setIsOverflow] = useState(false)
  const [showMore, setShowMore] = useState(() => collapsedItemCache.get(entryId) ?? false)

  useEffect(() => {
    if (ref.current) setIsOverflow(ref.current.scrollHeight > COLLAPSED_HEIGHT)
  }, [children])

  return (
    <AutoResizeHeight className="relative">
      <div
        ref={ref}
        style={showMore ? undefined : { maxHeight: COLLAPSED_HEIGHT }}
        className={cn('relative', !showMore && 'overflow-hidden', !showMore && isOverflow && 'mask-b')}
      >
        {children}
      </div>
      {isOverflow && !showMore && (
        <div className="absolute inset-x-0 -bottom-2 flex select-none justify-center py-2 duration-200">
          <button
            className="flex items-center justify-center text-xs text-text-secondary duration-200 hover:text-text"
            onClick={(e) => { e.stopPropagation(); setShowMore(true); collapsedItemCache.set(entryId, true) }}
          >
            <ArrowDownIcon className="size-3.5" />
            <span className="ml-2">{t('words.show_more', { ns: 'common' })}</span>
          </button>
        </div>
      )}
    </AutoResizeHeight>
  )
}
