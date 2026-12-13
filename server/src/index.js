import { app } from './app.js'
import { refreshFeeds, migrateThreadsLineBreaks } from './fetcher.js'
import { startBackupSchedule } from './backup.js'

const port = Number(process.env.PORT) || 3456
await app.listen({ port, host: '0.0.0.0' })
console.log(`folo-lite server: http://localhost:${port}`)

// 啟動時補抓超過 30 分鐘沒更新的 feed，之後每 30 分鐘輪詢一次
refreshFeeds({ staleMinutes: 30 }).catch(() => {})
setInterval(() => refreshFeeds({ staleMinutes: 30 }).catch(() => {}), 30 * 60 * 1000)

// 每日備份：設了物件儲存就上傳，否則寫到 BACKUP_DIR
migrateThreadsLineBreaks()
startBackupSchedule()
