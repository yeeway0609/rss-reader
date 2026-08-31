// 每日備份：排程跑在容器內，直接寫進 mount 進來的 BACKUP_DIR（預設 /backup → Google Drive）。
// 排程之所以不放在 host 的 cron：repo 與 ~/Library/CloudStorage 都是 macOS TCC 保護目錄，
// /usr/sbin/cron 沒有「完全取硬碟存取權」會靜默失敗（Operation not permitted）。
// 容器不受 TCC 管轄，OrbStack 自身已有權限，排程放這裡才不會哪天默默停擺。
import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { db, backupDatabase } from './db.js'
import { buildOpml } from './opml.js'

const BACKUP_DIR = process.env.BACKUP_DIR || '/backup'
const KEEP = Number(process.env.BACKUP_KEEP) || 3

// 用本地時間（容器 TZ）而非 UTC：排程判斷「今天備份過沒」靠檔名的日期前綴，
// 兩者時區不一致的話，台北 03:00 會對到 UTC 的前一天，判斷就錯了
const pad = (n) => String(n).padStart(2, '0')
const stampOf = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
  `T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
const listBackups = () => readdirSync(BACKUP_DIR).filter((f) => /^folo-.*\.db$/.test(f)).sort()

// 先寫 .partial 再改名：Google Drive 才不會同步到寫一半的檔案
function writeAtomic(name, write) {
  const tmp = join(BACKUP_DIR, `${name}.partial`)
  write(tmp)
  renameSync(tmp, join(BACKUP_DIR, name))
}

/** 執行一次備份（.db + .opml），回傳 {file, bytes, opml}；來源損毀則丟出例外 */
export function runBackup() {
  mkdirSync(BACKUP_DIR, { recursive: true })

  // 先驗傷：來源已損毀就中止，免得壞檔把輪替視窗內的好備份擠掉
  const verdict = Object.values(db.prepare('PRAGMA integrity_check').get())[0]
  if (verdict !== 'ok') throw new Error(`來源資料庫已損毀：${verdict}`)

  const stamp = stampOf(new Date())
  const file = `folo-${stamp}.db`
  const opml = `folo-${stamp}.opml`

  writeAtomic(file, (tmp) => backupDatabase(tmp))
  // 同時存一份 OPML：純文字、幾十 KB，任何閱讀器都讀得懂。
  // .db 若損毀到救不回，至少訂閱清單能一鍵匯入重建。
  writeAtomic(opml, (tmp) => writeFileSync(tmp, buildOpml(), 'utf8'))

  // 輪替以 .db 為準，同一時戳的 .opml 一起淘汰
  for (const old of listBackups().slice(0, -KEEP)) {
    unlinkSync(join(BACKUP_DIR, old))
    const pair = join(BACKUP_DIR, old.replace(/\.db$/, '.opml'))
    if (existsSync(pair)) unlinkSync(pair)
  }

  return { file, bytes: statSync(join(BACKUP_DIR, file)).size, opml }
}

/**
 * 每日 BACKUP_HOUR 點（容器 TZ）備份一次。
 * 每小時醒來檢查「今天是否已備份」而非固定 24h 計時：機器睡過頭或容器重啟
 * 都能在下次醒來時補上，不會整天空窗。
 */
export function startBackupSchedule() {
  const hour = Number(process.env.BACKUP_HOUR ?? 3)

  const tick = () => {
    try {
      if (!existsSync(BACKUP_DIR)) return // 目的地沒 mount（例如本機 pnpm dev）就不備份
      const now = new Date()
      if (now.getHours() < hour) return
      const today = stampOf(now).slice(0, 10)
      if (listBackups().some((f) => f.startsWith(`folo-${today}`))) return

      const { file, bytes, opml } = runBackup()
      console.log(`備份完成 → ${file} (${(bytes / 1048576).toFixed(1)} MB) + ${opml}`)
    } catch (err) {
      console.error(`備份失敗：${err.message}`)
    }
  }

  tick()
  setInterval(tick, 60 * 60 * 1000)
}
