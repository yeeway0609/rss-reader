// OPML 解析與匯入（CLI 與 API 端點共用）
import { XMLParser } from 'fast-xml-parser'
import { upsertFeed } from './db.js'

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
