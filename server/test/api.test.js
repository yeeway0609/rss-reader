// HTTP 層：路由、參數轉換、狀態碼、敏感資料遮蔽。用 app.request()，不開真的 port
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../src/app.js'
import { getEntry, getFeed, getSettings, listFeeds, readLaterFeedId, saveSettings, setEntryState } from '../src/db.js'
import { addEntry, addFeed, resetDb } from './helpers/db.js'
import { startServer } from './helpers/http.js'

beforeEach(resetDb)

/** 打 API 並把回應讀完：statusCode、headers、body（文字）、json()、raw（Buffer） */
async function call(url, init) {
  const res = await app.request(url, init)
  const raw = Buffer.from(await res.arrayBuffer())
  const body = raw.toString('utf8')
  return { statusCode: res.status, headers: res.headers, body, raw, json: () => JSON.parse(body) }
}
const get = (url) => call(url)
const send = (method, url, payload) => call(url, payload === undefined
  ? { method }
  : { method, body: JSON.stringify(payload), headers: { 'content-type': 'application/json' } })

describe('文章', () => {
  it('GET /api/entries 把 query string 轉成查詢條件', async () => {
    const a = addFeed({ group: 'Articles' })
    const s = addFeed({ group: 'SocialMedia' })
    const read = addEntry(a, { publishedAt: 1000 })
    const unread = addEntry(a, { publishedAt: 2000 })
    addEntry(s)
    setEntryState(read, { read: true })

    const res = await get('/api/entries?group=Articles&unread=1')
    expect(res.statusCode).toBe(200)
    expect(res.json().map((e) => e.id)).toEqual([unread])

    const byIds = await get(`/api/entries?feedIds=${a},abc&order=asc`)
    expect(byIds.json().map((e) => e.id)).toEqual([read, unread])
  })

  it('limit 上限 200', async () => {
    const feed = addFeed()
    for (let i = 0; i < 205; i++) addEntry(feed)
    expect((await get('/api/entries?limit=9999')).json()).toHaveLength(200)
    expect((await get('/api/entries')).json()).toHaveLength(60)
  })

  it('設定關掉「稍後閱讀混在時間軸」時，時間軸排除稍後閱讀，收藏照樣顯示', async () => {
    await send('POST', '/api/read-later', { url: 'https://blog.example/a', html: '<p>x</p>' })
    const savedId = (await get(`/api/entries?feedId=${readLaterFeedId()}`)).json()[0].id
    setEntryState(savedId, { starred: true })

    expect((await get('/api/entries?group=Articles')).json()).toHaveLength(1)
    await send('PUT', '/api/settings', { readLaterInTimeline: false })
    expect((await get('/api/entries?group=Articles')).json()).toHaveLength(0)
    expect((await get('/api/entries?starred=1')).json()).toHaveLength(1)
  })

  it('GET /api/entries/:id 找不到回 404', async () => {
    expect((await get('/api/entries/999999')).statusCode).toBe(404)
  })

  it('標已讀、收藏、批次標已讀、全部已讀', async () => {
    const feed = addFeed()
    const [a, b, c] = [addEntry(feed), addEntry(feed), addEntry(feed)]
    await send('POST', `/api/entries/${a}/state`, { starred: true })
    expect(getEntry(a)).toMatchObject({ starred: 1, read: 0 })

    const batch = await send('POST', '/api/entries/read-batch', { ids: [a, 'x', b] })
    expect(batch.json()).toEqual({ ok: true, changed: 2 })

    const all = await send('POST', '/api/mark-all-read', {})
    expect(all.json()).toEqual({ ok: true, changed: 1 })
    expect(getEntry(c).read).toBe(1)
  })

  it('搜尋：空字串直接回空結果', async () => {
    const feed = addFeed({ title: 'Rust Blog' })
    addEntry(feed, { title: 'rust 1.90' })
    expect((await get('/api/search?q=%20')).json()).toEqual({ entries: [], feeds: [] })
    const res = (await get('/api/search?q=rust')).json()
    expect(res.entries).toHaveLength(1)
    expect(res.feeds.map((f) => f.id)).toEqual([feed])
  })
})

