import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { decodeBody, fetchText } from '../src/fetch-text.js'
import { fetchFeed } from '../src/fetcher.js'
import { fetchPage } from '../src/readability.js'
import { db, queryEntries } from '../src/db.js'
import { addFeed, resetDb } from './helpers/db.js'
import { startServer } from './helpers/http.js'

// 「中文測試」的 Big5 位元組（Node 的 TextEncoder 只會編 UTF-8，只好手寫）
const BIG5_TEXT = Buffer.from([0xa4, 0xa4, 0xa4, 0xe5, 0xb4, 0xfa, 0xb8, 0xd5])
const ascii = (s) => Buffer.from(s, 'latin1')
const big5Doc = (before, after) => Buffer.concat([ascii(before), BIG5_TEXT, ascii(after)])

describe('decodeBody', () => {
  it('Content-Type 有 charset 就照它解', () => {
    expect(decodeBody(BIG5_TEXT, 'text/html; charset=Big5')).toBe('中文測試')
  })

  it('沒有 header 時看文件內的 <?xml encoding> 或 <meta charset>', () => {
    expect(decodeBody(big5Doc('<?xml version="1.0" encoding="big5"?><t>', '</t>'), 'application/xml')).toContain('中文測試')
    expect(decodeBody(big5Doc('<html><head><meta charset="big5"></head><p>', '</p>'), 'text/html')).toContain('中文測試')
    expect(decodeBody(big5Doc('<meta http-equiv="Content-Type" content="text/html; charset=big5"><p>', '</p>'), null)).toContain('中文測試')
  })

  it('header 優先於文件內宣告；BOM 又優先於兩者', () => {
    const utf8 = Buffer.from('<meta charset="big5"><p>中文</p>')
    expect(decodeBody(utf8, 'text/html; charset=utf-8')).toContain('中文')
    expect(decodeBody(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8]), 'text/html; charset=big5')).toContain('中文')
  })

  it('什麼都沒宣告：合法 UTF-8 就是 UTF-8，不是的話當 Big5', () => {
    expect(decodeBody(Buffer.from('<p>中文</p>'), 'text/html')).toBe('<p>中文</p>')
    expect(decodeBody(big5Doc('<p>', '</p>'), 'text/html')).toBe('<p>中文測試</p>')
  })

  it('不認得的編碼名稱不會丟錯，改用後面的判斷', () => {
    expect(decodeBody(Buffer.from('<p>中文</p>'), 'text/html; charset=x-made-up')).toBe('<p>中文</p>')
  })
})

let server
const routes = new Map()
beforeAll(async () => {
  server = await startServer((req, res) => {
    const route = routes.get(req.url)
    if (!route) return res.writeHead(404).end('nope')
    res.writeHead(route.status ?? 200, { 'Content-Type': route.type }).end(route.body)
  })
})
afterAll(() => server.close())
beforeEach(() => {
  resetDb()
  routes.clear()
})

describe('抓取時依編碼解碼', () => {
  it('Big5 的 RSS：標題與內文不是亂碼', async () => {
    routes.set('/big5.xml', {
      type: 'application/rss+xml',
      body: Buffer.concat([
        ascii('<?xml version="1.0" encoding="big5"?><rss version="2.0"><channel><title>'), BIG5_TEXT,
        ascii('</title><item><guid>1</guid><title>'), BIG5_TEXT,
        ascii('</title><link>https://site.example/1</link><description>'), BIG5_TEXT, ascii('</description></item></channel></rss>'),
      ]),
    })
    const id = addFeed({ url: `${server.url}/big5.xml` })
    const feed = db.prepare('SELECT id, url, title, last_fetched_at AS lastFetchedAt FROM feeds WHERE id = ?').get(id)
    expect(await fetchFeed(feed)).toEqual({ ok: true, added: 1 })
    const [entry] = queryEntries({ feedId: id, limit: 10, withContent: true })
    expect(entry.title).toBe('中文測試')
    expect(entry.content).toContain('中文測試')
  })

  it('Big5 的網頁（只有 <meta charset>）：全文抓取不是亂碼', async () => {
    routes.set('/page', { type: 'text/html', body: big5Doc('<!doctype html><html><head><meta charset="big5"><title>t</title></head><body><p>', '</p></body></html>') })
    const page = await fetchPage(`${server.url}/page`)
    expect(page.html).toContain('<p>中文測試</p>')
  })

  it('非 2xx：fetchPage 丟出帶狀態碼的錯誤；anyStatus 時照樣回傳內容', async () => {
    routes.set('/gone', { status: 410, type: 'text/html', body: '<p>gone</p>' })
    await expect(fetchPage(`${server.url}/gone`)).rejects.toMatchObject({ message: '原文回應 410', status: 502 })
    expect((await fetchText(`${server.url}/gone`, { anyStatus: true })).text).toBe('<p>gone</p>')
  })
})
