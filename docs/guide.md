# 使用與維運筆記

- [啟動](#啟動)
- [開發](#開發)
- [資料庫安全](#資料庫安全)
- [備份與還原](#備份與還原)
- [稍後閱讀](#稍後閱讀)
- [RSSHub](#rsshub)
- [部署到其他平台](#部署到其他平台)

## 啟動

`docker-compose.yml` 包含閱讀器（`web`）、RSSHub 和 Redis。第一次啟動會自動建置，本機不需要先 `pnpm install`。

```bash
cp .env.example .env           # 首次
docker compose up -d           # 啟動 → http://localhost:3456；改了 .env 也跑這行
docker compose up -d --build   # 改了程式碼之後
docker compose down            # 關閉
```

容器跑的是建置好的版本，原始碼沒有掛進去，所以改程式後一定要重建。

匯入訂閱時，把 `.opml` 放進 `data/` 再執行下面這行。可以重複執行，不會重複建立。也可以在 app 的「發現」頁匯入。

```bash
docker compose exec web node server/src/import-opml.js data/<你的.opml>
```

## 開發

```bash
docker compose stop web                 # 先停掉容器，理由見「資料庫安全」
pnpm install                            # 首次
pnpm exec playwright install chromium   # 首次，e2e 用的瀏覽器
pnpm dev                                # 前端 http://localhost:5173、後端 http://localhost:3456
```

改檔即時生效。`.env` 的 `RSSHUB_BASE` 要設成 `http://localhost:1200`（`.env.example` 的預設值）。

不用 Docker 跑正式版的話，`pnpm build` 之後 `pnpm start`。

### 檢查

`pnpm check` 同時跑下面四項，每次 commit 前也會自動跑。

| 指令 | 內容 |
| --- | --- |
| `pnpm lint` | oxlint |
| `pnpm typecheck` | 前端型別檢查 |
| `pnpm test` | 後端與前端的單元測試 |
| `pnpm test:e2e` | 建置前端，再用 Playwright 跑桌面版與手機版的主要流程 |

測試用暫存資料庫和本機假伺服器，不碰 `data/`、不佔用 3456，可以和容器同時跑。

## 資料庫安全

**同一時間只能有一個 process 開 `data/rss-reader.db`，只讀也算。**

SQLite 靠檔案鎖和共享記憶體協調讀寫，但容器是穿過 Docker 的檔案分享層看到這個檔，和 host 的鎖完全不互通。兩邊同時開，資料庫會慢慢損毀，而且不會立刻報錯。2026-08-31 壞過兩次：一次是 `pnpm dev` 忘了關，和容器並存五天；一次是從 host 用 `sqlite3` 查資料，全程只有 `SELECT`。

- **開發時先停容器。** `pnpm dev`、`pnpm start`、`pnpm import` 發現 3456 有 server 就會拒絕啟動，但反過來沒有東西擋：`pnpm dev` 還開著時不要啟動容器。開發結束記得 Ctrl-C，可以用 `lsof -nP -iTCP:3456 -sTCP:LISTEN` 確認沒有殘留。
- **不要從 host 用 `sqlite3` 開它。** 查資料走 API（`curl localhost:3456/api/...`），或先 `docker compose stop web`。
- **一次性的維護指令**先停掉 `web`，再用 `docker compose run --rm web node ...`。

## 備份與還原

server 每天台北時間 00:00 自動備份，不用設定 cron。每次產生同一個時戳的兩個檔案：

| 檔案 | 內容 |
| --- | --- |
| `rss-reader-<時戳>.db` | 完整資料庫：訂閱、文章、已讀狀態、設定 |
| `rss-reader-<時戳>.opml` | 只有訂閱清單。`.db` 救不回來時，至少能匯入重建 |

立刻備份一份：`./scripts/backup.sh`

還原：

```bash
docker compose stop web
cp "<備份檔>.db" data/rss-reader.db
rm -f data/rss-reader.db-wal data/rss-reader.db-shm   # 舊的 WAL 對不上新檔，要一起清掉
docker compose up -d web
```

### 設定

寫在 `.env`，改完跑 `docker compose up -d`。

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `BACKUP_DIR` | `./data/backups` | 本機備份目的地。設了物件儲存後，只在上傳失敗時用到 |
| `BACKUP_HOUR` | `0` | 每天幾點以後備份 |
| `BACKUP_KEEP` | `3` | 保留份數，`.db` 與 `.opml` 成對淘汰 |
| `TZ` | `Asia/Taipei` | 備份時間用的時區 |

預設只有本機三份：和來源在同一顆硬碟上，**不算異地備份**；誤刪訂閱超過三天才發現，也救不回來。介意的話設定物件儲存，或把 `BACKUP_KEEP` 調大。

### 物件儲存（S3 / R2）

在設定頁「資料」分頁最下方填寫。啟用後改成上傳到 bucket，不留本機副本。

| 欄位 | 說明 |
| --- | --- |
| Endpoint | R2：`https://<account>.r2.cloudflarestorage.com`；S3：`https://s3.<region>.amazonaws.com` |
| Region | R2 填 `auto` |
| Bucket | 備份直接放在根目錄，建議開一個專用的 |
| Access Key ID / Secret | R2 在儀表板的 R2 API Token 建立 |

- 備份檔不含 S3 secret 和翻譯 API key，還原後要重新填。**設定頁「下載資料庫備份」的 `.db` 則含有這些金鑰**，不要分享。
- 已存的金鑰不會顯示在設定頁。留空表示沿用，要移除請按欄位旁的「清除」。
- 上傳失敗時，這次的備份會留在 `BACKUP_DIR`，並每小時重試。當天只留最新一份，不會擠掉前幾天的。

### 改備份程式前先看

- **用 `VACUUM INTO`，不要用 `cp`。** 前者不停機也能拿到一致的快照，`cp` 可能拿到寫到一半的檔案。
- **備份前先跑 `PRAGMA integrity_check`。** 損毀常常好幾天後才發現，不先檢查，壞檔會把僅存的好備份擠掉。
- **每小時檢查今天備份了沒，不用固定 24 小時計時。** Mac 會睡眠、容器會重啟，固定計時會整天漏掉。

## 稍後閱讀

存的是從 app 外面帶進來的網址，列在文章視圖「收藏」的下面。

- **加入**：按那一列右邊的 `+` 貼上網址，或用下面的 iOS 捷徑、Chrome 擴充功能。
- **移除**：在文章上按右鍵，手機長按。
- 存好後全文在背景抓。抓不到的話文章會留著，打開時再試一次。
- 重複存同一個網址會移回最上面並標回未讀。`utm_*` 這類追蹤參數會先去掉。
- 依加入時間排序。不會匯出到 OPML，也不會被資料清理刪掉。

API：

- `POST /api/read-later`，body 是 `{ "url": "...", "html": "選填，網頁原始碼" }`
- `POST /api/service/read-later` 是同一支，另開路徑給 Cloudflare Access 的 service token 用
- `DELETE /api/read-later/:id`

### iOS 捷徑與 Chrome 擴充功能

先在 `.env` 填好 `READ_LATER_API_BASE`、`CF_ACCESS_CLIENT_ID`、`CF_ACCESS_CLIENT_SECRET`。**產出的檔案內含 token，不要分享。**

| | 建置 | 安裝 | 使用 |
| --- | --- | --- | --- |
| iOS 捷徑 | `sh scripts/build-shortcut.sh` | 打開 `build/稍後閱讀.shortcut` | 任何 App 的分享選單 |
| Chrome 擴充功能 | `sh scripts/build-extension.sh` | 在 `chrome://extensions`「載入未封裝項目」選 `build/extension` | 工具列按鈕、`Alt+Shift+S`，或在連結上按右鍵 |

擴充功能存目前的網頁時會帶上原始碼，所以要登入才看得到的文章也存得到全文。

## RSSHub

`docker-compose.yml` 會一起啟動自架的 RSSHub（`127.0.0.1:1200`）。官方站會擋伺服器抓取，所以抓 `https://rsshub.app/...` 的訂閱時，會改連 `RSSHUB_BASE` 指定的實例。資料庫裡存的仍是原網址，換實例不用動訂閱。

- **Twitter、Threads**：不需要憑證。Twitter 被限流時，再把 x.com cookie 的 `auth_token` 填進 `TWITTER_AUTH_TOKEN`。
- **Pixiv**：需要 refresh token。

### 取得 Pixiv refresh token

長期有效，改了 Pixiv 密碼或登出所有裝置後才要重拿。網頁版的 cookie 不能用，因為 RSSHub 走的是手機 App 的登入。

1. 執行 `node scripts/pixiv-token.mjs`，打開它印出的登入網址。
2. 開 DevTools 的 Network，勾選 Preserve log，再登入 Pixiv。
3. 篩選 `callback`，找到帶 `code=` 的請求，把 code 貼回終端機。code 約 60 秒就過期，過期就重跑一次。
4. token 會自動寫進 `.env`，最後跑 `docker compose up -d`。

## 部署到其他平台

這是有 SQLite 檔案和常駐排程的 Node 服務，不適合 Vercel 這類 serverless。

- **沒有內建登入。** 放到公網前一定要加一層保護，例如 Cloudflare Access 或 basic auth。
- **一定要掛 volume 到 `data/`**，否則資料庫會隨容器消失。
- **容器**：用根目錄的 `Dockerfile`，監聽 `PORT`，預設 3456。
- **Node buildpack**：Build 用 `pnpm install && pnpm build`，Start 用 `pnpm start`。
- `docker-compose.yml` 是給本機用的：閱讀器和 RSSHub 只綁 `127.0.0.1`，`RSSHUB_BASE` 也寫死成 compose 裡的服務名。
