// 對應 Folo modules/entry-content：header（3.25rem 動作列）+ EntryTitle + 內文 + Readability
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useQuery } from '@tanstack/react-query'
import { api, proxyContentImages } from '@/api'
import { nav } from '@/lib/nav'
import { autolink } from '@/lib/autolink'
import { useSettings } from '@/atoms/settings'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { RelativeTime } from '@/components/ui/datetime'
import {
  CalendarIcon, CloseIcon, DocumentFillIcon, DocumentIcon, FoloLogo, StarIcon, UserIcon,
} from '@/components/icons'
import { DialogShell } from '@/components/ui/modal'
import { DropdownMenu, type MenuItem } from '@/components/ui/context-menu'
import { ActionButton } from '@/components/ui/button/action-button'
import { Button } from '@/components/ui/button'
import { LoadingCircle } from '@/components/ui/loading'
import { useTranslation } from 'react-i18next'
import { useEntryActions } from '@/modules/command/entry-actions'
import { MediaLightbox } from '@/components/ui/media/MediaLightbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Kbd } from '@/components/ui/kbd'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { Spring } from '@/constants/spring'
import { ContainerToc } from './ContainerToc'
import { CustomizeToolbarModal, FontZoomIcon } from '@/modules/customize-toolbar/modal'

