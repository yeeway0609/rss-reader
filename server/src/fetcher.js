import Parser from 'rss-parser'
import sanitizeHtml from 'sanitize-html'
import { parseHTML } from 'linkedom'
import { allFeedRows, db, insertEntry, setFeedFetchResult } from './db.js'
import { prefetchImages } from './img-cache.js'
import { fetchText } from './fetch-text.js'

// 只用 parseString：抓取與解碼由 parseFeedUrl 負責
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

// 內文的 id／name 一律加前綴，避免跟 app 自己的 id 撞名（註腳 fn1 → entry-fn1），
// 指向內文的連結（#fn1）同步改寫成 #entry-fn1，由前端攔截點擊、在文章內捲動
export const ENTRY_ID_PREFIX = 'entry-'

const stripHash = (url) => url.split('#')[0]

/**
 * 內文 HTML 的 sanitize（RSS 內文與 Readability 全文共用）
 * pageUrl 是文章網址：寫成絕對網址的同頁錨點（https://blog/post#fn1）也當作頁內連結
 */
export function sanitizeEntryHtml(html, pageUrl) {
  html = html ?? ''
  // 絕對網址的錨點只有在內文真的有這個 id 時才改成頁內連結，否則照舊開原文
  const anchorIds = new Set(Array.from(html.matchAll(/\s(?:id|name)\s*=\s*["']?([^"'\s>]+)/gi), (m) => m[1]))
  const page = pageUrl ? stripHash(pageUrl) : null

  // 回傳頁內連結的 fragment（不含 #），不是頁內連結則回傳 null
  const inPageFragment = (href) => {
    if (!href) return null
    if (href.startsWith('#')) return href.slice(1)
    if (!page || !href.includes('#')) return null
    try {
      const url = new URL(href, page)
      const fragment = url.hash.slice(1)
      if (!fragment || stripHash(url.href) !== page) return null
      let decoded = fragment
      try { decoded = decodeURIComponent(fragment) } catch { /* 編碼壞掉就照原字串比對 */ }
      return anchorIds.has(fragment) || anchorIds.has(decoded) ? fragment : null
    } catch {
      return null
    }
  }

  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'figure', 'figcaption', 'video', 'source', 'h1', 'h2']),
    allowedAttributes: {
      // id 已加前綴，任何標籤都可以留著當錨點目標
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
        if (tagName === 'a') {
          if (next.name) {
            next.name = ENTRY_ID_PREFIX + next.name
            // 舊式錨點 <a name="fn1"> 沒有 id，補上讓前端用 id 找得到
            next.id ??= next.name
          }
          const fragment = inPageFragment(next.href)
          if (fragment != null) next.href = fragment ? `#${ENTRY_ID_PREFIX}${fragment}` : '#'
          if (next.href && fragment == null) {
            next.target = '_blank'
            next.rel = 'noopener noreferrer'
          } else {
            // 頁內連結與純錨點不開新分頁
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

/* RSSHub 的 Threads 內文把貼文換行留成純文字 \n、直接夾在 <p> 裡；HTML 會把 \n 當空白，整篇擠成一段。
 * 照 Threads App 的顯示方式還原：單一換行＝<br>，連續兩個以上的換行＝分段（拆成新的 <p>，
 * 段距由前端 CSS 控制，約半行；直接放兩個 <br> 會空出整整一行）。
 * 翻譯也靠這些標記保住換行：送翻譯前文字裡的空白會被壓成一格。
 * 只處理 Threads：一般文章 feed 的 \n 多半只是 HTML 原始碼排版，轉了反而亂斷行 */
const isThreadsFeed = (url) => /(^rsshub:\/\/|rsshub[^/]*\/)threads\//.test(url)

const SKIP_LINE_BREAK_TAGS = new Set(['PRE', 'CODE', 'SCRIPT', 'STYLE', 'TEXTAREA'])

/** 文字節點 → 一串節點：\n 換成 <br>（緊貼段落頭尾的 <br> 最後統一清掉） */
function linesToNodes(document, text) {
  const nodes = []
  text.split('\n').forEach((line, i) => {
    if (i) nodes.push(document.createElement('br'))
    if (line) nodes.push(document.createTextNode(line))
  })
  return nodes
}

/** 還原換行（見上）。重複執行結果不變：轉完的內容已經不含 \n */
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
      // 不在 <p> 底下（例如連結文字裡）就不拆段，分段處退回兩個 <br>
      const nodes = paragraphs.flatMap((para, i) => [
        ...(i ? [document.createElement('br'), document.createElement('br')] : []),
        ...linesToNodes(document, para),
      ])
      text.replaceWith(...nodes)
      continue
    }
    // 在 <p> 底下：第一段留在原本的 <p>，之後每段各開一個新的 <p>，原本在這段文字後面的節點跟著最後一段走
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
  // 拆完可能留下空段落，或緊貼段落頭尾的 <br>
  for (const p of Array.from(root.querySelectorAll('p'))) {
    while (p.firstChild?.nodeName === 'BR') p.firstChild.remove()
    while (p.lastChild?.nodeName === 'BR') p.lastChild.remove()
    if (!p.childNodes.length) p.remove()
  }
  return root.innerHTML
}

/** 資料庫裡的 Threads 貼文也還原換行（伺服器啟動時跑）。
 *  也處理先前版本轉成兩個 <br> 的分段（還原成 \n\n 再轉一次）；轉完的不含 \n 也沒有連續 <br>，不會再動 */
export function migrateThreadsLineBreaks() {
  const rows = db.prepare(`
    SELECT e.id, e.content, f.url FROM entries e JOIN feeds f ON f.id = e.feed_id
    WHERE f.url LIKE '%threads/%' AND (instr(e.content, char(10)) > 0 OR instr(e.content, '<br><br>') > 0)
  `).all()
  const update = db.prepare('UPDATE entries SET content = ? WHERE id = ?')
  let changed = 0
  for (const row of rows) {
    if (!isThreadsFeed(row.url)) continue
    const next = preserveLineBreaks(row.content.replace(/(?:<br>){2,}/g, '\n\n'))
    if (next !== row.content) {
      update.run(next, row.id)
      changed++
    }
  }
  if (changed) console.log(`[threads] 還原換行：${changed} 則貼文`)
}

function toEntry(feed, item) {
  const rawContent = item['content:encoded'] ?? item.content ?? item.summary ?? ''
  const sanitized = sanitizeEntryHtml(rawContent, item.link)
  const content = isThreadsFeed(feed.url) ? preserveLineBreaks(sanitized) : sanitized
  const feedId = feed.id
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
    const parsed = await parseFeedUrl(resolveUrl(feed.url))
    let added = 0
    // 非首次抓取時，超過 7 天的舊文以「已讀」寫入：
    // 否則資料清理刪掉的舊文（feed 裡還列著）下次抓取會復活成未讀
    const staleCutoff = Date.now() - 7 * 86400000
    const imageUrls = []
    for (const item of parsed.items ?? []) {
      const entry = toEntry(feed, item)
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
    // 可能給的是網頁網址：抓 HTML 找 <link rel="alternate">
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
