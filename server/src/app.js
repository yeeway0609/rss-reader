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

// 只註冊路由、不 listen：測試直接用 app.request() 打，不用真的開 port。
// 啟動、排程在 index.js
export const app = new Hono()

const MB = 1024 * 1024
const tooLarge = (c) => c.json({ error: '內容太大' }, 413)
// 一般 API 的 body 上限；稍後閱讀可以帶整頁 HTML，另外放寬
const defaultLimit = bodyLimit({ maxSize: 1 * MB, onError: tooLarge })
const READ_LATER_PATHS = new Set(['/api/read-later', '/api/service/read-later'])
app.use('/api/*', (c, next) => (READ_LATER_PATHS.has(c.req.path) ? next() : defaultLimit(c, next)))

/** JSON body；沒有 body 或格式錯誤時當成空物件（各路由自己檢查必填欄位） */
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

/** 時間軸要不要排除稍後閱讀（收藏視圖照樣顯示收藏的稍後閱讀文章） */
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

/* ---- 稍後閱讀 ----
 * html 選填：呼叫端自己帶網頁原始碼時就不由 server 抓（Chrome 擴充功能會帶），所以 body 上限放寬。
 * /api/service/read-later 是同一支 API，給 iOS 捷徑和 Chrome 擴充功能用 Access service token 呼叫；分開路徑的話，
 * 想縮小 token 範圍時可以另外開一個只涵蓋 /api/service 的 Access 應用程式。
 * app 裡的加入網址與移除走 /api/read-later，用登入的 cookie */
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

/** 從稍後閱讀移除（只能刪稍後閱讀的文章，RSS 的文章刪了下次抓取又會回來） */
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

/** 網站 icon；沒有就回 404（不附圖），前端改顯示字母頭像 */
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
  // 串流送出、送完（或中斷）就刪掉暫存檔：資料庫可能上百 MB，不整個讀進記憶體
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
  // 背景執行，前端輪詢 /api/refresh/status 看進度
  refreshFeeds({}).catch((err) => console.error(err))
  return c.json({ ok: true })
})

app.get('/api/refresh/status', (c) => c.json(refreshStatus))

// S3 secret 與翻譯 API key 不回傳給前端，只告訴它「有沒有設過」。前端顯示成佔位符，
// 存檔時原樣送回空字串，這裡再把舊值接上——避免金鑰在每次讀設定時往外送。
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

app.put('/api/settings', async (c) => {
  const next = await jsonBody(c)
  if (next.s3) {
    const { hasSecret, ...s3 } = next.s3
    // 空字串＝沒填新的，沿用舊金鑰（每次存設定都要求重打一次不合理）；
    // null＝明確要求清除，否則金鑰一旦設定就再也拿不掉
    if (s3.secretAccessKey === null) s3.secretAccessKey = ''
    else if (!s3.secretAccessKey) s3.secretAccessKey = getSettings().s3?.secretAccessKey ?? ''
    next.s3 = s3
  }
  if (next.translation) {
    const { hasApiKey, ...translation } = next.translation
    // 規則同 S3 secret：空字串沿用舊值，null 明確清除
    if (translation.apiKey === null) translation.apiKey = ''
    else if (!translation.apiKey) translation.apiKey = getSettings().translation?.apiKey ?? ''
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
  // 串流回 NDJSON：每翻好一段就送一行，前端邊收邊插（格式見 prepareEntryTranslation）
  c.header('Content-Type', 'application/x-ndjson; charset=utf-8')
  c.header('Cache-Control', 'no-cache')
  c.header('X-Accel-Buffering', 'no')
  return stream(c, async (out) => {
    // 前端斷線（關掉分頁、重新整理）只停止送出；翻譯本身會跑完並存進快取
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

// 背景預翻：app 開著時前端定期呼叫，馬上回應，翻譯在背景跑（見 prefetchTranslations）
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
  // 稍後閱讀固定在文章視圖，不能搬走
  if (feed.kind !== 'rss' && (body.group !== undefined || body.folder !== undefined)) {
    return c.json({ error: '稍後閱讀不能移動' }, 400)
  }
  updateFeed(feed.id, body)
  return c.json({ ok: true })
})

app.post('/api/import-opml', async (c) => {
  const type = c.req.header('content-type') ?? ''
  // 沒帶 Content-Type 的空 body 交給 importOpml 回報「沒有內容」；其他型別才是送錯 Content-Type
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

/* ---- 前端靜態檔（SPA）：找不到的非 API GET 一律回 index.html，交給前端路由 ---- */
const webDist = join(__dirname, '..', '..', 'web', 'dist')
const hasWebDist = existsSync(webDist)
if (hasWebDist) app.use('*', serveStatic({ root: webDist }))

app.notFound((c) => {
  if (hasWebDist && c.req.method === 'GET' && !c.req.path.startsWith('/api/')) {
    return c.html(readFileSync(join(webDist, 'index.html'), 'utf8'))
  }
  return notFound(c)
})
