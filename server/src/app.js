import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { stream } from 'hono/streaming'
import { serveStatic } from '@hono/node-server/serve-static'
import { createReadStream, existsSync, readFileSync, unlink } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import {
  listFeeds, queryEntries, getEntry, setEntryState, markAllRead,
  getSettings, saveSettings, getFeed, getFeedByUrl, upsertFeed, updateFeed, deleteFeed, markReadBatch,
  getDataStats, cleanupOldEntries, clearReadabilityCache, clearTranslationCache, backupDatabase,
  searchEntries, searchFeeds, deleteReadLaterEntry,
} from './db.js'
import { refreshFeeds, refreshStatus, fetchFeed, previewFeed, rsshubNamespace } from './fetcher.js'
import { normalizeFeedUrl } from './feed-url.js'
import { fetchReadability } from './readability.js'
import { saveReadLater, ReadLaterError } from './read-later.js'
import { prefetchTranslations, prepareEntryTranslation, testTranslation, TranslateError } from './translate.js'
import { importOpml, buildOpml, OpmlError } from './opml.js'
import { runBackup, s3Config } from './backup.js'
import { testConnection, listObjects } from './s3.js'
import { getFavicon } from './favicon.js'
import { IMG_PROXY_ALLOW, readCachedImage, fetchAndCacheImage, pruneImageCache } from './img-cache.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export const app = new Hono()

const MB = 1024 * 1024
const tooLarge = (c) => c.json({ error: '內容太大' }, 413)
const defaultLimit = bodyLimit({ maxSize: 1 * MB, onError: tooLarge })
const READ_LATER_PATHS = new Set(['/api/read-later', '/api/service/read-later'])
app.use('/api/*', (c, next) => (READ_LATER_PATHS.has(c.req.path) ? next() : defaultLimit(c, next)))

const jsonBody = async (c) => {
  try {
    const body = await c.req.json()
    return body && typeof body === 'object' ? body : {}
  } catch {
    return {}
  }
}
const errorText = (err) => String(err?.message ?? err).slice(0, 200)
const notFound = (c) => c.json({ error: 'not found' }, 404)

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: errorText(err) }, 500)
})

app.get('/api/feeds', (c) => c.json(listFeeds()))

const hideReadLaterInTimeline = (starred) => !starred && getSettings().readLaterInTimeline === false

app.get('/api/entries', (c) => {
  const q = c.req.query()
  return c.json(queryEntries({
    group: q.group,
    folder: q.folder,
    feedId: q.feedId ? Number(q.feedId) : undefined,
    feedIds: q.feedIds ? q.feedIds.split(',').map(Number).filter(Number.isFinite) : undefined,
    unread: q.unread === '1',
    starred: q.starred === '1',
    before: q.before ? Number(q.before) : undefined,
    beforeId: q.beforeId ? Number(q.beforeId) : undefined,
    after: q.after ? Number(q.after) : undefined,
    afterId: q.afterId ? Number(q.afterId) : undefined,
    asc: q.order === 'asc',
    limit: Math.min(Number(q.limit) || 60, 200),
    withContent: q.withContent === '1',
    excludeReadLater: hideReadLaterInTimeline(q.starred === '1'),
  }))
})

app.get('/api/search', (c) => {
  const keyword = String(c.req.query('q') ?? '').trim()
  if (!keyword) return c.json({ entries: [], feeds: [] })
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200)
  return c.json({ entries: searchEntries(keyword, limit), feeds: searchFeeds(keyword, limit) })
})

app.get('/api/entries/:id', (c) => {
  const entry = getEntry(Number(c.req.param('id')))
  if (!entry) return notFound(c)
  return c.json(entry)
})

/* /api/service/read-later 是同一支 API，給 iOS 捷徑和 Chrome 擴充功能用 Access service token 呼叫；分開路徑的話，
 * 想縮小 token 範圍時可以另外開一個只涵蓋 /api/service 的 Access 應用程式。 */