describe('訂閱源', () => {
  it('POST /api/feeds 把 rsshub:// 轉成 https://rsshub.app/ 再存', async () => {
    const res = await send('POST', '/api/feeds', { url: 'rsshub://a/b', title: 'A', group: 'Articles' })
    expect(res.statusCode).toBe(200)
    expect(getFeed(res.json().id).url).toBe('https://rsshub.app/a/b')
  })

  it('POST /api/feeds 缺欄位回 400', async () => {
    expect((await send('POST', '/api/feeds', { url: 'https://a.example/rss' })).statusCode).toBe(400)
  })

  it('PATCH 改名、搬資料夾；不存在回 404', async () => {
    const id = addFeed()
    expect((await send('PATCH', `/api/feeds/${id}`, { title: 'New', folder: 'F', autoTranslate: true })).statusCode).toBe(200)
    expect(listFeeds().find((f) => f.id === id)).toMatchObject({ title: 'New', folder: 'F', autoTranslate: 1 })
    expect((await send('PATCH', '/api/feeds/999999', { title: 'x' })).statusCode).toBe(404)
  })

  it('稍後閱讀不能搬移、不能刪除', async () => {
    const id = readLaterFeedId()
    expect((await send('PATCH', `/api/feeds/${id}`, { group: 'Pictures' })).statusCode).toBe(400)
    expect((await send('PATCH', `/api/feeds/${id}`, { title: '我的清單' })).statusCode).toBe(200)
    expect((await send('DELETE', `/api/feeds/${id}`)).statusCode).toBe(400)
  })

  it('DELETE 刪除訂閱源與其文章', async () => {
    const id = addFeed()
    const entry = addEntry(id)
    expect((await send('DELETE', `/api/feeds/${id}`)).statusCode).toBe(200)
    expect(getEntry(entry)).toBeUndefined()
    expect((await send('DELETE', `/api/feeds/${id}`)).statusCode).toBe(404)
  })
})

describe('OPML', () => {
  const xml = '<?xml version="1.0"?><opml version="2.0"><body><outline text="Articles"><outline text="A" xmlUrl="https://127.0.0.1:1/a.xml"/></outline></body></opml>'
  const importXml = (payload, contentType = 'text/xml') =>
    call('/api/import-opml', { method: 'POST', body: payload, headers: { 'content-type': contentType } })

  it('匯入後匯出看得到', async () => {
    const res = await importXml(xml)
    expect(res.json()).toEqual({ ok: true, added: 1, existing: 0, count: 1 })
    const exported = await get('/api/export-opml')
    expect(exported.headers.get('content-type')).toMatch(/text\/x-opml/)
    expect(exported.body).toContain('xmlUrl="https://127.0.0.1:1/a.xml"')
  })

  it('格式錯誤回 422，送錯 Content-Type 回 415', async () => {
    expect((await importXml('<opml>')).statusCode).toBe(422)
    expect((await importXml(JSON.stringify({ a: 1 }), 'application/json')).statusCode).toBe(415)
  })
})

describe('設定：金鑰不外流', () => {
  it('GET 只回「有沒有設過」，PUT 留空沿用舊值、送 null 清除', async () => {
    await send('PUT', '/api/settings', {
      s3: { enabled: true, endpoint: 'https://s3', bucket: 'b', accessKeyId: 'id', secretAccessKey: 'SECRET' },
      translation: { baseUrl: 'https://llm', model: 'm', apiKey: 'APIKEY' },
    })
    const masked = (await get('/api/settings')).json()
    expect(JSON.stringify(masked)).not.toMatch(/SECRET|APIKEY/)
    expect(masked.s3).toMatchObject({ hasSecret: true, bucket: 'b' })
    expect(masked.translation).toMatchObject({ hasApiKey: true, model: 'm' })

    // 前端把拿到的設定原樣送回（含 hasSecret、空字串的金鑰）
    await send('PUT', '/api/settings', { ...masked, s3: { ...masked.s3, secretAccessKey: '' }, translation: { ...masked.translation, apiKey: '' } })
    expect(getSettings().s3.secretAccessKey).toBe('SECRET')
    expect(getSettings().translation.apiKey).toBe('APIKEY')
    expect(getSettings().s3).not.toHaveProperty('hasSecret')

    await send('PUT', '/api/settings', { ...masked, s3: { ...masked.s3, secretAccessKey: null }, translation: { ...masked.translation, apiKey: null } })
    expect(getSettings().s3.secretAccessKey).toBe('')
    expect(getSettings().translation.apiKey).toBe('')
  })
})

