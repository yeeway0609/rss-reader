import Parser from 'rss-parser'
import sanitizeHtml from 'sanitize-html'
import { parseHTML } from 'linkedom'
import { allFeedRows, insertEntry, setFeedFetchResult } from './db.js'
import { normalizeFeedUrl } from './feed-url.js'
import { prefetchImages } from './img-cache.js'
import { fetchText } from './fetch-text.js'

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
})

/** 抓 feed 並依實際編碼解碼後再交給 rss-parser（parseURL 只認 UTF-8 等幾種，Big5 的 feed 會變亂碼） */
async function parseFeedUrl(url) {
  const { text } = await fetchText(url, {
    timeout: 20000,
    headers: {
      'User-Agent': 'rss-reader/1.0 (+self-hosted RSS reader)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8',
    },
  })
  return parser.parseString(text)
}

const CONCURRENCY = 8

// rsshub.app 本體擋伺服器端抓取，用環境變數改指到自架實例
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

export const ENTRY_ID_PREFIX = 'entry-'

const stripHash = (url) => url.split('#')[0]

function absoluteUrl(url, base) {
  if (!url || !base || /^\s*[a-z][a-z\d+.-]*:/i.test(url)) return url
  try { return new URL(url, base).href } catch { return url }
}

export function sanitizeEntryHtml(html, pageUrl) {
  html = html ?? ''
  const anchorIds = new Set(Array.from(html.matchAll(/\s(?:id|name)\s*=\s*["']?([^"'\s>]+)/gi), (m) => m[1]))
  const page = pageUrl ? stripHash(pageUrl) : null

  const inPageFragment = (href) => {
    if (!href) return null
    if (href.startsWith('#')) return href.slice(1)
    if (!page || !href.includes('#')) return null
    try {
      const url = new URL(href, page)
      const fragment = url.hash.slice(1)
      if (!fragment || stripHash(url.href) !== page) return null
      let decoded = fragment
      try { decoded = decodeURIComponent(fragment) } catch {}
      return anchorIds.has(fragment) || anchorIds.has(decoded) ? fragment : null
    } catch {
      return null
    }
  }

  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'figure', 'figcaption', 'video', 'source', 'h1', 'h2']),
    allowedAttributes: {
      '*': ['id'],
      a: ['href', 'title', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      video: ['src', 'controls', 'poster'],
      source: ['src', 'type'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      '*': (tagName, attribs) => {
        const next = { ...attribs }
        if (next.id) next.id = ENTRY_ID_PREFIX + next.id
        for (const attr of ['src', 'poster']) {
          if (next[attr]) next[attr] = absoluteUrl(next[attr], pageUrl)
        }
        if (tagName === 'a') {
          if (next.name) {
            next.name = ENTRY_ID_PREFIX + next.name
            // 舊式錨點 <a name="fn1"> 沒有 id，補上讓前端用 id 找得到
            next.id ??= next.name
          }
          const fragment = inPageFragment(next.href)
          if (fragment != null) next.href = fragment ? `#${ENTRY_ID_PREFIX}${fragment}` : '#'
          if (next.href && fragment == null) {
            next.href = absoluteUrl(next.href, pageUrl)
            next.target = '_blank'
            next.rel = 'noopener noreferrer'
          } else {
            delete next.target
            delete next.rel
          }
        }
        return { tagName, attribs: next }
      },
    },
  })
}

function textOf(html) {
  return sanitizeHtml(html ?? '', { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim()
}

// 從 HTML 屬性抽出的網址帶有 HTML entity（&amp; 等），需解碼回原始網址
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
  for (const v of (content ?? '').matchAll(/<video[^>]*>[\s\S]*?<\/video>|<video[^>]*\/?>/gi)) {
    const tag = v[0]
    const src = /src="(https?:\/\/[^"]+?)"/i.exec(tag)?.[1]
    const poster = /poster="(https?:\/\/[^"]+?)"/i.exec(tag)?.[1]
    if (src) push(src, 'video', poster)
  }
  for (const m of (content ?? '').matchAll(/<img[^>]+src="(https?:\/\/[^"]+?)"/gi)) push(m[1])
  return media
}

/* RSSHub 的 Threads 內文把貼文換行留成純文字 \n、直接夾在 <p> 裡；HTML 會把 \n 當空白，整篇擠成一段。
 * 照 Threads App 的顯示方式還原：單一換行＝<br>，連續兩個以上的換行＝分段（拆成新的 <p>，
 * 段距由前端 CSS 控制，約半行；直接放兩個 <br> 會空出整整一行）。
 * 只處理 Threads：一般文章 feed 的 \n 多半只是 HTML 原始碼排版，轉了反而亂斷行 */
const isThreadsFeed = (url) => /rsshub[^/]*\/threads\//.test(url)

const SKIP_LINE_BREAK_TAGS = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA'])

function linesToNodes(document, text) {
  const nodes = []
  text.split('\n').forEach((line, i) => {
    if (i) nodes.push(document.createElement('br'))
    if (line) nodes.push(document.createTextNode(line))
  })
  return nodes
}

