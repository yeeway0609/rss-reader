// 鍵盤導航用的輕量註冊表：各元件把當下狀態掛進來，App 的全域 keydown 讀取
import type { EntrySummary } from '../api'
import type { ViewName } from '../constants/views'

export const nav = {
  entries: [] as EntrySummary[],
  selectedId: null as number | null,
  selectEntry: (_id: number) => {},
  setView: (_view: ViewName) => {},
  readerEl: null as HTMLElement | null,
  listEl: null as HTMLElement | null,
  overlayOpen: false, // lightbox / modal 開啟時暫停清單快速鍵
}
