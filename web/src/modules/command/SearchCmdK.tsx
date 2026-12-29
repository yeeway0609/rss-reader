// 對應 Folo modules/panel/cmdk.tsx（含 cmdk.module.css 的 status-bar / content-visually）
// 版面照 Folo：800×600 面板、無圖示的大字輸入列、掃描線、ScrollArea 包 Command.List、
// 單行結果列（::before 做 hover/選取底色）、底部「搜尋類型 + 結果數」列。
// 差異：Folo 用 Fuse.js 查瀏覽器端本地 DB，這裡打後端 /api/search。
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Command } from 'cmdk'
import { useTranslation } from 'react-i18next'
import { api, type Feed, type SearchEntry, type SearchResult } from '@/api'
import { cn } from '@/lib/cn'
import { nav } from '@/lib/nav'
import { useInputComposition } from '@/hooks/useInputComposition'
import { FeedIcon } from '@/modules/feed/feed-icon'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select } from '@/components/ui/select'
import { Tooltip } from '@/components/ui/tooltip'
import { PaperIcon, RssIcon, SadIcon, SearchIcon } from '@/components/icons'

const EMPTY: SearchResult = { entries: [], feeds: [] }
const NO_ENTRIES: SearchResult['entries'] = []
const NO_FEEDS: SearchResult['feeds'] = []

/* Folo 的分頁渲染（pageSize 16）：後端已限量 50 筆，這裡沿用同樣的漸進渲染避免一次塞滿列表 */
const PAGE_SIZE = 16

type SearchType = 'all' | 'entry' | 'feed'


