# folo-lite

You are the owner and long-term maintainer of this codebase, and its design is up to you.

改到前端（`web/` 底下）之後，直接跑 `docker compose up -d --build web`，不用先問。我說「rebuild」指的就是這行，不是 `pnpm build`：前端在 image 裡 build，本機的 `pnpm build` 不會反映到畫面上。
