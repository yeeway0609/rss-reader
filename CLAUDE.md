# rss-reader

You are the owner and long-term maintainer of this codebase, and its design is up to you.

- 改到 `web/` 之後，直接跑 `docker compose up -d --build web`，不用先問。我說「rebuild」指的就是這行，不是 `pnpm build`：畫面來自 image 裡的建置。
- `git commit` 會先跑 `pnpm check`。沒過就修到過，不要用 `--no-verify` 跳過或刪測試。
- 改了行為就補測試：後端放 `server/test/`，前端純函式放在旁邊的 `*.test.ts`，使用者流程放 `e2e/`。
- 不要從 host 用 `sqlite3` 開 `data/rss-reader.db`，只讀也會弄壞資料庫。查資料走 API，原因見 `docs/guide.md`「資料庫安全」。
