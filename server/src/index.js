import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  listFeeds, queryEntries, getEntry, setEntryState, markAllRead,
  getSettings, saveSettings, getFeed, getFeedByUrl, upsertFeed, updateFeed, deleteFeed, markReadBatch,
  getDataStats, cleanupOldEntries, clearReadabilityCache, backupDatabase,
  searchEntries, searchFeeds, deleteReadLaterEntry,
} from './db.js'
import { refreshFeeds, refreshStatus, fetchFeed, previewFeed, rsshubNamespace, migrateThreadsLineBreaks } from './fetcher.js'
import { fetchReadability } from './readability.js'
import { saveReadLater, shouldAutoTranslate, ReadLaterError } from './read-later.js'
import { prepareEntryTranslation, testTranslation, TranslateError } from './translate.js'
import { importOpml, buildOpml, OpmlError } from './opml.js'
import { startBackupSchedule, runBackup, s3Config } from './backup.js'
import { testConnection, listObjects } from './s3.js'
import { IMG_PROXY_ALLOW, readCachedImage, fetchAndCacheImage, pruneImageCache } from './img-cache.js'
import { tmpdir } from 'node:os'
import { createReadStream, unlink } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = Fastify({ logger: { level: 'warn' } })

app.get('/api/feeds', () => listFeeds())

/** 時間軸要不要排除稍後閱讀（收藏視圖照樣顯示收藏的稍後閱讀文章） */
const hideReadLaterInTimeline = (starred) => !starred && getSettings().readLaterInTimeline === false

app.get('/api/entries', (req) => {
  const q = req.query
  return queryEntries({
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
  })
})

/* Cmd+K 搜尋：一次回文章與訂閱源兩組結果 */
app.get('/api/search', (req) => {
  const keyword = String(req.query.q ?? '').trim()
  if (!keyword) return { entries: [], feeds: [] }
  const limit = Math.min(Number(req.query.limit) || 50, 200)
  return { entries: searchEntries(keyword, limit), feeds: searchFeeds(keyword, limit) }
})

app.get('/api/entries/:id', (req, reply) => {
  const entry = getEntry(Number(req.params.id))
  if (!entry) return reply.code(404).send({ error: 'not found' })
  // 稍後閱讀的文章語言各不相同，自動翻譯看的是這篇的語言，不是 feed 的開關
  if (entry.feedKind === 'read_later') entry.feedAutoTranslate = shouldAutoTranslate(entry.lang) ? 1 : 0
  return entry
})

/* ---- 稍後閱讀 ----
 * html 選填：呼叫端自己帶網頁原始碼時就不由 server 抓（Chrome 擴充功能會帶），所以 body 上限放寬。
 * /api/service/read-later 是同一支 API，給 iOS 捷徑和 Chrome 擴充功能用 Access service token 呼叫；分開路徑的話，
 * 想縮小 token 範圍時可以另外開一個只涵蓋 /api/service 的 Access 應用程式。
 * 瀏覽器（桌面加入網址、移除、擴充功能）走 /api/read-later，用登入的 cookie */
const saveReadLaterHandler = (req, reply) => {
  const { url, html } = req.body ?? {}
  try {
    const result = saveReadLater({ url, html: typeof html === 'string' && html ? html : undefined })
    // message 給 iOS 捷徑直接拿去當通知文字（捷徑判斷布林值很麻煩）
    return { ok: true, ...result, message: result.created ? '已加入稍後閱讀' : '已經存過了，移回最上面' }
  } catch (err) {
    if (err instanceof ReadLaterError) return reply.code(err.status).send({ error: err.message })
    throw err
  }
}
app.post('/api/read-later', { bodyLimit: 20 * 1024 * 1024 }, saveReadLaterHandler)
app.post('/api/service/read-later', { bodyLimit: 20 * 1024 * 1024 }, saveReadLaterHandler)

/** 從稍後閱讀移除（只能刪稍後閱讀的文章，RSS 的文章刪了下次抓取又會回來） */
app.delete('/api/read-later/:id', (req, reply) => {
  const result = deleteReadLaterEntry(Number(req.params.id))
  if (!result.changes) return reply.code(404).send({ error: 'not found' })
  return { ok: true }
})

app.post('/api/entries/:id/state', (req) => {
  setEntryState(Number(req.params.id), req.body ?? {})
  return { ok: true }
})

app.post('/api/mark-all-read', (req) => {
  const { group, folder, feedId, feedIds, starred } = req.body ?? {}
  const result = markAllRead({ group, folder, feedId, feedIds, starred: !!starred, excludeReadLater: hideReadLaterInTimeline(!!starred) })
  return { ok: true, changed: result.changes }
})

/* ---- 圖片代理 ----
 * IG/FB CDN（Threads 頭貼與貼圖）回應帶 Cross-Origin-Resource-Policy: same-origin，
 * 瀏覽器拒絕跨站嵌入，必須由後端轉一手變成同源。先讀快取（網址過期後只剩快取可用） */
