// 對應 Folo Items/social-media-item.tsx + media-gallery.tsx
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

/** 從 feed 網站連結推出社群平台與 handle（x.com/<handle>、threads.com/@<handle>） */
interface SocialMeta {
  platform: 'x' | 'threads'
  handle: string
  profileUrl: string
  avatarUrl: string
}
/* x.com 第一層路徑裡是站內功能、不是帳號的保留字（照 Folo lib/parsers.ts） */
const X_RESERVED_PATHS = new Set([
  'explore', 'hashtag', 'home', 'i', 'intent', 'messages', 'notifications', 'search', 'settings', 'share',
])

function parseXHandle(source: string): string | null {
  let url: URL
  try { url = new URL(source) } catch { return null }
  // 比對整個 hostname：只在網址裡找「x.com/」的話 netflix.com/foo 也會中
  if (!/(?:^|\.)(?:x|twitter)\.com$/i.test(url.hostname)) return null
  // x.com/<handle> 與 x.com/<handle>/status/<id> 都是第一段為帳號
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

/** 自動翻譯：貼文在閱讀位置停留這麼久才開始翻 */
const AUTO_TRANSLATE_DWELL_MS = 600
/** 「畫面中間」的帶狀區域：捲動區高度的 40%～60% */
const READING_BAND = [0.4, 0.6] as const

function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

/**
 * 這則貼文是否在「正在看」的位置：碰到捲動區中間的帶狀區域。
 * 列表頂端、底端那幾則捲不到中間（例如一點進來就看到的第一則短貼文），
 * 所以捲到最頂時完整落在帶狀區上方、捲到最底時完整落在帶狀區下方的也算
 */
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
  // 翻譯：hover 列的翻譯鈕切換，譯文直接插在貼文裡（見 lib/translation.ts）
  const translateOn = useEntryTranslationOn(entry.id)
  const queryClient = useQueryClient()
  const translationOptions = translationQueryOptions(queryClient, entry.id, 'content', settings.translation.targetLang)
  const translationQuery = useQuery({ ...translationOptions, enabled: translateOn })
  // feed 開了自動翻譯：貼文到了閱讀位置（捲動區中間，見 isInReadingPosition）、停留一下
  // （代表真的在看，不是快速滑過）才開始翻，免得一路滑過去每則都打一次 API。
  // feeds 跟側欄共用同一份快取，切換開關會立刻生效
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
    // 圖片載入、列表載入更多都會改變位置與可捲動範圍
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
  // 失敗就關掉並清掉快取，否則留著的錯誤會讓下次一按又立刻被關掉
  const onTranslateError = useEventCallback((err: Error) => {
    toast.error(t('lite.reader.translate_failed', { message: err.message }))
    toggleEntryTranslation(entry.id)
    queryClient.removeQueries({ queryKey: translationOptions.queryKey, exact: true })
  })
  useEffect(() => {
    if (translateOn && translationQuery.error) onTranslateError(translationQuery.error)
  }, [translateOn, translationQuery.error, onTranslateError])
  // 貼文很短，串流中每收到一段就整段重組重畫即可
  const translation = translateOn ? translationQuery.data : undefined
  const translatedContent = useMemo(() => (translation ? buildTranslatedHtml(translation) : undefined), [translation])
  const translationClass = translatedContent
    && (settings.translation.displayMode === 'translation-only' ? 'fl-translation-only' : 'fl-bilingual')
  // 列表內容不含圖片（noMedia）：圖片交給 MediaGallery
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
            // 內文連結（含自動轉出的網址）點下去只開連結，不要順便展開這篇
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
                  // 摺疊分支也要套字級（先前只有自動展開分支有套，字級縮放鈕在摺疊模式下沒反應）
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

/* 社群作者頭像：feed 頻道圖（Threads 的用戶頭貼）→ unavatar（X）→ feed favicon */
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

/* 對應 Folo social-media-item.tsx 的 collapsedItemCache：LRUCache(100) 以 entryId 記住
 * 「顯示更多」展開狀態，虛擬列表回收重掛後仍保持展開（自寫 Map 版簡易 LRU，不裝套件） */
class SimpleLRU<K, V> {
  private map = new Map<K, V>()
  constructor(private capacity: number) {}
  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined
    const value = this.map.get(key)!
    // Map 迭代順序＝插入順序：取用時重插到最後，最舊的自然排最前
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

/* 對應 CollapsedSocialMediaItem：超過 300px 摺疊 + 底部漸淡 + 展開更多 */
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
        className={cn('relative', !showMore && 'max-h-[300px] overflow-hidden', !showMore && isOverflow && 'mask-b')}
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
