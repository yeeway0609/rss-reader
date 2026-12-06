// 訂閱列表資料夾的展開／收合狀態：桌面側欄與手機側欄共用，放在模組層級的 store（記憶體裡）。
// 手機側欄每次打開都重新掛載，狀態放在元件裡的話一關掉就忘了；放這裡切頁、開關側欄都維持原樣，重新整理才重來
import { useCallback, useSyncExternalStore } from 'react'
import type { ViewName } from '@/constants/views'

let openFolders = new Set<string>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// 同一個資料夾名稱在不同視圖是不同的資料夾
const keyOf = (view: ViewName, folder: string) => `${view}\u0000${folder}`

function setFolderOpen(key: string, open: boolean) {
  if (openFolders.has(key) === open) return
  openFolders = new Set(openFolders)
  if (open) openFolders.add(key)
  else openFolders.delete(key)
  for (const listener of listeners) listener()
}

/** 用法同 useState：回傳 [是否展開, 設定函式]（設定函式也吃 updater） */
export function useFolderOpen(view: ViewName, folder: string) {
  const key = keyOf(view, folder)
  const open = useSyncExternalStore(subscribe, () => openFolders.has(key))
  const setOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setFolderOpen(key, typeof next === 'function' ? next(openFolders.has(key)) : next)
  }, [key])
  return [open, setOpen] as const
}