app.get('/api/img', async (req, reply) => {
  const url = String(req.query.url ?? '')
  if (!IMG_PROXY_ALLOW.test(url)) return reply.code(400).send({ error: '不支援的圖片來源' })
  try {
    const img = readCachedImage(url) ?? await fetchAndCacheImage(url)
    if (!img.buf) return reply.code(img.status).send()
    reply.header('Content-Type', img.type)
    reply.header('Cache-Control', 'public, max-age=21600')
    return reply.send(img.buf)
  } catch (err) {
    return reply.code(502).send({ error: String(err.message ?? err).slice(0, 200) })
  }
})

/* ---- 資料管理 ---- */
app.get('/api/data/stats', () => getDataStats())

app.post('/api/data/cleanup', (req, reply) => {
  const days = Number(req.body?.days)
  if (!Number.isInteger(days) || days < 1) return reply.code(400).send({ error: 'days 需為正整數' })
  const deleted = cleanupOldEntries(days)
  pruneImageCache()
  return { ok: true, deleted }
})

app.post('/api/data/clear-readability', () => ({ ok: true, cleared: clearReadabilityCache() }))

app.get('/api/data/backup', (_req, reply) => {
  const dest = join(tmpdir(), `folo-lite-backup-${Date.now()}.db`)
  backupDatabase(dest)
  reply.header('Content-Type', 'application/octet-stream')
  reply.header('Content-Disposition', `attachment; filename="folo-lite-${new Date().toISOString().slice(0, 10)}.db"`)
  const stream = createReadStream(dest)
  stream.on('close', () => unlink(dest, () => {}))
  return reply.send(stream)
})

/* ---- OPML 匯出 ---- */
app.get('/api/export-opml', (_req, reply) => {
  reply.header('Content-Type', 'text/x-opml; charset=utf-8')
  reply.header('Content-Disposition', 'attachment; filename="folo-lite.opml"')
  return buildOpml()
})

app.post('/api/refresh', (req, reply) => {
  const { feedId } = req.body ?? {}
  if (feedId) {
    // 單一 feed 直接抓，不走全域 refresh（否則背景排程執行中會被 running 旗標默默丟棄）
    const feed = getFeed(Number(feedId))
    if (!feed) return reply.code(404).send({ error: 'not found' })
    if (feed.kind !== 'rss') return { ok: true }
    fetchFeed(feed).catch((err) => app.log.error(err))
    return { ok: true }
  }
  // 背景執行，前端輪詢 /api/refresh/status 看進度
  refreshFeeds({}).catch((err) => app.log.error(err))
  return { ok: true }
})

app.get('/api/refresh/status', () => refreshStatus)

/* ---- 設定（單列 JSON） ---- */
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

app.get('/api/settings', () => maskSettings(getSettings()))

app.put('/api/settings', (req) => {
  const next = req.body ?? {}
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
  return { ok: true }
})

/* ---- 備份（物件儲存） ---- */
app.post('/api/backup/test', async (_req, reply) => {
  const cfg = s3Config()
  if (!cfg) return reply.code(400).send({ error: '物件儲存設定不完整' })
  try {
    return await testConnection(cfg)
  } catch (err) {
    return reply.code(400).send({ error: err.message })
  }
})

app.post('/api/backup/run', async (_req, reply) => {
  try {
    const { file, bytes, opml, target } = await runBackup()
    return { ok: true, file, bytes, opml, target }
  } catch (err) {
    return reply.code(500).send({ error: err.message })
  }
})

app.get('/api/backup/list', async (_req, reply) => {
  const cfg = s3Config()
  if (!cfg) return reply.code(400).send({ error: '物件儲存設定不完整' })
  try {
    const objects = await listObjects(cfg, 'folo-')
    return objects
      .filter((o) => o.key.endsWith('.db'))
      .sort((a, b) => b.key.localeCompare(a.key))
      .map((o) => ({ key: o.key, size: o.size, lastModified: o.lastModified }))
  } catch (err) {
    return reply.code(400).send({ error: err.message })
  }
})

/* ---- 批次標已讀（滾動即標已讀用） ---- */
app.post('/api/entries/read-batch', (req) => {
  const ids = (req.body?.ids ?? []).map(Number).filter(Number.isFinite)
  const result = markReadBatch(ids)
  return { ok: true, changed: result.changes }
})

/* ---- Readability 全文 ---- */
app.get('/api/entries/:id/readability', async (req, reply) => {
  try {
    const result = await fetchReadability(Number(req.params.id))
    if (result.error) return reply.code(result.status ?? 500).send({ error: result.error })
    return result
  } catch (err) {
    return reply.code(502).send({ error: String(err.message ?? err).slice(0, 200) })
  }
})

