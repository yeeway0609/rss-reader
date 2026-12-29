import { beforeEach, describe, expect, it } from 'vitest'
import { XMLParser } from 'fast-xml-parser'
import { listFeeds, readLaterFeedId } from '../src/db.js'
import { importOpml, buildOpml, OpmlError } from '../src/opml.js'
import { resetDb } from './helpers/db.js'

beforeEach(resetDb)

const opml = (body) => `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head/><body>${body}</body></opml>`
const rssFeeds = () => listFeeds().filter((f) => f.kind === 'rss')

describe('importOpml', () => {
  it('第一層是視圖、第二層是資料夾', () => {
    const result = importOpml(opml(`
      <outline text="Articles">
        <outline text="Tech">
          <outline text="HN" xmlUrl="https://hn.example/rss" htmlUrl="https://hn.example"/>
        </outline>
        <outline title="Loose" xmlUrl="https://loose.example/rss"/>
      </outline>
      <outline text="Root" xmlUrl="https://root.example/rss"/>
    `))
    expect(result).toEqual({ added: 3, existing: 0, count: 3 })
    const byUrl = Object.fromEntries(rssFeeds().map((f) => [f.url, f]))
    expect(byUrl['https://hn.example/rss']).toMatchObject({ title: 'HN', group: 'Articles', folder: 'Tech', htmlUrl: 'https://hn.example' })
    expect(byUrl['https://loose.example/rss']).toMatchObject({ title: 'Loose', group: 'Articles', folder: null })
    expect(byUrl['https://root.example/rss']).toMatchObject({ group: '未分類' })
  })

  it('重複匯入不會重複建立，並回報已訂閱數量', () => {
    const xml = opml('<outline text="A" xmlUrl="https://a.example/rss"/>')
    importOpml(xml)
    expect(importOpml(xml)).toEqual({ added: 0, existing: 1, count: 1 })
    expect(rssFeeds()).toHaveLength(1)
  })

  it('rsshub:// 轉成 https://rsshub.app/ 再存，抓取端才認得', () => {
    importOpml(opml(`
      <outline text="A" xmlUrl="rsshub://github/issue/a/b"/>
      <outline text="A" xmlUrl="https://rsshub.app/github/issue/a/b"/>
    `))
    expect(rssFeeds().map((f) => f.url)).toEqual(['https://rsshub.app/github/issue/a/b'])
  })

  it('同一個網址在檔案裡出現兩次只算一次', () => {
    const result = importOpml(opml(`
      <outline text="A" xmlUrl="https://a.example/rss"/>
      <outline text="A again" xmlUrl="https://a.example/rss"/>
    `))
    expect(result).toEqual({ added: 1, existing: 0, count: 1 })
  })

  it('前後空白不算格式錯誤', () => {
    expect(importOpml(`\n\n  ${opml('<outline text="A" xmlUrl="https://a.example/rss"/>')}\n`).count).toBe(1)
  })

  it.each([
    ['', /檔案是空的/],
    ['<opml><body>', /XML 格式錯誤/],
    ['<?xml version="1.0"?><rss></rss>', /找不到 <opml> 根節點/],
    [opml('<outline text="empty folder"/>'), /沒有任何訂閱源/],
  ])('讀不出訂閱源時丟 OpmlError：%j', (xml, message) => {
    expect(() => importOpml(xml)).toThrow(OpmlError)
    expect(() => importOpml(xml)).toThrow(message)
    expect(rssFeeds()).toHaveLength(0)
  })
})

describe('buildOpml', () => {
  it('匯出再匯入得到相同的訂閱結構，且不含稍後閱讀', () => {
    readLaterFeedId()
    importOpml(opml(`
      <outline text="Articles">
        <outline text="Tech &amp; Code"><outline text="A &lt;b&gt;" xmlUrl="https://a.example/rss?x=1&amp;y=2"/></outline>
        <outline text="B" xmlUrl="https://b.example/rss" htmlUrl="https://b.example"/>
      </outline>
      <outline text="Pictures"><outline text="C" xmlUrl="https://c.example/rss"/></outline>
    `))
    const snapshot = () => rssFeeds().map(({ url, title, htmlUrl, group, folder }) => ({ url, title, htmlUrl, group, folder }))
    const before = snapshot()

    const exported = buildOpml()
    expect(exported).not.toContain('local://read-later')
    // 匯出的檔案本身要是合法 XML
    expect(() => new XMLParser().parse(exported)).not.toThrow()

    resetDb()
    importOpml(exported)
    expect(snapshot()).toEqual(before)
    expect(before.find((f) => f.title === 'A <b>')).toMatchObject({ url: 'https://a.example/rss?x=1&y=2', folder: 'Tech & Code' })
  })
})
