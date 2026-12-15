import type { ViewName } from './constants/views'
import i18next from './i18n'
import type { RSSHubNamespace } from './modules/discover/rsshub-data'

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
  /** 打開這個 feed 的文章時自動用全文模式抓原文 */
  autoReadability: 0 | 1
  /** 打開這個 feed 的文章時自動翻譯 */
  autoTranslate: 0 | 1
  /** rss：一般訂閱；read_later：內建的稍後閱讀（不在訂閱列表裡顯示，不能改名、搬移、刪除） */
  kind: 'rss' | 'read_later'
  unread: number
}

/** 翻譯串流的事件：先送骨架（要翻的段落標 data-fl-seg="i"），再逐段送譯文；html 為 null 表示拿掉那段譯文 */
export type TranslationEvent =
  | { type: 'skeleton'; html: string; total: number }
  | { type: 'seg'; i: number; html: string | null }
  | { type: 'error'; message: string }
  | { type: 'done'; translated: number }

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
  /** 所屬 feed 是否設定自動抓取完整內容 */
  feedAutoReadability: 0 | 1
  /** 所屬 feed 是否設定自動翻譯（稍後閱讀的文章由後端依文章語言判斷） */
  feedAutoTranslate: 0 | 1
  feedKind: Feed['kind']
  /** 稍後閱讀的文章：原文的發布時間（publishedAt 是加入清單的時間） */
  originalPublishedAt: number | null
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

/* fetch 連不上（伺服器沒開、斷網）時瀏覽器丟的是 TypeError，訊息隨瀏覽器是
 * 「Failed to fetch」「Load failed」「NetworkError…」，原樣進 toast 看不懂。
 * 這裡統一換成中文；中途取消的 AbortError 不是 TypeError，照原樣往上丟 */
function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init).catch((err: unknown) => {
    if (err instanceof TypeError) throw new Error(i18next.t('lite.api.connection_failed'), { cause: err })
    throw err
  })
}

/** 讀 JSON 回應。失敗時優先用後端回的 error 訊息（S3 的「AccessDenied」「NoSuchBucket」、
 *  抓全文失敗原因都在 body 裡）；成功但不是 JSON 多半是 Cloudflare Access 登入過期、
 *  被導到登入頁，直接 res.json() 只會丟出看不懂的 SyntaxError */
export async function json<T>(res: Response): Promise<T> {
  const text = await res.text()
  let body: unknown
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    throw new Error(i18next.t('lite.api.not_json'))
  }
  if (!res.ok) throw new Error((body as { error?: string } | null)?.error ?? `${res.status} ${res.statusText}`)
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

/* Twitter 圖片網址帶 name=orig 是原圖（常見 4096px、近 1MB）。縮圖改抓 name=medium（長邊 1200px，
 * 約原圖 1/7 大小）：瀑布牆一頁幾十張，全抓原圖會塞爆頻寬，捲到下面要等十幾秒。燈箱與內文仍用原圖 */
const TWITTER_IMG = /^https:\/\/pbs\.twimg\.com\/(media|amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb)\//
export function thumbnailImage(url: string): string
export function thumbnailImage(url: string | undefined): string | undefined
export function thumbnailImage(url: string | undefined): string | undefined {
  if (!url || !TWITTER_IMG.test(url)) return url
  try {
    const u = new URL(url)
    u.searchParams.set('name', 'medium')
    return u.toString()
  } catch {
    return url
  }
}

/** 內文 HTML 裡的 <img src> 也要換成代理網址（閱讀面板用） */
export function proxyContentImages(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let out = tag.replace(/(\bsrc=")([^"]+)(")/i, (_m, pre, src, post) =>
      `${pre}${CORP_BLOCKED.test(src) ? `/api/img?url=${encodeURIComponent(src)}` : src}${post}`)
    // 長文常有幾十張圖：捲到附近才載入、解碼不卡主執行緒
    if (!/\bloading=/i.test(out)) out = out.replace(/^<img\b/i, '<img loading="lazy"')
    if (!/\bdecoding=/i.test(out)) out = out.replace(/^<img\b/i, '<img decoding="async"')
    return out
  })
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

/** 列表分頁 cursor：新到舊往前翻用 before，舊到新往後翻用 after */
export type EntryCursor = { before: number; beforeId: number } | { after: number; afterId: number }

