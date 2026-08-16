// 對應 Folo modules/panel/cmdk.tsx（含 cmdk.module.css 的 status-bar / content-visually）
// 差異：Folo 查瀏覽器端的本地 DB，這裡打後端 /api/search；搜尋類型固定「全部」，不做 Select 切換
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Command } from 'cmdk'
import { api, type Feed, type SearchEntry, type SearchResult } from '../../api'
import { cn } from '../../lib/cn'
import { nav } from '../../lib/nav'
import { useInputComposition } from '../../hooks/useInputComposition'
import { FeedIcon } from '../feed/feed-icon'
import { formatRelativeTime } from '../../components/ui/datetime'
import { Kbd } from '../../components/ui/kbd'
import { PaperIcon, RssIcon, SadIcon, SearchIcon, StarIcon } from '../../components/icons'

const EMPTY: SearchResult = { entries: [], feeds: [] }

/* Folo 的分頁渲染（pageSize 16）：後端已限量 50 筆，這裡沿用同樣的漸進渲染避免一次塞滿列表 */
const PAGE_SIZE = 16

export function SearchCmdK({ onClose, onSelectEntry, onSelectFeed }: {
  onClose: () => void
  onSelectEntry: (entry: SearchEntry) => void
  onSelectFeed: (feed: Feed) => void
}) {
  const [keyword, setKeyword] = useState('')
  const [result, setResult] = useState<SearchResult>(EMPTY)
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

  /* 照 Folo：方向鍵交給 cmdk，其餘按鍵一律把焦點搶回輸入框 */
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isCompositionRef.current) {
      onClose()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') return
    if (!e.ctrlKey && !e.metaKey && !e.altKey) inputRef.current?.focus()
  }, [isCompositionRef, onClose])

  /* Folo 的漸進渲染：先填滿文章，剩餘額度才給訂閱源 */
  const shown = (page + 1) * PAGE_SIZE
  const renderedEntries = useMemo(() => result.entries.slice(0, shown), [result.entries, shown])
  const renderedFeeds = useMemo(
    () => result.feeds.slice(0, Math.max(0, shown - result.entries.length)),
    [result.feeds, result.entries.length, shown],
  )
  const total = result.entries.length + result.feeds.length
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
      label="搜尋"
      onKeyDown={handleKeyDown}
      overlayClassName="dialog-overlay fixed inset-0 z-50 bg-black/40"
      contentClassName={cn(
        'dialog-content fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 outline-none',
        'flex h-[600px] max-h-[70vh] w-[800px] max-w-[calc(100vw-3rem)] flex-col overflow-hidden',
        'rounded-xl border border-border bg-material-ultra-thick shadow-2xl backdrop-blur-xl',
      )}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4">
        <SearchIcon className="size-4 text-text-tertiary" />
        <Command.Input
          ref={inputRef}
          value={keyword}
          onValueChange={setKeyword}
          onCompositionStart={onCompositionStart}
          onCompositionEnd={onCompositionEnd}
          placeholder="搜尋文章標題、摘要、作者與訂閱源…"
          className="w-full bg-transparent py-4 text-base leading-5 outline-none placeholder:text-text-tertiary"
        />
      </div>
      {/* 對應 Folo 的 status-bar：查詢中時跑一條掃描線 */}
      <div className={cn('cmdk-status-bar', loading && 'loading')} />

      <Command.List
        ref={listRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2"
      >
        <Command.Empty className="flex h-full flex-col items-center justify-center gap-2 py-16 text-text-secondary">
          {hasKeyword ? (
            <>
              <SadIcon className="size-8 opacity-60" />
              <span className="text-sm">找不到符合的結果</span>
            </>
          ) : (
            <>
              <SearchIcon className="size-8 opacity-40" />
              <span className="text-sm">輸入關鍵字搜尋已下載的文章與訂閱源</span>
            </>
          )}
        </Command.Empty>

        {renderedEntries.length > 0 && (
          <Command.Group heading={<GroupHeading icon={<PaperIcon className="size-4" />} title="文章" />} className="pb-2">
            {renderedEntries.map((entry) => (
              <EntryItem key={`entry-${entry.id}`} entry={entry} onSelect={() => onSelectEntry(entry)} />
            ))}
          </Command.Group>
        )}

        {renderedFeeds.length > 0 && (
          <Command.Group heading={<GroupHeading icon={<RssIcon className="size-4 text-accent" />} title="訂閱源" />} className="pb-2">
            {renderedFeeds.map((feed) => (
              <FeedItem key={`feed-${feed.id}`} feed={feed} onSelect={() => onSelectFeed(feed)} />
            ))}
          </Command.Group>
        )}

        {canLoadMore && <div className="py-3 text-center text-xs text-text-tertiary">捲動載入更多…</div>}
      </Command.List>

      <div className="flex shrink-0 items-center justify-between border-t border-border px-4 py-2 text-xs text-text-secondary">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1"><Kbd wrapButton={false}>arrowup</Kbd><Kbd wrapButton={false}>arrowdown</Kbd> 選擇</span>
          <span className="flex items-center gap-1"><Kbd wrapButton={false}>enter</Kbd> 開啟</span>
          <span className="flex items-center gap-1"><Kbd wrapButton={false}>escape</Kbd> 關閉</span>
        </div>
        {hasKeyword && <span>{total} 筆結果</span>}
      </div>
    </Command.Dialog>
  )
}

function GroupHeading({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="mb-1 flex items-center gap-2 px-1 py-1 text-xs font-semibold text-text-secondary">
      {icon}
      <span>{title}</span>
    </div>
  )
}

/* content-visibility：長列表捲動時跳過畫面外項目的排版（同 Folo 的 content-visually） */
const itemClass = cn(
  'cmdk-content-visually relative flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm',
  'data-[selected=true]:bg-item-active',
)

function EntryItem({ entry, onSelect }: { entry: SearchEntry; onSelect: () => void }) {
  return (
    <Command.Item value={`entry-${entry.id}`} onSelect={onSelect} className={itemClass}>
      <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl} image={entry.feedImage} size={20} noMargin />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          {!entry.read && <span className="size-1.5 shrink-0 rounded-full bg-accent" />}
          <span className="min-w-0 truncate font-medium">{entry.title || '（無標題）'}</span>
          {!!entry.starred && <StarIcon className="size-3 shrink-0 text-amber-500" />}
        </div>
        {entry.snippet && <span className="min-w-0 truncate text-xs text-text-tertiary">{entry.snippet}</span>}
      </div>
      <span className="shrink-0 text-xs text-text-secondary">{entry.feedTitle}</span>
      <span className="w-16 shrink-0 text-right text-xs text-text-tertiary">{formatRelativeTime(entry.publishedAt)}</span>
    </Command.Item>
  )
}

function FeedItem({ feed, onSelect }: { feed: Feed; onSelect: () => void }) {
  return (
    <Command.Item value={`feed-${feed.id}`} onSelect={onSelect} className={itemClass}>
      <FeedIcon title={feed.title} siteUrl={feed.htmlUrl} image={feed.image} size={20} noMargin />
      <span className="min-w-0 flex-1 truncate font-medium">{feed.title}</span>
      {feed.folder && <span className="shrink-0 text-xs text-text-tertiary">{feed.folder}</span>}
      {feed.unread > 0 && <span className="shrink-0 text-xs text-text-secondary">{feed.unread}</span>}
    </Command.Item>
  )
}
