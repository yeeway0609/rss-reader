import { readFileSync } from 'node:fs'
import { XMLParser } from 'fast-xml-parser'
import { upsertFeed } from './db.js'

const file = process.argv[2]
if (!file) {
  console.error('用法: node server/src/import-opml.js <path/to/file.opml>')
  process.exit(1)
}

const xml = readFileSync(file, 'utf8')
const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' }).parse(xml)

const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])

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
console.log(`匯入完成：${count} 個訂閱源`)
