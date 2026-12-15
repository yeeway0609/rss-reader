import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
// DATA_DIR：測試用暫存目錄，正式環境不設，沿用專案的 data/
export const dataDir = process.env.DATA_DIR || join(__dirname, '..', '..', 'data')
mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(join(dataDir, 'folo.db'))

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS feeds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    html_url TEXT,
    group_name TEXT NOT NULL,
    folder TEXT,
    last_fetched_at INTEGER,
    last_error TEXT
  );

  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
    guid TEXT NOT NULL,
    title TEXT,
    url TEXT,
    author TEXT,
    content TEXT,
    snippet TEXT,
    image TEXT,
    published_at INTEGER NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    starred INTEGER NOT NULL DEFAULT 0,
    UNIQUE(feed_id, guid)
  );

  CREATE INDEX IF NOT EXISTS idx_entries_published ON entries(published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_feed ON entries(feed_id, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_read ON entries(read);
`)

// media：JSON 陣列 [{url, type}]，供 Pictures 瀑布牆與 SocialMedia 圖片網格使用
const entryCols = db.prepare("SELECT name FROM pragma_table_info('entries')").all().map((c) => c.name)
if (!entryCols.includes('media')) db.exec('ALTER TABLE entries ADD COLUMN media TEXT')
// readability_content：Readability 抓取的原文全文快取（對應 Folo entries.source_content）
if (!entryCols.includes('readability_content')) db.exec('ALTER TABLE entries ADD COLUMN readability_content TEXT')
// feeds.image：頻道圖（Threads/Twitter 等社群 feed 的用戶頭貼）
const feedCols = db.prepare("SELECT name FROM pragma_table_info('feeds')").all().map((c) => c.name)
if (!feedCols.includes('image')) db.exec('ALTER TABLE feeds ADD COLUMN image TEXT')
// feeds.auto_readability：只給摘要的 feed，打開文章時自動用全文模式抓原文
if (!feedCols.includes('auto_readability')) db.exec('ALTER TABLE feeds ADD COLUMN auto_readability INTEGER NOT NULL DEFAULT 0')
// feeds.auto_translate：打開這個 feed 的文章時自動翻譯
if (!feedCols.includes('auto_translate')) db.exec('ALTER TABLE feeds ADD COLUMN auto_translate INTEGER NOT NULL DEFAULT 0')
// feeds.kind：'rss' 一般訂閱；'read_later' 稍後閱讀（內建、不抓取、不匯出、不清理）
if (!feedCols.includes('kind')) db.exec("ALTER TABLE feeds ADD COLUMN kind TEXT NOT NULL DEFAULT 'rss'")
// 稍後閱讀的文章來自各個網站，列表的來源名稱用網站名稱而不是 feed 標題；
// published_at 存的是加入清單的時間（列表照它排序），原文發布時間另存
if (!entryCols.includes('site_name')) db.exec('ALTER TABLE entries ADD COLUMN site_name TEXT')
if (!entryCols.includes('original_published_at')) db.exec('ALTER TABLE entries ADD COLUMN original_published_at INTEGER')

// translations：條目譯文快取。hash 是原文 HTML 的雜湊，原文變了（例如全文重抓）就當作沒快取
db.exec(`
  CREATE TABLE IF NOT EXISTS translations (
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    lang TEXT NOT NULL,
    hash TEXT NOT NULL,
    skeleton TEXT NOT NULL,
    segments TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (entry_id, source, lang)
  )
`)

export const READ_LATER_URL = 'local://read-later'

/** 稍後閱讀的內建 feed，第一次用到時建立，回傳它的 id */
export function readLaterFeedId() {
  const row = db.prepare("SELECT id FROM feeds WHERE kind = 'read_later'").get()
  if (row) return row.id
  return Number(db.prepare(`
    INSERT INTO feeds (url, title, group_name, kind) VALUES (?, '稍後閱讀', 'Articles', 'read_later')
  `).run(READ_LATER_URL).lastInsertRowid)
}
readLaterFeedId()

// 稍後閱讀的文章：來源名稱顯示網站名稱，圖示用文章網址抓 favicon
const ENTRY_SOURCE_COLS = `
  COALESCE(e.site_name, f.title) AS feedTitle,
  CASE WHEN f.kind = 'read_later' THEN e.url ELSE f.html_url END AS feedHtmlUrl`

// settings：單列 JSON（自架單人版不需要 Folo 的同步佇列）
db.exec('CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)')

export function getSettings() {
  const row = db.prepare('SELECT json FROM settings WHERE id = 1').get()
  return row ? JSON.parse(row.json) : {}
}

export function saveSettings(json) {
  db.prepare(`
    INSERT INTO settings (id, json) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET json = excluded.json
  `).run(JSON.stringify(json))
}

export function getFeed(id) {
  return db.prepare('SELECT id, url, title, html_url AS htmlUrl, group_name AS "group", folder, kind FROM feeds WHERE id = ?').get(id)
}

export function getFeedByUrl(url) {
  return db.prepare('SELECT id, url, title FROM feeds WHERE url = ?').get(url)
}

export function updateFeed(id, { title, folder, group, autoReadability, autoTranslate }) {
  if (title !== undefined) db.prepare('UPDATE feeds SET title = ? WHERE id = ?').run(title, id)
  if (folder !== undefined) db.prepare('UPDATE feeds SET folder = ? WHERE id = ?').run(folder || null, id)
  if (group !== undefined) db.prepare('UPDATE feeds SET group_name = ? WHERE id = ?').run(group, id)
  if (autoReadability !== undefined) db.prepare('UPDATE feeds SET auto_readability = ? WHERE id = ?').run(autoReadability ? 1 : 0, id)
  if (autoTranslate !== undefined) db.prepare('UPDATE feeds SET auto_translate = ? WHERE id = ?').run(autoTranslate ? 1 : 0, id)
}

export function deleteFeed(id) {
  return db.prepare('DELETE FROM feeds WHERE id = ?').run(id)
}

export function markReadBatch(ids) {
  if (!ids.length) return { changes: 0 }
  const placeholders = ids.map(() => '?').join(',')
  return db.prepare(`UPDATE entries SET read = 1 WHERE id IN (${placeholders}) AND read = 0`).run(...ids)
}

export function setReadabilityContent(id, content) {
  db.prepare('UPDATE entries SET readability_content = ? WHERE id = ?').run(content, id)
}

export function getReadabilityContent(id) {
  return db.prepare('SELECT readability_content AS content, url FROM entries WHERE id = ?').get(id)
}

/** 新增或更新 feed，回傳是否為新建（false 代表原本就已訂閱） */
export function upsertFeed({ url, title, htmlUrl, group, folder }) {
  const existed = !!db.prepare('SELECT 1 FROM feeds WHERE url = ?').get(url)
  // 已存在的 feed 保留使用者現有的標題、分組與資料夾
  // （否則重複訂閱或重新匯入 OPML 會蓋掉改過的名稱、把 feed 默默搬走）
  // 標題只在原本是空的、或只是拿網址充數時才補上；網站連結沒帶就沿用舊值
  db.prepare(`
    INSERT INTO feeds (url, title, html_url, group_name, folder)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET
      title = CASE WHEN trim(feeds.title) = '' OR feeds.title = feeds.url THEN excluded.title ELSE feeds.title END,
      html_url = coalesce(excluded.html_url, feeds.html_url)
  `).run(url, title, htmlUrl ?? null, group, folder ?? null)
  return !existed
}

export function listFeeds() {
  return db.prepare(`
    SELECT f.id, f.url, f.title, f.html_url AS htmlUrl, f.image, f.group_name AS "group", f.folder,
           f.last_fetched_at AS lastFetchedAt, f.last_error AS lastError, f.auto_readability AS autoReadability, f.auto_translate AS autoTranslate,
           f.kind, COALESCE(u.unread, 0) AS unread
    FROM feeds f
    LEFT JOIN (SELECT feed_id, COUNT(*) AS unread FROM entries WHERE read = 0 GROUP BY feed_id) u
      ON u.feed_id = f.id
    ORDER BY f.group_name, f.folder, f.title COLLATE NOCASE
  `).all()
}

/* 回傳的 changes 只計新增：呼叫端靠它算新文章數 */
export function insertEntry(e) {
  const media = e.media?.length ? JSON.stringify(e.media) : null
  const result = db.prepare(`
    INSERT INTO entries (feed_id, guid, title, url, author, content, snippet, image, published_at, media, read)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(feed_id, guid) DO NOTHING
  `).run(e.feedId, e.guid, e.title, e.url, e.author, e.content, e.snippet, e.image, e.publishedAt,
    media, e.read ? 1 : 0)
  // 已存在的文章：IG/FB CDN 媒體網址帶簽章（oe= 到期時間），約 1～6 天失效回 403，
  // 重抓時把 feed 給的新網址寫回去（內文 <img> 也是同一批網址）
  if (result.changes === 0) {
    db.prepare(`
      UPDATE entries SET content = ?, image = ?, media = ?
      WHERE feed_id = ? AND guid = ?
        AND (content IS NOT ? OR image IS NOT ? OR media IS NOT ?)
    `).run(e.content, e.image, media, e.feedId, e.guid, e.content, e.image, media)
  }
  return result
}

// excludeReadLater：時間軸（整個視圖）不混入稍後閱讀；只作用在沒指定 feed／資料夾的查詢
export function queryEntries({ group, folder, feedId, feedIds, unread, starred, before, beforeId, after, afterId, asc, limit, withContent, excludeReadLater }) {
  const where = []
  const params = []
  if (feedId) { where.push('e.feed_id = ?'); params.push(feedId) }
  else if (feedIds?.length) { where.push(`e.feed_id IN (${feedIds.map(() => '?').join(',')})`); params.push(...feedIds) }
  else if (folder) {
    // folder 一定要和 group 一起過濾：不同視圖可以有同名資料夾
    where.push('f.folder = ?'); params.push(folder)
    if (group) { where.push('f.group_name = ?'); params.push(group) }
  }
  else {
    if (group) { where.push('f.group_name = ?'); params.push(group) }
    if (excludeReadLater) where.push("f.kind != 'read_later'")
  }
  if (unread) where.push('e.read = 0')
  if (starred) where.push('e.starred = 1')
  if (before && beforeId) {
    where.push('(e.published_at < ? OR (e.published_at = ? AND e.id < ?))')
    params.push(before, before, beforeId)
  }
  // 舊到新排序的分頁 cursor：取比上一頁最後一筆更新的
  if (after && afterId) {
    where.push('(e.published_at > ? OR (e.published_at = ? AND e.id > ?))')
    params.push(after, after, afterId)
  }
  const sql = `
    SELECT e.id, e.feed_id AS feedId, e.title, e.url, e.author, e.snippet, e.image, e.media,
           ${withContent ? 'e.content,' : ''}
           e.published_at AS publishedAt, e.read, e.starred, ${ENTRY_SOURCE_COLS},
           f.image AS feedImage
    FROM entries e JOIN feeds f ON f.id = e.feed_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${asc ? 'e.published_at ASC, e.id ASC' : 'e.published_at DESC, e.id DESC'}
    LIMIT ?
  `
  params.push(limit)
  return db.prepare(sql).all(...params)
}

/* ---- 全文搜尋（對應 Folo 的 createLocalDbSearch）----
 * 用 LIKE 而不是 FTS5：FTS5 的 unicode61 分詞器會把整串中文當成單一 token，
 * 「供應鏈」查不到「npm 供應鏈攻擊從頭談起」。8k 筆規模下 LIKE 掃描僅數毫秒。
 * 比對範圍是標題／摘要／作者／網址，不含 content（HTML 原始碼會誤命中標籤與屬性）。 */
function likePattern(keyword) {
  // LIKE 的萬用字元要跳脫，否則使用者打 % 或 _ 會變成比對全部
  return `%${keyword.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
}

/* 貼整條網址搜尋時，同一則內容存進 DB 的網域未必和使用者手上的一致
 * （Twitter 是最明顯的例子：feed 給的是 twitter.com，使用者複製到的是 x.com），
 * 所以網址欄位改用 path 去比對；不是網址就退回原字串。 */
function urlPattern(keyword) {
  try {
    const { pathname } = new URL(keyword)
    if (pathname.length > 1) return likePattern(pathname)
  } catch { /* 不是合法網址，當一般關鍵字處理 */ }
  return likePattern(keyword)
}

export function searchEntries(keyword, limit) {
  return db.prepare(`
    SELECT e.id, e.feed_id AS feedId, e.title, e.url, e.author, e.snippet, e.image, e.media,
           e.published_at AS publishedAt, e.read, e.starred,
           ${ENTRY_SOURCE_COLS}, f.image AS feedImage,
           f.group_name AS "group"
    FROM entries e JOIN feeds f ON f.id = e.feed_id
    WHERE e.title LIKE ?1 ESCAPE '\\'
       OR e.snippet LIKE ?1 ESCAPE '\\'
       OR e.author LIKE ?1 ESCAPE '\\'
       OR e.url LIKE ?2 ESCAPE '\\'
    ORDER BY (e.title LIKE ?1 ESCAPE '\\') DESC, e.published_at DESC, e.id DESC
    LIMIT ?3
  `).all(likePattern(keyword), urlPattern(keyword), limit)
}

export function searchFeeds(keyword, limit) {
  const like = likePattern(keyword)
  return db.prepare(`
    SELECT f.id, f.url, f.title, f.html_url AS htmlUrl, f.image, f.group_name AS "group", f.folder,
           f.last_fetched_at AS lastFetchedAt, f.last_error AS lastError, f.auto_readability AS autoReadability, f.auto_translate AS autoTranslate,
           f.kind, COALESCE(u.unread, 0) AS unread
    FROM feeds f
    LEFT JOIN (SELECT feed_id, COUNT(*) AS unread FROM entries WHERE read = 0 GROUP BY feed_id) u
      ON u.feed_id = f.id
    WHERE f.title LIKE ?1 ESCAPE '\\'
       OR f.url LIKE ?1 ESCAPE '\\'
       OR f.html_url LIKE ?1 ESCAPE '\\'
       OR f.folder LIKE ?1 ESCAPE '\\'
    ORDER BY (f.title LIKE ?1 ESCAPE '\\') DESC, f.title COLLATE NOCASE
    LIMIT ?2
  `).all(like, limit)
}

export function getEntry(id) {
  return db.prepare(`
    SELECT e.id, e.feed_id AS feedId, e.guid, e.title, e.url, e.author, e.content, e.image, e.media,
           e.published_at AS publishedAt, e.read, e.starred, ${ENTRY_SOURCE_COLS},
           f.image AS feedImage, f.auto_readability AS feedAutoReadability, f.auto_translate AS feedAutoTranslate,
           f.kind AS feedKind, e.original_published_at AS originalPublishedAt
    FROM entries e JOIN feeds f ON f.id = e.feed_id
    WHERE e.id = ?
  `).get(id)
}

export function setEntryState(id, { read, starred }) {
  if (read !== undefined) db.prepare('UPDATE entries SET read = ? WHERE id = ?').run(read ? 1 : 0, id)
  if (starred !== undefined) db.prepare('UPDATE entries SET starred = ? WHERE id = ?').run(starred ? 1 : 0, id)
}

export function markAllRead({ group, folder, feedId, feedIds, starred, excludeReadLater }) {
  // starred：收藏視圖的「全部已讀」只該標記收藏的文章
  const starCond = starred ? ' AND starred = 1' : ''
  // 時間軸沒顯示稍後閱讀時，整個視圖的「全部已讀」也不該動到它
  const readLaterCond = excludeReadLater ? " AND feed_id NOT IN (SELECT id FROM feeds WHERE kind = 'read_later')" : ''
  if (feedId) return db.prepare(`UPDATE entries SET read = 1 WHERE feed_id = ? AND read = 0${starCond}`).run(feedId)
  if (feedIds?.length) return db.prepare(
    `UPDATE entries SET read = 1 WHERE read = 0${starCond} AND feed_id IN (${feedIds.map(() => '?').join(',')})`,
  ).run(...feedIds)
  if (folder) return db.prepare(`
    UPDATE entries SET read = 1 WHERE read = 0${starCond} AND feed_id IN (
      SELECT id FROM feeds WHERE folder = ?${group ? ' AND group_name = ?' : ''}
    )
  `).run(...(group ? [folder, group] : [folder]))
  if (group) return db.prepare(`
    UPDATE entries SET read = 1 WHERE read = 0${starCond}${readLaterCond} AND feed_id IN (SELECT id FROM feeds WHERE group_name = ?)
  `).run(group)
  return db.prepare(`UPDATE entries SET read = 1 WHERE read = 0${starCond}${readLaterCond}`).run()
}

export function setFeedFetchResult(feedId, { error, image } = {}) {
  db.prepare('UPDATE feeds SET last_fetched_at = ?, last_error = ? WHERE id = ?')
    .run(Date.now(), error ?? null, feedId)
  if (image) db.prepare('UPDATE feeds SET image = ? WHERE id = ?').run(image, feedId)
}

/** 要定期抓取的 feed（稍後閱讀沒有來源可抓） */
export function allFeedRows() {
  return db.prepare("SELECT id, url, title, last_fetched_at AS lastFetchedAt FROM feeds WHERE kind = 'rss'").all()
}

/* ---- 稍後閱讀 ---- */
export function findReadLaterEntry(url) {
  return db.prepare('SELECT id, content FROM entries WHERE feed_id = ? AND guid = ?').get(readLaterFeedId(), url)
}

export function insertReadLaterEntry({ url, title, siteName }) {
  return Number(db.prepare(`
    INSERT INTO entries (feed_id, guid, title, url, site_name, published_at, read)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(readLaterFeedId(), url, title, url, siteName, Date.now()).lastInsertRowid)
}

/** 重複存同一個網址：移回清單最上面、標回未讀 */
export function bumpReadLaterEntry(id) {
  db.prepare('UPDATE entries SET published_at = ?, read = 0 WHERE id = ?').run(Date.now(), id)
}

export function deleteReadLaterEntry(id) {
  return db.prepare('DELETE FROM entries WHERE id = ? AND feed_id = ?').run(id, readLaterFeedId())
}

export function updateReadLaterEntry(id, a) {
  db.prepare(`
    UPDATE entries SET title = ?, author = ?, content = ?, snippet = ?, image = ?,
      site_name = ?, original_published_at = ?
    WHERE id = ?
  `).run(a.title, a.author, a.content, a.snippet, a.image, a.siteName, a.publishedAt, id)
}

/* ---- 資料管理 ---- */
export function getDataStats() {
  const one = (sql) => db.prepare(sql).get()
  return {
    feeds: one('SELECT COUNT(*) AS n FROM feeds').n,
    entries: one('SELECT COUNT(*) AS n FROM entries').n,
    unread: one('SELECT COUNT(*) AS n FROM entries WHERE read = 0').n,
    starred: one('SELECT COUNT(*) AS n FROM entries WHERE starred = 1').n,
    readabilityCached: one('SELECT COUNT(*) AS n FROM entries WHERE readability_content IS NOT NULL').n,
    translationsCached: one('SELECT COUNT(*) AS n FROM translations').n,
    dbSizeBytes: one('SELECT page_count * page_size AS n FROM pragma_page_count(), pragma_page_size()').n,
  }
}

/** 文章媒體與訂閱源頭貼的所有網址；圖片快取清理時，不在這裡的檔案就是沒用的 */
export function allImageUrls() {
  const urls = []
  for (const { media } of db.prepare('SELECT media FROM entries WHERE media IS NOT NULL').all()) {
    for (const m of JSON.parse(media)) {
      if (m.type === 'photo') urls.push(m.url)
      if (m.previewImageUrl) urls.push(m.previewImageUrl)
    }
  }
  for (const { image } of db.prepare('SELECT image FROM feeds WHERE image IS NOT NULL').all()) urls.push(image)
  return urls
}

/** 清理 N 天前的已讀文章（星標與稍後閱讀保留：稍後閱讀刪了就沒有來源可以再抓回來） */
export function cleanupOldEntries(days) {
  const cutoff = Date.now() - days * 86400000
  const result = db.prepare(`
    DELETE FROM entries WHERE read = 1 AND starred = 0 AND published_at < ?
      AND feed_id IN (SELECT id FROM feeds WHERE kind = 'rss')
  `).run(cutoff)
  db.exec('VACUUM')
  return result.changes
}

export function clearReadabilityCache() {
  const result = db.prepare(
    'UPDATE entries SET readability_content = NULL WHERE readability_content IS NOT NULL',
  ).run()
  return result.changes
}

/* ---- 譯文快取 ---- */
export function getTranslation(entryId, source, lang) {
  const row = db.prepare('SELECT hash, skeleton, segments FROM translations WHERE entry_id = ? AND source = ? AND lang = ?')
    .get(entryId, source, lang)
  return row && { hash: row.hash, skeleton: row.skeleton, segments: JSON.parse(row.segments) }
}

export function saveTranslation(entryId, source, lang, { hash, skeleton, segments }) {
  db.prepare(`
    INSERT OR REPLACE INTO translations (entry_id, source, lang, hash, skeleton, segments, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(entryId, source, lang, hash, skeleton, JSON.stringify(segments), Date.now())
}

export function clearTranslationCache() {
  return db.prepare('DELETE FROM translations').run().changes
}

/**
 * 每日自動清理的快取（加星標與稍後閱讀的文章一律保留，可能還會再看）：
 * - 譯文：存進來超過 days 天的；以及不是目前目標語言的
 * - 全文：已讀、發布超過 days 天的（沒有抓取時間，用發布時間估）
 * 不 VACUUM：空出來的頁面 SQLite 會自己重用
 */
export function pruneCaches({ days, lang, now = Date.now() }) {
  const cutoff = now - days * 86400000
  const keep = `SELECT e.id FROM entries e JOIN feeds f ON f.id = e.feed_id WHERE e.starred = 1 OR f.kind != 'rss'`
  const translations = db.prepare(`
    DELETE FROM translations WHERE (created_at < ? OR lang != ?) AND entry_id NOT IN (${keep})
  `).run(cutoff, lang).changes
  const readability = db.prepare(`
    UPDATE entries SET readability_content = NULL
    WHERE readability_content IS NOT NULL AND read = 1 AND published_at < ? AND id NOT IN (${keep})
  `).run(cutoff).changes
  return { translations, readability }
}

/** 背景預翻的候選：開了自動翻譯的 feed 裡，since 之後發布的未讀文章，新的在前 */
export function translationPrefetchCandidates(since, limit) {
  return db.prepare(`
    SELECT e.id, e.url, (e.content IS NOT NULL AND e.content != '') AS hasContent, f.auto_readability AS autoReadability
    FROM entries e JOIN feeds f ON f.id = e.feed_id
    WHERE f.auto_translate = 1 AND f.kind = 'rss' AND e.read = 0 AND e.published_at >= ?
    ORDER BY e.published_at DESC LIMIT ?
  `).all(since, limit)
}

/** 備份：VACUUM INTO 產生一致的資料庫快照 */
export function backupDatabase(destPath) {
  db.prepare('VACUUM INTO ?').run(destPath)
}
