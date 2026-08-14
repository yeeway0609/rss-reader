#!/usr/bin/env node
// Pixiv refresh token 取得工具（互動式）
// 用法：node scripts/pixiv-token.mjs
// 流程：產生 PKCE → 你在瀏覽器登入並從 DevTools 攔 code → 貼回來 → 自動換 token 並寫入 .env
import { randomBytes, createHash } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Pixiv 官方 App 的公開常數（不是任何人的私密憑證）
const CLIENT_ID = 'MOBrBDS8blbauoSck0ZfDbtuzpyT'
const CLIENT_SECRET = 'lsACyCD94FhDUtGTXi3QzcFE2uU1hqtDaKeqrdwj'

const verifier = randomBytes(32).toString('base64url')
const challenge = createHash('sha256').update(verifier).digest('base64url')
const loginUrl = `https://app-api.pixiv.net/web/v1/login?code_challenge=${challenge}&code_challenge_method=S256&client=pixiv-android`

console.log(`
┌─ Pixiv refresh token 取得流程 ─────────────────────────────
│ 1. 用瀏覽器打開下面的登入網址（先別急著登入）
│ 2. 按 F12 開 DevTools → Network 頁籤 → 勾 Preserve log
│ 3. 回到頁面登入 Pixiv
│ 4. 登入後在 Network 篩選「callback」，找到網址帶 code= 的請求
│ 5. 複製 code 的值，貼回這裡（60 秒內有效，動作要快）
└────────────────────────────────────────────────────────────

登入網址：
${loginUrl}
`)

const rl = createInterface({ input: process.stdin, output: process.stdout })
const code = (await rl.question('貼上 code：')).trim()
rl.close()
if (!code) {
  console.error('沒有輸入 code，結束。')
  process.exit(1)
}

const res = await fetch('https://oauth.secure.pixiv.net/auth/token', {
  method: 'POST',
  headers: {
    'User-Agent': 'PixivAndroidApp/5.0.234 (Android 11; Pixel 5)',
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: new URLSearchParams({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: 'https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback',
    include_policy: 'true',
  }),
})

const json = await res.json()
if (!res.ok || !json.refresh_token) {
  console.error('\n換取失敗（code 可能過期了，重跑一次即可）：')
  console.error(JSON.stringify(json, null, 2))
  process.exit(1)
}

console.log(`\n✅ 取得 refresh token：${json.refresh_token}`)
console.log(`   （帳號：${json.user?.name ?? '?'}，此 token 長期有效，改密碼或登出所有裝置才會失效）`)

// 自動寫入專案根目錄的 .env
const envPath = join(dirname(fileURLToPath(import.meta.url)), '..', '.env')
if (existsSync(envPath)) {
  const env = readFileSync(envPath, 'utf8')
  const updated = env.match(/^#?\s*PIXIV_REFRESHTOKEN=.*$/m)
    ? env.replace(/^#?\s*PIXIV_REFRESHTOKEN=.*$/m, `PIXIV_REFRESHTOKEN=${json.refresh_token}`)
    : env.trimEnd() + `\nPIXIV_REFRESHTOKEN=${json.refresh_token}\n`
  writeFileSync(envPath, updated)
  console.log(`\n已寫入 ${envPath}`)
  console.log('接著執行 docker compose up -d 重建 RSSHub 容器即可生效。')
} else {
  console.log('\n找不到 .env，請自行把上面的 token 填到 PIXIV_REFRESHTOKEN=')
}