const saveReadLaterHandler = async (c) => {
  const { url, html } = await jsonBody(c)
  try {
    const result = saveReadLater({ url, html: typeof html === 'string' && html ? html : undefined })
    // message 給 iOS 捷徑直接拿去當通知文字（捷徑判斷布林值很麻煩）
    return c.json({ ok: true, ...result, message: result.created ? '已加入稍後閱讀' : '已經存過了，移回最上面' })
  } catch (err) {
    if (err instanceof ReadLaterError) return c.json({ error: err.message }, err.status)
    throw err
  }
}
const readLaterLimit = bodyLimit({ maxSize: 20 * MB, onError: tooLarge })
app.post('/api/read-later', readLaterLimit, saveReadLaterHandler)
app.post('/api/service/read-later', readLaterLimit, saveReadLaterHandler)

app.delete('/api/read-later/:id', (c) => {
  const result = deleteReadLaterEntry(Number(c.req.param('id')))
  if (!result.changes) return notFound(c)
  return c.json({ ok: true })
})

app.post('/api/entries/:id/state', async (c) => {
  setEntryState(Number(c.req.param('id')), await jsonBody(c))
  return c.json({ ok: true })
})

app.post('/api/mark-all-read', async (c) => {
  const { group, folder, feedId, feedIds, starred } = await jsonBody(c)
  const result = markAllRead({ group, folder, feedId, feedIds, starred: !!starred, excludeReadLater: hideReadLaterInTimeline(!!starred) })
  return c.json({ ok: true, changed: result.changes })
})

/* 圖片代理：IG/FB CDN（Threads 頭貼與貼圖）與 claude.dev 回應帶 Cross-Origin-Resource-Policy: same-origin，
 * 瀏覽器拒絕跨站嵌入，必須由後端轉一手變成同源。先讀快取（網址過期後只剩快取可用） */
