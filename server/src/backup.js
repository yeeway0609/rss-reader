import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { db, backupDatabase, getSettings } from './db.js'
import { buildOpml } from './opml.js'
import { putObject, deleteObject, listObjects } from './s3.js'

const BACKUP_DIR = process.env.BACKUP_DIR || '/backup'
const KEEP = Number(process.env.BACKUP_KEEP) || 3
const STAGING_DIR = '/tmp/rss-reader-backup'

const pad = (n) => String(n).padStart(2, '0')
const localTimeStamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
  `T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`

const isBackup = (name) => /^rss-reader-.*\.db$/.test(name)

export function s3Config() {
  const s = getSettings().s3
  if (!s?.enabled) return null
  if (!s.endpoint || !s.bucket || !s.accessKeyId || !s.secretAccessKey) return null
  return { ...s, region: s.region || 'auto' }
}

function stripSecrets(dbPath) {
  const b = new DatabaseSync(dbPath)
  try {
    const row = b.prepare('SELECT json FROM settings WHERE id = 1').get()
    if (!row) return
    const json = JSON.parse(row.json)
    if (!json.s3?.secretAccessKey && !json.translation?.apiKey) return
    if (json.s3?.secretAccessKey) json.s3.secretAccessKey = ''
    if (json.translation?.apiKey) json.translation.apiKey = ''
    b.prepare('UPDATE settings SET json = ? WHERE id = 1').run(JSON.stringify(json))
  } finally {
    b.close()
  }
}

function writeAtomic(dir, name, write) {
  const tmp = join(dir, `${name}.partial`)
  write(tmp)
  renameSync(tmp, join(dir, name))
}

export async function runBackup(now = new Date()) {
  mkdirSync(BACKUP_DIR, { recursive: true })

  const verdict = Object.values(db.prepare('PRAGMA integrity_check').get())[0]
  if (verdict !== 'ok') throw new Error(`來源資料庫已損毀：${verdict}`)

  const stamp = localTimeStamp(now)
  const file = `rss-reader-${stamp}.db`
  const opml = `rss-reader-${stamp}.opml`

  const cfg = s3Config()
  const dir = cfg ? STAGING_DIR : BACKUP_DIR
  mkdirSync(dir, { recursive: true })

  writeAtomic(dir, file, (tmp) => {
    backupDatabase(tmp)
    stripSecrets(tmp)
  })
  writeAtomic(dir, opml, (tmp) => writeFileSync(tmp, buildOpml(), 'utf8'))

  const bytes = statSync(join(dir, file)).size
  if (!cfg) {
    rotateLocal()
    return { file, bytes, opml, target: BACKUP_DIR }
  }

  try {
    for (const name of [file, opml]) {
      await putObject(cfg, name, readFileSync(join(dir, name)),
        name.endsWith('.opml') ? 'text/x-opml' : 'application/x-sqlite3')
    }
  } catch (err) {
    // 用複製而非 rename：暫存區在容器的 overlay fs、BACKUP_DIR 是 bind mount，
    // 跨檔案系統的 rename 會丟 EXDEV
    try {
      for (const name of [file, opml]) copyFileSync(join(dir, name), join(BACKUP_DIR, name))
    } catch (copyErr) {
      throw new Error(`${err.message}（本機也沒有留成：${copyErr.message}）`, { cause: copyErr })
    }
    for (const name of [file, opml]) unlinkSync(join(dir, name))
    localBackups().filter((name) => name.startsWith(dayPrefix(now)) && name < file).forEach(removeLocal)
    rotateLocal()
    throw new Error(`${err.message}（已將本次備份留在 ${BACKUP_DIR}）`, { cause: err })
  }

  for (const name of [file, opml]) unlinkSync(join(dir, name))
  await rotateRemote(cfg)
  return { file, bytes, opml, target: cfg.bucket }
}

const dayPrefix = (d) => `rss-reader-${localTimeStamp(d).slice(0, 10)}`

const localBackups = () => (existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter(isBackup).sort() : [])

function removeLocal(name) {
  unlinkSync(join(BACKUP_DIR, name))
  const pair = join(BACKUP_DIR, name.replace(/\.db$/, '.opml'))
  if (existsSync(pair)) unlinkSync(pair)
}

const rotateLocal = () => localBackups().slice(0, -KEEP).forEach(removeLocal)

async function rotateRemote(cfg) {
  const keys = (await listObjects(cfg, 'rss-reader-'))
    .map((o) => o.key)
    .filter(isBackup)
    .sort()
  for (const key of keys.slice(0, -KEEP)) {
    await deleteObject(cfg, key)
    await deleteObject(cfg, key.replace(/\.db$/, '.opml')).catch(() => {})
  }
}

async function backedUpToday(cfg, now) {
  const local = localBackups().some((name) => name.startsWith(dayPrefix(now)))
  if (!cfg) return local
  try {
    return (await listObjects(cfg, dayPrefix(now))).length > 0
  } catch (err) {
    console.error(`無法確認物件儲存上的備份：${err.message}`)
    return local
  }
}

export async function backupIfDue(now = new Date()) {
  const cfg = s3Config()
  if (!cfg && !existsSync(BACKUP_DIR)) return
  if (now.getHours() < Number(process.env.BACKUP_HOUR ?? 0)) return
  if (await backedUpToday(cfg, now)) return
  const { file, bytes, opml, target } = await runBackup(now)
  console.log(`備份完成 → ${target} ${file} (${(bytes / 1048576).toFixed(1)} MB) + ${opml}`)
}

export function startBackupSchedule() {
  const tick = () => backupIfDue().catch((err) => console.error(`備份失敗：${err.message}`))
  tick()
  setInterval(tick, 60 * 60 * 1000)
}
