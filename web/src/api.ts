import type { ViewName } from './constants/views'

export interface Feed {
  id: number
  url: string
  title: string
  htmlUrl: string | null
  image: string | null
  group: ViewName
  folder: string | null
  lastFetchedAt: number | null
  lastError: string | null
  unread: number
}

export interface MediaItem {
  url: string
  type: 'photo' | 'video'
  previewImageUrl?: string
}

export interface EntrySummary {
  id: number
  feedId: number
  title: string
  url: string | null
  author: string | null
  snippet: string
  image: string | null
  media: MediaItem[]
  publishedAt: number
  read: 0 | 1
  starred: 0 | 1
  feedTitle: string
  feedHtmlUrl: string | null
  feedImage: string | null
  content?: string
}

export interface EntryFull extends EntrySummary {
  content: string
}

/** 搜尋結果的文章多帶 group（feed 所屬視圖），才能算出跳轉的路由 */
export interface SearchEntry extends EntrySummary {
  group: ViewName
}

export interface SearchResult {
  entries: SearchEntry[]
  feeds: Feed[]
}

export interface Selection {
  view: ViewName
  folder?: string
  feedId?: number
  /** autoGroup 自動分組的資料夾沒有 folder 欄位，用 feed id 清單查詢 */
  feedIds?: number[]
  starred?: boolean
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
  return res.json() as Promise<T>
}

/** 同 json()，但失敗時優先用後端回的 error 訊息——S3 的失敗原因都在 body 裡，
 *  只顯示狀態碼等於把「AccessDenied」「NoSuchBucket」這種關鍵資訊丟掉 */
async function jsonOrError<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error((body as { error?: string })?.error ?? `${res.status} ${res.statusText}`)
  return body as T
}

function parseMedia(raw: unknown): MediaItem[] {
  if (typeof raw !== 'string' || !raw) return []
  try { return JSON.parse(raw) as MediaItem[] } catch { return [] }
}

/* IG/FB CDN 的圖帶 CORP: same-origin，瀏覽器拒絕跨站嵌入 → 走後端 /api/img 同源代理。
 * 影片不代理（後端會整檔緩衝進記憶體，且不支援 range） */
const CORP_BLOCKED = /^https:\/\/[^/]+\.(cdninstagram\.com|fbcdn\.net)\//
export function proxyImage(url: string): string
export function proxyImage(url: string | null | undefined): string | null
export function proxyImage(url: string | null | undefined): string | null {
  if (!url) return null
  return CORP_BLOCKED.test(url) ? `/api/img?url=${encodeURIComponent(url)}` : url
}

/** 內文 HTML 裡的 <img src> 也要換成代理網址（閱讀面板用） */
export function proxyContentImages(html: string): string {
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (_m, pre, src, post) =>
    `${pre}${CORP_BLOCKED.test(src) ? `/api/img?url=${encodeURIComponent(src)}` : src}${post}`)
}

const normalizeEntry = <T extends { media: unknown; image: string | null; feedImage: string | null }>(e: T) => ({
  ...e,
  media: parseMedia(e.media).map((m) => ({
    ...m,
    url: m.type === 'photo' ? proxyImage(m.url) : m.url,
    previewImageUrl: m.previewImageUrl ? proxyImage(m.previewImageUrl) : m.previewImageUrl,
  })),
  image: proxyImage(e.image),
  feedImage: proxyImage(e.feedImage),
})

