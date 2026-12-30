import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { app } from '../src/app.js'
import { dataDir } from '../src/db.js'
import { declaredIcons } from '../src/favicon.js'
import { addFeed, resetDb } from './helpers/db.js'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
const ddg = (host) => `https://icons.duckduckgo.com/ip3/${host}.ico`

// 網域要像真的（IP 不會送去 DuckDuckGo），所以換掉 fetch 而不是開本機伺服器
let sites
let fetched
beforeEach(() => {
  resetDb()
  rmSync(join(dataDir, 'favicon-cache'), { recursive: true, force: true })
  mkdirSync(join(dataDir, 'favicon-cache'))
  sites = {}
  fetched = []
  vi.stubGlobal('fetch', async (url) => {
    fetched.push(String(url))
    const [status, body] = sites[url] ?? [404, 'nope']
    return new Response(body, { status })
  })
})
afterEach(() => vi.unstubAllGlobals())

const icon = (host) => app.request(`/api/favicon?host=${encodeURIComponent(host)}`)

describe('網站 icon', () => {
  it('優先用網站自己宣告的 icon，第二次讀快取', async () => {
    addFeed({ url: 'https://blog.example/rss.xml' })
    sites['https://blog.example/'] = [200, '<html><head><link rel="icon" href="/i.svg"></head></html>']
    sites['https://blog.example/i.svg'] = [200, SVG]
    const res = await icon('blog.example')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/svg+xml')
    // SVG 可以帶 script，直接開網址時不能在閱讀器的網域執行
    expect(res.headers.get('content-security-policy')).toContain('sandbox')
    expect(await res.text()).toBe(SVG)

    const before = fetched.length
    expect((await icon('blog.example')).status).toBe(200)
    expect(fetched).toHaveLength(before)
  })

  it('/favicon.ico 回 200 但其實是 HTML 時不算，改問 DuckDuckGo', async () => {
    addFeed({ url: 'https://blog.example/rss.xml' })
    sites['https://blog.example/favicon.ico'] = [200, '<!doctype html><html><body><svg></svg></body></html>']
    sites[ddg('blog.example')] = [200, PNG]
    const res = await icon('blog.example')
    expect(res.headers.get('content-type')).toBe('image/png')
  })

  it('DuckDuckGo 的 404 附圖也當作沒有，回 404 讓前端顯示字母頭像', async () => {
    sites[ddg('none.example')] = [404, PNG]
    expect((await icon('none.example')).status).toBe(404)
    // 沒有 icon 的結果也快取
    const before = fetched.length
    expect((await icon('none.example')).status).toBe(404)
    expect(fetched).toHaveLength(before)
  })

  it('沒訂閱的網站不直接連，內部位址連 DuckDuckGo 都不問', async () => {
    await icon('other.example')
    expect(fetched).toEqual([ddg('other.example')])
    fetched.length = 0
    for (const host of ['127.0.0.1', '192.168.1.1:8080', 'localhost']) expect((await icon(host)).status).toBe(404)
    expect(fetched).toEqual([])
  })

  it('host 格式不對回 400', async () => {
    for (const host of ['', 'a.example/x', 'user@a.example', '%']) expect((await icon(host)).status).toBe(400)
  })

  it('大的 icon 優先，apple-touch-icon 排最後', () => {
    const html = `<html><head><link rel="apple-touch-icon" sizes="180x180" href="t.png"><link rel="shortcut icon" href="s.ico">
      <link rel="icon" sizes="32x32" href="32.png"><link rel="icon" sizes="96x96" href="96.png"><link rel="mask-icon" href="m.svg"></head></html>`
    expect(declaredIcons(html, 'https://a.example/x/')).toEqual(
      ['96.png', '32.png', 's.ico', 't.png'].map((f) => `https://a.example/x/${f}`))
  })
})
