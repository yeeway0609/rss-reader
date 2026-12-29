// 每日備份：排程跑在容器內，產出成對的 .db 與 .opml。
// 設定了物件儲存（S3 / R2）就上傳過去，否則寫在本機 BACKUP_DIR。
// 排程之所以不放在 host 的 cron：repo 所在的目錄受 macOS TCC 保護，
// /usr/sbin/cron 沒有「完全取硬碟存取權」會靜默失敗（Operation not permitted）。
// 容器不受 TCC 管轄，排程放這裡才不會哪天默默停擺。
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { db, backupDatabase, getSettings } from './db.js'
import { buildOpml } from './opml.js'
import { putObject, deleteObject, listObjects } from './s3.js'

const BACKUP_DIR = process.env.BACKUP_DIR || '/backup'
const KEEP = Number(process.env.BACKUP_KEEP) || 3
// 上傳前的暫存區，刻意放在容器內而非 BACKUP_DIR（見 runBackup）
const STAGING_DIR = '/tmp/folo-backup'

// 用本地時間（容器 TZ）而非 UTC：排程判斷「今天備份過沒」靠檔名的日期前綴，
// 兩者時區不一致的話，台北 03:00 會對到 UTC 的前一天，判斷就錯了
const pad = (n) => String(n).padStart(2, '0')
const stampOf = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
  `T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`

const isBackup = (name) => /^folo-.*\.db$/.test(name)

/** 目前生效的物件儲存設定；沒設定完整就回 null */
export function s3Config() {
  const s = getSettings().s3
  if (!s?.enabled) return null
  if (!s.endpoint || !s.bucket || !s.accessKeyId || !s.secretAccessKey) return null
  return { ...s, region: s.region || 'auto' }
}

/**
 * 備份檔裡的 settings 含 S3 金鑰，而備份檔本身就要送去 S3——等於把鑰匙鎖在
 * 它保護的箱子裡。上傳前把 secret 抽掉，還原後重填一次即可。翻譯 API key 一併抽掉。
 */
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

// 先寫 .partial 再改名：寫到一半失敗時，不會留下看似完整的備份檔
function writeAtomic(dir, name, write) {
  const tmp = join(dir, `${name}.partial`)
  write(tmp)
  renameSync(tmp, join(dir, name))
}

/** 執行一次備份，回傳 {file, bytes, opml, target}；來源損毀則丟出例外 */
export async function runBackup(now = new Date()) {
  mkdirSync(BACKUP_DIR, { recursive: true })

  // 先驗傷：來源已損毀就中止，免得壞檔把輪替視窗內的好備份擠掉
  const verdict = Object.values(db.prepare('PRAGMA integrity_check').get())[0]
  if (verdict !== 'ok') throw new Error(`來源資料庫已損毀：${verdict}`)

  const stamp = stampOf(now)
  const file = `folo-${stamp}.db`
  const opml = `folo-${stamp}.opml`

  // 要上傳的話先寫在容器內的暫存區，上傳成功就刪掉，host 上不留副本
  const cfg = s3Config()
  const dir = cfg ? STAGING_DIR : BACKUP_DIR
  mkdirSync(dir, { recursive: true })

  writeAtomic(dir, file, (tmp) => {
    backupDatabase(tmp)
    stripSecrets(tmp)
  })
  // 同時存一份 OPML：純文字、幾十 KB，任何閱讀器都讀得懂。
  // .db 若損毀到救不回，至少訂閱清單能一鍵匯入重建。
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
    // 上傳失敗就把檔案留在 BACKUP_DIR，不要讓物件儲存出問題的那天變成完全沒有備份
    // 用複製而非 rename：暫存區在容器的 overlay fs、BACKUP_DIR 是 bind mount，
    // 跨檔案系統的 rename 會丟 EXDEV
    try {
      for (const name of [file, opml]) copyFileSync(join(dir, name), join(BACKUP_DIR, name))
    } catch (copyErr) {
      throw new Error(`${err.message}（本機也沒有留成：${copyErr.message}）`, { cause: err })
    }
    for (const name of [file, opml]) unlinkSync(join(dir, name))
    // 每小時都會重試上傳：當天先前留下的由這份取代，才不會把前幾天的備份擠出保留份數
    localBackups().filter((name) => name.startsWith(dayPrefix(now)) && name < file).forEach(removeLocal)
    rotateLocal()
    throw new Error(`${err.message}（已將本次備份留在 ${BACKUP_DIR}）`, { cause: err })
  }

  for (const name of [file, opml]) unlinkSync(join(dir, name))
  await rotateRemote(cfg)
  return { file, bytes, opml, target: cfg.bucket }
}

const dayPrefix = (d) => `folo-${stampOf(d).slice(0, 10)}`

const localBackups = () => (existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter(isBackup).sort() : [])

/** 刪一份本機備份，.db 與同時戳的 .opml 成對刪 */
function removeLocal(name) {
  unlinkSync(join(BACKUP_DIR, name))
  const pair = join(BACKUP_DIR, name.replace(/\.db$/, '.opml'))
  if (existsSync(pair)) unlinkSync(pair)
}

const rotateLocal = () => localBackups().slice(0, -KEEP).forEach(removeLocal)

/** 物件儲存輪替，同樣以 .db 為準成對淘汰 */
async function rotateRemote(cfg) {
  const keys = (await listObjects(cfg, 'folo-'))
    .map((o) => o.key)
    .filter(isBackup)
    .sort()
  for (const key of keys.slice(0, -KEEP)) {
    await deleteObject(cfg, key)
    await deleteObject(cfg, key.replace(/\.db$/, '.opml')).catch(() => {}) // 舊備份可能沒有配對的 opml
  }
}

/** 「今天備份過沒」要問備份實際存放的地方：上傳後本機不留檔，只看本機的話每小時都會重複備份 */
async function backedUpToday(cfg, now) {
  const local = localBackups().some((name) => name.startsWith(dayPrefix(now)))
  if (!cfg) return local
  try {
    return (await listObjects(cfg, dayPrefix(now))).length > 0
  } catch (err) {
    // 連不上物件儲存時不能就此放棄，否則金鑰失效期間完全沒有備份；改看本機留過沒
    console.error(`無法確認物件儲存上的備份：${err.message}`)
    return local
  }
}

export async function backupIfDue(now = new Date()) {
  const cfg = s3Config()
  // 沒設物件儲存又沒 mount 本機目錄（例如本機 pnpm dev）就不備份
  if (!cfg && !existsSync(BACKUP_DIR)) return
  if (now.getHours() < Number(process.env.BACKUP_HOUR ?? 0)) return
  if (await backedUpToday(cfg, now)) return
  const { file, bytes, opml, target } = await runBackup(now)
  console.log(`備份完成 → ${target} ${file} (${(bytes / 1048576).toFixed(1)} MB) + ${opml}`)
}

/**
 * 每日 BACKUP_HOUR 點（容器 TZ）備份一次。
 * 每小時醒來檢查「今天是否已備份」而非固定 24h 計時：機器睡過頭或容器重啟
 * 都能在下次醒來時補上，不會整天空窗。
 */
export function startBackupSchedule() {
  const tick = () => backupIfDue().catch((err) => console.error(`備份失敗：${err.message}`))
  tick()
  setInterval(tick, 60 * 60 * 1000)
}
