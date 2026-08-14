import { readFileSync } from 'node:fs'
import { importOpml } from './opml.js'

const file = process.argv[2]
if (!file) {
  console.error('用法: node server/src/import-opml.js <path/to/file.opml>')
  process.exit(1)
}

const count = importOpml(readFileSync(file, 'utf8'))
console.log(`匯入完成：${count} 個訂閱源`)
