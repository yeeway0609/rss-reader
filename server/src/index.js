import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { serve } from '@hono/node-server'
import { app } from './app.js'
import { refreshFeeds } from './fetcher.js'
import { startBackupSchedule } from './backup.js'
import { startCacheCleanup } from './translate.js'

// Node 預設每個 IP 只等 250ms 就放棄，掉一個 SYN（1 秒後才重送）整個請求就 ETIMEDOUT；
// 放寬到涵蓋兩次重送，抓 feed、全文與 icon 才不會隨機失敗
setDefaultAutoSelectFamilyAttemptTimeout(4000)

const port = Number(process.env.PORT) || 3456
await new Promise((resolve) => serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, resolve))
console.log(`rss-reader server: http://localhost:${port}`)

// 啟動時補抓超過 30 分鐘沒更新的 feed，之後每 30 分鐘輪詢一次
refreshFeeds({ staleMinutes: 30 }).catch(() => {})
setInterval(() => refreshFeeds({ staleMinutes: 30 }).catch(() => {}), 30 * 60 * 1000)

startBackupSchedule()

startCacheCleanup()
