import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseHTML } from 'linkedom'
import { dataDir, originOfHost } from './db.js'
import { fetchText } from './fetch-text.js'
import { sniffType } from './img-cache.js'

/* ---- 網站 icon ----
 * 先抓網站自己宣告的 icon，沒有再問 DuckDuckGo。
 * 前端不能直接用 DuckDuckGo：查不到時它回 404 但附一張灰色箭頭圖，瀏覽器照樣顯示，字母頭像就出不來 */

const HIT_TTL = 30 * 86400000
const MISS_TTL = 6 * 3600000
const MAX_BYTES = 1024 * 1024
const MAX_CANDIDATES = 4
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
}

const cacheDir = join(dataDir, 'favicon-cache')
mkdirSync(cacheDir, { recursive: true })
const fileOf = (host) => join(cacheDir, createHash('sha1').update(host).digest('hex'))

/** 只看內容判斷是不是圖：有些站沒有 icon 時回 200 加首頁 HTML */
function iconType(buf) {
  const type = sniffType(buf)
  if (type !== 'application/octet-stream') return type
  const head = buf.toString('utf8', 0, 1024)
  return /^\s*</.test(head.replace(/^\uFEFF/, '')) && /<svg[\s>]/i.test(head) && !/<(!doctype\s+)?html/i.test(head)
    ? 'image/svg+xml'
    : null
}

async function fetchIcon(url, signal) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal })
    // 狀態碼一定要看：DuckDuckGo 的 404 也附圖
    if (!res.ok || Number(res.headers.get('content-length')) > MAX_BYTES) {
      await res.body?.cancel()
      return null
    }
    const buf = Buffer.from(await res.arrayBuffer())
    const type = buf.length <= MAX_BYTES ? iconType(buf) : null
    return type ? { buf, type } : null
  } catch {
    return null
  }
}

/** 網頁宣告的 icon 網址，大的優先；apple-touch-icon 有底色與留白，排在一般 icon 後面 */
export function declaredIcons(html, pageUrl) {
  const { document } = parseHTML(html)
  const found = []
  for (const link of document.querySelectorAll('link[rel][href]')) {
    const rels = link.getAttribute('rel').toLowerCase().split(/\s+/)
    const touch = rels.some((r) => r.startsWith('apple-touch-icon'))
    if (!touch && !rels.includes('icon')) continue
    try {
      const url = new URL(link.getAttribute('href'), pageUrl)
      if (!/^(https?|data):$/.test(url.protocol)) continue
      // sizes="any" 是 SVG，任何大小都清楚
      const sizes = link.getAttribute('sizes') ?? ''
      const size = /any/i.test(sizes) || /\.svg$/i.test(url.pathname) ? Infinity : parseInt(sizes, 10) || 0
      found.push({ url: url.href, touch, size })
    } catch { /* 壞掉的網址略過 */ }
  }
  return found
    .sort((a, b) => a.touch - b.touch || (a.size === b.size ? 0 : b.size - a.size))
    .map((i) => i.url)
}

async function iconFromSite(origin) {
  const signal = AbortSignal.timeout(15000)
  let candidates = []
  let base = origin
  try {
    const page = await fetchText(`${origin}/`, { timeout: 8000, headers: HEADERS })
    base = page.url
    candidates = declaredIcons(page.text, base).slice(0, MAX_CANDIDATES)
  } catch { /* 首頁抓不到（例如擋爬）還是試 /favicon.ico */ }
  for (const url of [...candidates, new URL('/favicon.ico', base).href]) {
    const icon = await fetchIcon(url, signal)
    if (icon) return icon
  }
  return null
}

async function lookup(host) {
  // 只直接連訂閱源或已存文章的網站，避免變成可以打任意位址（含內網）的 SSRF 代理
  const origin = originOfHost(host)
  const own = origin && await iconFromSite(origin)
  if (own) return own
  // IP、localhost、帶 port 的多半是內部位址，不送去外部服務
  if (!/\.[a-z][a-z\d-]+$/i.test(host)) return null
  return fetchIcon(`https://icons.duckduckgo.com/ip3/${host}.ico`, AbortSignal.timeout(8000))
}

/* 快取檔第一行是 Content-Type，後面是圖；空的 Content-Type 表示查過、沒有 icon */
function readCache(host) {
  try {
    const file = fileOf(host)
    const raw = readFileSync(file)
    const split = raw.indexOf(10)
    const type = raw.toString('latin1', 0, split)
    const age = Date.now() - statSync(file).mtimeMs
    return { icon: type ? { type, buf: raw.subarray(split + 1) } : null, fresh: age < (type ? HIT_TTL : MISS_TTL) }
  } catch {
    return null
  }
}

function writeCache(host, icon) {
  const file = fileOf(host)
  writeFileSync(`${file}.tmp`, Buffer.concat([Buffer.from(`${icon?.type ?? ''}\n`), icon?.buf ?? Buffer.alloc(0)]))
  renameSync(`${file}.tmp`, file)
}

const pending = new Map()

/** 回傳 { buf, type }，沒有 icon 回 null。同一個 host 同時只查一次（列表一頁有好幾篇同站文章） */
export function getFavicon(host) {
  const cached = readCache(host)
  if (cached?.fresh) return Promise.resolve(cached.icon)
  if (!pending.has(host)) {
    pending.set(host, lookup(host).then((found) => {
      // 過期後重抓失敗：沿用舊的
      const icon = found ?? cached?.icon ?? null
      writeCache(host, icon)
      return icon
    }).finally(() => pending.delete(host)))
  }
  return pending.get(host)
}
