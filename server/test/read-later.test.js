import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db, getEntry, queryEntries, readLaterFeedId } from '../src/db.js'
import { normalizeUrl, articleFromHtml, saveReadLater, ReadLaterError } from '../src/read-later.js'
import { resetDb } from './helpers/db.js'
import { startServer, waitFor } from './helpers/http.js'

const article = ({ title = 'Page title', meta = '', body } = {}) => `<!doctype html><html><head>
<title>${title}</title>${meta}</head><body><article><h1>${title}</h1>
${body ?? Array.from({ length: 6 }, (_, i) => `<p>Paragraph ${i} with enough words to look like a real article body for Readability.</p>`).join('')}
<img src="/img/a.png"></article></body></html>`

describe('normalizeUrl', () => {
  it('去掉追蹤參數與 hash，保留其他參數', () => {
    expect(normalizeUrl('https://a.example/p?id=1&utm_source=x&utm_medium=y&fbclid=z#top'))
      .toBe('https://a.example/p?id=1')
  })

  it('連續的追蹤參數全部去掉（邊走 iterator 邊刪會漏掉後一個）', () => {
    expect(normalizeUrl('https://a.example/p?utm_source=a&utm_medium=b&utm_campaign=c&gclid=d'))
      .toBe('https://a.example/p')
  })

  it('從「標題 + 網址」的分享文字取出網址', () => {
    expect(normalizeUrl('好文推薦 https://a.example/post?x=1 快看')).toBe('https://a.example/post?x=1')
  })

  it.each([
    ['', /沒有找到網址/],
    ['just text', /沒有找到網址/],
    ['ftp://a.example/file', /沒有找到網址/],
  ])('無效輸入丟 ReadLaterError：%j', (input, message) => {
    expect(() => normalizeUrl(input)).toThrow(ReadLaterError)
    expect(() => normalizeUrl(input)).toThrow(message)
  })
})

describe('articleFromHtml', () => {
  it('優先用 og metadata', () => {
    const html = article({
      meta: `<meta property="og:title" content="OG Title"><meta property="og:site_name" content="Site">
        <meta property="og:image" content="/cover.jpg"><meta name="author" content="Alice">
        <meta property="article:published_time" content="2026-01-02T03:04:05Z">`,
    })
    const a = articleFromHtml(html, 'https://blog.example/post')
    expect(a).toMatchObject({
      title: 'OG Title',
      siteName: 'Site',
      image: 'https://blog.example/cover.jpg',
      author: 'Alice',
      publishedAt: Date.parse('2026-01-02T03:04:05Z'),
    })
    // 內文圖片的相對路徑轉成絕對網址
    expect(a.content).toContain('https://blog.example/img/a.png')
    expect(a.snippet.length).toBeLessThanOrEqual(240)
  })

  it('沒有 metadata 時退回 JSON-LD 日期與網域名稱', () => {
    const html = article({ meta: '<script type="application/ld+json">{"datePublished": "2025-05-06T00:00:00Z"}</script>' })
    const a = articleFromHtml(html, 'https://www.blog.example/post')
    expect(a.siteName).toBe('blog.example')
    expect(a.publishedAt).toBe(Date.parse('2025-05-06T00:00:00Z'))
  })

  it('抽不出正文時丟錯', () => {
    expect(() => articleFromHtml('<html><body></body></html>', 'https://a.example/')).toThrow(/無法從原文抽出正文/)
  })
})

describe('saveReadLater', () => {
  let server
  const pages = new Map()
  beforeAll(async () => {
    server = await startServer((req, res) => {
      const html = pages.get(req.url)
      if (!html) return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(html)
    })
  })
  afterAll(() => server.close())
  beforeEach(() => {
    resetDb()
    pages.clear()
  })

  it('先建佔位文章立刻回應，全文在背景補上', async () => {
    pages.set('/post', article({ title: 'Fetched' }))
    const { id, created } = saveReadLater({ url: `${server.url}/post?utm_source=x` })
    expect(created).toBe(true)
    const placeholder = getEntry(id)
    expect(placeholder).toMatchObject({ url: `${server.url}/post`, feedKind: 'read_later', read: 0 })

    const filled = await waitFor(() => getEntry(id).content && getEntry(id))
    expect(filled.title).toBe('Fetched')
    expect(filled.content).toContain('Paragraph 0')
  })

  it('呼叫端帶 html 時不由 server 抓', async () => {
    const before = server.requests.length
    const { id } = saveReadLater({ url: 'https://private.example/page', html: article({ title: 'From extension' }) })
    await waitFor(() => getEntry(id).content)
    expect(getEntry(id).title).toBe('From extension')
    expect(server.requests.length).toBe(before)
  })

  it('同一個網址再存一次：不重複建立，移回最上面並標回未讀', async () => {
    const html = article()
    const first = saveReadLater({ url: 'https://a.example/x', html })
    await waitFor(() => getEntry(first.id).content)
    db.prepare('UPDATE entries SET read = 1, published_at = 1 WHERE id = ?').run(first.id)

    const second = saveReadLater({ url: 'https://a.example/x#comments' })
    expect(second).toEqual({ id: first.id, created: false })
    expect(getEntry(first.id).read).toBe(0)
    expect(getEntry(first.id).publishedAt).toBeGreaterThan(1)
    expect(queryEntries({ feedId: readLaterFeedId(), limit: 10 })).toHaveLength(1)
  })

  it('抓不到時佔位文章留著', async () => {
    const { id } = saveReadLater({ url: `${server.url}/missing` })
    await waitFor(() => server.requests.some((r) => r.url === '/missing'))
    await new Promise((r) => setTimeout(r, 50))
    expect(getEntry(id)).toMatchObject({ content: null, title: `${server.url}/missing` })
  })
})