app.get('/api/img', async (c) => {
  const url = String(c.req.query('url') ?? '')
  if (!IMG_PROXY_ALLOW.test(url)) return c.json({ error: '不支援的圖片來源' }, 400)
  try {
    const img = readCachedImage(url) ?? await fetchAndCacheImage(url)
    if (!img.buf) return c.body(null, img.status)
    return c.body(img.buf, 200, { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=21600' })
  } catch (err) {
    return c.json({ error: errorText(err) }, 502)
  }
})

app.get('/api/favicon', async (c) => {
  const host = String(c.req.query('host') ?? '').toLowerCase()
  if (!/^[a-z\d.-]+(:\d+)?$/.test(host)) return c.json({ error: 'host 格式不對' }, 400)
  const icon = await getFavicon(host)
  if (!icon) return c.json({ error: '沒有 icon' }, 404, { 'Cache-Control': 'public, max-age=3600' })
  return c.body(icon.buf, 200, {
    'Content-Type': icon.type,
    'Cache-Control': 'public, max-age=86400',
    // SVG 可以帶 script：直接開這個網址時不准執行
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff',
  })
})

app.get('/api/data/stats', (c) => c.json(getDataStats()))

app.post('/api/data/cleanup', async (c) => {
  const days = Number((await jsonBody(c)).days)
  if (!Number.isInteger(days) || days < 1) return c.json({ error: 'days 需為正整數' }, 400)
  const deleted = cleanupOldEntries(days)
  pruneImageCache()
  return c.json({ ok: true, deleted })
})

app.post('/api/data/clear-readability', (c) => c.json({ ok: true, cleared: clearReadabilityCache() }))
app.post('/api/data/clear-translations', (c) => c.json({ ok: true, cleared: clearTranslationCache() }))

app.get('/api/data/backup', (c) => {
  const dest = join(tmpdir(), `rss-reader-backup-${Date.now()}.db`)
  backupDatabase(dest)
  const file = createReadStream(dest)
  file.on('close', () => unlink(dest, () => {}))
  return c.body(Readable.toWeb(file), 200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="rss-reader-${new Date().toISOString().slice(0, 10)}.db"`,
  })
})

app.get('/api/export-opml', (c) => c.body(buildOpml(), 200, {
  'Content-Type': 'text/x-opml; charset=utf-8',
  'Content-Disposition': 'attachment; filename="rss-reader.opml"',
}))

app.post('/api/refresh', (c) => {
  refreshFeeds({}).catch((err) => console.error(err))
  return c.json({ ok: true })
})

app.get('/api/refresh/status', (c) => c.json(refreshStatus))

const maskSettings = (s) => {
  const out = { ...s }
  if (s.s3) {
    const { secretAccessKey, ...rest } = s.s3
    out.s3 = { ...rest, hasSecret: Boolean(secretAccessKey) }
  }
  if (s.translation) {
    const { apiKey, ...rest } = s.translation
    out.translation = { ...rest, hasApiKey: Boolean(apiKey) }
  }
  return out
}

app.get('/api/settings', (c) => c.json(maskSettings(getSettings())))

const keepStoredUnlessCleared = (sent, stored) => (sent === null ? '' : sent || stored || '')

app.put('/api/settings', async (c) => {
  const next = await jsonBody(c)
  if (next.s3) {
    const { hasSecret, ...s3 } = next.s3
    s3.secretAccessKey = keepStoredUnlessCleared(s3.secretAccessKey, getSettings().s3?.secretAccessKey)
    next.s3 = s3
  }
  if (next.translation) {
    const { hasApiKey, ...translation } = next.translation
    translation.apiKey = keepStoredUnlessCleared(translation.apiKey, getSettings().translation?.apiKey)
    next.translation = translation
  }
  saveSettings(next)
  return c.json({ ok: true })
})

app.post('/api/backup/test', async (c) => {
  const cfg = s3Config()
  if (!cfg) return c.json({ error: '物件儲存設定不完整' }, 400)
  try {
    return c.json(await testConnection(cfg))
  } catch (err) {
    return c.json({ error: err.message }, 400)
  }
})

app.post('/api/backup/run', async (c) => {
  try {
    const { file, bytes, opml, target } = await runBackup()
    return c.json({ ok: true, file, bytes, opml, target })
  } catch (err) {
    return c.json({ error: err.message }, 500)
  }
})

app.get('/api/backup/list', async (c) => {
  const cfg = s3Config()
  if (!cfg) return c.json({ error: '物件儲存設定不完整' }, 400)
  try {
    const objects = await listObjects(cfg, 'rss-reader-')
    return c.json(objects
      .filter((o) => o.key.endsWith('.db'))
      .sort((a, b) => b.key.localeCompare(a.key))
      .map((o) => ({ key: o.key, size: o.size, lastModified: o.lastModified })))
  } catch (err) {
    return c.json({ error: err.message }, 400)
  }
})

app.post('/api/entries/read-batch', async (c) => {
  const { ids } = await jsonBody(c)
  const result = markReadBatch((Array.isArray(ids) ? ids : []).map(Number).filter(Number.isFinite))
  return c.json({ ok: true, changed: result.changes })
})

app.get('/api/entries/:id/readability', async (c) => {
  try {
    const result = await fetchReadability(Number(c.req.param('id')))
    if (result.error) return c.json({ error: result.error }, result.status ?? 500)
    return c.json(result)
  } catch (err) {
    return c.json({ error: errorText(err) }, 502)
  }
})

app.post('/api/entries/:id/translate', async (c) => {
  const source = (await jsonBody(c)).source === 'readability' ? 'readability' : 'content'
  let run
  try {
    run = prepareEntryTranslation(Number(c.req.param('id')), source)
  } catch (err) {
    if (err instanceof TranslateError) return c.json({ error: err.message }, err.status)
    return c.json({ error: `翻譯失敗：${errorText(err)}` }, 500)
  }
  c.header('Content-Type', 'application/x-ndjson; charset=utf-8')
  c.header('Cache-Control', 'no-cache')
  c.header('X-Accel-Buffering', 'no')
  return stream(c, async (out) => {
    const controller = new AbortController()
    out.onAbort(() => controller.abort())
    c.req.raw.signal?.addEventListener('abort', () => controller.abort(), { once: true })
    const send = (event) => { if (!out.aborted) out.write(`${JSON.stringify(event)}\n`) }
    try {
      await run(send, controller.signal)
    } catch (err) {
      send({ type: 'error', message: errorText(err) })
    }
  })
})

app.post('/api/translate/prefetch', (c) => {
  prefetchTranslations().catch((err) => console.error('[translate] prefetch', err))
  return c.json({ ok: true })
})

app.post('/api/translate/test', async (c) => {
  try {
    return c.json(await testTranslation())
  } catch (err) {
    if (err instanceof TranslateError) return c.json({ error: err.message }, err.status)
    return c.json({ error: errorText(err) }, 500)
  }
})

app.get('/api/rsshub/namespace/:ns', async (c) => {
  try {
    return c.json(await rsshubNamespace(c.req.param('ns')))
  } catch (err) {
    return c.json({ error: errorText(err) }, 502)
  }
})

app.post('/api/feeds/preview', async (c) => {
  const { url } = await jsonBody(c)
  if (!url) return c.json({ error: 'url 必填' }, 400)
  try {
    return c.json(await previewFeed(url))
  } catch (err) {
    return c.json({ error: errorText(err) }, 422)
  }
})

app.post('/api/feeds', async (c) => {
  const body = await jsonBody(c)
  const { title, group, folder } = body
  if (!body.url || !title || !group) return c.json({ error: 'url / title / group 必填' }, 400)
  const url = normalizeFeedUrl(String(body.url))
  upsertFeed({ url, title, htmlUrl: body.htmlUrl, group, folder })
  const feed = getFeedByUrl(url)
  fetchFeed(feed).catch(() => {})
  return c.json({ ok: true, id: feed.id })
})

app.patch('/api/feeds/:id', async (c) => {
  const feed = getFeed(Number(c.req.param('id')))
  if (!feed) return notFound(c)
  const body = await jsonBody(c)
  if (feed.kind !== 'rss' && (body.group !== undefined || body.folder !== undefined)) {
    return c.json({ error: '稍後閱讀不能移動' }, 400)
  }
  updateFeed(feed.id, body)
  return c.json({ ok: true })
})

app.post('/api/import-opml', async (c) => {
  const type = c.req.header('content-type') ?? ''
  const text = await c.req.text()
  if (text && !/^(text|application)\/xml\b/i.test(type)) {
    return c.json({ error: '請以 text/xml 傳送 OPML 內容' }, 415)
  }
  try {
    const { added, existing, count } = importOpml(text)
    if (added) refreshFeeds({ staleMinutes: 30 }).catch(() => {})
    return c.json({ ok: true, added, existing, count })
  } catch (err) {
    if (err instanceof OpmlError) return c.json({ error: err.message.slice(0, 200) }, 422)
    return c.json({ error: `匯入失敗：${errorText(err)}` }, 500)
  }
})

app.delete('/api/feeds/:id', (c) => {
  const feed = getFeed(Number(c.req.param('id')))
  if (!feed) return notFound(c)
  if (feed.kind !== 'rss') return c.json({ error: '稍後閱讀不能刪除' }, 400)
  deleteFeed(feed.id)
  return c.json({ ok: true })
})

const webDist = join(__dirname, '..', '..', 'web', 'dist')
const hasWebDist = existsSync(webDist)
if (hasWebDist) app.use('*', serveStatic({ root: webDist }))

app.notFound((c) => {
  if (hasWebDist && c.req.method === 'GET' && !c.req.path.startsWith('/api/')) {
    return c.html(readFileSync(join(webDist, 'index.html'), 'utf8'))
  }
  return notFound(c)
})