export function SearchCmdK({ onClose, onSelectEntry, onSelectFeed }: {
  onClose: () => void
  onSelectEntry: (entry: SearchEntry) => void
  onSelectFeed: (feed: Feed) => void
}) {
  const { t } = useTranslation()
  const typeOptions: { value: SearchType; label: string }[] = [
    { value: 'all', label: t('search.options.all') },
    { value: 'entry', label: t('search.options.entry') },
    { value: 'feed', label: 'Feed' },
  ]
  const [keyword, setKeyword] = useState('')
  const [result, setResult] = useState<SearchResult>(EMPTY)
  const [type, setType] = useState<SearchType>('all')
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(false)
  const [, startTransition] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  /* modal 開啟期間掛起全域清單快速鍵（j/k/s/m 等），不然打字會觸發 */
  useEffect(() => {
    nav.overlayCount++
    return () => { nav.overlayCount-- }
  }, [])

  useEffect(() => { inputRef.current?.focus() }, [])

  /* 送出查詢：debounce 200ms，換字時中止前一個請求（避免舊結果蓋掉新結果） */
  useEffect(() => {
    const q = keyword.trim()
    if (!q) {
      setResult(EMPTY)
      setLoading(false)
      return
    }
    setLoading(true)
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api.search(q, controller.signal)
        .then((res) => startTransition(() => {
          setResult(res)
          setPage(0)
          if (listRef.current) listRef.current.scrollTop = 0
        }))
        .catch((err) => {
          if (err?.name !== 'AbortError') setResult(EMPTY)
        })
        // 中止是因為使用者又打了字，下一輪 effect 會自己把 loading 設回 true
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [keyword])

  const { onCompositionStart, onCompositionEnd, isCompositionRef } = useInputComposition<HTMLInputElement>({})

  /* 照 Folo：方向鍵與 Enter 交給 cmdk，其餘按鍵一律把焦點搶回輸入框 */
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isCompositionRef.current) {
      onClose()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') return
    if (!e.ctrlKey && !e.metaKey && !e.altKey) inputRef.current?.focus()
  }, [isCompositionRef, onClose])

  /* Folo 的漸進渲染：先填滿文章，剩餘額度才給訂閱源 */
  // 篩掉的那組用固定的空陣列：每次 render 都 new 一個 [] 的話，下面的 useMemo 每次都會重算
  const entries = type === 'feed' ? NO_ENTRIES : result.entries
  const feeds = type === 'entry' ? NO_FEEDS : result.feeds
  const shown = (page + 1) * PAGE_SIZE
  const renderedEntries = useMemo(() => entries.slice(0, shown), [entries, shown])
  const renderedFeeds = useMemo(
    () => feeds.slice(0, Math.max(0, shown - entries.length)),
    [feeds, entries.length, shown],
  )
  const total = entries.length + feeds.length
  const canLoadMore = renderedEntries.length + renderedFeeds.length < total

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) setPage((p) => p + 1)
  }, [])

  const hasKeyword = !!keyword.trim()

  return (
    <Command.Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      shouldFilter={false}
      loop
      label={t('words.search')}
      onKeyDown={handleKeyDown}
      overlayClassName="dialog-overlay pointer-events-none fixed inset-0 z-50 bg-black/40"
      contentClassName={cn(
        'dialog-content fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 outline-none',
        'h-[600px] max-h-[80vh] w-[800px] max-w-[calc(100vw-3rem)] md:max-h-[60vh] md:max-w-[80vw]',
        // Folo 用 bg-material-ultra-thick + backdrop-blur-background（自家 utility）；
        // 這裡用 background/80 + blur 取得同樣的毛玻璃感，但不犧牲淺色模式的對比
        'flex min-h-[50vh] flex-col overflow-hidden bg-background/80 shadow-2xl backdrop-blur-2xl',
        'rounded-xl border border-border',
      )}
    >
      <Command.Input
        ref={inputRef}
        value={keyword}
        onValueChange={setKeyword}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        placeholder={t('lite.search.placeholder')}
        className="w-full shrink-0 border-b border-border bg-transparent p-4 px-5 text-lg leading-4 outline-none placeholder:text-text-tertiary"
      />
      {/* 對應 Folo 的 status-bar：查詢中時跑一條掃描線 */}
      <div className={cn('cmdk-status-bar', loading && 'loading')} />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ScrollArea
          className="min-h-0 flex-1 px-5"
          viewportRef={listRef}
          onViewportScroll={onScroll}
        >
          <Command.List className="flex w-full min-w-0 flex-col">
            <Command.Empty className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-text-secondary">
              {hasKeyword ? (
                <>
                  <SadIcon className="size-8 opacity-60" />
                  <span className="text-sm">{t('lite.search.no_results')}</span>
                </>
              ) : (
                <SearchIcon className="size-12 opacity-30" />
              )}
            </Command.Empty>

            {renderedEntries.length > 0 && (
              <Command.Group
                heading={<GroupHeading icon={<PaperIcon className="size-4" />} title={t('search.group.entries')} />}
                className="flex w-full min-w-0 flex-col py-2"
              >
                {renderedEntries.map((entry) => (
                  <SearchItem
                    key={`entry-${entry.id}`}
                    value={`entry-${entry.id}`}
                    title={entry.title || t('lite.search.untitled')}
                    subtitle={entry.feedTitle}
                    iconTitle={entry.feedTitle}
                    siteUrl={entry.feedHtmlUrl}
                    image={entry.feedImage}
                    onSelect={() => onSelectEntry(entry)}
                  />
                ))}
              </Command.Group>
            )}

            {renderedFeeds.length > 0 && (
              <Command.Group
                heading={<GroupHeading icon={<RssIcon className="size-4 text-accent" />} title="Feed" />}
                className="flex w-full min-w-0 flex-col py-2"
              >
                {renderedFeeds.map((feed) => (
                  <SearchItem
                    key={`feed-${feed.id}`}
                    value={`feed-${feed.id}`}
                    title={feed.title}
                    subtitle={feed.unread > 0 ? String(feed.unread) : undefined}
                    iconTitle={feed.title}
                    siteUrl={feed.htmlUrl}
                    image={feed.image}
                    onSelect={() => onSelectFeed(feed)}
                  />
                ))}
              </Command.Group>
            )}

            {canLoadMore && (
              <div className="py-3 text-center text-xs text-text-tertiary">{t('lite.search.scroll_more')}</div>
            )}
          </Command.List>
        </ScrollArea>

        <div className="relative flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2 text-sm text-text">
            <span className="shrink-0">{t('search.options.search_type')}</span>
            <Select value={type} options={typeOptions} onChange={setType} />
          </div>
          <Tooltip label={t('lite.search.local_hint')}>
            <small className="flex shrink-0 items-center gap-1 opacity-80">
              <span>{hasKeyword ? t('lite.search.result_count', { count: total }) : t('lite.search.local')}</span>
              <span className="icon-[mingcute--question-line] size-3.5" />
            </small>
          </Tooltip>
        </div>
      </div>
    </Command.Dialog>
  )
}

function GroupHeading({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      {icon}
      <span className="text-sm font-semibold">{title}</span>
    </div>
  )
}

/* 照 Folo 的 SearchItem：底色走 ::before 疊層（避免蓋掉 content-visibility 的 intrinsic size），
 * 色票換成 rss-reader 的 item-hover / item-active token */
function SearchItem({ value, title, subtitle, iconTitle, siteUrl, image, onSelect }: {
  value: string
  title: string
  subtitle?: string
  iconTitle: string
  siteUrl: string | null
  image: string | null
  onSelect: () => void
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className={cn(
        'cmdk-content-visually relative flex w-full min-w-0 max-w-full cursor-pointer justify-between px-1 text-[0.9rem]',
        'before:absolute before:inset-0 before:rounded-md before:content-[""]',
        'hover:before:bg-item-hover',
        'data-[selected=true]:before:bg-item-active',
      )}
    >
      <div className="relative flex w-full items-center justify-between px-1 py-2">
        <FeedIcon title={iconTitle} siteUrl={siteUrl} image={image} size={20} className="mr-2 rounded" noMargin />
        <span className="block min-w-0 flex-1 truncate">{title}</span>
        {subtitle && (
          <span className="ml-2 block min-w-0 shrink-0 grow-0 text-xs font-medium text-text-secondary opacity-80">
            {subtitle}
          </span>
        )}
      </div>
    </Command.Item>
  )
}
