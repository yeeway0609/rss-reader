import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { upsertFeed, listFeeds } from './db.js'
import { normalizeFeedUrl } from './feed-url.js'

const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])

export class OpmlError extends Error {}

export function importOpml(xml) {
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

  const feeds = new Map()
  function walk(outlines, group, folder) {
    for (const o of asArray(outlines)) {
      if (o.xmlUrl) {
        const url = normalizeFeedUrl(o.xmlUrl)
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

export function buildOpml() {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const groups = new Map()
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
