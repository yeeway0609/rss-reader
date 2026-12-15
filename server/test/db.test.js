import { beforeEach, describe, expect, it } from 'vitest'
import {
  db, queryEntries, markAllRead, markReadBatch, upsertFeed, getFeed, updateFeed, listFeeds,
  insertEntry, searchEntries, searchFeeds, cleanupOldEntries, getSettings, saveSettings,
  readLaterFeedId, insertReadLaterEntry, getEntry, setEntryState, allImageUrls,
  saveTranslation, getTranslation, setReadabilityContent, getReadabilityContent, pruneCaches,
} from '../src/db.js'
import { addEntry, addFeed, resetDb } from './helpers/db.js'

beforeEach(resetDb)

const ids = (rows) => rows.map((r) => r.id)
const baseQuery = { limit: 100 }

describe('queryEntries', () => {
  it('新到舊排序，同時間用 id 決定先後', () => {
    const feed = addFeed()
    const a = addEntry(feed, { publishedAt: 1000 })
    const b = addEntry(feed, { publishedAt: 2000 })
    const c = addEntry(feed, { publishedAt: 2000 })
    expect(ids(queryEntries(baseQuery))).toEqual([c, b, a])
    expect(ids(queryEntries({ ...baseQuery, asc: true }))).toEqual([a, b, c])
  })

  it('cursor 分頁：同一個時間戳的文章不會在換頁時漏掉或重複', () => {
    const feed = addFeed()
    const all = [1000, 2000, 2000, 2000, 3000].map((publishedAt) => addEntry(feed, { publishedAt }))
    const seen = []
    let page = queryEntries({ limit: 2 })
    while (page.length) {
      seen.push(...ids(page))
      const last = page.at(-1)
      page = queryEntries({ limit: 2, before: last.publishedAt, beforeId: last.id })
    }
    expect(seen).toEqual([...all].reverse())

    const seenAsc = []
    page = queryEntries({ limit: 2, asc: true })
    while (page.length) {
      seenAsc.push(...ids(page))
      const last = page.at(-1)
      page = queryEntries({ limit: 2, asc: true, after: last.publishedAt, afterId: last.id })
    }
    expect(seenAsc).toEqual(all)
  })

  it('資料夾要跟視圖一起過濾：不同視圖可以有同名資料夾', () => {
    const articles = addFeed({ group: 'Articles', folder: 'Tech' })
    const social = addFeed({ group: 'SocialMedia', folder: 'Tech' })
    const a = addEntry(articles)
    addEntry(social)
    expect(ids(queryEntries({ ...baseQuery, group: 'Articles', folder: 'Tech' }))).toEqual([a])
  })

  it('unread／starred 篩選', () => {
    const feed = addFeed()
    const read = addEntry(feed)
    const unread = addEntry(feed)
    const starred = addEntry(feed)
    setEntryState(read, { read: true })
    setEntryState(starred, { starred: true, read: true })
    expect(ids(queryEntries({ ...baseQuery, unread: true }))).toEqual([unread])
    expect(ids(queryEntries({ ...baseQuery, starred: true }))).toEqual([starred])
  })

  it('excludeReadLater 只排除整個視圖的時間軸，指定 feed 時照樣看得到', () => {
    const feed = addFeed()
    const rss = addEntry(feed, { publishedAt: 1000 })
    const saved = insertReadLaterEntry({ url: 'https://blog.example/post', title: 't', siteName: 'blog.example' })
    expect(ids(queryEntries({ ...baseQuery, group: 'Articles', excludeReadLater: true }))).toEqual([rss])
    expect(ids(queryEntries({ ...baseQuery, group: 'Articles' }))).toEqual([saved, rss])
    expect(ids(queryEntries({ ...baseQuery, feedId: readLaterFeedId(), excludeReadLater: true }))).toEqual([saved])
  })

  it('稍後閱讀的來源名稱用網站名稱、連結用文章網址', () => {
    insertReadLaterEntry({ url: 'https://blog.example/post', title: 't', siteName: 'Blog' })
    const [row] = queryEntries(baseQuery)
    expect(row.feedTitle).toBe('Blog')
    expect(row.feedHtmlUrl).toBe('https://blog.example/post')
  })

  it('withContent 才回內文', () => {
    addEntry(addFeed())
    expect(queryEntries(baseQuery)[0]).not.toHaveProperty('content')
    expect(queryEntries({ ...baseQuery, withContent: true })[0].content).toMatch(/content/)
  })
})

