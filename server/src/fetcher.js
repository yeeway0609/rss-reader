import Parser from 'rss-parser'
import sanitizeHtml from 'sanitize-html'
import { allFeedRows, insertEntry, setFeedFetchResult } from './db.js'
import { prefetchImages } from './img-cache.js'

const parser = new Parser({
  timeout: 20000,
  headers: { 'User-Agent': 'folo-lite/1.0 (+self-hosted RSS reader)' },
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
})

const CONCURRENCY = 8

// rsshub.app 本體擋伺服器端抓取（Cloudflare 驗證），可用環境變數改指到自架或公共實例
const RSSHUB_BASE = (process.env.RSSHUB_BASE ?? '').replace(/\/$/, '')
// 自架實例設定 ACCESS_KEY 時，這裡填同一把 key，抓取時自動帶上 ?key=
const RSSHUB_ACCESS_KEY = process.env.RSSHUB_ACCESS_KEY ?? ''

function resolveUrl(url) {
  if (RSSHUB_BASE && url.startsWith('https://rsshub.app/')) {
    let resolved = RSSHUB_BASE + url.slice('https://rsshub.app'.length)
    if (RSSHUB_ACCESS_KEY) {
      resolved += (resolved.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(RSSHUB_ACCESS_KEY)
    }
    return resolved
  }
  return url
}

const sanitizeOptions = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'figure', 'figcaption', 'video', 'source', 'h1', 'h2']),
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    video: ['src', 'controls', 'poster'],
    source: ['src', 'type'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }),
  },
}

function textOf(html) {
  return sanitizeHtml(html ?? '', { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim()
}

// 從 sanitize 過的 HTML 抽出的網址帶有 HTML entity（&amp; 等），需解碼回原始網址
// （Twitter 圖片網址帶 query string，不解碼會 404）
const decodeEntities = (s) =>
  s.replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

function collectMedia(item, content) {
  const media = []
  const seen = new Set()
  const push = (rawUrl, type = 'photo', previewImageUrl) => {
    const url = rawUrl && decodeEntities(rawUrl)
    if (url && !seen.has(url)) {
      seen.add(url)
      media.push({ url, type, ...(previewImageUrl ? { previewImageUrl: decodeEntities(previewImageUrl) } : {}) })
    }
  }
  for (const c of item.mediaContent ?? []) {
    const url = c?.$?.url
    if (!url) continue
    if (c.$.medium === 'video' || /\.(mp4|webm|mov)(\?|$)/i.test(url)) push(url, 'video')
    else if (c.$.medium === 'image' || /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(url) || !c.$.medium) push(url)
  }
  if (item.mediaThumbnail?.$?.url) push(item.mediaThumbnail.$.url)
  if (item.enclosure?.url && /image/.test(item.enclosure.type ?? '')) push(item.enclosure.url)
  if (item.enclosure?.url && /video/.test(item.enclosure.type ?? '')) push(item.enclosure.url, 'video')
  // 內文中的 <video>：src 可能在 video 或內層 <source>，poster 作為預覽圖
  for (const v of (content ?? '').matchAll(/<video[^>]*>[\s\S]*?<\/video>|<video[^>]*\/?>/gi)) {
    const tag = v[0]
    const src = /src="(https?:\/\/[^"]+?)"/i.exec(tag)?.[1]
    const poster = /poster="(https?:\/\/[^"]+?)"/i.exec(tag)?.[1]
    if (src) push(src, 'video', poster)
  }
  for (const m of (content ?? '').matchAll(/<img[^>]+src="(https?:\/\/[^"]+?)"/gi)) push(m[1])
  return media
}

function toEntry(feedId, item) {
  const rawContent = item['content:encoded'] ?? item.content ?? item.summary ?? ''
  const content = sanitizeHtml(rawContent, sanitizeOptions)
  const snippet = textOf(rawContent).slice(0, 240)
  const published = item.isoDate ? Date.parse(item.isoDate) : Date.now()
  const media = collectMedia(item, rawContent)
  return {
    feedId,
    guid: item.guid ?? item.id ?? item.link ?? `${item.title}-${item.isoDate ?? ''}`,
    title: textOf(item.title) || '(無標題)',
    url: item.link ?? null,
    author: item.creator ?? item.author ?? null,
    content,
    snippet,
    image: media.find((m) => m.type === 'photo')?.url ?? null,
    media,
    publishedAt: Number.isFinite(published) ? published : Date.now(),
  }
}

