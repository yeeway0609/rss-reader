// e2e 用的 rss-reader：暫存資料目錄 + 本機假的外部服務（RSS、網頁、翻譯 API），灌好資料後啟動。
// 由 playwright.config.ts 的 webServer 啟動；不碰 data/rss-reader.db，也不佔用 3456（容器在用）
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APP_PORT = Number(process.env.E2E_PORT) || 4599
// 固定路徑、啟動時先清空：Playwright 結束時直接砍掉伺服器，來不及自己清
const dataDir = join(tmpdir(), 'rss-reader-e2e')
rmSync(dataDir, { recursive: true, force: true })
mkdirSync(dataDir, { recursive: true })

// 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
// 36×64、4 秒、有聲音
const CLIP = readFileSync(new URL('./fixtures/portrait.webm', import.meta.url))
const now = Date.now()
const day = (n) => new Date(now - n * 3600_000).toUTCString()
const item = (base, { guid, title, body, hoursAgo, extra = '' }) => `<item><guid>${guid}</guid><title>${title}</title>
<link>${base}/post/${guid}</link><pubDate>${day(hoursAgo)}</pubDate><description><![CDATA[${body}]]></description>${extra}</item>`
const rss = (title, base, items, channelImage) => `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel><title>${title}</title><link>${base}</link><description>${title}</description>${channelImage ? `<image><url>${channelImage}</url><title>${title}</title><link>${base}</link></image>` : ''}${items.join('')}</channel></rss>`

// 手機寬度放不下的表格
const WIDE_TABLE = `<table><tbody><tr>${Array.from({ length: 10 }, (_, i) => `<td>$${i}00,000</td>`).join('')}</tr></tbody></table>`

const feeds = (base) => ({
  '/articles.xml': rss('Dev Blog', base, [
    item(base, { guid: 'a1', title: 'Rust 2026 roadmap', hoursAgo: 1, body: '<p>The Rust team published a new roadmap.</p><p>Read <a href="https://rust-lang.org">the blog</a> for details.</p>' + WIDE_TABLE }),
    item(base, { guid: 'a2', title: 'Understanding SQLite WAL', hoursAgo: 2, body: '<p>WAL mode lets readers and writers work together.</p><pre><code>PRAGMA journal_mode = WAL;</code></pre>' }),
    item(base, { guid: 'a3', title: 'CSS anchor positioning', hoursAgo: 3, body: '<p>Anchor positioning is finally here.</p>' }),
  ], `${base}/broken.png`), // 頻道圖 404，icon 要退回 /favicon.ico
  '/social.xml': rss('Alice', base, [
    item(base, { guid: 's1', title: 'Morning walk', hoursAgo: 1, body: `<p>Beautiful morning in the park</p><img src="${base}/img/s1.png">` }),
    item(base, { guid: 's2', title: 'Coffee', hoursAgo: 4, body: '<p>Second coffee of the day</p>' }),
    item(base, { guid: 's3', title: 'Clip', hoursAgo: 5, body: `<p>A portrait clip</p><video src="${base}/clip/1.webm" poster="${base}/img/c1.png"></video>` }),
    item(base, { guid: 's4', title: 'Mixed', hoursAgo: 6, body: `<p>Clip with photos</p><video src="${base}/clip/2.webm" poster="${base}/img/c2.png"></video><img src="${base}/img/m1.png"><img src="${base}/img/m2.png">` }),
  ]),
  '/pictures.xml': rss('Gallery', base, [
    item(base, { guid: 'p1', title: 'Sunset', hoursAgo: 1, body: `<img src="${base}/img/p1.png">` }),
    item(base, { guid: 'p2', title: 'Mountains', hoursAgo: 2, body: `<img src="${base}/img/p2.png">` }),
  ]),
})

const articlePage = (title) => `<!doctype html><html><head><title>${title}</title>
<meta property="og:title" content="${title}"><meta property="og:site_name" content="Saved Site"></head><body><article><h1>${title}</h1>
${Array.from({ length: 6 }, (_, i) => `<p>Saved paragraph ${i} with enough words to count as an article body.</p>`).join('')}
</article></body></html>`

const fixture = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const base = `http://${req.headers.host}`
  if (req.url.startsWith('/img/') || req.url === '/favicon.ico') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG)
  if (req.url.startsWith('/clip/')) return res.writeHead(200, { 'Content-Type': 'video/webm' }).end(CLIP)
  const feed = feeds(base)[req.url]
  if (feed) return res.writeHead(200, { 'Content-Type': 'application/rss+xml' }).end(feed)
  if (req.url.startsWith('/page/')) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(articlePage(`Saved: ${req.url.slice(6)}`))
  // OpenAI 相容的翻譯 API：每段加上「【譯】」前綴
  if (req.url === '/v1/chat/completions') {
    const payload = JSON.parse(body)
    const { segments } = JSON.parse(payload.messages[1].content)
    const content = JSON.stringify({ translations: segments.map((s) => `【譯】${s}`) })
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
  }
  res.writeHead(404).end()
})
await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve))
const fixtureBase = `http://127.0.0.1:${fixture.address().port}`

/* ---- 灌資料：環境變數要在 import server 模組之前設好 ---- */
process.env.DATA_DIR = dataDir
process.env.BACKUP_DIR = join(dataDir, 'backups')
process.env.RSSHUB_BASE = ''
process.env.PORT = String(APP_PORT)

const { importOpml } = await import('../server/src/opml.js')
const { refreshFeeds } = await import('../server/src/fetcher.js')
const { saveSettings } = await import('../server/src/db.js')
importOpml(`<?xml version="1.0"?><opml version="2.0"><body>
  <outline text="Articles"><outline text="Tech">
    <outline text="Dev Blog" xmlUrl="${fixtureBase}/articles.xml" htmlUrl="${fixtureBase}"/>
  </outline></outline>
  <outline text="SocialMedia"><outline text="Alice" xmlUrl="${fixtureBase}/social.xml"/></outline>
  <outline text="Pictures"><outline text="Gallery" xmlUrl="${fixtureBase}/pictures.xml"/></outline>
</body></opml>`)
await refreshFeeds({})
saveSettings({ translation: { baseUrl: `${fixtureBase}/v1`, model: 'fake-model', apiKey: '', targetLang: 'zh-TW' } })

await import('../server/src/index.js')
console.log(`[e2e] fixtures: ${fixtureBase}  data: ${dataDir}`)
