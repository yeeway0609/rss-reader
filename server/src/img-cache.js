import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allImageUrls } from './db.js'

/* ---- 圖片快取 ----
 * IG/FB CDN 網址帶簽章（oe= 到期時間），約 1～6 天就回 403，過期後再也抓不到。
 * 抓文章時趁網址還有效先存下來，/api/img 優先讀快取。
 * key 用 pathname：重抓時簽章參數會變，同一張圖的路徑不變 */

/** 白名單限定網域，避免 /api/img 變成 SSRF 開放代理 */
export const IMG_PROXY_ALLOW = /^https:\/\/[^/]+\.(cdninstagram\.com|fbcdn\.net)\//

const MAX_BYTES = 200 * 1024 * 1024
const PREFETCH_CONCURRENCY = 4

const __dirname = dirname(fileURLToPath(import.meta.url))
const cacheDir = join(__dirname, '..', '..', 'data', 'img-cache')
mkdirSync(cacheDir, { recursive: true })

const keyOf = (url) => createHash('sha1').update(new URL(url).pathname).digest('hex')

/* 不另存 Content-Type，從檔頭判斷 */
function sniffType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  if (buf.toString('ascii', 4, 8) === 'ftyp') return buf.toString('ascii', 8, 12) === 'avif' ? 'image/avif' : 'image/heic'
  return 'application/octet-stream'
}

/** 命中時順便更新 mtime，容量超標時依 mtime 刪最久沒用的 */
export function readCachedImage(url) {
  const file = join(cacheDir, keyOf(url))
  try {
    const buf = readFileSync(file)
    const now = new Date()
    utimesSync(file, now, now)
    return { buf, type: sniffType(buf) }
  } catch {
    return null
  }
}

/** 抓上游並寫入快取；失敗時回 status 讓代理照原狀態碼回應 */
export async function fetchAndCacheImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) return { status: res.status }
  const buf = Buffer.from(await res.arrayBuffer())
  const file = join(cacheDir, keyOf(url))
  writeFileSync(file + '.tmp', buf)
  renameSync(file + '.tmp', file)
  return { status: 200, buf, type: res.headers.get('content-type') ?? sniffType(buf) }
}

/* ---- 預抓 ---- */
const queue = []
const queued = new Set()
let active = 0

export function prefetchImages(urls) {
  for (const url of urls) {
    if (!url || !IMG_PROXY_ALLOW.test(url)) continue
    const key = keyOf(url)
    if (queued.has(key) || existsSync(join(cacheDir, key))) continue
    queued.add(key)
    queue.push(url)
  }
  pump()
}

function pump() {
  while (active < PREFETCH_CONCURRENCY && queue.length) {
    const url = queue.shift()
    active++
    fetchAndCacheImage(url).catch(() => {}).finally(() => {
      active--
      queued.delete(keyOf(url))
      if (!active && !queue.length) pruneImageCache()
      pump()
    })
  }
}

/** 刪掉沒有文章／訂閱源引用的檔案，再依最近使用時間把總量壓在 MAX_BYTES 內 */
export function pruneImageCache() {
  const referenced = new Set(allImageUrls().filter((u) => IMG_PROXY_ALLOW.test(u)).map(keyOf))
  const kept = []
  let removed = 0
  for (const name of readdirSync(cacheDir)) {
    const file = join(cacheDir, name)
    if (name.endsWith('.tmp') || !referenced.has(name)) {
      unlinkSync(file)
      removed++
      continue
    }
    const { size, mtimeMs } = statSync(file)
    kept.push({ file, size, mtimeMs })
  }
  kept.sort((a, b) => b.mtimeMs - a.mtimeMs)
  let total = 0
  for (const f of kept) {
    total += f.size
    if (total > MAX_BYTES) {
      unlinkSync(f.file)
      removed++
    }
  }
  return removed
}
