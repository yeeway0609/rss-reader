# Folo Lite

自架的簡易版 RSS 閱讀器，介面仿 [Folo](https://github.com/RSSNext/Folo) 的三欄式設計

後端用 **Hono**（跑在 `@hono/node-server` 上），前端比照 Folo 用 **React 19 / Vite / Tailwind CSS 4 / TanStack Query**。資料庫用 Node 內建的 `node:sqlite`，零原生依賴。

## 快速啟動

`docker-compose.yml` 內含全部三個服務（閱讀器 `web` + RSSHub + Redis），
日常開機只要一行：

```bash
docker compose up -d   # 閱讀器 → http://localhost:3456
```

關閉服務：

```bash
docker compose down
```

首次啟動會自動建置前端與安裝依賴（見 `Dockerfile`），本機不需要先 `pnpm install`。
匯入訂閱（可重複執行，不會重複建立）——把 `.opml` 放進 `data/`，該目錄有掛進容器：

```bash
docker compose exec web node server/src/import-opml.js data/<你的.opml>
```

**改了程式碼要重建容器才會生效**：

```bash
docker compose up -d --build
```

容器裡跑的是生產建置（`Dockerfile` 在 build stage 就把前端編成靜態的 `web/dist`，
啟動指令是 `node server/src/index.js`，原始碼也沒有 bind mount）——**沒有熱更新**。
要邊改邊看請用開發模式。

改了 `.env` 裡的 RSSHub 憑證（`TWITTER_AUTH_TOKEN` / `PIXIV_REFRESHTOKEN`）後，
同樣跑 `docker compose up -d` 讓容器帶新環境變數重啟。

### 開發模式（熱更新）

```bash
pnpm install     # 首次
pnpm dev         # 前端 http://localhost:5173、後端 http://localhost:3456
```

`pnpm dev` 前端走 Vite HMR、後端走 `node --watch`，改檔即時生效。

> [!WARNING]
> **開發前務必先停掉 `web` 容器**，否則會弄壞資料庫：
>
> ```bash
> docker compose stop web   # 保留 rsshub + redis 繼續供稿
> ```
>
> 別指望 port 衝突會擋下你——**它不會**。容器綁的是 `127.0.0.1:3456`、`pnpm dev` 綁的是
> `*:3456`，bind address 不同，作業系統不判定衝突，兩個 server 會同時跑起來，
> 各自以為獨佔 `data/folo.db`。
>
> 而 SQLite 的 WAL 模式靠 POSIX advisory lock 和 `-shm` 共享記憶體協調寫入，
> 容器那一側是穿過 Docker 的檔案分享層看到同一個檔，**兩邊的鎖完全不互通**。
> 結果就是兩個 writer 同時改 B-tree，資料庫會損毀（rowid 亂序、索引筆數對不上、
> `NOT NULL` 欄位跑出 NULL），而且是慢慢壞、不會立刻報錯。
>
> 2026-08-31 就這樣壞過一次：`pnpm dev` 開著忘了關，和容器並存五天。
> 資料靠 `sqlite3 .recover` 救回，但別再來一次。開發結束記得 Ctrl-C，
> 偶爾用 `lsof -nP -iTCP:3456 -sTCP:LISTEN` 確認沒有殘留的 server。

不用 Docker 跑閱讀器的話，`pnpm build` 之後 `pnpm start` 也可以，
但 `.env` 的 `RSSHUB_BASE` 要指到 `http://localhost:1200`（容器內用的是服務名 `rsshub`）。

## 檢查與測試

```bash
pnpm install                     # 首次
pnpm exec playwright install chromium   # 首次，e2e 用的瀏覽器
pnpm check                       # 全部：lint → 型別 → 單元測試 → e2e
```

| 指令 | 內容 |
|---|---|
| `pnpm lint` | oxlint（設定在 `.oxlintrc.json`） |
| `pnpm typecheck` | 前端型別檢查（同 Docker build 裡的 `tsrs -b`） |
| `pnpm test` | Vitest：後端 `server/test/`、前端 `web/src/**/*.test.ts` |
| `pnpm test:e2e` | 先 build 前端，再用 Playwright 跑桌面版與手機版的主要流程（`e2e/`） |

測試**不會碰到 `data/folo.db`，也不佔用 3456**，可以和容器同時跑：

- 後端測試：每個測試檔各自一個暫存 `DATA_DIR`（見 `server/test/setup.js`）。
  RSS、網頁、翻譯 API 都用本機的假伺服器，不連外網。
- e2e：`e2e/start-server.mjs` 在 4599 開一個獨立的 folo-lite，
  資料放在系統暫存目錄的 `folo-lite-e2e/`（每次啟動清空），
  訂閱源、稍後閱讀的網頁和翻譯 API 也都是本機假的。

`DATA_DIR` 環境變數可以把資料庫與圖片快取改到別的目錄，正式環境不用設。

## 備份

server 內建每日備份排程（`server/src/backup.js`），**台北時間 00:00 自動備份**，
預設保留最新 3 份，寫進 `BACKUP_DIR`（預設 `./data/backups`）；設了物件儲存就改成上傳到 bucket。
不需要設定 cron，`docker compose up -d` 之後就在運作。

每次備份產生**成對的兩個檔案**，同一個時戳：

| 檔案 | 內容 |
| --- | --- |
| `folo-<時戳>.db` | 完整資料庫（訂閱、文章、已讀狀態、設定） |
| `folo-<時戳>.opml` | 只有訂閱清單，純文字幾十 KB |

`.opml` 是刻意的冗餘：`.db` 若損毀到 `.recover` 都救不回，訂閱清單至少能一鍵匯入重建。
2026-08-31 的兩次損毀都是 feeds 表整段蒸發，當時就是靠手邊的 OPML 才補得回來。
輪替以 `.db` 為準，同時戳的 `.opml` 一起淘汰。

想立刻備份一份：

```bash
./scripts/backup.sh
```

還原：備份檔就是一個完整的 SQLite 檔，停掉服務後蓋回去即可。

```bash
docker compose stop web
cp "<備份檔>.db" data/folo.db
rm -f data/folo.db-wal data/folo.db-shm   # 舊的 WAL 對不上新檔，要一起清掉
docker compose up -d web
```

### 備份到物件儲存（S3 / R2）

設定頁「資料」分頁最下方可以填 S3 相容的物件儲存，填好啟用後，每日排程改成把
`.db` 與 `.opml` 上傳到 bucket，不再留本機副本。Cloudflare R2 的 region 填 `auto`。

| 欄位 | 說明 |
| --- | --- |
| Endpoint | R2 是 `https://<account>.r2.cloudflarestorage.com`；S3 是 `https://s3.<region>.amazonaws.com` |
| Bucket | 備份檔直接放在 bucket 根目錄，建議開一個專放備份的 bucket |
| Access Key ID / Secret | R2 在儀表板的 R2 API Token 建立 |

介面上有「測試連線」和「立即備份」可以驗證設定，底下會列出遠端現有的備份。

幾件值得知道的事：

- **金鑰不會進備份檔。** 備份檔含 `settings` 表，而它本身要送上同一個 bucket——
  金鑰跟著走等於把鑰匙鎖在它保護的箱子裡。上傳前會把 secret 抽掉，用備份還原後
  要重新填一次金鑰。
- **金鑰也不會隨 `GET /api/settings` 回傳**，前端只拿得到 `hasSecret`。存設定時
  留空表示沿用舊金鑰，要移除請按欄位旁的「清除」。
- **上傳失敗會把該次備份留在 `BACKUP_DIR`**，不會因為物件儲存出問題就變成當天
  完全沒有備份。錯誤訊息會帶上 S3 回的原因（`AccessDenied`、簽章不符等）。
- **上傳前的暫存放在容器內的 `/tmp`**，不是 `BACKUP_DIR`，上傳成功後 host 上不留副本。
- S3 客戶端是自己簽 SigV4（`server/src/s3.js`，約 100 行，只用 `node:crypto` 與
  `fetch`），沒有引入 AWS SDK。

可在 `.env` 覆寫的設定（改完 `docker compose up -d` 重啟生效）：

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `BACKUP_DIR` | `./data/backups` | 本機備份目的地，掛進容器的 `/backup`。設物件儲存後只在上傳失敗時用到 |
| `BACKUP_HOUR` | `0` | 每天幾點備份（容器 `TZ`，預設 `Asia/Taipei`） |
| `BACKUP_KEEP` | `3` | 保留份數，超過就淘汰最舊的（`.db` 與 `.opml` 成對） |

幾個設計上的取捨，改動前先看一眼：

- **備份用 `VACUUM INTO`，不要用 `cp`。** 前者走 SQLite 自己的鎖，不停機也能拿到一致的快照，
  順便壓實檔案；直接複製 bind mount 上的檔案則可能拿到寫到一半的撕裂檔。
- **備份前先 `PRAGMA integrity_check`。** 來源已損毀就中止，免得壞檔把輪替視窗內僅存的好備份擠掉。
  這很要緊：資料庫損毀往往好幾天後才被發現，沒有這道驗傷，你手上會是一整排壞檔。
- **排程跑在容器內，不是 host 的 cron。** repo 所在的目錄受 macOS TCC 保護，
  `/usr/sbin/cron` 沒有「完全取硬碟存取權」會直接 `Operation not permitted`，而且是靜默失敗。
  容器不受 TCC 管轄，排程放這裡才不會哪天默默停擺。
- **每小時檢查「今天備份了沒」，而不是固定 24 小時計時。** Mac 半夜會睡、容器也可能重啟，
  固定計時碰上這些就整天空窗；檢查式的做法錯過 00:00 也能在下次醒來補上。

沒設物件儲存的話，備份只寫在本機，和來源在同一顆硬碟上，**稱不上異地備份**。
另外只留 3 份等於只有約三天的回溯空間，足以應付檔案損毀，但誤刪 feed 這類邏輯性失誤
若超過三天才發現就救不回來，介意的話把 `BACKUP_KEEP` 調大。

> [!IMPORTANT]
> **不要從 host 直接用 `sqlite3` 開 `data/folo.db`**，即使只是讀取、只是數一下筆數。
> 理由和上面開發模式那條警告一模一樣：容器內的 server 正持有這個檔案，
> 而 host 與容器的 SQLite 鎖跨不過 Docker 的檔案分享層。WAL 模式下讀取者也要
> 更新 `-shm` 並參與鎖協調，照樣能把資料庫弄壞——2026-08-31 第二次損毀就是這樣來的，
> 全程只有 `SELECT`。
>
> 要查資料庫請走 API（`curl localhost:3456/api/...`），或先 `docker compose stop web`
> 確認沒有其他 process 持有檔案後再用 `sqlite3`。一次性的維護指令可以用
> `docker compose run --rm web node ...`，它只會有單一 writer。

## 前端結構（對照 Folo `apps/desktop/layer/renderer/src`）

```
web/src/
  atoms/settings.tsx        # 設定（Folo: atoms/settings/*；此處為 context + server 持久化）
  components/
    icons.tsx               # MingCute 圖示（Folo 用 tailwind icon class）
    ui/                     # 每元件一資料夾，同 Folo ui/*
      button/ context-menu/ datetime/ media/ modal/
      scroll-area/ select/ switch/ tooltip/
  constants/views.tsx       # 視圖定義（Folo: packages/internal/constants/tabs.tsx）
  hooks/biz/useRouteParams.ts  # 路由解析（同名對應）
  lib/{cn.ts, nav.ts}       # cn 工具、鍵盤導航註冊表
  modules/
    app-layout/             # 三欄佈局（Folo: MainDestopLayout + AIEnhancedTimelineLayout）
    command/                # entry-actions.tsx 文章操作註冊表、SearchCmdK.tsx 搜尋面板
                            # （Folo: modules/command + modules/panel/cmdk.tsx）
    discover/               # 發現頁
    entry-column/           # 時間軸（items/、templates/、PictureMasonry）
    entry-content/          # 閱讀面板
    feed/feed-icon.tsx      # 同名對應
    settings/               # 設定彈窗 + control.tsx（同名對應）
    shortcuts/              # 快捷鍵總覽
    subscription-column/    # 側欄
  locales/ + i18n.ts        # Folo 的 zh-TW/en locale 檔
```

主要偏離：ContextMenu 與 DropdownMenu 合併在 `ui/context-menu`（Folo 分兩包）、
無 `pages/`（單一 App 承接兩條路由）、無 `store/`（狀態靠 TanStack Query + URL）。

## 功能

介面照 Folo desktop renderer 的 source code 還原（`apps/desktop/layer/renderer/src/modules/*`）：

- **視圖系統**：sidebar 頂部的視圖切換器（全部/文章/社群媒體/圖片/影片/音訊/通知），
  各視圖有自己的啟用色與渲染模式，對應 Folo 的 `tabs.tsx` 與 `getItemComponentByView`
- **Articles**（長文）：`ListItem` 模板——feed icon、來源＋相對時間、標題 1 行、
  摘要 2 行、右側 80px 縮圖、未讀橘點，列表置中限寬 `clamp(45ch,60vw,65ch)`
- **SocialMedia**（短文）：32px 頭像、作者名＋時間、全文渲染、超過 300px 摺疊
  （底部漸淡＋顯示更多）、圖片網格（2/3/4 張 2 欄、5 張以上 3 欄、3 張時第三張跨兩列）
- **Pictures**（瀑布牆）：最短欄優先的 masonry，欄數斷點 512/768/1024/1280/1536px
  對應 3/4/5/6/7 欄、gutter 24px、高度由圖片實際比例決定，footer 60px（未讀點＋標題＋來源＋時間）
- **閱讀面板**：3.25rem 動作列（星標/標未讀/瀏覽器開啟）、1.7rem 標題、
  來源/作者/時間 meta 列、內文 0.94rem；寬模式視圖（社群/圖片/影片）改用覆蓋層開啟
- 列表用 `@tanstack/react-virtual` 虛擬化（Folo 同款），無限捲動
- Design tokens 照 Folo 的 colors.css / tailwind.css（accent `#FF5C00`、深色 `#121212`、
  sidebar/border HSL 值），字體同款 SN Pro，深色模式跟隨系統
- **搜尋**（⌘K／Ctrl+K）：搬 Folo 的 `modules/panel/cmdk.tsx`，同時搜文章與訂閱源，
  結果可直接跳到該篇（跨視圖也能跳）。差別是 Folo 用 Fuse.js 查瀏覽器端的本地 DB，
  這裡打後端 `GET /api/search`，以 SQL `LIKE` 比對標題／摘要／作者／網址。
  貼整條網址時改用 path 比對，所以 x.com 的連結也找得到存成 twitter.com 的那則；
  不用 FTS5 是因為其 unicode61 分詞器會把整串中文當成單一 token，
  「供應鏈」會查不到「npm 供應鏈攻擊」
- 未讀計數（tab/資料夾/訂閱源三層）、未讀篩選、整批標已讀、星標
- 每 30 分鐘自動抓取；抓取失敗的訂閱源顯示警告（hover 看原因）

圖示部分：Folo 的 `icons/mgc`（MingCute Pro）有不可散布的著作權例外條款，
因此以自繪 SVG 重畫相同語意的圖示。

## 稍後閱讀

文章視圖的「收藏」下面有一個「稍後閱讀」，存的是從 app 外面帶進來的網址。
在 iPhone 上用 iOS 捷徑從任何 App 的分享選單存；在桌面上，滑鼠移到「稍後閱讀」那一列，
按右邊的 `+`（或在那一列按右鍵）貼上網址。

- 資料上是一個內建的 feed（`feeds.kind = 'read_later'`），所以全文、翻譯、收藏、搜尋都能直接用。
  它不會被定期抓取、不會匯出到 OPML、資料清理時也不會被刪
- 存檔時 server 先建一筆只有網址的文章就回應，Readability 全文在背景抓。
  網站擋伺服器抓取的話，文章會留著，打開時會自動再用全文模式試一次
- 列表依「加入清單的時間」排序；原文發布時間（抓得到的話）顯示在閱讀頁標頭的日曆圖示旁
- 同一個網址重複存（追蹤參數如 `utm_*` 會先去掉）只會移回最上面並標回未讀
- 不是目標語言的文章打開時自動翻譯，可以在「設定 → 翻譯 → 稍後閱讀自動翻譯」關掉
- 在列表上按右鍵（手機長按）可以「從稍後閱讀移除」

API：`POST /api/read-later { "url": "...", "html": "（選填，自己帶網頁原始碼）" }`、
`DELETE /api/read-later/:id`。

### iOS 捷徑

`shortcut/read-later.cherri` 是一個 iOS 捷徑，從任何 App 的分享選單把網址存進稍後閱讀，
打的是 `POST /api/service/read-later`（跟 `/api/read-later` 同一支，另開路徑給 Access service token 用）。
`sh scripts/build-shortcut.sh` 會從 `.env` 注入網址和 token 編出 `build/Folo 稍後閱讀.shortcut`（內含 token，不進 git）。

### Chrome 擴充功能

`extension/` 是一個 Chrome 擴充功能（Manifest V3）。`sh scripts/build-extension.sh` 會把 `.env` 的
`READ_LATER_API_BASE` 注入，輸出到 `build/extension`，在 chrome://extensions「載入未封裝項目」選它。
工具列按鈕或 `Alt+Shift+S` 存目前的網頁，右鍵選單可以存連結。它打 `POST /api/service/read-later`（跟 iOS 捷徑同一支），
用 `.env` 的 Cloudflare Access service token 驗證，不靠瀏覽器的登入 cookie（Search 等瀏覽器不會替擴充功能帶 cookie）；build 出來的資料夾內含 token，不要分享；存目前網頁時會一併帶上網頁原始碼，
要登入才看得到的文章也存得到全文。

## 本地自架 RSSHub（docker compose）

`docker-compose.yml` 的 `rsshub` 服務（chromium-bundled + Redis 快取）會跟閱讀器
一起被上面的 `docker compose up -d` 帶起來，開在 `127.0.0.1:1200`，開機自動重啟。

`web` 容器內部走服務名 `http://rsshub:1200`（compose 已設好）；**開發模式**在本機跑
`pnpm dev` 時，`.env` 要設 `RSSHUB_BASE=http://localhost:1200`。實測：Twitter / Threads
路由**不需要憑證**就能動（自架版走訪客 API）；只有 Pixiv 需要 refresh token。
若 Twitter 之後被限流，再填 `TWITTER_AUTH_TOKEN`（x.com cookie 的 auth_token）。

### 取得 / 重新產生 Pixiv refresh token

Token 長期有效，只在**改 Pixiv 密碼或登出所有裝置**後才需要重新產生。專案內建
互動式腳本，會自動處理 PKCE、換 token、寫入 `.env`：

```bash
node scripts/pixiv-token.mjs
```

照著提示做三件事：打開它印出的登入網址 → 開 DevTools Network（勾 Preserve log）
登入 Pixiv → 在 Network 篩選 `callback` 找到帶 `code=` 的請求，把 code 貼回終端機
（code 只有約 60 秒壽命，過期重跑一次即可）。完成後：

```bash
docker compose up -d   # 重建容器讓新 token 生效
```

背景知識：RSSHub 的 Pixiv 路由走手機 App 的 OAuth API，網頁版 cookie 沒有用，
所以才需要這個流程。腳本裡的 client_id/secret 是 Pixiv 官方 App 的公開常數。

## RSSHub 注意事項

`rsshub.app` 官方站有 Cloudflare 驗證，伺服器端抓不到，所以 `.env` 裡的
`RSSHUB_BASE` 會把所有 `rsshub.app` 的訂閱改導到指定實例（目前用公共實例
`hub.slarker.me`，一般路由可用）。

**Twitter / Pixiv / Threads 路由在所有公共實例上都不可用**（需要實例管理者
的帳號憑證）。要讓這些訂閱活起來，需自架 RSSHub（Zeabur 有一鍵部署）並在其
環境變數設定：

- Twitter：`TWITTER_AUTH_TOKEN`（從你登入的 twitter.com cookie 取得）
- Pixiv：`PIXIV_REFRESHTOKEN`
- Threads 在較新版本的自架 RSSHub 通常可直接用

然後把 `.env` 的 `RSSHUB_BASE` 改成你的實例網址即可，資料庫內的訂閱網址不用改。

## 部署（Zeabur / Fly.io / 任何能跑 Node 的地方）

這是一個有 SQLite 檔案與常駐排程的傳統 Node 服務，**不適合 Vercel serverless**。

兩種方式都可以，共通點是**要掛一個 volume 到 `data/` 目錄**保存資料庫（`Dockerfile`
沒有宣告 `VOLUME`，平台端沒掛就會隨容器一起消失），並在部署後跑一次
`node server/src/import-opml.js <你的.opml>` 匯入訂閱。

- **容器**：直接用專案根目錄的 `Dockerfile`（多階段建置，最終映像只裝 server 的
  production 依賴 + 編好的 `web/dist`），監聽 `PORT`，預設 3456
- **Node buildpack**：Build `pnpm install && pnpm build`、Start `pnpm start`

注意 `docker-compose.yml` 是為本機設計的：三個服務都綁在 `127.0.0.1`，
且 `web` 的 `RSSHUB_BASE` 寫死成 compose 內的服務名 `rsshub`。部署到別的平台時
這兩項都要改。

注意：目前**沒有登入機制**，部署到公網請自行加一層（Zeabur 密碼保護、
Cloudflare Access、或反代 basic auth 都可以）。