describe('markAllRead', () => {
  it('收藏視圖的全部已讀只標收藏的文章', () => {
    const feed = addFeed()
    const plain = addEntry(feed)
    const starred = addEntry(feed)
    setEntryState(starred, { starred: true })
    markAllRead({ starred: true })
    expect(getEntry(starred).read).toBe(1)
    expect(getEntry(plain).read).toBe(0)
  })

  it('資料夾範圍要加上視圖，不會動到別的視圖的同名資料夾', () => {
    const a = addEntry(addFeed({ group: 'Articles', folder: 'Tech' }))
    const b = addEntry(addFeed({ group: 'SocialMedia', folder: 'Tech' }))
    markAllRead({ group: 'Articles', folder: 'Tech' })
    expect(getEntry(a).read).toBe(1)
    expect(getEntry(b).read).toBe(0)
  })

  it('時間軸不顯示稍後閱讀時，整個視圖的全部已讀不動到稍後閱讀', () => {
    const rss = addEntry(addFeed())
    const saved = insertReadLaterEntry({ url: 'https://blog.example/a', title: 't', siteName: 's' })
    const result = markAllRead({ group: 'Articles', excludeReadLater: true })
    expect(result.changes).toBe(1)
    expect(getEntry(rss).read).toBe(1)
    expect(getEntry(saved).read).toBe(0)
  })

  it('markReadBatch 回傳實際改到的數量，已讀的不重算', () => {
    const feed = addFeed()
    const a = addEntry(feed)
    const b = addEntry(feed)
    setEntryState(a, { read: true })
    expect(markReadBatch([a, b]).changes).toBe(1)
    expect(markReadBatch([]).changes).toBe(0)
  })
})

describe('upsertFeed', () => {
  it('重複訂閱不蓋掉使用者改過的標題、視圖、資料夾', () => {
    const url = 'https://example.com/rss'
    expect(upsertFeed({ url, title: 'Original', group: 'Articles', folder: 'A' })).toBe(true)
    const id = listFeeds().find((f) => f.url === url).id
    updateFeed(id, { title: 'Renamed', group: 'Pictures', folder: 'B' })
    expect(upsertFeed({ url, title: 'From OPML', group: 'Articles', folder: 'C', htmlUrl: 'https://example.com' })).toBe(false)
    expect(getFeed(id)).toMatchObject({ title: 'Renamed', group: 'Pictures', folder: 'B', htmlUrl: 'https://example.com' })
  })

  it('原本標題只是拿網址充數時，用新的標題補上', () => {
    const url = 'https://example.com/rss'
    upsertFeed({ url, title: url, group: 'Articles' })
    upsertFeed({ url, title: 'Real title', group: 'Articles' })
    expect(listFeeds().find((f) => f.url === url).title).toBe('Real title')
  })

  it('listFeeds 算每個 feed 的未讀數', () => {
    const feed = addFeed()
    addEntry(feed)
    const read = addEntry(feed)
    setEntryState(read, { read: true })
    expect(listFeeds().find((f) => f.id === feed).unread).toBe(1)
  })
})

