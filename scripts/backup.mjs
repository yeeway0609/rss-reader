// 手動觸發一次備份（在容器內執行，見 scripts/backup.sh）。
// 日常備份由 server 內建的排程負責，見 server/src/backup.js。
import { runBackup } from '../server/src/backup.js'

const { file, bytes, opml, target } = await runBackup()
console.log(`已備份 → ${target} ${file} (${(bytes / 1048576).toFixed(1)} MB) + ${opml}`)
