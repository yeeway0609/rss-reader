// 在任何 src 模組被 import 之前執行：db.js 一載入就會開資料庫，所以 DATA_DIR 一定要先設好
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'rss-reader-test-'))
process.env.DATA_DIR = dir
process.env.BACKUP_DIR = join(dir, 'backups')
// 不讓 rsshub.app 網址被改寫到開發機上的 RSSHub
process.env.RSSHUB_BASE = ''

afterAll(() => rmSync(dir, { recursive: true, force: true }))
