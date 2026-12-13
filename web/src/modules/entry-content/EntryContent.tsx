// 對應 Folo modules/entry-content：header（3.25rem 動作列）+ EntryTitle + 內文 + Readability
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, proxyContentImages } from '@/api'
import { nav } from '@/lib/nav'
import { autolink } from '@/lib/autolink'
import { useSettings } from '@/atoms/settings'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import {
  CalendarIcon, DocumentIcon, FoloLogo, UserIcon,
} from '@/components/icons'
import { DialogShell } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { LoadingCircle } from '@/components/ui/loading'
import { useTranslation } from 'react-i18next'
import { MediaLightbox } from '@/components/ui/media/MediaLightbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Kbd } from '@/components/ui/kbd'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { ContainerToc, EdgeToc, useTocLayout } from './ContainerToc'
import { applyTranslations, translationQueryOptions, type TranslationSource } from '@/lib/translation'
import { useMobile } from '@/hooks/useMobile'
import { EntryHeader } from './entry-header'
import { MobileEntryHeader, useEntrySwipe } from './mobile-reader'
import type { ReaderControls } from './reader-actions'

/** 顯示文字少於這個字數就當成摘要，在內文底部提示可以取得完整內容 */
const SHORT_CONTENT_CHARS = 300

export function EntryContent({ entryId, onClose, detectShortContent = true }: {
  entryId: number
  onClose: () => void
  /** 是否在短條目底部提示取得完整內容。社群貼文、圖片本來就短，覆蓋層閱讀器不提示 */
  detectShortContent?: boolean
}) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const isMobile = useMobile()
  const scrollElRef = useRef<HTMLDivElement | null>(null)
  // TOC / 閱讀進度需要在元素掛載後重新渲染，故同時存進 state（callback-ref 模式）
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const attachScrollEl = useCallback((el: HTMLDivElement | null) => {
    scrollElRef.current = el
    setScrollEl(el)
  }, [])
  // 手機：左右滑動換篇（取代原本左下角的上一篇／下一篇按鈕）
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
  /* 翻譯：跟全文模式一樣每篇重設。畫面顯示哪一份內容（RSS／全文）就翻哪一份 */
  const [translateOn, setTranslateOn] = useState(false)
  const defaultTranslationOnly = settings.translation.displayMode === 'translation-only'
  const [translationOnly, setTranslationOnly] = useState(defaultTranslationOnly)
  const showingReadability = readabilityOn && !!readabilityQuery.data
  const translationSource: TranslationSource = showingReadability ? 'readability' : 'content'
  const queryClient = useQueryClient()
  const translationOptions = translationQueryOptions(queryClient, entryId, translationSource, settings.translation.targetLang)
  const translationQuery = useQuery({
    ...translationOptions,
    // 全文還在抓或抓失敗時先不翻，不然會先翻一次 RSS 內容
    enabled: translateOn && (!readabilityOn || showingReadability),
  })
  const translating = translateOn && translationQuery.isFetching
  // 翻譯是串流：先拿到骨架（原文，段落標了 data-fl-seg），譯文陸續進 translation.segments，由下面的 layout effect 插進 DOM
  const translation = translateOn ? translationQuery.data : undefined
  const translatedContent = translation?.skeleton
  // 失敗就關掉翻譯，並清掉這筆快取：留著錯誤狀態的話，下次再按會立刻又被這裡關掉，沒機會重試
  useEffect(() => {
    if (!translateOn || !translationQuery.error) return
    toast.error(t('lite.reader.translate_failed', { message: (translationQuery.error as Error).message }))
    setTranslateOn(false)
    queryClient.removeQueries({ queryKey: translationOptions.queryKey, exact: true })
  }, [translateOn, translationQuery.error]) // eslint-disable-line react-hooks/exhaustive-deps

  const [isAtTop, setIsAtTop] = useState(true)
  /* 手機版：往下捲時把 header 收起來、往上捲再叫回來（對應 Folo App EntryNavigationHeader） */
  const [chromeHidden, setChromeHidden] = useState(false)
  const lastScrollTopRef = useRef(0)
  useEffect(() => { setChromeHidden(false) }, [entryId])

  const [imageZoom, setImageZoom] = useState<string | null>(null)

  /* ↑↓ 捲動內文用 */
  useEffect(() => {
    nav.readerEl = scrollElRef.current
    return () => { nav.readerEl = null }
  })
  // 換條目時重設全文模式與翻譯。故意只依賴 entryId：改設定時不要把正在看的這篇關掉
  useEffect(() => {
    setReadabilityOn(false)
    setTranslateOn(false)
    setTranslationOnly(defaultTranslationOnly)
  }, [entryId]) // eslint-disable-line react-hooks/exhaustive-deps
  // 對應 Folo modules/entry-content/EntryContent.tsx:117-129：切文章時閱讀區捲回頂端
  useEffect(() => {
    const el = scrollElRef.current
    if (el) el.scrollTop = 0
  }, [entryId])
  // 對應 Folo 的 ReadabilityAutoToggleEffect：來源沒給全文、或 feed 設定了自動抓取時，自動開全文模式
  useEffect(() => {
    const e = entryQuery.data
    if (e && (!e.content || (e.feedAutoReadability && e.url))) setReadabilityOn(true)
    // feed 設定了自動翻譯就直接開翻譯；全文模式還在抓時，翻譯 query 會等全文到了才送
    if (e?.feedAutoTranslate) setTranslateOn(true)
  }, [entryQuery.data])

  const entry = entryQuery.data
  const baseContent = showingReadability ? readabilityQuery.data!.content : entry?.content
  const rawContent = translatedContent ?? baseContent
  // IG/FB CDN 圖片（CORP 擋跨站嵌入）換成 /api/img 同源代理；純文字網址補成可點的 <a>
  const displayContent = useMemo(
    () => (rawContent ? autolink(proxyContentImages(rawContent)) : rawContent),
    [rawContent],
  )
  // React 19 比對的是 { __html } 物件本身，每次 render 給新物件就會重設 innerHTML，
  // 把 TOC 抓到的標題、shiki 上色和複製鈕全部洗掉；所以物件也要 memo
  const contentHtml = useMemo(() => ({ __html: displayContent ?? '' }), [displayContent])
  // 內文實際顯示的字數：去掉 HTML 標籤與空白，只算看得到的文字。用翻譯前的內容算，譯文不重複計
  const textLength = useMemo(() => {
    if (!baseContent) return 0
    // 用 DOMParser 不用 div.innerHTML：後者會真的去載入內文每一張圖（還沒經過代理、追蹤像素也會觸發）
    const doc = new DOMParser().parseFromString(baseContent, 'text/html')
    return (doc.body.textContent ?? '').replace(/\s+/g, '').length
  }, [baseContent])
  // 預估閱讀時間（中文每分鐘 500 字），<200 字不顯示
  const readingMinutes = textLength < 200 ? 0 : Math.max(1, Math.round(textLength / 500))
  // 有些 Feed 只給摘要，要讀者回原網站；這種短條目在底部提示可以用 Readability 抓全文。
  // 內容完全空白時上面的 effect 已經自動抓了，不用提示
  const isShortContent = detectShortContent && !readabilityOn && !!entry?.url
    && textLength > 0 && textLength < SHORT_CONTENT_CHARS

  /* 程式碼高亮（shiki，A6）：lang 缺失時用 flourite 猜測（guessCodeLanguage） */
  const contentElRef = useRef<HTMLDivElement | null>(null)
  // 內文元素也存進 state：TOC 要在內文掛載後掃描 h1–h6
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null)
  const attachContentEl = useCallback((el: HTMLDivElement | null) => {
    contentElRef.current = el
    setContentEl(el)
  }, [])
  const tocLayout = useTocLayout(scrollEl, contentEl)
  // 串流進來的譯文直接插進已顯示的內文，不重設 innerHTML（圖片、程式碼高亮、捲動位置都不受影響）。
  // contentHtml／contentEl 也列為依賴：內文重新掛載（例如換程式碼主題）後要整批重插
  useLayoutEffect(() => {
    const el = contentElRef.current
    if (el && translation) applyTranslations(el, translation.segments, autolink)
  }, [translation, contentHtml, contentEl])
  useEffect(() => {
    if (!displayContent) return
    const el = contentElRef.current
    if (!el) return
    let cancelled = false
    ;(async () => {
      const blocks = [...el.querySelectorAll('pre > code')]
      if (!blocks.length) return
      const { codeToHtml } = await import('shiki')
      for (const code of blocks) {
        if (cancelled) return
        const pre = code.parentElement
        if (!pre || pre.getAttribute('data-highlighted')) continue
        const text = code.textContent ?? ''
        let lang = /language-([\w-]+)/.exec(code.className)?.[1]
        if (!lang && settings.guessCodeLanguage && text.length > 20) {
          const { default: flourite } = await import('flourite')
          const guess = flourite(text, { shiki: true }).language
          if (guess && guess !== 'unknown') lang = guess
        }
        try {
          const html = await codeToHtml(text, {
            lang: lang ?? 'text',
            themes: { light: settings.codeHighlightThemeLight, dark: settings.codeHighlightThemeDark },
          })
          if (cancelled) return
          const wrapper = document.createElement('div')
          wrapper.innerHTML = html
          const next = wrapper.firstElementChild as HTMLElement | null
          if (next) {
            next.setAttribute('data-highlighted', 'true')
            // 程式碼塊右上角複製鈕（對應 Folo HTML renderer 的 code block 增強）
            const holder = document.createElement('div')
            holder.className = 'group/code relative'
            const copyBtn = document.createElement('button')
            copyBtn.className = 'absolute right-2 top-2 z-[1] flex size-7 items-center justify-center rounded-md bg-black/30 text-white/80 opacity-0 backdrop-blur transition-opacity duration-200 group-hover/code:opacity-100 hover:bg-black/50 pointer-coarse:opacity-100'
            copyBtn.innerHTML = '<span class="icon-[mingcute--copy-line] size-3.5"></span>'
            copyBtn.title = t('lite.reader.copy_code')
            copyBtn.addEventListener('click', async () => {
              // 複製失敗（非安全來源、權限被拒）就不要亮打勾
              try { await navigator.clipboard.writeText(text) } catch { return }
              copyBtn.innerHTML = '<span class="icon-[mingcute--check-line] size-3.5"></span>'
              setTimeout(() => { copyBtn.innerHTML = '<span class="icon-[mingcute--copy-line] size-3.5"></span>' }, 1500)
            })
            holder.append(next, copyBtn)
            pre.replaceWith(holder)
          }
        } catch { /* 不支援的語言略過 */ }
      }
    })()
    return () => { cancelled = true }
  }, [displayContent, settings.codeHighlightThemeLight, settings.codeHighlightThemeDark, settings.guessCodeLanguage, t])

  /* header 需要的狀態與操作（桌面 EntryHeader／手機 MobileEntryHeader 共用） */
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
          // 靠近頂端一律顯示；其他時候依捲動方向，忽略慣性尾巴的小抖動
          if (top < 60) setChromeHidden(false)
          else if (delta > 6) setChromeHidden(true)
          else if (delta < -6) setChromeHidden(false)
        }}
      >
        <div
          onClick={(e) => {
            // 內文圖片點擊放大（對應 Folo 的 image zoom）
            const target = e.target as HTMLElement
            const contentEl = contentElRef.current
            const img = target.closest('img')
            if (img && contentEl?.contains(img)) {
              e.preventDefault()
              setImageZoom(img.src)
              return
            }
            // 文內錨點（後端把 href 改寫成 #entry-<id>）：路由用的是 path，
            // 不能讓瀏覽器改 hash，自己在內文裡找目標捲過去
            const anchor = target.closest<HTMLAnchorElement>('a[href^="#"]')
            if (anchor && contentEl?.contains(anchor)) {
              e.preventDefault()
              const raw = anchor.getAttribute('href')!.slice(1)
              let id = raw
              try { id = decodeURIComponent(raw) } catch { /* 編碼壞掉就照原字串找 */ }
              const dest = id ? contentEl.querySelector(`#${CSS.escape(id)}`) : null
              const scroller = scrollElRef.current
              if (!dest || !scroller) return
              // 不用 scrollIntoView：它也會捲動外層 overflow-hidden 的容器，把版面推歪
              // 跟 TOC 跳轉一樣在上方留 24px（prose-headings:scroll-mt-6）
              const top = dest.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 24
              scroller.scrollTo({ top, behavior: 'smooth' })
            }
          }}
        >
        {entryQuery.isLoading && <p className="p-8 text-sm text-text-tertiary">{t('lite.reader.loading')}</p>}
        {entry && (
          <motion.div
            key={entryId}
            // 對應 Folo EntryContent 的進場動畫：y 30→0、Spring.presets.smooth
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={Spring.presets.smooth}
            // 內文寬度跟著 panel 走，上限 70ch（中文約 35 字／行）維持寬螢幕的可讀性
            className="relative mx-auto mt-1 w-full max-w-[70ch] px-4 max-md:pt-[calc(3.25rem+var(--mobile-top-inset))]">
            {/* EntryTitle */}
            <div className="group relative mt-10 block min-w-0">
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
                        {/* 稍後閱讀：publishedAt 是加入清單的時間，原文發布時間另外顯示（抓不到就不顯示） */}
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
                    {/* 預估閱讀時間（對應 Folo EntryTitle 的 estimated reading time） */}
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
            {/* 內文（字級/行高來自設定；字體固定跟介面一樣用 SN Pro） */}
            <div
              className="mb-32 mt-6 max-w-full cursor-auto select-text max-md:mb-10"
              style={{
                fontSize: settings.contentFontSize,
                lineHeight: settings.contentLineHeight,
              }}
            >
              {/* Readability 三態（對應 Folo components/entry-content/ReadabilityNotice.tsx） */}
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
                  // key 含 readability 狀態與程式碼主題：切換時重掛，讓 TOC 重掃、shiki 重新上色
                  // （shiki 高亮後的區塊標了 data-highlighted 不會重跑，換主題需要重建 DOM）
                  key={`${showingReadability ? 'readability' : 'raw'}-${translatedContent ? 'translated' : 'original'}-${settings.codeHighlightThemeLight}-${settings.codeHighlightThemeDark}`}
                  ref={attachContentEl}
                  // 譯文的顯示方式只靠 class 切換，不重新翻；TOC 會監聽 class 變化重新抓標題
                  className={cn(
                    'prose prose-zinc max-w-none dark:prose-invert prose-a:text-accent prose-img:rounded-lg prose-headings:scroll-mt-6',
                    translatedContent && (translationOnly ? 'fl-translation-only' : 'fl-bilingual'),
                  )}
                  style={{ fontSize: 'inherit', lineHeight: 'inherit' }}
                  dangerouslySetInnerHTML={contentHtml}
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
            {/* TOC + 閱讀進度（Folo ContainerToc）：內文右側放得下才顯示，貼在內文右外側。
                手機不顯示目錄（Folo App 也沒有） */}
            {!isMobile && <ContainerToc contentEl={contentEl} scrollEl={scrollEl} layout={tocLayout} />}
          </motion.div>
        )}
        </div>
      </ScrollArea>

      {/* 放不下目錄時改成滑鼠移到右緣浮出 */}
      {!isMobile && tocLayout === 'edge' && <EdgeToc contentEl={contentEl} scrollEl={scrollEl} />}


      {imageZoom && entry && (() => {
        // media / initialIndex 必須用同一份清單，否則點到不在 entry.media 裡的內文圖時
        // （清單多墊了一張）換頁索引會對不上、跳過第一張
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

/* 對應 Folo 的 EntryContentPlaceholder（AI 面板換成快捷鍵提示） */
export function EntryContentPlaceholder() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-1 select-none items-center justify-center px-8">
      <div className="text-center text-text-tertiary">
        <FoloLogo className="mx-auto size-12" />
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

/* 寬模式（SocialMedia / Pictures）用的覆蓋層閱讀器（Radix Dialog） */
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