export function preserveLineBreaks(html) {
  if (!html.includes('\n')) return html
  const { document } = parseHTML(`<!doctype html><html><body><div id="fl-root">${html}</div></body></html>`)
  const root = document.getElementById('fl-root')
  const texts = []
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        if (/\S/.test(child.textContent) && child.textContent.includes('\n')) texts.push(child)
      } else if (child.nodeType === 1 && !SKIP_LINE_BREAK_TAGS.has(child.tagName)) {
        walk(child)
      }
    }
  }
  walk(root)
  for (const text of texts) {
    const paragraphs = text.textContent.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
    const parent = text.parentNode
    if (paragraphs.length === 1 || parent.tagName !== 'P') {
      const nodes = paragraphs.flatMap((para, i) => [
        ...(i ? [document.createElement('br'), document.createElement('br')] : []),
        ...linesToNodes(document, para),
      ])
      text.replaceWith(...nodes)
      continue
    }
    const after = []
    for (let n = text.nextSibling; n; n = n.nextSibling) after.push(n)
    text.replaceWith(...linesToNodes(document, paragraphs[0]))
    let last = parent
    for (const para of paragraphs.slice(1)) {
      const p = document.createElement('p')
      p.append(...linesToNodes(document, para))
      last.after(p)
      last = p
    }
    last.append(...after)
  }
  for (const p of Array.from(root.querySelectorAll('p'))) {
    while (p.firstChild?.nodeName === 'BR') p.firstChild.remove()
    while (p.lastChild?.nodeName === 'BR') p.lastChild.remove()
    if (!p.childNodes.length) p.remove()
  }
  return root.innerHTML
}

function toEntry(feed, item) {
  const rawContent = item['content:encoded'] ?? item.content ?? item.summary ?? ''
  const sanitized = sanitizeEntryHtml(rawContent, item.link)
  const content = isThreadsFeed(feed.url) ? preserveLineBreaks(sanitized) : sanitized
  const feedId = feed.id
  const snippet = textOf(rawContent).slice(0, 240)
  const published = item.isoDate ? Date.parse(item.isoDate) : Date.now()
  const media = collectMedia(item, sanitized)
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
    const parsed = await parseFeedUrl(resolveUrl(feed.url))
    let added = 0
    const cleanedUpEntriesMayReappearBefore = feed.lastFetchedAt ? Date.now() - 7 * 86400000 : -Infinity
    const imageUrls = []
    for (const item of parsed.items ?? []) {
      const entry = toEntry(feed, item)
      if (entry.publishedAt < cleanedUpEntriesMayReappearBefore) entry.read = true
      const result = insertEntry(entry)
      if (result.changes > 0) added++
      for (const m of entry.media) imageUrls.push(m.type === 'photo' ? m.url : m.previewImageUrl)
    }
    // fbcdn 網址會過期，每次抓取都更新
    const channelImage = parsed.image?.url ? decodeEntities(parsed.image.url) : null
    setFeedFetchResult(feed.id, { image: channelImage })
    prefetchImages([...imageUrls, channelImage])
    return { ok: true, added }
  } catch (err) {
    setFeedFetchResult(feed.id, { error: String(err.message ?? err).slice(0, 300) })
    return { ok: false, error: err }
  }
}

function previewItems(items) {
  return (items ?? []).slice(0, 4).map((item) => {
    const content = sanitizeEntryHtml(item['content:encoded'] ?? item.content, item.link)
    return {
      title: item.title ?? null,
      url: item.link ?? null,
      image: collectMedia(item, content)[0]?.url ?? null,
      publishedAt: item.isoDate ? Date.parse(item.isoDate) : null,
    }
  })
}

export async function previewFeed(rawUrl) {
  const url = normalizeFeedUrl(rawUrl)
  try {
    const parsed = await parseFeedUrl(resolveUrl(url))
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
    const notFeed = (cause) => new Error(`不是有效的 feed，頁面裡也找不到 feed 連結（${String(err.message ?? err).slice(0, 80)}）`, { cause })
    const res = await fetchText(url, {
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (rss-reader feed discovery)' },
      // 跟原本一樣不看狀態碼：有些站的錯誤頁、擋爬頁裡仍然有 feed 連結
      anyStatus: true,
    }).catch((e) => { throw notFeed(e) })
    const html = res.text
    const match = /<link[^>]+rel=["']alternate["'][^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i.exec(html)
      ?? /<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]+rel=["']alternate["'][^>]*>/i.exec(html)
    const href = match && /href=["']([^"']+)["']/i.exec(match[0])?.[1]
    if (!href) throw notFeed(err)
    const feedUrl = new URL(href, res.url ?? url).href
    const parsed = await parseFeedUrl(feedUrl)
    return {
      feedUrl,
      title: parsed.title ?? feedUrl,
      description: parsed.description ?? '',
      siteUrl: parsed.link ?? null,
      itemCount: parsed.items?.length ?? 0,
      latest: parsed.items?.[0]?.title ?? null,
      items: previewItems(parsed.items),
    }
  }
}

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

export async function refreshFeeds({ staleMinutes } = {}) {
  if (refreshStatus.running) return refreshStatus
  let feeds = allFeedRows()
  if (staleMinutes) {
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
