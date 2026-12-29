import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

// 用 db.js 的副本測：預設的 data/ 會落在暫存目錄裡，保護失效時也碰不到正式資料庫
let root
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'rss-reader-guard-')))
  mkdirSync(join(root, 'server/src'), { recursive: true })
  copyFileSync(join(import.meta.dirname, '../src/db.js'), join(root, 'server/src/db.mjs'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const load = (env) => execFileSync(process.execPath, [join(root, 'server/src/db.mjs')], {
  env: { PATH: process.env.PATH, ...env }, stdio: 'pipe', encoding: 'utf8',
})

it('測試裡沒設 DATA_DIR、或指到正式的 data/ 就拒絕開資料庫', () => {
  expect(() => load({ VITEST: 'true' })).toThrow('測試不能開正式資料庫')
  expect(() => load({ VITEST: 'true', DATA_DIR: join(root, 'data') })).toThrow('測試不能開正式資料庫')
  expect(existsSync(join(root, 'data'))).toBe(false)
})

it('正式環境照樣開預設的 data/', () => {
  load({})
  expect(existsSync(join(root, 'data/rss-reader.db'))).toBe(true)
})
