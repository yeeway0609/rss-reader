// OPML 解析與匯入（CLI 與 API 端點共用）
import { XMLParser } from 'fast-xml-parser'
import { upsertFeed, listFeeds } from './db.js'

const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])

export function importOpml(xml) {
  const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' }).parse(xml)
  let count = 0
  function walk(outlines, group, folder) {
    for (const o of asArray(outlines)) {
      if (o.xmlUrl) {
        upsertFeed({
          url: o.xmlUrl,
          title: o.title ?? o.text ?? o.xmlUrl,
          htmlUrl: o.htmlUrl,
          group: group ?? '未分類',
          folder,
        })
        count++
      } else if (o.outline) {
        // 第一層是大分類（Articles / SocialMedia / Pictures），第二層是資料夾
        if (!group) walk(o.outline, o.text ?? o.title, null)
        else walk(o.outline, group, o.text ?? o.title)
      }
    }
  }
  walk(parsed.opml?.body?.outline, null, null)
  return count
}

/** 產生 OPML（分類 → 資料夾 → feed 的兩層結構，與匯入時的解析對稱） */
export function buildOpml() {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const groups = new Map()
  for (const f of listFeeds()) {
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
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><dateCreated>${new Date().toISOString()}</dateCreated><title>Folo Lite</title></head><body>${body}</body></opml>`
}
