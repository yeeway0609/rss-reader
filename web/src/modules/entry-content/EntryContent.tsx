// 對應 Folo modules/entry-content：header（3.25rem 動作列）+ EntryTitle + 內文 + Readability
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import { nav } from '../../nav'
import { useSettings } from '../../settings'
import { FeedIcon } from '../../components/ui/FeedIcon'
import { RelativeTime } from '../../components/ui/RelativeTime'
import {
  CalendarIcon, CloseIcon, DocumentFillIcon, DocumentIcon, RoundOutlineIcon,
  StarIcon, StarOutlineIcon, UserIcon, WorldIcon,
} from '../../components/icons'

export function EntryContent({ entryId, onClose }: { entryId: number; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const scrollElRef = useRef<HTMLDivElement>(null)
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
  const stateMutation = useMutation({
    mutationFn: ({ id, state }: { id: number; state: { read?: boolean; starred?: boolean } }) =>
      api.setState(id, state),
    onSuccess: () => queryClient.invalidateQueries(),
  })

  /* ↑↓ 捲動內文用 */
  useEffect(() => {
    nav.readerEl = scrollElRef.current
    return () => { nav.readerEl = null }
  })
  useEffect(() => setReadabilityOn(false), [entryId])

  const entry = entryQuery.data
  const displayContent = readabilityOn && readabilityQuery.data
    ? readabilityQuery.data.content
    : entry?.content

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background">
      {/* AIEntryHeader：h-top-header = 3.25rem */}
      <nav className="relative z-10 flex h-[3.25rem] w-full shrink-0 items-center justify-between gap-3 bg-background px-4">
        <button
          onClick={onClose}
          title="關閉 (Esc)"
          className="inline-flex shrink-0 items-center rounded-full bg-transparent p-2 text-text-secondary hover:bg-fill hover:text-text"
        >
          <CloseIcon className="size-5" />
        </button>
        <div className="relative flex shrink-0 items-center justify-end gap-2">
          {entry && (
            <>
              <ActionButton
                title={readabilityOn ? '關閉全文模式' : '抓取原文全文 (Readability)'}
                onClick={() => setReadabilityOn((v) => !v)}
              >
                {readabilityOn
                  ? <DocumentFillIcon className="size-4 text-accent" />
                  : <DocumentIcon className="size-4" />}
              </ActionButton>
              <ActionButton
                title={entry.starred ? '取消星標' : '加上星標'}
                onClick={() => stateMutation.mutate({ id: entry.id, state: { starred: !entry.starred } })}
              >
                {entry.starred
                  ? <StarIcon className="size-4 text-orange-500" />
                  : <StarOutlineIcon className="size-4" />}
              </ActionButton>
              <ActionButton
                title="標為未讀"
                onClick={() => { stateMutation.mutate({ id: entry.id, state: { read: false } }); onClose() }}
              >
                <RoundOutlineIcon className="size-4" />
              </ActionButton>
              {entry.url && (
                <ActionButton title="在瀏覽器開啟" onClick={() => window.open(entry.url!, '_blank')}>
                  <WorldIcon className="size-4" />
                </ActionButton>
              )}
            </>
          )}
        </div>
      </nav>

      <div ref={scrollElRef} className="flex h-0 flex-1 flex-col overflow-y-auto">
        {entryQuery.isLoading && <p className="p-8 text-sm text-text-tertiary">載入中…</p>}
        {entry && (
          <div className={clsx('mx-auto mt-1 w-full px-4', 'max-w-[clamp(45ch,60vw,65ch)]')}>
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
                      <FeedIcon title={entry.feedTitle} siteUrl={entry.feedHtmlUrl ?? entry.url} size={16} />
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
              {readabilityOn && readabilityQuery.isLoading && (
                <p className="mb-4 text-sm text-text-tertiary">正在抓取原文全文…</p>
              )}
              {readabilityOn && readabilityQuery.isError && (
                <p className="mb-4 text-sm text-red-500">
                  全文抓取失敗：{(readabilityQuery.error as Error).message}
                </p>
              )}
              {displayContent ? (
                <div
                  className="prose prose-zinc max-w-none dark:prose-invert prose-a:text-accent prose-img:rounded-lg"
                  style={{ fontSize: 'inherit', lineHeight: 'inherit' }}
                  dangerouslySetInnerHTML={{ __html: displayContent }}
                />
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
          </div>
        )}
      </div>
    </div>
  )
}

function ActionButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-md text-text-secondary hover:bg-item-hover hover:text-text"
    >
      {children}
    </button>
  )
}

/* 寬模式（SocialMedia / Pictures / Videos）用的覆蓋層閱讀器 */
export function EntryModal({ entryId, onClose }: { entryId: number; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
      onClick={onClose}
    >
      <div
        className="h-[90vh] w-full max-w-3xl overflow-hidden rounded-lg border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <EntryContent entryId={entryId} onClose={onClose} />
      </div>
    </div>
  )
}