export const api = {
  feeds: () => apiFetch('/api/feeds').then((r) => json<Feed[]>(r))
    .then((list) => list.map((f) => ({ ...f, image: proxyImage(f.image) }))),

  entries: (
    sel: Selection,
    opts: { unreadOnly: boolean; oldestFirst?: boolean; withContent?: boolean; limit?: number },
    cursor?: EntryCursor,
  ) => {
    const params = new URLSearchParams()
    if (sel.feedId) params.set('feedId', String(sel.feedId))
    else if (sel.feedIds?.length) params.set('feedIds', sel.feedIds.join(','))
    else if (sel.folder) { params.set('folder', sel.folder); params.set('group', sel.view) }
    else params.set('group', sel.view)
    if (sel.starred) params.set('starred', '1')
    if (opts.unreadOnly) params.set('unread', '1')
    if (opts.oldestFirst) params.set('order', 'asc')
    if (opts.withContent) params.set('withContent', '1')
    if (opts.limit) params.set('limit', String(opts.limit))
    if (cursor && 'before' in cursor) {
      params.set('before', String(cursor.before))
      params.set('beforeId', String(cursor.beforeId))
    } else if (cursor) {
      params.set('after', String(cursor.after))
      params.set('afterId', String(cursor.afterId))
    }
    return apiFetch(`/api/entries?${params}`)
      .then((r) => json<(EntrySummary & { media: unknown })[]>(r))
      .then((list) => list.map(normalizeEntry) as EntrySummary[])
  },

  search: (q: string, signal?: AbortSignal) =>
    apiFetch(`/api/search?q=${encodeURIComponent(q)}`, { signal })
      .then((r) => json<{ entries: (SearchEntry & { media: unknown })[]; feeds: Feed[] }>(r))
      .then((res) => ({
        entries: res.entries.map(normalizeEntry) as SearchEntry[],
        feeds: res.feeds.map((f) => ({ ...f, image: proxyImage(f.image) })),
      })),

  entry: (id: number) =>
    apiFetch(`/api/entries/${id}`)
      .then((r) => json<EntryFull & { media: unknown }>(r))
      .then((e) => normalizeEntry(e) as EntryFull),

  setState: (id: number, state: { read?: boolean; starred?: boolean }) =>
    apiFetch(`/api/entries/${id}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    }).then((r) => json<{ ok: boolean }>(r)),

  markAllRead: (sel: Selection) =>
    apiFetch('/api/mark-all-read', {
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

  /** 存一個網址到稍後閱讀；created 為 false 表示原本就存過，這次只是移回最上面 */
  saveReadLater: (url: string) =>
    apiFetch('/api/read-later', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }).then((r) => json<{ ok: boolean; id: number; created: boolean }>(r)),

  deleteReadLater: (id: number) =>
    apiFetch(`/api/read-later/${id}`, { method: 'DELETE' }).then((r) => json<{ ok: boolean }>(r)),

  settings: () => apiFetch('/api/settings').then((r) => json<Record<string, unknown>>(r)),

  saveSettings: (settings: object) =>
    apiFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    }).then((r) => json<unknown>(r)),

  refresh: () =>
    apiFetch('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => json<{ ok: boolean }>(r)),

  refreshStatus: () =>
    apiFetch('/api/refresh/status').then((r) =>
      json<{ running: boolean; total: number; done: number }>(r)),

  markReadBatch: (ids: number[]) =>
    apiFetch('/api/entries/read-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).then((r) => json<{ ok: boolean; changed: number }>(r)),

  readability: (id: number) =>
    apiFetch(`/api/entries/${id}/readability`).then((r) => json<{ content: string }>(r)),

  /** source：'content' 翻 RSS 內容，'readability' 翻全文模式抓回來的全文。
   *  後端串流回 NDJSON，每收到一行就呼叫 onEvent（格式見 server/src/translate.js prepareEntryTranslation） */
  translate: async (id: number, source: 'content' | 'readability', onEvent: (event: TranslationEvent) => void) => {
    const r = await apiFetch(`/api/entries/${id}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    })
    if (!r.ok || !r.body) {
      await json(r)
      return
    }
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buf += value
      const lines = buf.split('\n')
      buf = lines.pop()!
      for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as TranslationEvent)
    }
    if (buf.trim()) onEvent(JSON.parse(buf) as TranslationEvent)
  },

  /** 請後端在背景預翻自動翻譯 feed 的未讀文章（馬上回應） */
  translatePrefetch: () =>
    apiFetch('/api/translate/prefetch', { method: 'POST' }).then((r) => json<{ ok: boolean }>(r)),

  translateTest: () =>
    apiFetch('/api/translate/test', { method: 'POST' }).then((r) => json<{ sample: string; model: string }>(r)),

  previewFeed: (url: string) =>
    apiFetch('/api/feeds/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }).then((r) => json<{
      feedUrl: string
      title: string
      description: string
      siteUrl: string | null
      itemCount: number
      latest: string | null
      items: { title: string | null; url: string | null; image: string | null; publishedAt: number | null }[]
    }>(r)),

  importOpml: (xml: string) =>
    apiFetch('/api/import-opml', {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body: xml,
    }).then((r) => json<{ ok: boolean; count: number; added: number; existing: number }>(r)),

  addFeed: (data: { url: string; title: string; htmlUrl?: string | null; group: string; folder?: string | null }) =>
    apiFetch('/api/feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => json<{ ok: boolean; id: number }>(r)),

  updateFeed: (id: number, data: { title?: string; folder?: string | null; group?: string; autoReadability?: boolean; autoTranslate?: boolean }) =>
    apiFetch(`/api/feeds/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => json<{ ok: boolean }>(r)),

  deleteFeed: (id: number) =>
    apiFetch(`/api/feeds/${id}`, { method: 'DELETE' }).then((r) => json<{ ok: boolean }>(r)),

  dataStats: () =>
    apiFetch('/api/data/stats').then((r) =>
      json<{ feeds: number; entries: number; unread: number; starred: number; readabilityCached: number; translationsCached: number; dbSizeBytes: number }>(r)),

  dataCleanup: (days: number) =>
    apiFetch('/api/data/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    }).then((r) => json<{ ok: boolean; deleted: number }>(r)),

  dataClearReadability: () =>
    apiFetch('/api/data/clear-readability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => json<{ ok: boolean; cleared: number }>(r)),

  dataClearTranslations: () =>
    apiFetch('/api/data/clear-translations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => json<{ ok: boolean; cleared: number }>(r)),

  backupTest: () =>
    apiFetch('/api/backup/test', { method: 'POST' }).then((r) => json<{ ok: boolean; objects: number }>(r)),

  backupRun: () =>
    apiFetch('/api/backup/run', { method: 'POST' })
      .then((r) => json<{ ok: boolean; file: string; bytes: number; opml: string; target: string }>(r)),

  backupList: () =>
    apiFetch('/api/backup/list').then((r) => json<{ key: string; size: number; lastModified: string }[]>(r)),

  rsshubNamespace: (ns: string) =>
    apiFetch(`/api/rsshub/namespace/${ns}`).then((r) => json<RSSHubNamespace>(r)),
}
