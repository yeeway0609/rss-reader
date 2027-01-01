import { db, insertEntry, upsertFeed, getFeedByUrl } from '../../src/db.js'

export function resetDb() {
  db.exec('DELETE FROM entries; DELETE FROM feeds; DELETE FROM settings;')
}

let feedSeq = 0
export function addFeed({ url = `https://example.com/feed-${++feedSeq}.xml`, title = `Feed ${feedSeq}`, group = 'Articles', folder = null, htmlUrl } = {}) {
  upsertFeed({ url, title, group, folder, htmlUrl })
  return getFeedByUrl(url).id
}

let entrySeq = 0
export function addEntry(feedId, overrides = {}) {
  const n = ++entrySeq
  const entry = {
    feedId,
    guid: `guid-${n}`,
    title: `Entry ${n}`,
    url: `https://example.com/post/${n}`,
    author: null,
    content: `<p>content ${n}</p>`,
    snippet: `content ${n}`,
    image: null,
    media: [],
    publishedAt: 1_700_000_000_000 + n * 1000,
    ...overrides,
  }
  insertEntry(entry)
  return db.prepare('SELECT id FROM entries WHERE feed_id = ? AND guid = ?').get(feedId, entry.guid).id
}