describe('insertEntry', () => {
  it('同 guid 不重複建立，但會更新過期的媒體網址', () => {
    const feed = addFeed()
    const entry = {
      feedId: feed, guid: 'g', title: 't', url: null, author: null, snippet: '', publishedAt: 1,
      content: '<img src="https://scontent.cdninstagram.com/a.jpg?oe=1">',
      image: 'https://scontent.cdninstagram.com/a.jpg?oe=1',
      media: [{ url: 'https://scontent.cdninstagram.com/a.jpg?oe=1', type: 'photo' }],
    }
    expect(insertEntry(entry).changes).toBe(1)
    const fresh = {
      ...entry,
      content: '<img src="https://scontent.cdninstagram.com/a.jpg?oe=2">',
      image: 'https://scontent.cdninstagram.com/a.jpg?oe=2',
      media: [{ url: 'https://scontent.cdninstagram.com/a.jpg?oe=2', type: 'photo' }],
    }
    // changes 只算新增：呼叫端靠它算新文章數
    expect(insertEntry(fresh).changes).toBe(0)
    const rows = db.prepare('SELECT image, media FROM entries WHERE feed_id = ?').all(feed)
    expect(rows).toHaveLength(1)
    expect(rows[0].image).toMatch(/oe=2/)
    expect(JSON.parse(rows[0].media)[0].url).toMatch(/oe=2/)
  })

  it('重抓時不會把已讀狀態改回未讀', () => {
    const feed = addFeed()
    const id = addEntry(feed, { guid: 'same' })
    setEntryState(id, { read: true })
    addEntry(feed, { guid: 'same', content: '<p>changed</p>' })
    expect(getEntry(id).read).toBe(1)
  })
})

describe('搜尋', () => {
  it('中文關鍵字可以比對到標題中間的字（不用 FTS 分詞）', () => {
    const feed = addFeed()
    const id = addEntry(feed, { title: 'npm 供應鏈攻擊從頭談起' })
    expect(ids(searchEntries('供應鏈', 50))).toEqual([id])
  })

  it('% 和 _ 當一般字元比對，不是萬用字元', () => {
    const feed = addFeed()
    const pct = addEntry(feed, { title: '成長 100% 的祕密' })
    addEntry(feed, { title: '沒有百分比' })
    expect(ids(searchEntries('%', 50))).toEqual([pct])
    expect(searchEntries('_', 50)).toEqual([])
  })

  it('貼整條網址時用 path 比對，網域不同也找得到（twitter.com ↔ x.com）', () => {
    const feed = addFeed()
    const id = addEntry(feed, { title: 'tweet', url: 'https://twitter.com/someone/status/123' })
    expect(ids(searchEntries('https://x.com/someone/status/123', 50))).toEqual([id])
  })

  it('標題命中的排在摘要命中的前面', () => {
    const feed = addFeed()
    const inSnippet = addEntry(feed, { title: 'other', snippet: 'about rust', publishedAt: 2000 })
    const inTitle = addEntry(feed, { title: 'rust news', publishedAt: 1000 })
    expect(ids(searchEntries('rust', 50))).toEqual([inTitle, inSnippet])
  })

  it('searchFeeds 比對標題與資料夾', () => {
    const feed = addFeed({ title: 'Hacker News', folder: 'Tech' })
    expect(ids(searchFeeds('hacker', 50))).toEqual([feed])
    expect(ids(searchFeeds('tech', 50))).toEqual([feed])
  })
})

describe('cleanupOldEntries', () => {
  it('只刪舊的已讀文章，收藏與稍後閱讀保留', () => {
    const feed = addFeed()
    const old = Date.now() - 40 * 86400000
    const oldRead = addEntry(feed, { publishedAt: old })
    const oldUnread = addEntry(feed, { publishedAt: old })
    const oldStarred = addEntry(feed, { publishedAt: old })
    const recentRead = addEntry(feed, { publishedAt: Date.now() })
    setEntryState(oldRead, { read: true })
    setEntryState(oldStarred, { read: true, starred: true })
    setEntryState(recentRead, { read: true })
    const saved = insertReadLaterEntry({ url: 'https://blog.example/x', title: 't', siteName: 's' })
    db.prepare('UPDATE entries SET read = 1, published_at = ? WHERE id = ?').run(old, saved)

    expect(cleanupOldEntries(30)).toBe(1)
    expect(getEntry(oldRead)).toBeUndefined()
    for (const id of [oldUnread, oldStarred, recentRead, saved]) expect(getEntry(id)).toBeDefined()
  })
})

