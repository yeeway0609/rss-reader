# folo-lite

## 部署：改完畫面要重建容器才看得到

我平常看的是 Docker 跑起來的版本：`http://127.0.0.1:3456`（`docker-compose.yml` 的 `web` service）。

image 會在容器裡自己 build 前端，`.dockerignore` 也排除了 `web/dist`，所以本機跑 `pnpm build` 不會改到 3456 上的畫面。

- 改到前端畫面（`web/` 底下）之後，在回覆最後提醒我要不要跑 `docker compose up -d --build web`
- 不要自己跑，由我決定。重建時容器會重啟，3456 會斷線幾秒
- 我說「rebuild」指的就是上面這行指令，不是 `pnpm build`
- 重建後要用 `Cmd+Shift+R` 強制重新整理，才會載入新的 bundle
