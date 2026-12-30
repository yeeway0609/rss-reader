import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db, queryEntries } from '../src/db.js'
import {
  sanitizeEntryHtml, preserveLineBreaks, fetchFeed, refreshFeeds, previewFeed,
} from '../src/fetcher.js'
import { addFeed, resetDb } from './helpers/db.js'
import { startServer } from './helpers/http.js'

describe('sanitizeEntryHtml', () => {
  it('移除 script 與事件屬性', () => {
    const out = sanitizeEntryHtml('<p onclick="x()">hi<script>alert(1)</script></p>')
    expect(out).toBe('<p>hi</p>')
  })

  it('不允許 javascript: 連結', () => {
    expect(sanitizeEntryHtml('<a href="javascript:alert(1)">x</a>')).not.toMatch(/javascript/)
  })

  it('外部連結開新分頁並加上 noopener', () => {
    expect(sanitizeEntryHtml('<a href="https://other.example/">x</a>'))
      .toBe('<a href="https://other.example/" target="_blank" rel="noopener noreferrer">x</a>')
  })

  it('id 加前綴，頁內錨點跟著改，而且不開新分頁', () => {
    const out = sanitizeEntryHtml('<a href="#fn1" target="_blank">1</a><p id="fn1">note</p>')
    expect(out).toBe('<a href="#entry-fn1">1</a><p id="entry-fn1">note</p>')
  })

  it('舊式 <a name> 錨點補上 id', () => {
    expect(sanitizeEntryHtml('<a name="top"></a>')).toBe('<a name="entry-top" id="entry-top"></a>')
  })

  it('寫成絕對網址的同頁錨點，只有內文真的有那個 id 才改成頁內連結', () => {
    const page = 'https://blog.example/post'
    const html = '<a href="https://blog.example/post#fn1">1</a><a href="https://blog.example/post#missing">2</a><p id="fn1"></p>'
    const out = sanitizeEntryHtml(html, page)
    expect(out).toContain('<a href="#entry-fn1">1</a>')
    expect(out).toContain('<a href="https://blog.example/post#missing" target="_blank" rel="noopener noreferrer">2</a>')
  })

  it('別頁的錨點不當成頁內連結', () => {
    const out = sanitizeEntryHtml('<a href="https://blog.example/other#fn1">x</a><p id="fn1"></p>', 'https://blog.example/post')
    expect(out).toContain('target="_blank"')
  })

  it('相對路徑的圖片、影片與連結以文章網址補成絕對網址', () => {
    const page = 'https://blog.example/posts/one/'
    const out = sanitizeEntryHtml(
      '<img src="/img/a.png"><img src="b.png"><img src="//cdn.example/c.png"><video src="v.mp4" poster="/p.jpg"></video><a href="../two/">x</a>', page)
    expect(out).toContain('<img src="https://blog.example/img/a.png" />')
    expect(out).toContain('<img src="https://blog.example/posts/one/b.png" />')
    expect(out).toContain('<img src="https://cdn.example/c.png" />')
    expect(out).toContain('src="https://blog.example/posts/one/v.mp4" poster="https://blog.example/p.jpg"')
    expect(out).toContain('href="https://blog.example/posts/two/"')
  })

  it('已經是絕對網址的不改寫；沒有文章網址時相對路徑原樣保留', () => {
    expect(sanitizeEntryHtml('<img src="https://a.example/圖.png">', 'https://blog.example/')).toBe('<img src="https://a.example/圖.png" />')
    expect(sanitizeEntryHtml('<img src="/a.png">')).toBe('<img src="/a.png" />')
  })
})

describe('preserveLineBreaks（Threads 換行）', () => {
  it('單一換行變 <br>，空行變新段落', () => {
    expect(preserveLineBreaks('<p>a\nb\n\nc</p>')).toBe('<p>a<br>b</p><p>c</p>')
  })

  it('重複執行結果不變', () => {
    const once = preserveLineBreaks('<p>a\nb\n\nc\n\n\nd</p>')
    expect(preserveLineBreaks(once)).toBe(once)
  })

  it('不在 <p> 底下時分段退回兩個 <br>', () => {
    expect(preserveLineBreaks('<p><a href="#">x\n\ny</a></p>')).toBe('<p><a href="#">x<br><br>y</a></p>')
  })

  it('<pre> 裡的換行原樣保留', () => {
    const html = '<pre>a\nb</pre>'
    expect(preserveLineBreaks(html)).toBe(html)
  })

  it('段落後面的節點跟著最後一段', () => {
    expect(preserveLineBreaks('<p>a\n\nb<img src="x"></p>')).toBe('<p>a</p><p>b<img src="x"></p>')
  })
})

