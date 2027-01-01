---
name: verify-read-state
description: 窮舉檢查文章已讀／未讀狀態在各種事件順序下會不會出錯。改到 read-batcher、entry-state、useEntriesFeed 的 markScrolledPast、api.ts 的 setState／markReadBatch、/api/entries/:id/state、/api/entries/read-batch，或新增會寫入 read 的程式時使用。
---

# 驗證已讀狀態

保證的事：

- **U 標回未讀後維持未讀。** App 已確認存成未讀、使用者之後沒再改，資料庫和畫面就都是未讀。壞掉時，使用者特地留下的文章會從「只顯示未讀」消失，之後還可能被「清理舊文章」永久刪除。
- **R 自動標的已讀不會弄丟。** 斷線後恢復網路，畫面上已讀的文章資料庫也是已讀。壞掉時，讀過的文章下次又變成未讀。

檢查直接執行真實程式碼（前端 hook、`api.ts`、Hono 路由、SQLite），只控制請求、回應、斷線和批次計時器的先後，把範圍內每一種順序都跑一遍。

## 執行

在專案根目錄：

```sh
pnpm --filter web exec vitest run --config ../.claude/skills/verify-read-state/vitest.config.ts
```

約 15 秒，不在 `pnpm check` 裡。只跑一個檔案時，在最後加上 `one-choice`、`two-choices` 或 `auto-read`。

## 判讀

目前應該全部通過。失敗時會印出最短的事件順序。依序判斷：

1. 照印出的步驟對一遍程式。每一步都是真的程式跑出來的，所以通常就是這次改壞的。
2. 只有在某一步現實中不會發生時，才是檢查的錯，例如呼叫端改了條件，不再把某種文章交給 `markScrolledPast`。這時改 `explore.ts` 的 `steps()`，不要放寬性質。
3. 出現「列表沒有載入」、「請求一直送不完」或「重播的結果不同」，或 `toBeGreaterThan` 失敗：檢查本身跟程式接不上，先修 `explore.ts`。

不要為了通過而改性質或縮小範圍。發現 bug 就回報步驟，除非使用者要求，不要順手改產品程式。

## 涵蓋的程式

同步 commit：`cb2d3d3`，加上讓已讀寫入依序送出的修正（`afterEarlierReadWrites`、`sendAutoRead`）。

| 檔案 | 部分 |
| --- | --- |
| `web/src/lib/read-batcher.ts` | 全部 |
| `web/src/lib/entry-state.ts` | `manuallyUnread`、`savingUnread`、`patchEntriesCache`、`syncAfterChange`、`afterEarlierReadWrites`、`blockAutoReadWhileSaving`、`setEntryState`、`markReadExceptManuallyUnread`、`sendAutoRead` |
| `web/src/modules/entry-column/useEntriesFeed.ts` | `readBatcher`、`markScrolledPast` |
| `web/src/api.ts` | `apiFetch`、`json`、`setState`、`markReadBatch` |
| `server/src/app.js` | `/api/entries/:id/state`、`/api/entries/read-batch` |
| `server/src/db.js` | `setEntryState`、`markReadBatch` |

看同步之後改了什麼：

```sh
git diff cb2d3d3 -- web/src/lib/read-batcher.ts web/src/lib/entry-state.ts web/src/modules/entry-column/useEntriesFeed.ts web/src/api.ts server/src/app.js server/src/db.js
```

確認檢查仍然描述新的程式之後，才把同步 commit（上面兩處）往前移。

## 範圍

一篇文章、一個分頁。各種事件的次數上限寫在每個 `*.check.ts` 開頭的 `BUDGET`。

假設：

- 同時在路上的請求可以用任何順序到達伺服器，也可以用任何順序回來。
- 計時器可以在任何時候到期，不看實際毫秒數。
- 捲過的文章在畫面上是未讀的（`EntryList`、`EntryColumn` 的收尾、`PictureMasonry` 的捲動與渲染都先檢查）。

沒有涵蓋：

- 「全部標為已讀」、「以上標為已讀」、列表重抓與兩分鐘一次的新文章輪詢。
- 關掉捲動標已讀、只開滑過標已讀時，`EntryList` 直接呼叫 `setEntryState` 的路徑。
- `PictureMasonry` 的 `onVideoStart`：影片開始播放時不檢查是否已讀。
- 多個分頁或裝置、關掉頁面時還沒送出的批次、收藏狀態。

## 程式刻意改變時

- 新的寫入途徑：在 `explore.ts` 的 `steps()` 加一個事件，並在上面的範圍補一欄。
- 寫入換了 API：非 GET 請求都會被攔下；網址或 body 的形狀變了，要改 `fetch` 替身裡取 id 和判斷 `isChoice` 的那幾行。

改完檢查後要證明它還抓得到錯：把 `markScrolledPast` 的 `isManuallyUnread` 過濾拿掉，U1 應該失敗；把 `markReadExceptManuallyUnread` 的過濾拿掉，U2 應該失敗；讓 `afterEarlierReadWrites` 直接呼叫 `write()`，U3 應該失敗（順序變多，要好幾分鐘；先把 `two-choices` 的 `disconnects` 改成 0 會快很多）；把 `read-batcher.ts` 裡失敗後放回佇列的那行拿掉，R1 應該失敗。看到失敗後還原。

長時間沒跟上程式時，用 `/maintain-formal-verification-skill` 補齊。
