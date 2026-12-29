# RSS Reader

取代 [Feedly](https://feedly.com) 或 [Folo](https://folo.is) 的自架 RSS 閱讀器，以 [Folo 的開放原始碼](https://github.com/RSSNext/Folo)為基礎進行改寫

## Tech Stack

- **Frontend**：React 19、TypeScript、Vite、Tailwind CSS 4、TanStack Query
- **Backend**：Node.js、Hono
- **Database**：SQLite（`node:sqlite`）
- **Testing**：Vitest、Playwright
- **Deployment**：Docker Compose（含 RSSHub、Redis）

## 功能

- 依內容類型切換版面：文章、社群媒體、圖片
- 抓取網頁全文，不用離開閱讀器就能看完整文章
- 雙語對照翻譯，可接任何 OpenAI 相容的 API
- 稍後閱讀，可從 iOS 捷徑或 Chrome 擴充功能存入
- 全站搜尋（⌘K）、鍵盤快捷鍵、深色模式
- 匯入和匯出 OPML
- 每日自動備份，可上傳到 S3 或 Cloudflare R2

## 與原版 Folo 的差異

### 平台與技術

| | Folo | 這個專案 |
| --- | --- | --- |
| 平台 | Web、macOS、Windows、Linux、iOS、Android | 只有 Web（支援手機版面，可加到主畫面） |
| 前端 | React、Electron、React Native（Expo） | React |
| 狀態管理 | Jotai、Zustand、TanStack Query | TanStack Query、React Context |
| 後端 | 官方雲端服務 | 自己寫的 Hono server |
| 資料存放 | 官方雲端，需要帳號 | 自己主機上的 SQLite，不用註冊 |
| RSSHub | 官方內建，也能換成其他站點 | 自架，用 Docker Compose 一起啟動 |

### 加上或改掉的功能

| | Folo | 這個專案 |
| --- | --- | --- |
| 稍後閱讀 | ✗ | 可存任何網址，支援 iOS 捷徑和 Chrome 擴充功能 |
| 備份 | 手動匯出 | 每日自動備份，可上傳到 S3 或 R2 |
| 翻譯 | 內建 AI 翻譯，免費方案有每日上限 | 自己接 OpenAI 相容的 API |
| 自動翻譯、自動抓全文 | 用自動化規則設定 | 每個訂閱源各有開關 |
| 圖片牆欄數 | 依寬度自動決定 | 可用放大、縮小鈕調整 |
| 多選圖片貼文 | ✗ | 可一次複製多則原文連結 |
| 內文字級 | 在設定頁調整 | 閱讀時可直接用工具列按鈕調整 |

### 拿掉的功能

| | Folo | 這個專案 |
| --- | --- | --- |
| 視圖 | 文章、社群媒體、圖片、影片、音訊、通知 | 文章、社群媒體、圖片 |
| AI | 對話、摘要、時間軸整理、排程任務 | 只有翻譯 |
| 音訊 | Podcast 播放器、文章朗讀 | ✗ |
| 自動化規則、關鍵字標示 | ✓ | ✗ |
| 第三方串接 | Obsidian、Readwise、Zotero 等 | ✗ |
| 找訂閱源 | 關鍵字搜尋、熱門排行 | 貼網址，或從 RSSHub 路由挑選 |
| 電子報信箱、訂閱清單（List） | ✓ | ✗ |
| 自訂快捷鍵、自訂 CSS | ✓ | ✗ |
| 分享、匯出 PDF | ✓ | ✗ |

## 快速啟動

```sh
cp .env.example .env
docker compose up -d   # http://localhost:3456
```

沒有內建登入功能，部署到公網時請自行加上保護，例如 Cloudflare Access。

開發、測試、備份和部署的細節見 [docs/guide.md](docs/guide.md)。

## 授權

改自 [Folo](https://github.com/RSSNext/Folo)，沿用 [AGPL-3.0](LICENSE) 授權，與 Folo 官方無關。