export const api = {
  feeds: () => fetch('/api/feeds').then((r) => json<Feed[]>(r))
    .then((list) => list.map((f) => ({ ...f, image: proxyImage(f.image) }))),

  entries: (
    sel: Selection,
    opts: { unreadOnly: boolean; withContent?: boolean; limit?: number },
    cursor?: { before: number; beforeId: number },
  ) => {
    const params = new URLSearchParams()
    if (sel.feedId) params.set('feedId', String(sel.feedId))
    else if (sel.feedIds?.length) params.set('feedIds', sel.feedIds.join(','))
    else if (sel.folder) { params.set('folder', sel.folder); params.set('group', sel.view) }
    else params.set('group', sel.view)
    if (sel.starred) params.set('starred', '1')
    if (opts.unreadOnly) params.set('unread', '1')
    if (opts.withContent) params.set('withContent', '1')
    if (opts.limit) params.set('limit', String(opts.limit))
    if (cursor) {
      params.set('before', String(cursor.before))
      params.set('beforeId', String(cursor.beforeId))
    }
    return fetch(`/api/entries?${params}`)
      .then((r) => json<(EntrySummary & { media: unknown })[]>(r))
      .then((list) => list.map(normalizeEntry) as EntrySummary[])
  },

  search: (q: string, signal?: AbortSignal) =>
    fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal })
      .then((r) => json<{ entries: (SearchEntry & { media: unknown })[]; feeds: Feed[] }>(r))
      .then((res) => ({
        entries: res.entries.map(normalizeEntry) as SearchEntry[],
        feeds: res.feeds.map((f) => ({ ...f, image: proxyImage(f.image) })),
      })),

  entry: (id: number) =>
    fetch(`/api/entries/${id}`)
      .then((r) => json<EntryFull & { media: unknown }>(r))
      .then((e) => normalizeEntry(e) as EntryFull),

  setState: (id: number, state: { read?: boolean; starred?: boolean }) =>
    fetch(`/api/entries/${id}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    }).then((r) => json<{ ok: boolean }>(r)),

  markAllRead: (sel: Selection) =>
    fetch('/api/mark-all-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        group: sel.view,
        folder: sel.folder,
        feedId: sel.feedId,
        feedIds: sel.feedIds,
        // 收藏視圖的「全部已讀」只標記收藏的文章
        starred: sel.starred || undefined,
      }),
    }).then((r) => json<{ ok: boolean; changed: number }>(r)),

  refresh: () =>
    fetch('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => json<{ ok: boolean }>(r)),

  refreshStatus: () =>
    fetch('/api/refresh/status').then((r) =>
      json<{ running: boolean; total: number; done: number }>(r)),

  markReadBatch: (ids: number[]) =>
    fetch('/api/entries/read-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).then((r) => json<{ ok: boolean; changed: number }>(r)),

  readability: (id: number) =>
    fetch(`/api/entries/${id}/readability`).then(async (r) => {
      const body = await r.json()
      if (!r.ok) throw new Error(body.error ?? `${r.status}`)
      return body as { content: string }
    }),

  previewFeed: (url: string) =>
    fetch('/api/feeds/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }).then(async (r) => {
      const body = await r.json()
      if (!r.ok) throw new Error(body.error ?? `${r.status}`)
      return body as {
        feedUrl: string
        title: string
        description: string
        siteUrl: string | null
        itemCount: number
        latest: string | null
        items: { title: string | null; url: string | null; image: string | null; publishedAt: number | null }[]
      }
    }),

  importOpml: (xml: string) =>
    fetch('/api/import-opml', {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body: xml,
    }).then(async (r) => {
      const body = await r.json()
      if (!r.ok) throw new Error(body.error ?? `${r.status}`)
      return body as { ok: boolean; count: number }
    }),

  addFeed: (data: { url: string; title: string; htmlUrl?: string | null; group: string; folder?: string | null }) =>
    fetch('/api/feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => json<{ ok: boolean; id: number }>(r)),

  updateFeed: (id: number, data: { title?: string; folder?: string | null; group?: string }) =>
    fetch(`/api/feeds/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => json<{ ok: boolean }>(r)),

  deleteFeed: (id: number) =>
    fetch(`/api/feeds/${id}`, { method: 'DELETE' }).then((r) => json<{ ok: boolean }>(r)),

  dataStats: () =>
    fetch('/api/data/stats').then((r) =>
      json<{ feeds: number; entries: number; unread: number; starred: number; readabilityCached: number; dbSizeBytes: number }>(r)),

  dataCleanup: (days: number) =>
    fetch('/api/data/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    }).then((r) => json<{ ok: boolean; deleted: number }>(r)),

  dataClearReadability: () =>
    fetch('/api/data/clear-readability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => json<{ ok: boolean; cleared: number }>(r)),

  backupTest: () =>
    fetch('/api/backup/test', { method: 'POST' }).then((r) => jsonOrError<{ ok: boolean; objects: number }>(r)),

  backupRun: () =>
    fetch('/api/backup/run', { method: 'POST' })
      .then((r) => jsonOrError<{ ok: boolean; file: string; bytes: number; opml: string; target: string }>(r)),

  backupList: () =>
    fetch('/api/backup/list').then((r) => jsonOrError<{ key: string; size: number; lastModified: string }[]>(r)),

  rsshubNamespace: (ns: string) =>
    fetch(`/api/rsshub/namespace/${ns}`).then(async (r) => {
      const body = await r.json()
      if (!r.ok) throw new Error(body.error ?? `${r.status}`)
      return body
    }),
}
