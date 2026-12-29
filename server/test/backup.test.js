import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { saveSettings } from '../src/db.js'
import { backupIfDue, runBackup } from '../src/backup.js'
import { resetDb } from './helpers/db.js'
import { startServer } from './helpers/http.js'

const dir = process.env.BACKUP_DIR
const files = () => (existsSync(dir) ? readdirSync(dir).sort() : [])
const dbFiles = () => files().filter((f) => f.endsWith('.db'))

let s3
/** 各操作要不要拒絕；stored 是 bucket 裡的物件 */
let deny
let stored
beforeAll(async () => {
  s3 = await startServer((req, res) => {
    const key = decodeURIComponent(new URL(req.url, 'http://x').pathname.split('/')[2] ?? '')
    if (deny.has(req.method)) return res.writeHead(403).end('<Error><Message>denied</Message></Error>')
    if (req.method === 'PUT') stored.add(key)
    if (req.method === 'DELETE') stored.delete(key)
    res.writeHead(200).end(`<R>${[...stored].map((k) => `<Contents><Key>${k}</Key></Contents>`).join('')}</R>`)
  })
})
afterAll(() => s3.close())

const useS3 = () => saveSettings({
  s3: { enabled: true, endpoint: s3.url, region: 'auto', bucket: 'b', accessKeyId: 'id', secretAccessKey: 'secret' },
})

beforeEach(() => {
  resetDb()
  deny = new Set()
  stored = new Set()
  rmSync(dir, { recursive: true, force: true })
})

describe('backupIfDue', () => {
  it('沒設物件儲存：寫到本機，同一天不重做', async () => {
    mkdirSync(dir, { recursive: true })
    await backupIfDue()
    const first = files()
    expect(first).toHaveLength(2)
    await backupIfDue()
    expect(files()).toEqual(first)
  })

  it('設了物件儲存：上傳成對的檔案，本機不留，同一天不重做', async () => {
    useS3()
    await backupIfDue()
    expect([...stored].map((k) => k.split('.').at(-1)).sort()).toEqual(['db', 'opml'])
    expect(files()).toEqual([])
    const before = s3.requests.filter((r) => r.method === 'PUT').length
    await backupIfDue()
    expect(s3.requests.filter((r) => r.method === 'PUT')).toHaveLength(before)
  })

  it('金鑰失效、連列出都被拒：仍在本機留一份，之後每小時不重做', async () => {
    useS3()
    deny = new Set(['GET', 'PUT'])
    await expect(backupIfDue()).rejects.toThrow(/denied/)
    const first = files()
    expect(first).toHaveLength(2)
    await backupIfDue()
    expect(files()).toEqual(first)
  })

  it('只有上傳被拒：每次都重試，本機只留當天最新的一份', async () => {
    useS3()
    deny = new Set(['PUT'])
    await expect(backupIfDue()).rejects.toThrow(/denied/)
    await new Promise((r) => setTimeout(r, 1100)) // 檔名的時戳只到秒
    await expect(backupIfDue()).rejects.toThrow(/denied/)
    expect(dbFiles()).toHaveLength(1)
  })
})

describe('runBackup', () => {
  it('上傳失敗又寫不進本機時，錯誤訊息不能說已經留檔', async () => {
    useS3()
    deny = new Set(['PUT'])
    // 用同名資料夾佔住目的地，讓複製失敗
    const now = new Date(2026, 0, 2, 3, 4, 5)
    for (const ext of ['db', 'opml']) mkdirSync(`${dir}/rss-reader-2026-01-02T03-04-05.${ext}`, { recursive: true })
    await expect(runBackup(now)).rejects.toThrow(/本機也沒有留成/)
  })
})