export function EntryContent({ entryId, onClose }: { entryId: number; onClose: () => void }) {
  const { t } = useTranslation()
  const { settings, set } = useSettings()
  const scrollElRef = useRef<HTMLDivElement | null>(null)
  // TOC / 閱讀進度需要在元素掛載後重新渲染，故同時存進 state（callback-ref 模式）
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const attachScrollEl = useCallback((el: HTMLDivElement | null) => {
    scrollElRef.current = el
    setScrollEl(el)
  }, [])
  const [readabilityOn, setReadabilityOn] = useState(false)
  const [showCustomizeToolbar, setShowCustomizeToolbar] = useState(false)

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
  const { getAction } = useEntryActions()
  const [isAtTop, setIsAtTop] = useState(true)
  const [imageZoom, setImageZoom] = useState<string | null>(null)

  /* 內文寬度可拖拉（0 = 預設 clamp(45ch,60vw,65ch)），存本機 */
  const [contentWidth, setContentWidth] = useState<number>(
    () => Number(localStorage.getItem('folo-lite:contentWidth')) || 0,
  )
  const contentBoxRef = useRef<HTMLDivElement | null>(null)
  const measureRef = useRef<HTMLDivElement | null>(null)
  const startWidthDrag = (side: 1 | -1) => (e: React.PointerEvent) => {
    e.preventDefault()
    const box = contentBoxRef.current
    if (!box) return
    const startX = e.clientX
    const startW = box.getBoundingClientRect().width
    // 下限 = 預設 clamp(45ch,60vw,65ch) 在當前視窗的寬度（只能加寬，不能窄於預設）
    const defaultW = measureRef.current?.offsetWidth ?? 420
    let latest = startW
    const onMove = (ev: PointerEvent) => {
      // 內容置中，拖一側時寬度對稱變化（×2）
      const max = (scrollElRef.current?.clientWidth ?? 1200) - 48
      latest = Math.min(Math.max(Math.round(startW + side * (ev.clientX - startX) * 2), defaultW), max)
      setContentWidth(latest)
    }
    const onUp = () => {
      localStorage.setItem('folo-lite:contentWidth', String(latest))
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }
  const resetWidth = () => {
    setContentWidth(0)
    localStorage.removeItem('folo-lite:contentWidth')
  }

  /* ↑↓ 捲動內文用 */
  useEffect(() => {
    nav.readerEl = scrollElRef.current
    return () => { nav.readerEl = null }
  })
  useEffect(() => setReadabilityOn(false), [entryId])
  // 對應 Folo modules/entry-content/EntryContent.tsx:117-129：切文章時閱讀區捲回頂端
  useEffect(() => {
    const el = scrollElRef.current
    if (el) el.scrollTop = 0
  }, [entryId])
  // 對應 Folo 的 ReadabilityAutoToggleEffect：來源沒給全文時自動抓取一次
  useEffect(() => {
    if (entryQuery.data && !entryQuery.data.content) setReadabilityOn(true)
  }, [entryQuery.data])

  const entry = entryQuery.data
  const rawContent = readabilityOn && readabilityQuery.data
    ? readabilityQuery.data.content
    : entry?.content
  // IG/FB CDN 圖片（CORP 擋跨站嵌入）換成 /api/img 同源代理；純文字網址補成可點的 <a>
  const displayContent = useMemo(
    () => (rawContent ? autolink(proxyContentImages(rawContent)) : rawContent),
    [rawContent],
  )
  // 預估閱讀時間：內文純文字長度估算（中文每分鐘 500 字），<200 字不顯示
  const readingMinutes = useMemo(() => {
    if (!displayContent) return 0
    const div = document.createElement('div')
    div.innerHTML = displayContent
    const chars = (div.textContent ?? '').replace(/\s+/g, '').length
    return chars < 200 ? 0 : Math.max(1, Math.round(chars / 500))
  }, [displayContent])

  /* 程式碼高亮（shiki，A6）：lang 缺失時用 flourite 猜測（guessCodeLanguage） */
  const contentElRef = useRef<HTMLDivElement | null>(null)
  // 內文元素也存進 state：TOC 要在內文掛載後掃描 h1–h6
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null)
  const attachContentEl = useCallback((el: HTMLDivElement | null) => {
    contentElRef.current = el
    setContentEl(el)
  }, [])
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
            copyBtn.className = 'absolute right-2 top-2 z-[1] flex size-7 items-center justify-center rounded-md bg-black/30 text-white/80 opacity-0 backdrop-blur transition-opacity duration-200 group-hover/code:opacity-100 hover:bg-black/50'
            copyBtn.innerHTML = '<span class="icon-[mingcute--copy-line] size-3.5"></span>'
            copyBtn.title = '複製程式碼'
            copyBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(text)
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
  }, [displayContent, settings.codeHighlightThemeLight, settings.codeHighlightThemeDark, settings.guessCodeLanguage])

  return (
    <div className="@container flex h-full min-w-0 flex-col overflow-hidden bg-background">
      {/* AIEntryHeader：h-top-header = 3.25rem */}
      <nav className="relative z-10 flex h-[3.25rem] w-full shrink-0 items-center justify-between gap-3 bg-background px-4">
        {/* EntryHeaderBreadcrumb：預設顯示 feed 名，捲動後淡入文章標題 */}
        <div className="flex min-w-0 flex-1 items-center gap-1 truncate leading-tight text-text-secondary">
          <button
            onClick={onClose}
            title="關閉 (Esc)"
            className="inline-flex shrink-0 items-center rounded-full bg-transparent p-2 text-text-secondary hover:bg-fill hover:text-text"
          >
            <CloseIcon className="size-5" />
          </button>
          {/* 對應 Folo EntryHeaderBreadcrumb（精簡）：feed 段恆常顯示，文章標題段捲動後淡入（恆掛載） */}
          {entry && (
            <>
              <span className="min-w-0 max-w-[40vw] shrink-0 truncate px-1.5 py-0.5 text-sm" title={entry.feedTitle}>
                {entry.feedTitle}
              </span>
              <span
                aria-hidden={isAtTop}
                className={cn(
                  'flex min-w-0 items-center gap-1 transition-opacity duration-200',
                  isAtTop ? 'opacity-0' : 'opacity-100',
                )}
              >
                <span className="icon-[mingcute--line-line] size-4 shrink-0 rotate-[-25deg] text-text-tertiary" />
                <span className="min-w-0 truncate px-1.5 py-0.5 text-sm text-text" title={entry.title}>
                  {entry.title}
                </span>
              </span>
            </>
          )}
        </div>
        <div className="relative flex shrink-0 items-center justify-end gap-2">
          {entry && (
            <>
              {/* 工具欄按鈕依 settings.toolbarMain 排序（A1 自訂工具欄） */}
              {settings.toolbarMain.map((id) => {
                if (id === 'zoomIn' || id === 'zoomOut') {
                  const delta = id === 'zoomIn' ? 2 : -2
                  const next = Math.min(24, Math.max(12, settings.contentFontSize + delta))
                  return (
                    <ActionButton
                      key={id}
                      tooltip={`${id === 'zoomIn' ? '放大' : '縮小'}內文字體（${settings.contentFontSize}px）`}
                      icon={<FontZoomIcon dir={id === 'zoomIn' ? 'in' : 'out'} />}
                      onClick={() => set('contentFontSize', next)}
                    />
                  )
                }
                if (id === 'readability') {
                  return (
                    <ActionButton
                      key={id}
                      tooltip={t('entry_content.readability', { defaultValue: '易讀性檢視' })}
                      icon={readabilityOn
                        ? <DocumentFillIcon className="size-4 text-accent" />
                        : <DocumentIcon className="size-4" />}
                      onClick={() => setReadabilityOn((v) => !v)}
                    />
                  )
                }
                const action = getAction(id)
                if (!action || (action.available && !action.available(entry))) return null
                const isStarred = id === 'star' && !!entry.starred
                return (
                  <ActionButton
                    key={id}
                    tooltip={action.label}
                    shortcut={action.shortcut}
                    icon={isStarred
                      ? <StarIcon className="size-4 text-orange-500" />
                      : (action.getIcon?.(entry) ?? action.icon)}
                    onClick={() => {
                      action.run(entry)
                      if (id === 'markUnread') onClose()
                    }}
                  />
                )
              })}
              {/* ⋯ 更多選單（照 Folo MoreActions：toolbarMore 項目 + 分隔線 + 自訂工具欄） */}
              <DropdownMenu
                items={[
                  ...settings.toolbarMore
                    .map((id): MenuItem | null => {
                      // readability / zoomIn / zoomOut 是閱讀面板的特殊動作，不在 entry-actions registry
                      if (id === 'readability') {
                        return {
                          label: t('entry_content.readability', { defaultValue: '易讀性檢視' }),
                          icon: readabilityOn ? 'icon-[mingcute--document-fill]' : 'icon-[mingcute--document-line]',
                          onClick: () => setReadabilityOn((v) => !v),
                        }
                      }
                      if (id === 'zoomIn' || id === 'zoomOut') {
                        const delta = id === 'zoomIn' ? 2 : -2
                        return {
                          label: id === 'zoomIn' ? '放大內文字體' : '縮小內文字體',
                          icon: <FontZoomIcon dir={id === 'zoomIn' ? 'in' : 'out'} />,
                          onClick: () => set('contentFontSize', Math.min(24, Math.max(12, settings.contentFontSize + delta))),
                        }
                      }
                      const a = getAction(id)
                      if (!a || (a.available && !a.available(entry))) return null
                      return { label: a.label, icon: a.getIcon?.(entry) ?? a.icon, shortcut: a.shortcut, danger: a.danger, onClick: () => a.run(entry) }
                    })
                    .filter((x): x is MenuItem => !!x),
                  { type: 'separator' },
                  {
                    label: t('customizeToolbar.title', { ns: 'settings', defaultValue: '自訂工具欄' }),
                    icon: 'icon-[mingcute--settings-7-line]',
                    onClick: () => setShowCustomizeToolbar(true),
                  },
                ]}
              >
                <button className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text">
                  <span className="icon-[mingcute--more-1-line] size-4" />
                </button>
              </DropdownMenu>
            </>
          )}
        </div>
      </nav>

      <ScrollArea
        className="h-0 flex-1"
        viewportRef={attachScrollEl}
        onViewportScroll={(e) => setIsAtTop(e.currentTarget.scrollTop < 80)}
      >
        <div
          onClick={(e) => {
            // 內文圖片點擊放大（對應 Folo 的 image zoom）
            const img = (e.target as HTMLElement).closest('img')
            if (img && contentElRef.current?.contains(img)) {
              e.preventDefault()
              setImageZoom(img.src)
            }
          }}
        >
        {entryQuery.isLoading && <p className="p-8 text-sm text-text-tertiary">載入中…</p>}
        {entry && (
          <motion.div
            key={entryId}
            ref={contentBoxRef}
            // 對應 Folo EntryContent 的進場動畫：y 30→0、Spring.presets.smooth
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={Spring.presets.smooth}
            style={contentWidth ? { maxWidth: contentWidth } : undefined}
            className={clsx(
              'group/content relative mx-auto mt-1 w-full px-4',
              !contentWidth && 'max-w-[clamp(45ch,60vw,65ch)]',
            )}>
            {/* 內文寬度把手（hover 內文才浮現；拖拉調整、雙擊還原預設） */}
            {([-1, 1] as const).map((side) => (
              <div
                key={side}
                onPointerDown={startWidthDrag(side)}
                onDoubleClick={resetWidth}
                title="拖拉調整內文寬度（雙擊還原）"
                className={clsx(
                  'group/handle absolute inset-y-0 z-10 flex w-4 cursor-ew-resize justify-center',
                  side === -1 ? '-left-2' : '-right-2',
                )}
              >
                <div className="w-[2px] rounded bg-transparent transition-colors duration-200 group-hover/handle:bg-gray-400 group-active/handle:!bg-accent dark:group-hover/handle:bg-neutral-500" />
              </div>
            ))}
            {/* 隱形量測元素：取得預設 clamp 寬度作為拖拉下限 */}
            <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0 mx-auto h-0 w-full max-w-[clamp(45ch,60vw,65ch)]" />
            {/* EntryTitle */}
            <div className="group relative mt-10 block min-w-0">
              <div className="flex flex-col gap-3">
                <a
                  href={entry.url ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block select-text break-words text-[1.7rem] font-bold leading-normal text-text duration-200 hover:opacity-95"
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
                    <div className="flex items-center gap-1.5">
                      <CalendarIcon className="size-4" />
                      <span className="text-xs tabular-nums"><RelativeTime date={entry.publishedAt} /></span>
                    </div>
                    {/* 預估閱讀時間（對應 Folo EntryTitle 的 estimated reading time） */}
                    {readingMinutes > 0 && (
                      <div className="flex items-center gap-1.5">
                        <span className="icon-[mingcute--time-line] size-4" />
                        <span className="text-xs tabular-nums">{readingMinutes} 分鐘</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            {/* 內文（字級/行高/字體來自設定） */}
            <div
              className="mb-32 mt-6 max-w-full cursor-auto select-text"
              style={{
                fontSize: settings.contentFontSize,
                lineHeight: settings.contentLineHeight,
                fontFamily: settings.readerFontFamily === 'inherit' ? undefined : settings.readerFontFamily,
              }}
            >
              {/* Readability 三態（對應 Folo components/entry-content/ReadabilityNotice.tsx） */}
              {readabilityOn && readabilityQuery.isLoading ? (
                <div className="center mt-24 flex flex-col gap-3">
                  <LoadingCircle size="large" className="text-text-tertiary" />
                  <span className="text-center text-sm text-text-secondary">
                    {t('entry_content.fetching_content', { defaultValue: '正在抓取原文全文…' })}
                  </span>
                </div>
              ) : readabilityOn && readabilityQuery.isError ? (
                <div className="center mt-24 flex flex-col items-center gap-3">
                  <span className="icon-[mingcute--warning-line] text-4xl text-red-500" />
                  <span className="text-center text-sm">
                    {t('entry_content.fetching_content_failed', { defaultValue: '全文抓取失敗' })}
                    ：{(readabilityQuery.error as Error).message}
                  </span>
                  <Button variant="outline" onClick={() => setReadabilityOn(false)}>
                    {t('words.back', { ns: 'common', defaultValue: '返回' })}
                  </Button>
                </div>
              ) : displayContent ? (
                <>
                {/* 成功顯示替代內容時的藍色資訊條 */}
                {readabilityOn && readabilityQuery.data && (
                  <p className="mb-4 flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50/30 p-3 text-sm text-blue-700 shadow-sm dark:border-blue-800/30 dark:bg-blue-900/10 dark:text-blue-300">
                    <span className="icon-[mingcute--information-line] shrink-0 self-baseline text-lg" />
                    <span className="grow">
                      {t('entry_content.readability_notice', { defaultValue: '正在顯示自動抓取的全文' })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReadabilityOn(false)}
                      className="shrink-0 underline underline-offset-2 hover:opacity-80"
                    >
                      返回原始內容
                    </button>
                  </p>
                )}
                <div
                  // key 含 readability 狀態與程式碼主題：切換時重掛，讓 TOC 重掃、shiki 重新上色
                  // （shiki 高亮後的區塊標了 data-highlighted 不會重跑，換主題需要重建 DOM）
                  key={`${readabilityOn && readabilityQuery.data ? 'readability' : 'raw'}-${settings.codeHighlightThemeLight}-${settings.codeHighlightThemeDark}`}
                  ref={attachContentEl}
                  className="prose prose-zinc max-w-none dark:prose-invert prose-a:text-accent prose-img:rounded-lg prose-headings:scroll-mt-24"
                  style={{ fontSize: 'inherit', lineHeight: 'inherit' }}
                  dangerouslySetInnerHTML={{ __html: displayContent }}
                />
                </>
              ) : (
                <p className="text-sm text-text-tertiary">
                  這個來源沒有提供全文，可按上方 <DocumentIcon className="inline size-3.5 align-[-2px]" /> 抓取原文，或
                  {entry.url && (
                    <a href={entry.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                      直接閱讀原文 ↗
                    </a>
                  )}
                </p>
              )}
            </div>
            {/* TOC + 閱讀進度（Folo ContainerToc）：面板 ≥770px 才顯示，貼在內文右外側 */}
            <ContainerToc contentEl={contentEl} scrollEl={scrollEl} />
          </motion.div>
        )}
        </div>
      </ScrollArea>

      {showCustomizeToolbar && <CustomizeToolbarModal onClose={() => setShowCustomizeToolbar(false)} />}

      {imageZoom && entry && (() => {
        // media / index / onIndexChange 必須用同一份清單，否則點到不在 entry.media 裡的內文圖時
        // （清單多墊了一張）換頁索引會對不上、跳過第一張
        const photos = entry.media.filter((m) => m.type === 'photo')
        const list = photos.some((m) => m.url === imageZoom)
          ? photos
          : [{ url: imageZoom, type: 'photo' as const }, ...photos]
        return (
          <MediaLightbox
            media={list}
            index={Math.max(0, list.findIndex((m) => m.url === imageZoom))}
            title={entry.title}
            entryUrl={entry.url}
            onIndexChange={(i) => { if (list[i]) setImageZoom(list[i].url) }}
            onClose={() => setImageZoom(null)}
          />
        )
      })()}
    </div>
  )
}

/* 對應 Folo 的 EntryContentPlaceholder（AI 面板換成快捷鍵提示） */
export function EntryContentPlaceholder() {
  return (
    <div className="flex flex-1 select-none items-center justify-center px-8">
      <div className="text-center text-text-tertiary">
        <FoloLogo className="mx-auto size-12" />
        <p className="mt-4 text-sm">選一篇文章開始閱讀</p>
        <p className="mt-2 flex items-center justify-center gap-1 text-2xl">
          <Kbd className="font-sans">arrowleft</Kbd>
          <Kbd className="font-sans">arrowright</Kbd>
          <span className="ml-1 text-xs">切換文章</span>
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
      <EntryContent entryId={entryId} onClose={onClose} />
    </DialogShell>
  )
}