describe('稍後閱讀', () => {
  it('兩個路徑都能存；捷徑要的 message 會說明是新的還是重複', async () => {
    const first = await send('POST', '/api/service/read-later', { url: 'https://blog.example/post', html: '<p>x</p>' })
    expect(first.json()).toMatchObject({ ok: true, created: true, message: '已加入稍後閱讀' })
    const again = await send('POST', '/api/read-later', { url: 'https://blog.example/post' })
    expect(again.json()).toMatchObject({ ok: true, created: false, id: first.json().id })
    expect(again.json().message).toMatch(/已經存過了/)
  })

  it('沒有網址回 400', async () => {
    const res = await send('POST', '/api/read-later', { url: 'hello' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toBe('沒有找到網址')
  })

  it('只能刪稍後閱讀的文章', async () => {
    const rssEntry = addEntry(addFeed())
    expect((await send('DELETE', `/api/read-later/${rssEntry}`)).statusCode).toBe(404)
    const { id } = (await send('POST', '/api/read-later', { url: 'https://blog.example/b', html: '<p>x</p>' })).json()
    expect((await send('DELETE', `/api/read-later/${id}`)).json()).toEqual({ ok: true })
    expect(getEntry(id)).toBeUndefined()
  })
})

describe('資料管理', () => {
  it('cleanup 的天數要是正整數', async () => {
    expect((await send('POST', '/api/data/cleanup', { days: 0 })).statusCode).toBe(400)
    expect((await send('POST', '/api/data/cleanup', { days: 1.5 })).statusCode).toBe(400)
    expect((await send('POST', '/api/data/cleanup', { days: 30 })).json()).toEqual({ ok: true, deleted: 0 })
  })

  it('stats 與下載備份', async () => {
    addEntry(addFeed())
    expect((await get('/api/data/stats')).json()).toMatchObject({ entries: 1, unread: 1 })
    const backup = await get('/api/data/backup')
    expect(backup.statusCode).toBe(200)
    expect(backup.raw.subarray(0, 15).toString()).toBe('SQLite format 3')
  })

  it('物件儲存沒設定時，測試連線回 400', async () => {
    expect((await send('POST', '/api/backup/test')).statusCode).toBe(400)
  })
})

describe('圖片代理', () => {
  it('只代理白名單網域（避免變成 SSRF 開放代理）', async () => {
    for (const url of ['http://127.0.0.1/a.jpg', 'https://evil.example/a.jpg', 'https://fbcdn.net.evil.example/a.jpg', 'https://claude.dev.evil.example/a.jpg']) {
      expect((await get(`/api/img?url=${encodeURIComponent(url)}`)).statusCode).toBe(400)
    }
  })
})

describe('HTTP 細節', () => {
  it('不存在的 API 回 404 JSON', async () => {
    const res = await get('/api/nope')
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ error: 'not found' })
  })

  it('壞掉的 JSON 當成空 body，由各路由回 400，不會變成 500', async () => {
    const res = await call('/api/feeds', { method: 'POST', body: '{oops', headers: { 'content-type': 'application/json' } })
    expect(res.statusCode).toBe(400)
  })

  it('一般 API 的 body 上限 1MB；稍後閱讀可以帶整頁 HTML（20MB）', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024)
    const tooBig = await send('PUT', '/api/settings', { big })
    expect(tooBig.statusCode).toBe(413)
    expect(getSettings()).toEqual({})

    const page = `<html><body><article>${'<p>long article paragraph text. </p>'.repeat(60_000)}</article></body></html>`
    expect(page.length).toBeGreaterThan(2 * 1024 * 1024)
    const saved = await send('POST', '/api/read-later', { url: 'https://big.example/post', html: page })
    expect(saved.statusCode).toBe(200)
    expect(saved.json()).toMatchObject({ ok: true, created: true })
  })

  it('翻譯回 NDJSON 串流：skeleton → seg → done', async () => {
    const llm = await startServer((req, res, { body }) => {
      const { segments } = JSON.parse(JSON.parse(body).messages[1].content)
      const content = JSON.stringify({ translations: segments.map((s) => `譯:${s}`) })
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
    })
    try {
      saveSettings({ translation: { baseUrl: llm.url, model: 'm' } })
      const id = addEntry(addFeed(), { content: '<p>Hello</p>' })
      const res = await send('POST', `/api/entries/${id}/translate`, {})
      expect(res.statusCode).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/application\/x-ndjson/)
      const events = res.body.trim().split('\n').map((line) => JSON.parse(line))
      expect(events).toEqual([
        { type: 'skeleton', html: '<p data-fl-seg="0">Hello</p>', total: 1 },
        { type: 'seg', i: 0, html: '譯:Hello' },
        { type: 'done', translated: 1 },
      ])
    } finally {
      await llm.close()
    }
  })

  it('翻好的存起來：資料統計算得到，清除後就沒了', async () => {
    const llm = await startServer((req, res, { body }) => {
      const { segments } = JSON.parse(JSON.parse(body).messages[1].content)
      const content = JSON.stringify({ translations: segments.map((s) => `譯:${s}`) })
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
    })
    try {
      saveSettings({ translation: { baseUrl: llm.url, model: 'm' } })
      const id = addEntry(addFeed(), { content: '<p>Hello</p>' })
      await send('POST', `/api/entries/${id}/translate`, {})
      expect((await get('/api/data/stats')).json().translationsCached).toBe(1)
      expect((await send('POST', '/api/data/clear-translations', {})).json()).toEqual({ ok: true, cleared: 1 })
      expect((await get('/api/data/stats')).json().translationsCached).toBe(0)
    } finally {
      await llm.close()
    }
  })

  it('POST /api/translate/prefetch 馬上回應（沒設定翻譯服務也不報錯）', async () => {
    const res = await send('POST', '/api/translate/prefetch')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ ok: true })
  })

  it('翻譯在開始串流前的錯誤回一般的錯誤狀態碼', async () => {
    const id = addEntry(addFeed())
    const res = await send('POST', `/api/entries/${id}/translate`, {})
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toMatch(/翻譯服務/)
  })
})
