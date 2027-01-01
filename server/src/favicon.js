import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseHTML } from 'linkedom'
import { dataDir, originOfHost } from './db.js'
import { fetchText } from './fetch-text.js'
import { sniffType } from './img-cache.js'

/* 前端不能直接用 DuckDuckGo：查不到時它回 404 但附一張灰色箭頭圖，瀏覽器照樣顯示，字母頭像就出不來 */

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

/** apple-touch-icon 有底色與留白，排在一般 icon 後面 */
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
    } catch {}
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
  } catch {}
  for (const url of [...candidates, new URL('/favicon.ico', base).href]) {
    const icon = await fetchIcon(url, signal)
    if (icon) return icon
  }
  return null
}

const isPublicDomain = (host) => /\.[a-z][a-z\d-]+$/i.test(host)

async function lookup(host) {
  const subscribedOrigin = originOfHost(host)
  const own = subscribedOrigin && await iconFromSite(subscribedOrigin)
  if (own) return own
  if (!isPublicDomain(host)) return null
  return fetchIcon(`https://icons.duckduckgo.com/ip3/${host}.ico`, AbortSignal.timeout(8000))
}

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

export function getFavicon(host) {
  const cached = readCache(host)
  if (cached?.fresh) return Promise.resolve(cached.icon)
  if (!pending.has(host)) {
    pending.set(host, lookup(host).then((found) => {
      const icon = found ?? cached?.icon ?? null
      writeCache(host, icon)
      return icon
    }).finally(() => pending.delete(host)))
  }
  return pending.get(host)
}
