# rss-reader

You are the owner and long-term maintainer of this codebase, and its design is up to you.

改到前端（`web/` 底下）之後，直接跑 `docker compose up -d --build web`，不用先問。我說「rebuild」指的就是這行，不是 `pnpm build`：前端在 image 裡 build，本機的 `pnpm build` 不會反映到畫面上。

## 改完要跑的檢查

commit 前跑 `pnpm check`（lint → 型別 → 單元測試 → e2e），全部通過才 commit。沒過就修到過，不要跳過或刪測試；lint 規則真的誤判時，在那一行用 `// oxlint-disable-next-line 規則名` 並寫明原因。

- 改了行為就補測試：後端放 `server/test/`，前端純函式放在旁邊的 `*.test.ts`，使用者流程放 `e2e/`。
- 測試一律用暫存資料（`DATA_DIR`），絕對不要讓測試開到 `data/folo.db`。外部服務（RSS、網頁、翻譯 API）用本機假伺服器，見 `server/test/helpers/http.js` 與 `e2e/start-server.mjs`。
- e2e 跑的是 `web/dist`，`pnpm test:e2e` 會先 build。
