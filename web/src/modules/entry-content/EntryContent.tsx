import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, proxyContentImages } from '@/api'
import { nav } from '@/lib/nav'
import { autolink } from '@/lib/autolink'
import { wrapTables } from '@/lib/wrap-tables'
import { useSettings } from '@/atoms/settings'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import {
  CalendarIcon, DocumentIcon, Logo, UserIcon,
} from '@/components/icons'
import { DialogShell } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { LoadingCircle } from '@/components/ui/loading'
import { useTranslation } from 'react-i18next'
import { MediaLightbox } from '@/lib/lazy'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Kbd } from '@/components/ui/kbd'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { ContainerToc, EdgeToc, useTocLayout } from './ContainerToc'
import { applyTranslations, translationQueryOptions, type TranslationSource } from '@/lib/translation'
import { useMobile } from '@/hooks/useMobile'
import { useEventCallback } from '@/hooks/useEventCallback'
import { useCodeHighlight } from './useCodeHighlight'
import { EntryHeader } from './entry-header'
import { MobileEntryHeader, useEntrySwipe } from './mobile-reader'
import type { ReaderControls } from './reader-actions'

const SHORT_CONTENT_CHARS = 300

export function EntryContent({ entryId, onClose, detectShortContent = true }: {
  entryId: number
  onClose: () => void
  detectShortContent?: boolean
}) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const isMobile = useMobile()
  const scrollElRef = useRef<HTMLDivElement | null>(null)
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const attachScrollEl = useCallback((el: HTMLDivElement | null) => {
    scrollElRef.current = el
    setScrollEl(el)
  }, [])
  useEntrySwipe(scrollEl, entryId, isMobile)
  const [readabilityOn, setReadabilityOn] = useState(false)

  const entryQuery = useQuery({
    queryKey: ['entry', entryId],
    queryFn: () => api.entry(entryId),
  })
  const readabilityQuery = useQuery({
    queryKey: ['readability', entryId],
    queryFn: () => api.readability(entryId),
    enabled: readabilityOn,
    staleTime: Infinity,
    retry: false,
  })
  const [translateOn, setTranslateOn] = useState(false)
  const defaultTranslationOnly = settings.translation.displayMode === 'translation-only'
  const [translationOnly, setTranslationOnly] = useState(defaultTranslationOnly)
  const showingReadability = readabilityOn && !!readabilityQuery.data
  const translationSource: TranslationSource = showingReadability ? 'readability' : 'content'
  const queryClient = useQueryClient()
  const translationOptions = translationQueryOptions(queryClient, entryId, translationSource, settings.translation.targetLang)
  const translationQuery = useQuery({
    ...translationOptions,
    enabled: translateOn && (!readabilityOn || showingReadability),
  })
  const translating = translateOn && translationQuery.isFetching
  const translation = translateOn ? translationQuery.data : undefined
  const translatedContent = translation?.skeleton
  const onTranslateError = useEventCallback((err: Error) => {
    toast.error(t('lite.reader.translate_failed', { message: err.message }))
    setTranslateOn(false)
    queryClient.removeQueries({ queryKey: translationOptions.queryKey, exact: true })
  })
  useEffect(() => {
    if (translateOn && translationQuery.error) onTranslateError(translationQuery.error)
  }, [translateOn, translationQuery.error, onTranslateError])

  const [isAtTop, setIsAtTop] = useState(true)
  const [chromeHidden, setChromeHidden] = useState(false)
  const lastScrollTopRef = useRef(0)
  useEffect(() => { setChromeHidden(false) }, [entryId])

  const [imageZoom, setImageZoom] = useState<string | null>(null)

  useEffect(() => {
    nav.readerEl = scrollElRef.current
    return () => { nav.readerEl = null }
  })
  const resetReader = useEventCallback(() => {
    setReadabilityOn(false)
    setTranslateOn(false)
    setTranslationOnly(defaultTranslationOnly)
  })
  useEffect(() => { resetReader() }, [entryId, resetReader])
  useEffect(() => {
    const el = scrollElRef.current
    if (el) el.scrollTop = 0
  }, [entryId])
  useEffect(() => {
    const e = entryQuery.data
    if (e && (!e.content || (e.feedAutoReadability && e.url))) setReadabilityOn(true)
    if (e?.feedAutoTranslate) setTranslateOn(true)
  }, [entryQuery.data])

  const entry = entryQuery.data
  const baseContent = showingReadability ? readabilityQuery.data!.content : entry?.content
  const rawContent = translatedContent ?? baseContent
  const displayContent = useMemo(
    () => (rawContent ? wrapTables(autolink(proxyContentImages(rawContent))) : rawContent),
    [rawContent],
  )
  const textLength = useMemo(() => {
    if (!baseContent) return 0
    // 用 DOMParser 不用 div.innerHTML：後者會真的去載入內文每一張圖（還沒經過代理、追蹤像素也會觸發）
    const doc = new DOMParser().parseFromString(baseContent, 'text/html')
    return (doc.body.textContent ?? '').replace(/\s+/g, '').length
  }, [baseContent])
  const readingMinutes = textLength < 200 ? 0 : Math.max(1, Math.round(textLength / 500))
  const isShortContent = detectShortContent && !readabilityOn && !!entry?.url
    && textLength > 0 && textLength < SHORT_CONTENT_CHARS

  const contentElRef = useRef<HTMLDivElement | null>(null)
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null)
  const attachContentEl = useCallback((el: HTMLDivElement | null) => {
    contentElRef.current = el
    setContentEl(el)
  }, [])
  const tocLayout = useTocLayout(scrollEl, contentEl)
  useLayoutEffect(() => {
    const el = contentElRef.current
    if (el && translation) applyTranslations(el, translation.segments, autolink)
  }, [translation, displayContent, contentEl])
  useCodeHighlight(contentEl, displayContent, {
    themeLight: settings.codeHighlightThemeLight,
    themeDark: settings.codeHighlightThemeDark,
    guessLanguage: settings.guessCodeLanguage,
  })

  const controls: ReaderControls = {
    entry,
    onClose,
    readabilityOn,
    toggleReadability: () => setReadabilityOn((v) => !v),
    translateOn,
    translating,
    toggleTranslate: () => setTranslateOn((v) => !v),
    hasTranslation: !!translatedContent,
    translationOnly,
    toggleTranslationOnly: () => setTranslationOnly((v) => !v),
  }

  return (
    <div className="@container relative flex h-full min-w-0 flex-col overflow-hidden bg-background">
      {isMobile
        ? <MobileEntryHeader controls={controls} hidden={chromeHidden} />
        : <EntryHeader controls={controls} isAtTop={isAtTop} />}

      <ScrollArea
        className="h-0 flex-1"
        viewportRef={attachScrollEl}
        onViewportScroll={(e) => {
          const top = e.currentTarget.scrollTop
          setIsAtTop(top < 80)
          if (!isMobile) return
          const delta = top - lastScrollTopRef.current
          lastScrollTopRef.current = top
          if (top < 60) setChromeHidden(false)
          else if (delta > 6) setChromeHidden(true)
          else if (delta < -6) setChromeHidden(false)
        }}
      >
        <div
          onClick={(e) => {
            const target = e.target as HTMLElement
            const contentEl = contentElRef.current
            const img = target.closest('img')
            if (img && contentEl?.contains(img)) {
              e.preventDefault()
              setImageZoom(img.src)
              return
            }
            const anchor = target.closest<HTMLAnchorElement>('a[href^="#"]')
            if (anchor && contentEl?.contains(anchor)) {
              e.preventDefault()
              const raw = anchor.getAttribute('href')!.slice(1)
              let id = raw
              try { id = decodeURIComponent(raw) } catch {}
              const dest = id ? contentEl.querySelector(`#${CSS.escape(id)}`) : null
              const scroller = scrollElRef.current
              if (!dest || !scroller) return
              // 不用 scrollIntoView：它也會捲動外層 overflow-hidden 的容器，把版面推歪
              const top = dest.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 24
              scroller.scrollTo({ top, behavior: 'smooth' })
            }
          }}
        >
        {entryQuery.isLoading && <p className="p-8 text-sm text-text-tertiary">{t('lite.reader.loading')}</p>}
        {entry && (
          <motion.div
            key={entryId}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={Spring.presets.smooth}
            className="relative mx-auto mt-1 w-full max-w-[70ch] px-4 max-md:pt-[calc(3.25rem+var(--mobile-top-inset))]">
            <div className="group relative mt-10 block min-w-0 max-md:mt-3">
              <div className="flex flex-col gap-3">
                <a
                  href={entry.url ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block select-text break-words text-[1.7rem] font-bold leading-normal text-text duration-200 hover:opacity-95 max-md:text-[1.45rem] max-md:leading-snug"
                >
                  {entry.title}
                </a>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                  <div className="flex flex-wrap items-center gap-4 text-text-secondary">
                    <div className="flex items-center text-xs font-medium">
                      <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} image={entry.feedImage} size={16} />
                      {entry.feedTitle}
                    </div>
                    {entry.author && (
                      <div className="flex items-center gap-1.5">
                        <UserIcon className="size-4" />
                        <span className="text-xs font-medium">{entry.author}</span>
                      </div>
                    )}
                    {entry.feedKind === 'read_later' ? (
                      <>
                        {entry.originalPublishedAt != null && (
                          <div className="flex items-center gap-1.5" title={t('lite.read_later.original_published')}>
                            <CalendarIcon className="size-4" />
                            <span className="text-xs tabular-nums"><RelativeTime date={entry.originalPublishedAt} /></span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5" title={t('lite.read_later.saved_at')}>
                          <span className="icon-[mingcute--bookmark-line] size-4" />
                          <span className="text-xs tabular-nums"><RelativeTime date={entry.publishedAt} /></span>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <CalendarIcon className="size-4" />
                        <span className="text-xs tabular-nums"><RelativeTime date={entry.publishedAt} /></span>
                      </div>
                    )}
                    {readingMinutes > 0 && (
                      <div className="flex items-center gap-1.5">
                        <span className="icon-[mingcute--time-line] size-4" />
                        <span className="text-xs tabular-nums">{t('lite.reader.reading_minutes', { count: readingMinutes })}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div
              className="mb-32 mt-6 max-w-full cursor-auto select-text max-md:mb-10"
              style={{
                fontSize: settings.contentFontSize,
                lineHeight: settings.contentLineHeight,
              }}
            >
              {readabilityOn && readabilityQuery.isLoading ? (
                <div className="center mt-24 flex flex-col gap-3">
                  <LoadingCircle size="large" className="text-text-tertiary" />
                  <span className="text-center text-sm text-text-secondary">
                    {t('entry_content.fetching_content', { defaultValue: '正在抓取原文並處理' })}
                  </span>
                </div>
              ) : readabilityOn && readabilityQuery.isError ? (
                <div className="center mt-24 flex flex-col items-center gap-3">
                  <span className="icon-[mingcute--warning-line] text-4xl text-red-500" />
                  <span className="text-center text-sm">
                    {t('entry_content.fetching_content_failed', { defaultValue: '原文抓取失敗' })}
                    ：{(readabilityQuery.error as Error).message}
                  </span>
                  <Button variant="outline" onClick={() => setReadabilityOn(false)}>
                    {t('words.back', { ns: 'common', defaultValue: '返回' })}
                  </Button>
                </div>
              ) : displayContent ? (
                <>
                <div
                  key={`${showingReadability ? 'readability' : 'raw'}-${translatedContent ? 'translated' : 'original'}-${settings.codeHighlightThemeLight}-${settings.codeHighlightThemeDark}`}
                  ref={attachContentEl}
                  className={cn(
                    'prose prose-zinc max-w-none dark:prose-invert prose-a:text-accent prose-img:rounded-lg prose-headings:scroll-mt-6',
                    translatedContent && (translationOnly ? 'fl-translation-only' : 'fl-bilingual'),
                  )}
                  style={{ fontSize: 'inherit', lineHeight: 'inherit' }}
                  dangerouslySetInnerHTML={{ __html: displayContent ?? '' }}
                />
                {isShortContent && (
                  <div className="mt-8 flex justify-center">
                    <Button
                      variant="outline"
                      className="px-3 py-1 text-xs font-medium text-text-secondary"
                      onClick={() => setReadabilityOn(true)}
                    >
                      <DocumentIcon className="size-3.5" />
                      {t('lite.reader.fetch_full_content')}
                    </Button>
                  </div>
                )}
                </>
              ) : (
                <p className="text-sm text-text-tertiary">
                  {t('lite.reader.no_full_text_before_icon')}<DocumentIcon className="inline size-3.5 align-[-2px]" />{t('lite.reader.no_full_text_after_icon')}
                  {entry.url && (
                    <a href={entry.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                      {t('lite.reader.read_original')}
                    </a>
                  )}
                </p>
              )}
            </div>
            {!isMobile && <ContainerToc contentEl={contentEl} scrollEl={scrollEl} layout={tocLayout} />}
          </motion.div>
        )}
        </div>
      </ScrollArea>

      {!isMobile && tocLayout === 'edge' && <EdgeToc contentEl={contentEl} scrollEl={scrollEl} />}


      {imageZoom && entry && (() => {
        const photos = entry.media.filter((m) => m.type === 'photo')
        const list = photos.some((m) => m.url === imageZoom)
          ? photos
          : [{ url: imageZoom, type: 'photo' as const }, ...photos]
        return (
          <MediaLightbox
            media={list}
            initialIndex={Math.max(0, list.findIndex((m) => m.url === imageZoom))}
            title={entry.title}
            entryUrl={entry.url}
            onClose={() => setImageZoom(null)}
          />
        )
      })()}
    </div>
  )
}

export function EntryContentPlaceholder() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-1 select-none items-center justify-center px-8">
      <div className="text-center text-text-tertiary">
        <Logo className="mx-auto size-12" />
        <p className="mt-4 text-sm">{t('lite.reader.placeholder')}</p>
        <p className="mt-2 flex items-center justify-center gap-1 text-2xl">
          <Kbd className="font-sans">arrowleft</Kbd>
          <Kbd className="font-sans">arrowright</Kbd>
          <span className="ml-1 text-xs">{t('lite.reader.switch_entry')}</span>
        </p>
      </div>
    </div>
  )
}

export function EntryModal({ entryId, onClose }: { entryId: number; onClose: () => void }) {
  return (
    <DialogShell
      onClose={onClose}
      contentClassName="h-[90vh] w-[calc(100vw-3rem)] max-w-3xl rounded-lg border border-border bg-background shadow-2xl"
    >
      <EntryContent entryId={entryId} onClose={onClose} detectShortContent={false} />
    </DialogShell>
  )
}
