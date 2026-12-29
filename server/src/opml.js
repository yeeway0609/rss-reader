// OPML 解析與匯入（CLI 與 API 端點共用）
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { upsertFeed, listFeeds } from './db.js'
import { normalizeFeedUrl } from './feed-url.js'

const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])

/** 檔案讀不出訂閱源時丟出，訊息可直接顯示給使用者 */
export class OpmlError extends Error {}

/**
 * 匯入 OPML，回傳 { added, existing, count }：
 * added 是新訂閱的數量，existing 是原本就已訂閱、這次沒有新增的數量
 */
export function importOpml(xml) {
  // 前後空白（例如 <?xml 前有換行）不算格式錯誤
  const text = String(xml ?? '').trim()
  if (!text) throw new OpmlError('無法讀取 OPML 檔案：檔案是空的')
  const valid = XMLValidator.validate(text)
  if (valid !== true) {
    const { msg, line } = valid.err ?? {}
    throw new OpmlError(`無法讀取 OPML 檔案：XML 格式錯誤${line ? `（第 ${line} 行：${String(msg).replace(/\s+/g, ' ')}）` : ''}`)
  }
  const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' }).parse(text)
  // <opml/> 空節點會被解析成空字串，要用 undefined 判斷有沒有根節點
  if (parsed.opml === undefined) throw new OpmlError('無法讀取 OPML 檔案：找不到 <opml> 根節點')

  // 先收集再寫入，檔案裡沒有任何訂閱源時就不動資料庫
  const feeds = new Map()
  function walk(outlines, group, folder) {
    for (const o of asArray(outlines)) {
      if (o.xmlUrl) {
        const url = normalizeFeedUrl(o.xmlUrl)
        // 同一個網址在檔案裡出現多次只算一次，不然會被誤算成「已訂閱」
        if (!feeds.has(url)) {
          feeds.set(url, {
            url,
            title: o.title ?? o.text ?? url,
            htmlUrl: o.htmlUrl,
            group: group ?? '未分類',
            folder,
          })
        }
      } else if (o.outline) {
        // 第一層是大分類（Articles / SocialMedia / Pictures），第二層是資料夾
        if (!group) walk(o.outline, o.text ?? o.title, null)
        else walk(o.outline, group, o.text ?? o.title)
      }
    }
  }
  walk(parsed.opml.body?.outline, null, null)
  if (feeds.size === 0) throw new OpmlError('無法讀取 OPML 檔案：檔案裡沒有任何訂閱源')

  let added = 0
  for (const feed of feeds.values()) {
    if (upsertFeed(feed)) added++
  }
  return { added, existing: feeds.size - added, count: feeds.size }
}

/** 產生 OPML（分類 → 資料夾 → feed 的兩層結構，與匯入時的解析對稱） */
export function buildOpml() {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const groups = new Map()
  // 稍後閱讀不是訂閱，匯出到別的閱讀器沒有意義
  for (const f of listFeeds().filter((x) => x.kind === 'rss')) {
    if (!groups.has(f.group)) groups.set(f.group, new Map())
    const folders = groups.get(f.group)
    const key = f.folder ?? ''
    if (!folders.has(key)) folders.set(key, [])
    folders.get(key).push(f)
  }
  const feedXml = (f) =>
    `<outline text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(f.url)}"${f.htmlUrl ? ` htmlUrl="${esc(f.htmlUrl)}"` : ''} type="rss"></outline>`
  let body = ''
  for (const [group, folders] of groups) {
    body += `<outline text="${esc(group)}">`
    for (const [folder, list] of folders) {
      if (folder) body += `<outline text="${esc(folder)}">${list.map(feedXml).join('')}</outline>`
      else body += list.map(feedXml).join('')
    }
    body += '</outline>'
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><dateCreated>${new Date().toISOString()}</dateCreated><title>RSS Reader</title></head><body>${body}</body></opml>`
}
