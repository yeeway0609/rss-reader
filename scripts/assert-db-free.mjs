// 3456 有 server 在跑（多半是 web 容器）就不讓第二個 process 開同一個資料庫。
// host 與容器的 SQLite 鎖互不相通，同時寫入會慢慢弄壞 data/rss-reader.db；
// 也不能靠 port 衝突擋：容器綁 127.0.0.1、本機綁 0.0.0.0，兩邊都開得起來
import { connect } from 'node:net'

if (!process.env.DATA_DIR) {
  const inUse = await new Promise((resolve) => {
    const socket = connect({ port: 3456, host: '127.0.0.1', timeout: 1000 })
    const done = (result) => { socket.destroy(); resolve(result) }
    socket.on('connect', () => done(true)).on('timeout', () => done(true)).on('error', () => done(false))
  })
  if (inUse) {
    console.error('3456 已經有 server 在跑，同時開 data/rss-reader.db 會弄壞資料庫。先停掉它：docker compose stop web')
    process.exit(1)
  }
}