describe('pruneCaches', () => {
  const DAY = 86400000
  const now = Date.now()
  const saveAt = (id, createdAt, lang = 'zh-TW') => {
    saveTranslation(id, 'content', lang, { hash: 'h', skeleton: '<p data-fl-seg="0">a</p>', segments: { 0: '譯' } })
    db.prepare('UPDATE translations SET created_at = ? WHERE entry_id = ? AND lang = ?').run(createdAt, id, lang)
  }

  it('譯文：超過保留天數的清掉，加星標與稍後閱讀保留', () => {
    const feed = addFeed()
    const fresh = addEntry(feed)
    const stale = addEntry(feed)
    const starred = addEntry(feed)
    setEntryState(starred, { starred: true })
    const saved = insertReadLaterEntry({ url: 'https://blog.example/t', title: 't', siteName: 's' })
    saveAt(fresh, now - 29 * DAY)
    for (const id of [stale, starred, saved]) saveAt(id, now - 31 * DAY)

    expect(pruneCaches({ days: 30, lang: 'zh-TW', now }).translations).toBe(1)
    expect(getTranslation(stale, 'content', 'zh-TW')).toBeUndefined()
    for (const id of [fresh, starred, saved]) expect(getTranslation(id, 'content', 'zh-TW')).toBeDefined()
  })

  it('譯文：不是目前目標語言的直接清掉', () => {
    const id = addEntry(addFeed())
    saveAt(id, now, 'ja')
    saveAt(id, now, 'zh-TW')
    expect(pruneCaches({ days: 30, lang: 'zh-TW', now }).translations).toBe(1)
    expect(getTranslation(id, 'content', 'ja')).toBeUndefined()
    expect(getTranslation(id, 'content', 'zh-TW')).toBeDefined()
  })

  it('全文：已讀且發布超過保留天數的清掉，未讀、新的、加星標的保留', () => {
    const feed = addFeed()
    const old = now - 31 * DAY
    const oldRead = addEntry(feed, { publishedAt: old })
    const oldUnread = addEntry(feed, { publishedAt: old })
    const oldStarred = addEntry(feed, { publishedAt: old })
    const recentRead = addEntry(feed, { publishedAt: now })
    setEntryState(oldRead, { read: true })
    setEntryState(oldStarred, { read: true, starred: true })
    setEntryState(recentRead, { read: true })
    for (const id of [oldRead, oldUnread, oldStarred, recentRead]) setReadabilityContent(id, '<p>full</p>')

    expect(pruneCaches({ days: 30, lang: 'zh-TW', now }).readability).toBe(1)
    expect(getReadabilityContent(oldRead).content).toBeNull()
    for (const id of [oldUnread, oldStarred, recentRead]) expect(getReadabilityContent(id).content).toBe('<p>full</p>')
  })
})

describe('其他', () => {
  it('settings 整包存取', () => {
    expect(getSettings()).toEqual({})
    saveSettings({ a: 1 })
    saveSettings({ b: 2 })
    expect(getSettings()).toEqual({ b: 2 })
  })

  it('刪除 feed 時連帶刪除文章', () => {
    const feed = addFeed()
    const id = addEntry(feed)
    db.prepare('DELETE FROM feeds WHERE id = ?').run(feed)
    expect(getEntry(id)).toBeUndefined()
  })

  it('allImageUrls 收集照片、影片預覽圖與頻道圖', () => {
    const feed = addFeed()
    db.prepare('UPDATE feeds SET image = ? WHERE id = ?').run('https://cdn/avatar.jpg', feed)
    addEntry(feed, {
      media: [
        { url: 'https://cdn/photo.jpg', type: 'photo' },
        { url: 'https://cdn/video.mp4', type: 'video', previewImageUrl: 'https://cdn/poster.jpg' },
      ],
    })
    expect(allImageUrls().sort()).toEqual(['https://cdn/avatar.jpg', 'https://cdn/photo.jpg', 'https://cdn/poster.jpg'])
  })
})