export async function fetchFeed(feed) {
  try {
    const parsed = await parser.parseURL(resolveUrl(feed.url))
    let added = 0
    // 非首次抓取時，超過 7 天的舊文以「已讀」寫入：
    // 否則資料清理刪掉的舊文（feed 裡還列著）下次抓取會復活成未讀
    const staleCutoff = Date.now() - 7 * 86400000
    const imageUrls = []
    for (const item of parsed.items ?? []) {
      const entry = toEntry(feed.id, item)
      if (feed.lastFetchedAt && entry.publishedAt < staleCutoff) entry.read = true
      const result = insertEntry(entry)
      if (result.changes > 0) added++
      for (const m of entry.media) imageUrls.push(m.type === 'photo' ? m.url : m.previewImageUrl)
    }
    // 頻道圖（社群 feed 的用戶頭貼）；fbcdn 網址會過期，每次抓取都更新
    const channelImage = parsed.image?.url ? decodeEntities(parsed.image.url) : null
    setFeedFetchResult(feed.id, { image: channelImage })
    // 簽章網址過期前先存進圖片快取（只處理 IG/FB CDN，已快取的會略過）
    prefetchImages([...imageUrls, channelImage])
    return { ok: true, added }
  } catch (err) {
    setFeedFetchResult(feed.id, { error: String(err.message ?? err).slice(0, 300) })
    return { ok: false, error: err }
  }
}

function previewItems(items) {
  return (items ?? []).slice(0, 4).map((item) => {
    const content = item['content:encoded'] ?? item.content ?? ''
    return {
      title: item.title ?? null,
      url: item.link ?? null,
      image: collectMedia(item, content)[0]?.url ?? null,
      publishedAt: item.isoDate ? Date.parse(item.isoDate) : null,
    }
  })
}

/** 訂閱前預覽：解析 feed URL；支援 rsshub:// 協議；若給的是網頁則嘗試從 <link> 探索 feed */
export async function previewFeed(rawUrl) {
  // rsshub://twitter/user/x → 正規化為 https://rsshub.app/...（資料庫統一存這個形式，抓取時再轉導）
  const url = rawUrl.startsWith('rsshub://')
    ? 'https://rsshub.app/' + rawUrl.slice('rsshub://'.length)
    : rawUrl
  try {
    const parsed = await parser.parseURL(resolveUrl(url))
    return {
      feedUrl: url,
      title: parsed.title ?? url,
      description: parsed.description ?? '',
      siteUrl: parsed.link ?? null,
      itemCount: parsed.items?.length ?? 0,
      latest: parsed.items?.[0]?.title ?? null,
      items: previewItems(parsed.items),
    }
  } catch (err) {
    // 可能給的是網頁網址：抓 HTML 找 <link rel="alternate">
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 (folo-lite feed discovery)' },
    })
    const html = await res.text()
    const match = /<link[^>]+rel=["']alternate["'][^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i.exec(html)
      ?? /<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]+rel=["']alternate["'][^>]*>/i.exec(html)
    const href = match && /href=["']([^"']+)["']/i.exec(match[0])?.[1]
    if (!href) throw new Error(`不是有效的 feed，頁面裡也找不到 feed 連結（${String(err.message ?? err).slice(0, 80)}）`)
    const feedUrl = new URL(href, res.url ?? url).href
    const parsed = await parser.parseURL(feedUrl)
    return {
      feedUrl,
      title: parsed.title ?? feedUrl,
      description: parsed.description ?? '',
      siteUrl: parsed.link ?? null,
      itemCount: parsed.items?.length ?? 0,
      latest: parsed.items?.[0]?.title ?? null,
      items: previewItems(parsed.items),
      discovered: true,
    }
  }
}

/** 從 RSSHub 實例取得 namespace 的完整路由定義（/api/namespace/:ns），記憶體快取 24h */
const namespaceCache = new Map()
export async function rsshubNamespace(ns) {
  const cached = namespaceCache.get(ns)
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.data
  const base = RSSHUB_BASE || 'https://rsshub.app'
  const res = await fetch(`${base}/api/namespace/${encodeURIComponent(ns)}`, {
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`RSSHub namespace API 回應 ${res.status}`)
  const data = await res.json()
  namespaceCache.set(ns, { at: Date.now(), data })
  return data
}

export const refreshStatus = { running: false, total: 0, done: 0, startedAt: null }

export async function refreshFeeds({ feedId, staleMinutes } = {}) {
  if (refreshStatus.running) return refreshStatus
  let feeds = allFeedRows()
  if (feedId) feeds = feeds.filter((f) => f.id === feedId)
  else if (staleMinutes) {
    const cutoff = Date.now() - staleMinutes * 60 * 1000
    feeds = feeds.filter((f) => !f.lastFetchedAt || f.lastFetchedAt < cutoff)
  }
  refreshStatus.running = true
  refreshStatus.total = feeds.length
  refreshStatus.done = 0
  refreshStatus.startedAt = Date.now()

  const queue = [...feeds]
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const feed = queue.shift()
      await fetchFeed(feed)
      refreshStatus.done++
    }
  })
  try {
    await Promise.all(workers)
  } finally {
    refreshStatus.running = false
  }
  return refreshStatus
}