/* ---- 翻譯（結果不存 DB，前端自己快取） ---- */
app.post('/api/entries/:id/translate', async (req, reply) => {
  const source = req.body?.source === 'readability' ? 'readability' : 'content'
  let run
  try {
    run = prepareEntryTranslation(Number(req.params.id), source)
  } catch (err) {
    if (err instanceof TranslateError) return reply.code(err.status).send({ error: err.message })
    return reply.code(500).send({ error: `翻譯失敗：${String(err.message ?? err).slice(0, 200)}` })
  }
  // 串流回 NDJSON：每翻好一段就送一行，前端邊收邊插（格式見 prepareEntryTranslation）
  reply.hijack()
  const res = reply.raw
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  })
  // 前端斷線（關掉分頁、重新整理）就中斷還在跑的翻譯，不再消耗額度
  const controller = new AbortController()
  res.on('close', () => { if (!res.writableFinished) controller.abort() })
  try {
    await run((event) => { if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`) }, controller.signal)
  } catch (err) {
    if (!res.destroyed) res.write(`${JSON.stringify({ type: 'error', message: String(err.message ?? err).slice(0, 200) })}\n`)
  }
  res.end()
})

app.post('/api/translate/test', async (_req, reply) => {
  try {
    return await testTranslation()
  } catch (err) {
    if (err instanceof TranslateError) return reply.code(err.status).send({ error: err.message })
    return reply.code(500).send({ error: String(err.message ?? err).slice(0, 200) })
  }
})

/* ---- RSSHub 路由目錄（Discover 分類頁用） ---- */
app.get('/api/rsshub/namespace/:ns', async (req, reply) => {
  try {
    return await rsshubNamespace(req.params.ns)
  } catch (err) {
    return reply.code(502).send({ error: String(err.message ?? err).slice(0, 200) })
  }
})

/* ---- 訂閱管理 ---- */
app.post('/api/feeds/preview', async (req, reply) => {
  const { url } = req.body ?? {}
  if (!url) return reply.code(400).send({ error: 'url 必填' })
  try {
    return await previewFeed(url)
  } catch (err) {
    return reply.code(422).send({ error: String(err.message ?? err).slice(0, 200) })
  }
})

app.post('/api/feeds', async (req, reply) => {
  const { url, title, group, folder } = req.body ?? {}
  if (!url || !title || !group) return reply.code(400).send({ error: 'url / title / group 必填' })
  upsertFeed({ url, title, htmlUrl: req.body.htmlUrl, group, folder })
  const feed = getFeedByUrl(url)
  fetchFeed(feed).catch(() => {})
  return { ok: true, id: feed.id }
})

app.patch('/api/feeds/:id', (req, reply) => {
  const feed = getFeed(Number(req.params.id))
  if (!feed) return reply.code(404).send({ error: 'not found' })
  // 稍後閱讀固定在文章視圖，不能搬走
  if (feed.kind !== 'rss' && (req.body?.group !== undefined || req.body?.folder !== undefined)) {
    return reply.code(400).send({ error: '稍後閱讀不能移動' })
  }
  updateFeed(feed.id, req.body ?? {})
  return { ok: true }
})

/* ---- OPML 匯入（body 直接是 OPML/XML 內容） ---- */
app.addContentTypeParser(['text/xml', 'application/xml'], { parseAs: 'string' }, (_req, body, done) => done(null, body))
app.post('/api/import-opml', (req, reply) => {
  // 空檔案時 body 可能是 undefined，交給 importOpml 回報「沒有內容」；其他型別才是送錯 Content-Type
  if (req.body != null && typeof req.body !== 'string') {
    return reply.code(415).send({ error: '請以 text/xml 傳送 OPML 內容' })
  }
  try {
    const { added, existing, count } = importOpml(req.body ?? '')
    if (added) refreshFeeds({ staleMinutes: 30 }).catch(() => {})
    return { ok: true, added, existing, count }
  } catch (err) {
    if (err instanceof OpmlError) return reply.code(422).send({ error: err.message.slice(0, 200) })
    return reply.code(500).send({ error: `匯入失敗：${String(err.message ?? err).slice(0, 200)}` })
  }
})

app.delete('/api/feeds/:id', (req, reply) => {
  const feed = getFeed(Number(req.params.id))
  if (!feed) return reply.code(404).send({ error: 'not found' })
  if (feed.kind !== 'rss') return reply.code(400).send({ error: '稍後閱讀不能刪除' })
  deleteFeed(feed.id)
  return { ok: true }
})

const webDist = join(__dirname, '..', '..', 'web', 'dist')
if (existsSync(webDist)) {
  app.register(fastifyStatic, { root: webDist })
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html')
    return reply.code(404).send({ error: 'not found' })
  })
}

const port = Number(process.env.PORT) || 3456
await app.listen({ port, host: '0.0.0.0' })
console.log(`folo-lite server: http://localhost:${port}`)

// 啟動時補抓超過 30 分鐘沒更新的 feed，之後每 30 分鐘輪詢一次
refreshFeeds({ staleMinutes: 30 }).catch(() => {})
setInterval(() => refreshFeeds({ staleMinutes: 30 }).catch(() => {}), 30 * 60 * 1000)

// 每日備份：設了物件儲存就上傳，否則寫到 BACKUP_DIR
migrateThreadsLineBreaks()
startBackupSchedule()
