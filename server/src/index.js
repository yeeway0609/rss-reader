import { serve } from '@hono/node-server'
import { app } from './app.js'
import { refreshFeeds, migrateThreadsLineBreaks } from './fetcher.js'
import { startBackupSchedule } from './backup.js'
import { startCacheCleanup } from './translate.js'

const port = Number(process.env.PORT) || 3456
await new Promise((resolve) => serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, resolve))
console.log(`rss-reader server: http://localhost:${port}`)

// 啟動時補抓超過 30 分鐘沒更新的 feed，之後每 30 分鐘輪詢一次
refreshFeeds({ staleMinutes: 30 }).catch(() => {})
setInterval(() => refreshFeeds({ staleMinutes: 30 }).catch(() => {}), 30 * 60 * 1000)

// 每日備份：設了物件儲存就上傳，否則寫到 BACKUP_DIR
migrateThreadsLineBreaks()
startBackupSchedule()

// 每日清理過期的譯文與全文快取
startCacheCleanup()
