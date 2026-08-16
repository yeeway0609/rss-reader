# Folo Lite

自架的簡易版 RSS 閱讀器，介面仿 [Folo](https://github.com/RSSNext/Folo) 的三欄式設計

技術棧比照 Folo：**Fastify** 後端 + **React 19 / Vite / Tailwind CSS 4 / TanStack Query** 前端。資料庫用 Node 內建的 `node:sqlite`，零原生依賴。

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

注意：`web` 容器已經佔用 3456，兩者**不能同時跑**（會 `EADDRINUSE`）。開發前先讓出 port：

```bash
docker compose stop web   # 保留 rsshub + redis 繼續供稿
```

不用 Docker 跑閱讀器的話，`pnpm build` 之後 `pnpm start` 也可以，
但 `.env` 的 `RSSHUB_BASE` 要指到 `http://localhost:1200`（容器內用的是服務名 `rsshub`）。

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