/* ---- 實際抓 feed：本機 HTTP 伺服器當 RSS 來源 ---- */

const rss = (items, { image } = {}) => `<?xml version="1.0"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>Test Feed</title><link>https://site.example</link><description>desc</description>
${image ? `<image><url>${image}</url><title>t</title><link>https://site.example</link></image>` : ''}
${items.join('\n')}
</channel></rss>`

const item = ({ guid, title = guid, date = new Date().toUTCString(), body = '<p>body</p>', extra = '' }) => `
<item><guid>${guid}</guid><title>${title}</title><link>https://site.example/${guid}</link><pubDate>${date}</pubDate>
<description><![CDATA[${body}]]></description>${extra}</item>`

let server
const routes = new Map()
beforeAll(async () => {
  server = await startServer((req, res) => {
    const body = routes.get(req.url)
    if (body == null) return res.writeHead(404).end('nope')
    const isHtml = body.startsWith('<!doctype html>')
    res.writeHead(200, { 'Content-Type': isHtml ? 'text/html' : 'application/rss+xml' }).end(body)
  })
})
afterAll(() => server.close())
beforeEach(() => {
  resetDb()
  routes.clear()
})

const feedRow = (id) => db.prepare('SELECT id, url, title, last_fetched_at AS lastFetchedAt FROM feeds WHERE id = ?').get(id)
const entriesOf = (feedId) => queryEntries({ feedId, limit: 100, withContent: true })

describe('fetchFeed', () => {
  it('寫入文章、收集媒體、記錄抓取時間與頻道圖', async () => {
    routes.set('/feed.xml', rss([
      item({
        guid: 'a',
        body: '<p>hi</p><img src="https://img.example/1.jpg?w=1&amp;h=2"><video src="https://v.example/a.mp4" poster="https://img.example/p.jpg"></video>',
        extra: '<media:content url="https://img.example/m.png" medium="image"/>',
      }),
    ], { image: 'https://img.example/avatar.jpg' }))
    const id = addFeed({ url: `${server.url}/feed.xml` })

    const result = await fetchFeed(feedRow(id))
    expect(result).toEqual({ ok: true, added: 1 })
    const [entry] = entriesOf(id)
    expect(entry.title).toBe('a')
    expect(entry.url).toBe('https://site.example/a')
    // media:content 排最前面，內文 <img> 的 &amp; 要解碼回原始網址
    expect(JSON.parse(entry.media)).toEqual([
      { url: 'https://img.example/m.png', type: 'photo' },
      { url: 'https://v.example/a.mp4', type: 'video', previewImageUrl: 'https://img.example/p.jpg' },
      { url: 'https://img.example/1.jpg?w=1&h=2', type: 'photo' },
    ])
    expect(entry.image).toBe('https://img.example/m.png')
    const feed = db.prepare('SELECT last_fetched_at, last_error, image FROM feeds WHERE id = ?').get(id)
    expect(feed.last_fetched_at).toBeGreaterThan(0)
    expect(feed.last_error).toBeNull()
    expect(feed.image).toBe('https://img.example/avatar.jpg')
  })

  it('內文圖片是相對路徑時，內文、封面與媒體都用絕對網址', async () => {
    routes.set('/feed.xml', rss([item({ guid: 'a', body: '<img src="/img/a.png">' })]))
    const id = addFeed({ url: `${server.url}/feed.xml` })
    await fetchFeed(feedRow(id))
    const [entry] = entriesOf(id)
    expect(entry.content).toContain('src="https://site.example/img/a.png"')
    expect(entry.image).toBe('https://site.example/img/a.png')
    expect(JSON.parse(entry.media)).toEqual([{ url: 'https://site.example/img/a.png', type: 'photo' }])
  })

  it('重抓不會產生重複文章', async () => {
    routes.set('/feed.xml', rss([item({ guid: 'a' }), item({ guid: 'b' })]))
    const id = addFeed({ url: `${server.url}/feed.xml` })
    expect((await fetchFeed(feedRow(id))).added).toBe(2)
    expect((await fetchFeed(feedRow(id))).added).toBe(0)
    expect(entriesOf(id)).toHaveLength(2)
  })

  it('非首次抓取時，超過 7 天的舊文以已讀寫入（清理過的舊文不會復活成未讀）', async () => {
    const old = new Date(Date.now() - 10 * 86400000).toUTCString()
    routes.set('/feed.xml', rss([item({ guid: 'old', date: old })]))
    const id = addFeed({ url: `${server.url}/feed.xml` })
    db.prepare('UPDATE feeds SET last_fetched_at = ? WHERE id = ?').run(Date.now() - 3600000, id)
    await fetchFeed(feedRow(id))
    expect(entriesOf(id)[0].read).toBe(1)
  })

  it('第一次訂閱時舊文仍是未讀', async () => {
    const old = new Date(Date.now() - 10 * 86400000).toUTCString()
    routes.set('/feed.xml', rss([item({ guid: 'old', date: old })]))
    const id = addFeed({ url: `${server.url}/feed.xml` })
    await fetchFeed(feedRow(id))
    expect(entriesOf(id)[0].read).toBe(0)
  })

  it('抓取失敗時記下錯誤，不丟例外', async () => {
    const id = addFeed({ url: `${server.url}/missing.xml` })
    const result = await fetchFeed(feedRow(id))
    expect(result.ok).toBe(false)
    expect(db.prepare('SELECT last_error FROM feeds WHERE id = ?').get(id).last_error).toMatch(/404/)
  })

  it('Threads feed 還原換行，一般 feed 不動', async () => {
    const body = '<p>line1\nline2\n\npara2</p>'
    routes.set('/rsshub/threads/someone', rss([item({ guid: 't', body })]))
    routes.set('/plain.xml', rss([item({ guid: 'p', body })]))
    const threads = addFeed({ url: `${server.url}/rsshub/threads/someone` })
    const plain = addFeed({ url: `${server.url}/plain.xml` })
    await fetchFeed(feedRow(threads))
    await fetchFeed(feedRow(plain))
    expect(entriesOf(threads)[0].content).toBe('<p>line1<br>line2</p><p>para2</p>')
    expect(entriesOf(plain)[0].content).toBe(body)
  })
})

describe('refreshFeeds', () => {
  it('staleMinutes 只抓太久沒更新的 feed，稍後閱讀不抓', async () => {
    routes.set('/a.xml', rss([item({ guid: 'a' })]))
    routes.set('/b.xml', rss([item({ guid: 'b' })]))
    const stale = addFeed({ url: `${server.url}/a.xml` })
    const fresh = addFeed({ url: `${server.url}/b.xml` })
    db.prepare('UPDATE feeds SET last_fetched_at = ? WHERE id = ?').run(Date.now(), fresh)
    const before = server.requests.length

    const status = await refreshFeeds({ staleMinutes: 30 })
    expect(status).toMatchObject({ running: false, total: 1, done: 1 })
    expect(server.requests.slice(before).map((r) => r.url)).toEqual(['/a.xml'])
    expect(entriesOf(stale)).toHaveLength(1)
  })
})

describe('previewFeed', () => {
  it('解析 feed 並回傳前幾篇', async () => {
    routes.set('/feed.xml', rss([item({ guid: 'a', title: 'First' }), item({ guid: 'b' })]))
    const preview = await previewFeed(`${server.url}/feed.xml`)
    expect(preview).toMatchObject({ title: 'Test Feed', siteUrl: 'https://site.example', itemCount: 2, latest: 'First' })
    expect(preview.items).toHaveLength(2)
  })

  it('給的是網頁時，從 <link rel="alternate"> 找出 feed', async () => {
    routes.set('/feed.xml', rss([item({ guid: 'a' })]))
    routes.set('/blog', '<!doctype html><html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head></html>')
    const preview = await previewFeed(`${server.url}/blog`)
    expect(preview.feedUrl).toBe(`${server.url}/feed.xml`)
  })

  it('網頁裡也找不到 feed 時丟出可讀的錯誤', async () => {
    routes.set('/blog', '<!doctype html><html><head></head></html>')
    await expect(previewFeed(`${server.url}/blog`)).rejects.toThrow(/找不到 feed 連結/)
  })
})
