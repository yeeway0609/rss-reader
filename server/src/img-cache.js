import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { allImageUrls, dataDir } from './db.js'

/* IG/FB CDN 網址帶簽章（oe= 到期時間），約 1～6 天就回 403，過期後再也抓不到。
 * key 用 pathname：重抓時簽章參數會變，同一張圖的路徑不變 */

export const IMG_PROXY_ALLOW = /^https:\/\/([^/]+\.(cdninstagram\.com|fbcdn\.net)|claude\.dev)\//

const MAX_BYTES = 200 * 1024 * 1024
const PREFETCH_CONCURRENCY = 4

const cacheDir = join(dataDir, 'img-cache')
mkdirSync(cacheDir, { recursive: true })

const keyOf = (url) => createHash('sha1').update(new URL(url).pathname).digest('hex')

export function sniffType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x00000100) return 'image/x-icon'
  if (buf.toString('ascii', 4, 8) === 'ftyp') return buf.toString('ascii', 8, 12) === 'avif' ? 'image/avif' : 'image/heic'
  return 'application/octet-stream'
}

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

export async function fetchAndCacheImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) return { status: res.status }
  const buf = Buffer.from(await res.arrayBuffer())
  const file = join(cacheDir, keyOf(url))
  writeFileSync(file + '.tmp', buf)
  renameSync(file + '.tmp', file)
  return { status: 200, buf, type: res.headers.get('content-type') ?? sniffType(buf) }
}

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
